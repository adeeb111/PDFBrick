// Opening files by path: from the command line (Explorer's right-click menu and "Open with"),
// from a second launch (forwarded to the window that is already open), and from Recent.
// Also adds or removes PDFBrick's entries in Explorer's right-click menu, for this user only
// (HKEY_CURRENT_USER), so no admin rights are needed.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};

/// PDFs the person opened (or saved with Save as) in this session: the only files Save may write back to. Each keeps
/// the size and modified time it had when PDFBrick last read or wrote it, so a change made by another program since
/// then is noticed before Save would overwrite it.
#[derive(Clone, Copy, PartialEq, Debug)]
struct Stamp { len: u64, modified: Option<std::time::SystemTime> }
fn stamp(p: &Path) -> Option<Stamp> {
    let m = std::fs::metadata(p).ok()?;
    Some(Stamp { len: m.len(), modified: m.modified().ok() })
}
static SAVABLE: Mutex<Option<HashMap<PathBuf, Option<Stamp>>>> = Mutex::new(None);
/// Files being saved right now: a second save of the same file waits its turn by being refused.
static SAVING: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);
fn allow_save(p: &Path) {
    if let Ok(c) = std::fs::canonicalize(p) {
        let st = stamp(&c);
        SAVABLE.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).insert(c, st);
    }
}
fn may_save(p: &Path) -> Option<(PathBuf, Option<Stamp>)> {
    let c = std::fs::canonicalize(p).ok()?;
    let st = *SAVABLE.lock().unwrap_or_else(|e| e.into_inner()).as_ref()?.get(&c)?;
    Some((c, st))
}
/// Held while one file is written; dropping it lets the next save of that file in.
struct SaveLock(PathBuf);
impl SaveLock {
    fn take(p: &Path) -> Result<Self, String> {
        let mut g = SAVING.lock().unwrap_or_else(|e| e.into_inner());
        if !g.get_or_insert_with(HashSet::new).insert(p.to_path_buf()) {
            return Err("This file is already being saved. Try again in a moment.".into());
        }
        Ok(SaveLock(p.to_path_buf()))
    }
}
impl Drop for SaveLock {
    fn drop(&mut self) {
        if let Some(g) = SAVING.lock().unwrap_or_else(|e| e.into_inner()).as_mut() { g.remove(&self.0); }
    }
}

/// File types PDFBrick opens. The right-click menu is added for these only.
pub const OPENS: &[&str] = &["pdf", "docx", "pptx", "xlsx", "xlsm", "csv", "tsv", "md", "markdown", "json", "png", "jpg", "jpeg", "vsdx", "pcap", "pcapng", "cap", "brick", "ics", "vcf", "epub", "mobi", "azw", "azw3", "prc", "eml", "mbox", "opml", "ged", "cbz", "ofx", "qfx", "qif", "camt", "camt053", "gpx", "kml", "geojson", "bib", "ris", "fasta", "fa", "fna", "faa", "ffn", "sav", "zsav", "dta", "srt", "vtt", "stl", "obj", "glb", "dxf", "dcm", "dicom", "psd", "psb", "cr2", "cr3", "nef", "nrw", "arw", "srf", "sr2", "dng", "orf", "rw2", "raf", "pef", "srw", "3fr", "iiq", "erf", "kdc", "mrw", "x3f", "ipynb", "parquet", "har", "graphml", "gexf"];
/// Opened only when the contents say what they are (never in Explorer's menu).
pub const BY_CONTENT: &[&str] = &["xml"];
/// Types that "Combine into one PDF" accepts (pages and pictures).
#[cfg_attr(not(windows), allow(dead_code))]
pub const COMBINES: &[&str] = &["pdf", "png", "jpg", "jpeg"];
/// Types that "Convert to PDF" accepts (everything that is not already a PDF).
#[cfg_attr(not(windows), allow(dead_code))]
pub const CONVERTS: &[&str] = &["docx", "pptx", "xlsx", "xlsm", "csv", "tsv", "png", "jpg", "jpeg"];

const MAX_BYTES: u64 = 512 * 1024 * 1024;

fn opens(ext: &str) -> bool {
    OPENS.contains(&ext) || BY_CONTENT.contains(&ext)
}

fn ext_of(path: &str) -> String {
    Path::new(path).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase()
}

/// The arguments PDFBrick was started with: an optional --combine or --convert, then file paths.
pub fn file_args(args: impl IntoIterator<Item = String>) -> Vec<String> {
    args.into_iter()
        .filter(|a| a == "--combine" || a == "--convert" || (!a.starts_with('-') && opens(&ext_of(a))))
        .collect()
}

#[tauri::command]
pub fn startup_paths() -> Vec<String> {
    file_args(std::env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned()))
}

/// Reads one file the user chose (right-click, Recent or the open dialog). Only the types
/// PDFBrick opens, only regular files, and at most 512 MB.
#[tauri::command]
pub fn read_file(path: String) -> Result<Response, String> {
    if !opens(&ext_of(&path)) {
        return Err("PDFBrick does not open this type of file.".into());
    }
    let meta = std::fs::metadata(&path).map_err(|_| "The file was not found. It may have been moved or deleted.".to_string())?;
    if !meta.is_file() {
        return Err("That is not a file.".into());
    }
    if meta.len() > MAX_BYTES {
        return Err("The file is larger than 512 MB.".into());
    }
    if ext_of(&path) == "pdf" {
        allow_save(Path::new(&path));
    }
    std::fs::read(&path).map(Response::new).map_err(|e| format!("The file could not be read: {e}"))
}

/// A file's real full path (links, `..` and a mapped drive worked out to the network path), so the page knows two
/// spellings of one file as one and never opens it in two tabs (each would save over the other's work).
#[tauri::command]
pub fn file_key(path: String) -> Option<String> {
    std::fs::canonicalize(&path).ok().map(|c| c.to_string_lossy().into_owned())
}

#[cfg(windows)]
mod menu {
    use super::{COMBINES, CONVERTS, OPENS};
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    const BASE: &str = r"Software\Classes\SystemFileAssociations";

    fn verbs() -> Vec<(&'static str, &'static str, &'static str, &'static [&'static str])> {
        vec![
            ("PDFBrick.open", "Open with PDFBrick", "", OPENS),
            ("PDFBrick.combine", "Combine into one PDF with PDFBrick", "--combine ", COMBINES),
            ("PDFBrick.convert", "Convert to PDF with PDFBrick", "--convert ", CONVERTS),
        ]
    }

    pub fn set(enable: bool) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let exe = exe.to_string_lossy().to_string();
        for (verb, label, flag, exts) in verbs() {
            for ext in exts {
                let key = format!(r"{BASE}\.{ext}\shell\{verb}");
                if enable {
                    let (k, _) = hkcu.create_subkey(&key).map_err(|e| e.to_string())?;
                    k.set_value("MUIVerb", &label).map_err(|e| e.to_string())?;
                    k.set_value("Icon", &format!("\"{exe}\",0")).map_err(|e| e.to_string())?;
                    // Several selected files start one process each; the open window gathers them.
                    k.set_value("MultiSelectModel", &"Player").map_err(|e| e.to_string())?;
                    let (c, _) = hkcu.create_subkey(format!(r"{key}\command")).map_err(|e| e.to_string())?;
                    c.set_value("", &format!("\"{exe}\" {flag}\"%1\"")).map_err(|e| e.to_string())?;
                } else {
                    let _ = hkcu.delete_subkey_all(&key);
                }
            }
        }
        Ok(())
    }
}

#[cfg(windows)]
mod reader {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    const PROGID: &str = r"Software\Classes\PDFBrick.pdf";
    const CAPS: &str = r"Software\PDFBrick\Capabilities";

    /// Offers PDFBrick as a PDF reader: Windows lists it in "Open with" and in Default apps. It does not take over
    /// .pdf; the person chooses it there (Windows asks them to).
    pub fn register() -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let exe = std::env::current_exe().map_err(|e| e.to_string())?.to_string_lossy().to_string();
        let e = |r: std::io::Result<()>| r.map_err(|e| e.to_string());
        let (p, _) = hkcu.create_subkey(PROGID).map_err(|e| e.to_string())?;
        e(p.set_value("", &"PDF document"))?;
        e(p.set_value("FriendlyTypeName", &"PDF document"))?;
        let (i, _) = hkcu.create_subkey(format!(r"{PROGID}\DefaultIcon")).map_err(|e| e.to_string())?;
        e(i.set_value("", &format!("\"{exe}\",0")))?;
        let (c, _) = hkcu.create_subkey(format!(r"{PROGID}\shell\open\command")).map_err(|e| e.to_string())?;
        e(c.set_value("", &format!("\"{exe}\" \"%1\"")))?;
        let (o, _) = hkcu.create_subkey(r"Software\Classes\.pdf\OpenWithProgids").map_err(|e| e.to_string())?;
        e(o.set_value("PDFBrick.pdf", &""))?;
        let (k, _) = hkcu.create_subkey(CAPS).map_err(|e| e.to_string())?;
        e(k.set_value("ApplicationName", &"PDFBrick"))?;
        e(k.set_value("ApplicationDescription", &"Read, edit, sign and convert PDFs, offline."))?;
        e(k.set_value("ApplicationIcon", &format!("\"{exe}\",0")))?;
        let (f, _) = hkcu.create_subkey(format!(r"{CAPS}\FileAssociations")).map_err(|e| e.to_string())?;
        e(f.set_value(".pdf", &"PDFBrick.pdf"))?;
        let (r, _) = hkcu.create_subkey(r"Software\RegisteredApplications").map_err(|e| e.to_string())?;
        e(r.set_value("PDFBrick", &CAPS))?;
        Ok(())
    }
}

/// Lists PDFBrick as a PDF reader (Open with, Default apps); with `settings`, also opens Windows' Default apps page
/// at PDFBrick, where the person makes it their PDF reader. False where there is no Windows.
#[tauri::command]
pub fn pdf_reader(settings: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        reader::register()?;
        if settings {
            std::process::Command::new("explorer").arg("ms-settings:defaultapps?registeredAppUser=PDFBrick").spawn().map_err(|e| format!("Settings could not be opened: {e}"))?;
        }
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = settings;
        Ok(false)
    }
}

/// Opens a web or mail link found in a PDF, after the person said yes to it. Only http, https and mailto.
#[tauri::command]
pub fn open_pdf_link(url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    let ok = (lower.starts_with("https://") || lower.starts_with("http://") || lower.starts_with("mailto:"))
        && url.len() <= 2048 && !url.chars().any(|c| c.is_control() || c == '"');
    if !ok { return Err("Only web and email links can be opened.".into()); }
    #[cfg(windows)]
    let opened = std::process::Command::new("explorer").arg(&url).spawn();
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let opened = std::process::Command::new("xdg-open").arg(&url).spawn();
    opened.map(|_| ()).map_err(|e| format!("The link could not be opened: {e}"))
}

/// Adds (true) or removes (false) the right-click menu entries. Returns false where there is
/// no Explorer (the browser preview, macOS, Linux).
#[tauri::command]
pub fn context_menu(enable: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        menu::set(enable)?;
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = enable;
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_supported_files_and_flags_only() {
        let args = ["--combine", "C:\\a\\One.PDF", "notes.txt", "--other", "b.docx"].map(String::from);
        assert_eq!(file_args(args), vec!["--combine", "C:\\a\\One.PDF", "b.docx"]);
    }

    #[test]
    fn refuses_other_types() {
        assert!(read_file("C:\\Windows\\system.ini".into()).is_err());
    }
}

/// Opens one of PDFBrick's own web pages (the website, or a pre-filled GitHub issue) in the default browser. Only
/// those two addresses are allowed, so nothing in a document can make PDFBrick open another site.
#[tauri::command]
pub fn open_link(url: String) -> Result<(), String> {
    const ALLOWED: [&str; 3] = ["https://github.com/adeeb111/PDFBrick/", "https://pdfbrick.com/", "https://paypal.me/adeeb1111/"];
    // the donate page: the PayPal link alone, or with an amount (paypal.me/adeeb1111/10CAD)
    let donate = url == "https://paypal.me/adeeb1111";
    if !(donate || ALLOWED.iter().any(|p| url.starts_with(p))) || url.len() > 8000 || url.chars().any(|c| c.is_control() || c == '"' || c == ' ') {
        return Err("PDFBrick only opens its own web pages.".into());
    }
    #[cfg(windows)]
    let opened = std::process::Command::new("explorer").arg(&url).spawn();
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let opened = std::process::Command::new("xdg-open").arg(&url).spawn();
    opened.map(|_| ()).map_err(|e| format!("The browser could not be opened: {e}"))
}

/// The PDF bytes and the target path of a save, sent as a raw body with the path in a header (no number arrays).
/// The bytes a command was sent. Usually raw; but when the page cannot use Tauri's fast channel (a filtering proxy
/// such as AdGuard blocks it) Tauri falls back to postMessage and sends them as a JSON list of numbers. Taking only
/// raw bytes made Save fail there with "No file was sent".
pub(crate) fn body_bytes(request: &Request<'_>) -> Result<Vec<u8>, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        InvokeBody::Json(serde_json::Value::Array(list)) if !list.is_empty() => list
            .iter()
            .map(|v| v.as_u64().filter(|n| *n <= 255).map(|n| n as u8))
            .collect::<Option<Vec<u8>>>()
            .ok_or_else(|| "What was sent is not a file.".to_string()),
        _ => Err("No file was sent.".into()),
    }
}

pub(crate) fn pdf_body(request: &Request<'_>) -> Result<Vec<u8>, String> {
    let bytes = body_bytes(request)?;
    if !complete_pdf(&bytes) {
        return Err("What would be written is not a complete PDF, so nothing was saved.".into());
    }
    Ok(bytes)
}

/// A PDF starts %PDF- and ends with %%EOF; anything else is never written. Padding after the %%EOF (spaces, line ends
/// or zeros, as some programs and scanners leave) is allowed: the file opened with it, so it saves with it.
fn complete_pdf(bytes: &[u8]) -> bool {
    let end = bytes.iter().rposition(|&b| !matches!(b, b' ' | b'\t' | b'\r' | b'\n' | b'\0' | 0x0c)).map_or(0, |i| i + 1);
    let tail = &bytes[end.saturating_sub(1024)..end];
    bytes.starts_with(b"%PDF-") && tail.windows(5).any(|w| w == b"%%EOF")
}

fn header_path(request: &Request<'_>) -> Result<PathBuf, String> {
    let raw = request.headers().get("x-path").and_then(|v| v.to_str().ok()).ok_or("No file name was given.")?;
    Ok(PathBuf::from(percent_decode(raw)?))
}

pub(crate) fn percent_decode(s: &str) -> Result<String, String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let h = std::str::from_utf8(&b[i + 1..i + 3]).map_err(|_| "Bad file name.")?;
            out.push(u8::from_str_radix(h, 16).map_err(|_| "Bad file name.")?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "Bad file name.".to_string())
}

/// Writes beside the target, reads it back and compares, then swaps it in. On any failure the target is untouched
/// and the temporary file is removed.
pub(crate) fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    let dir = target.parent().ok_or("The folder was not found.")?;
    let name = target.file_name().ok_or("No file name.")?.to_string_lossy().to_string();
    // a name no other save uses, created only if it does not exist yet (never an existing file). It starts with at most
    // 40 characters of the file's name, so a file whose name is near the 255-character limit can still be saved
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let short: String = name.chars().take(40).collect();
    let temp = dir.join(format!(".{short}.{:x}-{nanos:x}-{}.pdfbrick-saving", std::process::id(), N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
    let mut created = false;
    let result = (|| -> Result<(), String> {
        let mut f = std::fs::OpenOptions::new().write(true).create_new(true).open(&temp).map_err(|e| {
            if e.kind() == std::io::ErrorKind::PermissionDenied {
                "You can't save in this folder (no permission). Use Save as to put it somewhere else.".to_string()
            } else {
                format!("The folder could not be written to: {e}")
            }
        })?;
        created = true;
        f.write_all(bytes).map_err(|e| format!("Writing failed (is the disk full?): {e}"))?;
        f.sync_all().map_err(|e| format!("Writing failed: {e}"))?;
        drop(f);
        let back = std::fs::read(&temp).map_err(|e| format!("The saved copy could not be read back: {e}"))?;
        if back != bytes {
            return Err("The saved copy did not read back the same, so the file was not replaced.".into());
        }
        // replaces the original in one step (on Windows, MoveFileEx with replace)
        std::fs::rename(&temp, target).map_err(|e| {
            if e.kind() == std::io::ErrorKind::PermissionDenied {
                "The file is open in another program or is read-only. Close it there, or use Save as.".to_string()
            } else {
                format!("The file could not be replaced: {e}")
            }
        })
    })();
    if result.is_err() && created {
        let _ = std::fs::remove_file(&temp);
    }
    result
}

/// Save: back to a PDF the person opened in this session, safely.
#[tauri::command]
pub fn save_to(request: Request<'_>) -> Result<(), String> {
    let path = header_path(&request)?;
    // moved, renamed or deleted since it was opened: the page offers Save as ("MISSING:" marks this)
    if !path.exists() {
        return Err("MISSING: The file is no longer where it was opened from.".into());
    }
    let (target, was) = may_save(&path).ok_or("That file was not opened in PDFBrick, so it is not written to. Use Save as.")?;
    if ext_of(&target.to_string_lossy()) != "pdf" {
        return Err("Only PDF files are saved in place.".into());
    }
    let bytes = pdf_body(&request)?;
    let _lock = SaveLock::take(&target)?;
    // changed by another program since PDFBrick read it: the page asks before overwriting ("CHANGED:" marks this)
    let force = request.headers().get("x-force").is_some_and(|v| v == "1");
    if !force && was.is_some() && stamp(&target) != was {
        return Err("CHANGED: The file was changed by another program after PDFBrick opened it.".into());
    }
    write_atomic(&target, &bytes)?;
    allow_save(&target);
    Ok(())
}

/// Save as: the person picks where (the dialog is opened here, so the page never names a path); returns that path.
/// The dialog opens in the folder the page suggests (x-dir: where a restored crash copy came from). With x-kind
/// "brick" it saves a project file (a zip) instead of a PDF.
#[tauri::command]
pub async fn save_as(app: tauri::AppHandle, request: Request<'_>) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let brick = request.headers().get("x-kind").is_some_and(|v| v == "brick");
    let (ext, label) = if brick { ("brick", "PDFBrick project") } else { ("pdf", "PDF") };
    let bytes = if brick { zip_body(&request)? } else { pdf_body(&request)? };
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).map(percent_decode).transpose()?.unwrap_or_else(|| format!("Document.{ext}"));
    let dir = request.headers().get("x-dir").and_then(|v| v.to_str().ok()).map(percent_decode).transpose()?.map(PathBuf::from).filter(|d| d.is_dir());
    let mut dialog = app.dialog().file().set_file_name(&name).add_filter(label, &[ext]);
    if let Some(d) = dir { dialog = dialog.set_directory(d); }
    let Some(chosen) = dialog.blocking_save_file() else { return Ok(None) };
    let mut path = chosen.into_path().map_err(|e| e.to_string())?;
    if ext_of(&path.to_string_lossy()) != ext {
        path.set_extension(ext);
    }
    {
        let _lock = SaveLock::take(&path)?;
        write_atomic(&path, &bytes)?;
    }
    if !brick { allow_save(&path); }
    Ok(Some(path.to_string_lossy().to_string()))
}

/// A project file: a zip, so it starts with a zip's local header.
fn zip_body(request: &Request<'_>) -> Result<Vec<u8>, String> {
    let bytes = body_bytes(request)?;
    if !bytes.starts_with(b"PK\x03\x04") {
        return Err("What would be written is not a project file, so nothing was saved.".into());
    }
    Ok(bytes)
}

#[cfg(test)]
mod save_tests {
    use super::*;

    #[test]
    fn decodes_percent_paths() {
        assert_eq!(percent_decode("C%3A%5CUsers%5Cme%5CR%C3%A9sum%C3%A9.pdf").unwrap(), "C:\\Users\\me\\Résumé.pdf");
        assert!(percent_decode("%ZZ").is_err());
    }

    #[test]
    fn complete_pdfs_may_have_padding_after_the_end() {
        assert!(complete_pdf(b"%PDF-1.7 body %%EOF"));
        assert!(complete_pdf(b"%PDF-1.7 body %%EOF\r\n"));
        let mut padded = b"%PDF-1.7 body %%EOF\n".to_vec();
        padded.extend(std::iter::repeat(0u8).take(4096));
        assert!(complete_pdf(&padded));
        assert!(!complete_pdf(b"%PDF-1.7 cut off in the mid"));
        let mut junk = b"%PDF-1.7 body %%EOF".to_vec();
        junk.extend(std::iter::repeat(b'x').take(2048));
        assert!(!complete_pdf(&junk));
        assert!(!complete_pdf(b""));
    }

    #[test]
    fn saves_a_file_whose_name_is_near_the_limit() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-long-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join(format!("{}.pdf", "L".repeat(240)));
        std::fs::write(&target, b"%PDF-1.7 old %%EOF").unwrap();
        write_atomic(&target, b"%PDF-1.7 new %%EOF").unwrap();
        assert_eq!(std::fs::read(&target).unwrap(), b"%PDF-1.7 new %%EOF");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn writes_then_swaps_and_leaves_no_temp() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-save-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join("a.pdf");
        std::fs::write(&target, b"%PDF-1.7 old %%EOF").unwrap();
        write_atomic(&target, b"%PDF-1.7 new %%EOF").unwrap();
        assert_eq!(std::fs::read(&target).unwrap(), b"%PDF-1.7 new %%EOF");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1, "the temporary file is gone");
        // a file left by an earlier crashed save is never written over or removed
        let stale = dir.join(".a.pdf.pdfbrick-saving");
        std::fs::write(&stale, b"keep").unwrap();
        write_atomic(&target, b"%PDF-1.7 again %%EOF").unwrap();
        assert_eq!(std::fs::read(&stale).unwrap(), b"keep");
        std::fs::remove_file(&stale).unwrap();
        // a folder that cannot be written keeps the original untouched
        assert!(write_atomic(&dir.join("missing").join("b.pdf"), b"%PDF-").is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_opened_pdfs_may_be_saved() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-allow-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (a, b) = (dir.join("a.pdf"), dir.join("b.pdf"));
        std::fs::write(&a, b"x").unwrap();
        std::fs::write(&b, b"x").unwrap();
        allow_save(&a);
        assert!(may_save(&a).is_some());
        assert!(may_save(&b).is_none());
        // another program changes it: the stamp no longer matches
        let (_, was) = may_save(&a).unwrap();
        std::fs::write(&a, b"changed elsewhere").unwrap();
        assert_ne!(stamp(&a), was);
        // one save at a time per file
        let l = SaveLock::take(&a).unwrap();
        assert!(SaveLock::take(&a).is_err());
        drop(l);
        assert!(SaveLock::take(&a).is_ok());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
