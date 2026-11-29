// Watched folders for Workflow Studio: an "in" folder whose new files are run through a workflow, and an "out"
// folder the results are written to. Both are picked in a folder dialog this code opens and are remembered, so the
// page never names a folder itself. Only plain file names (no folders, no "..") are read or written inside them.

use std::path::{Path, PathBuf};
use tauri::ipc::{InvokeBody, Request, Response};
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
pub struct Entry { name: String, size: u64, modified: u64 }

/// The files directly in a watched folder (not its subfolders), with size and change time to tell when a copy is done.
#[tauri::command]
pub fn list_watch_folder(app: AppHandle, path: String) -> Result<Vec<Entry>, String> {
    let dir = folder(&app, &path)?;
    let mut out = vec![];
    for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
        let Ok(m) = e.metadata() else { continue };
        let name = e.file_name().to_string_lossy().to_string();
        if !m.is_file() || plain(&name).is_err() || name.ends_with(".pdfbrick-saving") { continue; }
        let modified = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
        out.push(Entry { name, size: m.len(), modified });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

#[tauri::command]
pub fn read_watch_file(app: AppHandle, path: String, name: String) -> Result<Response, String> {
    let file = folder(&app, &path)?.join(plain(&name)?);
    if std::fs::metadata(&file).map_err(|e| e.to_string())?.len() > MAX_BYTES { return Err("The file is larger than 512 MB.".into()); }
    std::fs::read(&file).map(Response::new).map_err(|e| e.to_string())
}

/// Writes a result. A name already there gets " (2)", " (3)"… so nothing is overwritten. Returns the name used.
#[tauri::command]
pub fn write_watch_file(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let h = |k: &str| -> Result<String, String> { urlencoding_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let dir = folder(&app, &h("x-folder")?)?;
    let want = h("x-name")?;
    let InvokeBody::Raw(bytes) = request.body() else { return Err("No file was sent.".into()) };
    let (stem, ext) = match plain(&want)?.rsplit_once('.') { Some((s, e)) => (s.to_string(), format!(".{e}")), None => (want.clone(), String::new()) };
    for n in 1..1000 {
        let name = if n == 1 { format!("{stem}{ext}") } else { format!("{stem} ({n}){ext}") };
        match std::fs::OpenOptions::new().write(true).create_new(true).open(dir.join(&name)) {
            Ok(mut f) => {
                use std::io::Write;
                f.write_all(bytes).and_then(|_| f.sync_all()).map_err(|e| { let _ = std::fs::remove_file(dir.join(&name)); format!("Writing failed: {e}") })?;
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("The folder could not be written to: {e}")),
        }
    }
    Err("Too many files with that name.".into())
}

/// Moves a handled file into a subfolder of its watched folder ("Done" or "Problems"), so it is not run twice.
#[tauri::command]
pub fn file_away(app: AppHandle, path: String, name: String, into: String) -> Result<(), String> {
    let dir = folder(&app, &path)?;
    if !matches!(into.as_str(), "Done" | "Problems") { return Err("Unknown subfolder.".into()); }
    let sub = dir.join(&into);
    std::fs::create_dir_all(&sub).map_err(|e| e.to_string())?;
    let from = dir.join(plain(&name)?);
    let (stem, ext) = match name.rsplit_once('.') { Some((s, e)) => (s.to_string(), format!(".{e}")), None => (name.clone(), String::new()) };
    for n in 1..1000 {
        let to = sub.join(if n == 1 { name.clone() } else { format!("{stem} ({n}){ext}") });
        if to.exists() { continue; }
        return std::fs::rename(&from, &to).map_err(|e| format!("The file could not be moved (is it still open?): {e}"));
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
    }
}
