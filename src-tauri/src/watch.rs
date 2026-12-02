// Watched folders for Workflow Studio: an "in" folder whose new files are run through a workflow, and an "out"
// folder the results are written to. Both are picked in a folder dialog this code opens and are remembered, so the
// page never names a folder itself. Only plain file names (no folders, no "..") are read or written inside them.

use std::path::{Path, PathBuf};
use tauri::ipc::{Request, Response};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const MAX_BYTES: u64 = 512 * 1024 * 1024;

fn store(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("watch-folders.json"))
}

fn roots(app: &AppHandle) -> Vec<PathBuf> {
    store(app).ok().and_then(|p| std::fs::read_to_string(p).ok()).and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok()).unwrap_or_default().into_iter().map(PathBuf::from).collect()
}

/// The folder, if it is one the person picked for watching (after resolving links and "..").
fn folder(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
    let real = Path::new(path).canonicalize().map_err(|_| "That folder is no longer there.".to_string())?;
    if roots(app).iter().filter_map(|r| r.canonicalize().ok()).any(|r| r == real) { Ok(real) } else { Err("That folder was not picked for a workflow.".into()) }
}

/// True for a link of any kind: a symbolic link, or on Windows any reparse point (junctions included). Such entries
/// could lead out of the approved folder, so they are never followed.
fn is_link(m: &std::fs::Metadata) -> bool {
    if m.file_type().is_symlink() { return true; }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 { return true; } /* FILE_ATTRIBUTE_REPARSE_POINT */
    }
    false
}

/// The subfolders PDFBrick keeps inside a watched folder.
fn sub_ok(s: &str) -> Result<&str, String> { if matches!(s, "Done" | "Problems" | "Processing") { Ok(s) } else { Err("Unknown subfolder.".into()) } }

/// A real (not linked) subfolder of a watched folder, made if needed, and checked to resolve inside it.
fn subdir(dir: &Path, sub: &str) -> Result<PathBuf, String> {
    let p = dir.join(sub_ok(sub)?);
    match std::fs::symlink_metadata(&p) {
        Ok(m) if is_link(&m) || !m.is_dir() => return Err(format!("{sub} in the watched folder is a link or not a folder, so it is not used.")),
        Ok(_) => {}
        Err(_) => std::fs::create_dir(&p).map_err(|e| e.to_string())?,
    }
    let real = p.canonicalize().map_err(|e| e.to_string())?;
    if real.parent() != Some(dir) { return Err(format!("{sub} leads outside the watched folder.")); }
    Ok(real)
}

/// A file directly in `dir` (or its subfolder), that is not a link and resolves to where it says it is.
fn file_in(dir: &Path, sub: Option<&str>, name: &str) -> Result<PathBuf, String> {
    let base = match sub { Some(s) => subdir(dir, s)?, None => dir.to_path_buf() };
    let p = base.join(plain(name)?);
    let m = std::fs::symlink_metadata(&p).map_err(|_| "The file is no longer there.".to_string())?;
    if is_link(&m) || !m.is_file() { return Err("That is a link or not a file, so it is not used.".into()); }
    let real = p.canonicalize().map_err(|e| e.to_string())?;
    if real.parent() != Some(base.as_path()) { return Err("The file leads outside the watched folder.".into()); }
    Ok(real)
}

/// Whether another program still has the file open (Windows: opening it with no sharing fails while it is in use).
#[cfg(windows)]
fn busy(p: &Path) -> bool {
    use std::os::windows::fs::OpenOptionsExt;
    std::fs::OpenOptions::new().read(true).share_mode(0).open(p).is_err()
}
#[cfg(not(windows))]
fn busy(_p: &Path) -> bool { false }

/// A bare file name: no folder parts, nothing hidden or special.
fn plain(name: &str) -> Result<&str, String> {
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', ':', '\0']) || name == ".." { Err("Not a plain file name.".into()) } else { Ok(name) }
}

/// Opens the folder picker and remembers the folder. Returns its path, or None when cancelled.
#[tauri::command]
pub async fn pick_watch_folder(app: AppHandle) -> Result<Option<String>, String> {
    let Some(picked) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?.canonicalize().map_err(|e| e.to_string())?;
    let mut list = roots(&app);
    if !list.contains(&path) { list.push(path.clone()); }
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    std::fs::write(store(&app)?, json).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[derive(serde::Serialize)]
pub struct Entry { name: String, size: u64, modified: u64, busy: bool }

/// The files directly in a watched folder (or its Processing subfolder), with size, change time and whether another
/// program still has them open, to tell when a copy is done. Links and junctions are left out.
/// Listing, reading and writing are async so a watched folder's files (up to 512 MB) never load on the window's thread.
/// file_away stays on it: its "is the name free, then move" must not run twice at once.
#[tauri::command]
pub async fn list_watch_folder(app: AppHandle, path: String, sub: Option<String>) -> Result<Vec<Entry>, String> {
    crate::files::off_thread(move || {
        let root = folder(&app, &path)?;
        let dir = match sub.as_deref() { Some(s) => subdir(&root, s)?, None => root };
        let mut out = vec![];
        for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
            let Ok(m) = e.metadata() else { continue }; /* DirEntry::metadata does not follow links */
            let name = e.file_name().to_string_lossy().to_string();
            if is_link(&m) || !m.is_file() || plain(&name).is_err() || name.ends_with(".pdfbrick-saving") { continue; }
            let modified = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
            out.push(Entry { busy: busy(&e.path()), name, size: m.len(), modified });
        }
        out.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(out)
    }).await
}

/// Forgets a folder picked for watching, so it can no longer be read or written through these commands.
#[tauri::command]
pub fn forget_watch_folder(app: AppHandle, path: String) -> Result<(), String> {
    let gone = Path::new(&path).canonicalize().unwrap_or_else(|_| PathBuf::from(&path));
    // a folder that cannot be reached right now (a drive unplugged, a network share offline) is kept: only this one goes
    let list: Vec<PathBuf> = roots(&app).into_iter().filter(|r| *r != gone && r.canonicalize().map_or(true, |c| c != gone)).collect();
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    std::fs::write(store(&app)?, json).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_watch_file(app: AppHandle, path: String, name: String, sub: Option<String>) -> Result<Response, String> {
    crate::files::off_thread(move || {
        let file = file_in(&folder(&app, &path)?, sub.as_deref(), &name)?;
        if std::fs::metadata(&file).map_err(|e| e.to_string())?.len() > MAX_BYTES { return Err("The file is larger than 512 MB.".into()); }
        std::fs::read(&file).map(Response::new).map_err(|e| e.to_string())
    }).await
}

/// Writes a result. A name already there gets " (2)", " (3)"… so nothing is overwritten. Returns the name used.
#[tauri::command]
pub async fn write_watch_file(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let h = |k: &str| -> Result<String, String> { urlencoding_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let dir = folder(&app, &h("x-folder")?)?;
    // a Windows device name (CON.pdf, nul.pdf) would swallow the result: it gets "_" instead (CON_.pdf)
    let want = crate::files::safe_name(plain(&h("x-name")?)?);
    let bytes = crate::files::body_bytes(&request)?;
    let (stem, ext) = match plain(&want)?.rsplit_once('.') { Some((s, e)) => (s.to_string(), format!(".{e}")), None => (want.clone(), String::new()) };
    crate::files::off_thread(move || {
        for n in 1..1000 {
            let name = if n == 1 { format!("{stem}{ext}") } else { format!("{stem} ({n}){ext}") };
            match std::fs::OpenOptions::new().write(true).create_new(true).open(dir.join(&name)) {
                Ok(mut f) => {
                    use std::io::Write;
                    f.write_all(&bytes).and_then(|_| f.sync_all()).map_err(|e| { let _ = std::fs::remove_file(dir.join(&name)); format!("Writing failed: {e}") })?;
                    return Ok(name);
                }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(format!("The folder could not be written to: {e}")),
            }
        }
        Err("Too many files with that name.".into())
    }).await
}

/// Moves a file between a watched folder and its subfolders: into Processing when it is taken, then into Done or
/// Problems, so it is never run twice. A name already there gets " (2)" and so on.
#[tauri::command]
pub fn file_away(app: AppHandle, path: String, name: String, into: String, from: Option<String>) -> Result<String, String> {
    let dir = folder(&app, &path)?;
    let src = file_in(&dir, from.as_deref(), &name)?;
    let sub = subdir(&dir, &into)?;
    let (stem, ext) = match name.rsplit_once('.') { Some((s, e)) => (s.to_string(), format!(".{e}")), None => (name.clone(), String::new()) };
    for n in 1..1000 {
        let to_name = if n == 1 { name.clone() } else { format!("{stem} ({n}){ext}") };
        let to = sub.join(&to_name);
        if std::fs::symlink_metadata(&to).is_ok() { continue; }
        return std::fs::rename(&src, &to).map(|_| to_name).map_err(|e| format!("The file could not be moved (is it still open?): {e}"));
    }
    Err("Too many files with that name.".into())
}

fn urlencoding_decode(s: &str) -> Result<String, String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 3 <= b.len() {
            out.push(u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).map_err(|_| "Bad name.")?, 16).map_err(|_| "Bad name.")?);
            i += 3;
        } else { out.push(b[i]); i += 1; }
    }
    String::from_utf8(out).map_err(|_| "Bad name.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_plain_names() {
        for bad in ["", "..", "../x.pdf", "a/b.pdf", "a\\b.pdf", "C:x", ".hidden"] { assert!(plain(bad).is_err(), "{bad}"); }
        assert!(plain("Site survey (2).pdf").is_ok());
        assert_eq!(urlencoding_decode("R%C3%A9sum%C3%A9.pdf").unwrap(), "Résumé.pdf");
        // device names are written under a safe name, never lost
        assert_eq!(crate::files::safe_name(plain("nul.pdf").unwrap()), "nul_.pdf");
        assert!(plain(&crate::files::safe_name("...")).is_err());
    }

    #[test]
    fn links_are_never_followed() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-watch-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        let outside = std::env::temp_dir().join(format!("pdfbrick-outside-{}.txt", std::process::id()));
        std::fs::write(&outside, b"secret").unwrap();
        std::fs::write(dir.join("ok.pdf"), b"%PDF-").unwrap();
        assert!(file_in(&dir, None, "ok.pdf").is_ok());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&outside, dir.join("link.pdf")).unwrap();
            assert!(file_in(&dir, None, "link.pdf").is_err(), "a link to a file elsewhere is refused");
            std::os::unix::fs::symlink(std::env::temp_dir(), dir.join("Done")).unwrap();
            assert!(subdir(&dir, "Done").is_err(), "a Done folder that is a link is refused");
        }
        assert!(subdir(&dir, "Processing").is_ok());
        assert!(subdir(&dir, "Elsewhere").is_err());
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_file(&outside);
    }
}
