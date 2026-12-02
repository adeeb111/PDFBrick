// Folder search: the folders the user added (through a folder picker this code opens, never a
// path sent from the page), listing their files and reading them for the local search index.
// Nothing outside those folders, and nothing but the supported types, can be read.

use std::path::{Path, PathBuf};
use tauri::ipc::Response;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

/// Types the index reads: what PDFBrick opens, plus plain text formats.
pub const INDEXES: &[&str] = &[
    "pdf", "docx", "pptx", "xlsx", "xlsm", "csv", "tsv", "txt", "md", "log", "cfg", "conf", "ini", "json", "xml", "html", "htm",
];
const MAX_FILES: usize = 20_000;
const MAX_DEPTH: usize = 8;
const MAX_BYTES: u64 = 100 * 1024 * 1024;

fn store(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("search-folders.json"))
}

fn roots(app: &AppHandle) -> Vec<PathBuf> {
    store(app)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
        .unwrap_or_default()
        .into_iter()
        .map(PathBuf::from)
        .collect()
}

fn save_roots(app: &AppHandle, list: &[PathBuf]) -> Result<(), String> {
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    std::fs::write(store(app)?, json).map_err(|e| e.to_string())
}

/// True when `path` is inside one of the added folders (after resolving links and "..").
fn allowed(app: &AppHandle, path: &Path) -> Option<PathBuf> {
    let real = path.canonicalize().ok()?;
    roots(app).iter().filter_map(|r| r.canonicalize().ok()).any(|r| real.starts_with(&r)).then_some(real)
}

/// For `read_file`: a search result is opened from inside a folder the person added.
pub fn in_search_folder(app: &AppHandle, path: &Path) -> bool {
    allowed(app, path).is_some()
}

fn ext_ok(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()).map(|e| INDEXES.contains(&e.to_ascii_lowercase().as_str())).unwrap_or(false)
}

#[tauri::command]
pub fn search_folders(app: AppHandle) -> Vec<String> {
    roots(&app).into_iter().map(|p| p.to_string_lossy().to_string()).collect()
}

/// Opens Windows' folder picker; the chosen folder is added. Runs off the main thread.
#[tauri::command]
pub async fn add_search_folder(app: AppHandle) -> Result<Option<String>, String> {
    let Some(picked) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let mut list = roots(&app);
    if !list.contains(&path) {
        list.push(path.clone());
        save_roots(&app, &list)?;
    }
    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn remove_search_folder(app: AppHandle, path: String) -> Result<(), String> {
    let list: Vec<PathBuf> = roots(&app).into_iter().filter(|p| p.to_string_lossy() != path).collect();
    save_roots(&app, &list)
}

#[derive(serde::Serialize)]
pub struct Found {
    path: String,
    size: u64,
    modified: u64,
}

fn walk(dir: &Path, depth: usize, out: &mut Vec<Found>) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        if out.len() >= MAX_FILES {
            return;
        }
        let name = e.file_name();
        if name.to_string_lossy().starts_with('.') {
            continue;
        }
        let Ok(ft) = e.file_type() else { continue };
        let p = e.path();
        if ft.is_dir() {
            walk(&p, depth + 1, out);
        } else if ft.is_file() && ext_ok(&p) {
            if let Ok(m) = e.metadata() {
                if m.len() <= MAX_BYTES {
                    let modified = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
                    out.push(Found { path: p.to_string_lossy().to_string(), size: m.len(), modified });
                }
            }
        }
    }
}

/// Every supported file in one added folder (links are not followed).
#[tauri::command]
pub async fn list_search_files(app: AppHandle, folder: String) -> Result<Vec<Found>, String> {
    crate::files::off_thread(move || {
        let root = allowed(&app, Path::new(&folder)).ok_or("That folder is not in your search folders.")?;
        let mut out = Vec::new();
        walk(&root, 0, &mut out);
        Ok(out)
    }).await
}

/// Reads one file inside an added folder, for the index.
#[tauri::command]
pub async fn read_search_file(app: AppHandle, path: String) -> Result<Response, String> {
    crate::files::off_thread(move || {
        let real = allowed(&app, Path::new(&path)).ok_or("That file is not in your search folders.")?;
        if !ext_ok(&real) {
            return Err("Search does not read this type of file.".into());
        }
        let meta = std::fs::metadata(&real).map_err(|e| e.to_string())?;
        if meta.len() > MAX_BYTES {
            return Err("The file is larger than 100 MB.".into());
        }
        std::fs::read(&real).map(Response::new).map_err(|e| e.to_string())
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn walks_supported_files_and_skips_hidden_ones() {
        let root = std::env::temp_dir().join(format!("pdfbrick-index-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("sub/deeper")).unwrap();
        std::fs::create_dir_all(root.join(".hidden")).unwrap();
        for f in ["a.pdf", "notes.txt", "sub/b.DOCX", "sub/deeper/c.cfg", "photo.jpg", "app.exe", ".hidden/d.pdf"] {
            std::fs::write(root.join(f), b"x").unwrap();
        }
        let mut out = Vec::new();
        walk(&root, 0, &mut out);
        let mut names: Vec<String> = out.iter().map(|f| Path::new(&f.path).file_name().unwrap().to_string_lossy().to_string()).collect();
        names.sort();
        assert_eq!(names, vec!["a.pdf", "b.DOCX", "c.cfg", "notes.txt"]);
        let _ = std::fs::remove_dir_all(&root);
    }
}
