// Opening files by path: from the command line (Explorer's right-click menu and "Open with"),
// from a second launch (forwarded to the window that is already open), and from Recent.
// Also adds or removes PDFBrick's entries in Explorer's right-click menu, for this user only
// (HKEY_CURRENT_USER), so no admin rights are needed.

use std::path::Path;
use tauri::ipc::Response;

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
    file_args(std::env::args().skip(1))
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
    std::fs::read(&path).map(Response::new).map_err(|e| format!("The file could not be read: {e}"))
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
    const ALLOWED: [&str; 2] = ["https://github.com/adeeb111/PDFBrick/", "https://pdfbrick.com/"];
    if !ALLOWED.iter().any(|p| url.starts_with(p)) || url.len() > 8000 || url.chars().any(|c| c.is_control() || c == '"' || c == ' ') {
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
