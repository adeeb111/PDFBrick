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
    "png", "jpg", "jpeg", "webp", "epub",
    /* web pages and code (Your files' Web pages and Code), read as text */
    "xhtml", "css", "scss", "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "ipynb", "java", "kt", "c", "h", "cpp", "hpp", "cs",
    "go", "rs", "rb", "php", "swift", "sh", "ps1", "bat", "sql", "yaml", "yml", "toml", "r", "lua", "dart", "vue",
];
const MAX_FILES: usize = 20_000;
/// (links are not followed, so folders cannot go round in a circle)
const MAX_DEPTH: usize = 32;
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

/// The list is read, changed and written by one at a time, and written whole or not at all (a kill mid-write keeps the old list).
static LIST: std::sync::Mutex<()> = std::sync::Mutex::new(());
fn change<T>(app: &AppHandle, with: impl FnOnce(&mut Vec<PathBuf>) -> T) -> Result<T, String> {
    let _one = LIST.lock().unwrap_or_else(|e| e.into_inner());
    let (file, mut list) = (store(app)?, roots(app));
    let out = with(&mut list);
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&file, json.as_bytes())?;
    Ok(out)
}

/// True when `path` is inside one of the added folders (after resolving links and "..").
fn allowed(app: &AppHandle, path: &Path) -> Option<PathBuf> {
    let real = path.canonicalize().ok()?;
    roots(app).iter().filter_map(|r| r.canonicalize().ok()).any(|r| real.starts_with(&r)).then_some(real)
}

/// The folder in the list that is this one, however it is written (C:\Docs, c:\docs\, a short name).
fn listed<'a>(list: &'a [PathBuf], p: &Path) -> Option<&'a PathBuf> {
    let real = p.canonicalize().ok();
    list.iter().find(|q| q.as_path() == p || (real.is_some() && q.canonicalize().ok() == real))
}

/// Adds the folder unless it is listed already; the path as listed.
fn add(list: &mut Vec<PathBuf>, path: PathBuf) -> String {
    if let Some(there) = listed(list, &path) { return there.to_string_lossy().to_string(); }
    let shown = path.to_string_lossy().to_string();
    list.push(path);
    shown
}
/// Takes the folder out, however it is written.
fn take_out(list: &mut Vec<PathBuf>, path: &Path) {
    let Some(gone) = listed(list, path).cloned() else { return };
    list.retain(|p| *p != gone);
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
    change(&app, |list| add(list, path)).map(Some)
}

/// The usual folders (Documents, Downloads, Desktop) where they are on this PC, for Your files' first-run offer:
/// each with its key, its path, and whether it is already added. Folders that do not exist are left out.
#[derive(serde::Serialize)]
pub struct Known { key: String, path: String, added: bool }
fn known_path(app: &AppHandle, key: &str) -> Option<PathBuf> {
    let p = match key {
        "documents" => app.path().document_dir().ok()?,
        "downloads" => app.path().download_dir().ok()?,
        "desktop" => app.path().desktop_dir().ok()?,
        /* another drive of this PC ("drive:D"): its whole tree, program and system folders skipped as everywhere */
        k if k.starts_with("drive:") && other_drives().iter().any(|d| d == &k[6..]) => PathBuf::from(format!("{}:\\", &k[6..])),
        _ => return None,
    };
    p.is_dir().then_some(p)
}
/// Off the window with a limit: a mapped drive that is not connected held every letter's look for 20-60 s.
#[tauri::command]
pub async fn known_folders(app: AppHandle) -> Vec<Known> {
    crate::limits::within(crate::limits::LIST, Vec::new(), move || known_now(&app)).await
}
fn known_now(app: &AppHandle) -> Vec<Known> {
    let app = app.clone();
    let list = roots(&app);
    let keys = ["documents", "downloads", "desktop"].into_iter().map(String::from).chain(other_drives().into_iter().map(|d| format!("drive:{d}")));
    keys.filter_map(|k| known_path(&app, &k).map(|p| Known { added: listed(&list, &p).is_some(), path: p.to_string_lossy().to_string(), key: k })).collect()
}
/// The PC's other drives (D, E…): not the one Windows is on, whose own folders (Program Files, Windows) are not the
/// person's files; theirs on it are Documents, Downloads and Desktop. None elsewhere than Windows.
fn other_drives() -> Vec<String> {
    #[cfg(windows)]
    {
        let sys = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into()).trim_end_matches(':').to_uppercase();
        /* each letter looked at on its own thread for at most 15 s: a disconnected network drive answers in 20-60 s */
        let looks: Vec<(String, std::sync::mpsc::Receiver<bool>)> = ('A'..='Z').map(|c| c.to_string()).filter(|c| *c != sys && *c != "A" && *c != "B").map(|c| {
            let (tx, rx) = std::sync::mpsc::channel();
            let root = format!("{c}:\\");
            std::thread::spawn(move || { let _ = tx.send(Path::new(&root).is_dir()); });
            (c, rx)
        }).collect();
        let until = std::time::Instant::now() + std::time::Duration::from_secs(15);
        looks.into_iter().filter(|(_, rx)| rx.recv_timeout(until.saturating_duration_since(std::time::Instant::now())).unwrap_or(false)).map(|(c, _)| c).collect()
    }
    #[cfg(not(windows))]
    { Vec::new() }
}

/// Folders never read: programs and the system's own, caches and copies of code, wherever they are.
const SKIP_DIRS: &[&str] = &["program files", "program files (x86)", "programdata", "windows", "appdata", "$recycle.bin", "system volume information", "recovery", "perflogs", "$windows.~bt", "$windows.~ws", "msocache", "node_modules", "__pycache__", "intel", "amd", "nvidia"];
fn skipped_dir(name: &str) -> bool { SKIP_DIRS.contains(&name.to_lowercase().as_str()) }

/// Adds one of the usual folders by its key (the page never names a path), after the person ticked it.
#[tauri::command]
pub async fn add_known_folder(app: AppHandle, key: String) -> Result<Option<String>, String> {
    crate::limits::within(crate::limits::LIST, Err("The folder is not answering.".into()), move || {
        let Some(path) = known_path(&app, &key) else { return Ok(None) };
        change(&app, |list| add(list, path)).map(Some)
    }).await
}

/// Your files' Delete: a file inside a folder the person added, moved to the Recycle Bin (never deleted for good, so it
/// can be put back from there). The page asks first.
#[tauri::command]
pub async fn trash_search_file(app: AppHandle, path: String) -> Result<(), String> {
    crate::files::off_thread(move || {
        let real = allowed(&app, Path::new(&path)).ok_or("That file is not in your sorted folders.")?;
        /* (links are not listed; one put there since would take the file it leads to) */
        if std::fs::symlink_metadata(&path).is_ok_and(|m| m.file_type().is_symlink()) { return Err("That is a link to a file, so nothing was deleted.".into()); }
        if !real.is_file() || !ext_ok(&real) {
            return Err("Only the files Your files lists can be deleted here.".into());
        }
        if !has_bin(&real) {
            return Err("This drive has no Recycle Bin, so the file was not deleted. Delete it in File Explorer if you are sure.".into());
        }
        trash::delete(&real).map_err(|e| format!("The file could not be moved to the Recycle Bin (is it open?): {e}"))
    }).await
}

/// Whether a file deleted here goes to a Recycle Bin. Windows has one on the PC's own drives only: on a USB stick, a memory
/// card or a network folder, "move to the Recycle Bin" deletes for good.
#[cfg(windows)]
fn has_bin(real: &Path) -> bool {
    use std::path::{Component, Prefix};
    use windows::Win32::Storage::FileSystem::GetDriveTypeW;
    let letter = match real.components().next() {
        Some(Component::Prefix(p)) => match p.kind() { Prefix::Disk(d) | Prefix::VerbatimDisk(d) => d, _ => return false },
        _ => return false,
    };
    let root: Vec<u16> = format!("{}:\\", letter as char).encode_utf16().chain([0]).collect();
    const FIXED: u32 = 3;
    unsafe { GetDriveTypeW(windows::core::PCWSTR(root.as_ptr())) == FIXED }
}
#[cfg(not(windows))]
fn has_bin(_real: &Path) -> bool { true }

#[tauri::command]
pub async fn remove_search_folder(app: AppHandle, path: String) -> Result<(), String> {
    crate::limits::within(crate::limits::LIST, Err("The folder list could not be changed: a folder is not answering.".into()), move || change(&app, |list| take_out(list, Path::new(&path)))).await
}

#[derive(serde::Serialize)]
pub struct Found {
    path: String,
    size: u64,
    modified: u64,
}

/// How long one folder's listing may take: a whole drive over a slow network is listed as far as it got.
const WALK_SECS: u64 = 300;
fn walk(dir: &Path, depth: usize, out: &mut Vec<Found>, until: std::time::Instant) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES || std::time::Instant::now() > until {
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
            if skipped_dir(&name.to_string_lossy()) { continue; }
            // a file in Workflow Studio's Processing\run-… is on its way to Done or Review: found there, not twice
            if name.to_string_lossy().starts_with("run-") && dir.file_name().is_some_and(|d| d == "Processing") { continue; }
            walk(&p, depth + 1, out, until);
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
        /* (a folder that cannot be read is not an empty one: the index keeps what it knows of it) */
        std::fs::read_dir(&root).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        walk(&root, 0, &mut out, std::time::Instant::now() + std::time::Duration::from_secs(WALK_SECS));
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
        crate::files::read_at_most(&real, MAX_BYTES).map_err(|e| e.to_string())?.map(Response::new).ok_or_else(|| "The file is larger than 100 MB.".into())
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn only_the_pcs_own_drives_have_a_bin() {
        assert!(has_bin(&std::env::temp_dir().canonicalize().unwrap()));
        assert!(!has_bin(Path::new(r"\\?\UNC\server\share\a.txt")));
        assert!(!has_bin(Path::new(r"\\server\share\a.txt")));
    }

    #[test]
    fn program_and_system_folders_are_never_read() {
        let root = std::env::temp_dir().join(format!("pb-skip-{}", std::process::id()));
        for d in ["Program Files", "Windows", "AppData", "node_modules", "Invoices"] { std::fs::create_dir_all(root.join(d)).unwrap(); std::fs::write(root.join(d).join("a.pdf"), b"%PDF-1.7").unwrap(); }
        let mut out = Vec::new();
        walk(&root, 0, &mut out, std::time::Instant::now() + std::time::Duration::from_secs(WALK_SECS));
        let _ = std::fs::remove_dir_all(&root);
        assert_eq!(out.len(), 1, "{:?}", out.iter().map(|f| &f.path).collect::<Vec<_>>());
        assert!(out[0].path.contains("Invoices"));
    }

    #[test]
    fn walks_supported_files_and_skips_hidden_ones() {
        let root = std::env::temp_dir().join(format!("pdfbrick-index-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("sub/deeper")).unwrap();
        std::fs::create_dir_all(root.join(".hidden")).unwrap();
        std::fs::create_dir_all(root.join("Processing/run-1-a")).unwrap();
        std::fs::write(root.join("Processing/run-1-a/now.pdf"), b"x").unwrap();
        for f in ["a.pdf", "notes.txt", "sub/b.DOCX", "sub/deeper/c.cfg", "photo.jpg", "app.exe", ".hidden/d.pdf"] {
            std::fs::write(root.join(f), b"x").unwrap();
        }
        let mut out = Vec::new();
        walk(&root, 0, &mut out, std::time::Instant::now() + std::time::Duration::from_secs(WALK_SECS));
        let mut names: Vec<String> = out.iter().map(|f| Path::new(&f.path).file_name().unwrap().to_string_lossy().to_string()).collect();
        names.sort();
        /* pictures are listed (Your files sorts them by name); programs and hidden folders never are */
        assert_eq!(names, vec!["a.pdf", "b.DOCX", "c.cfg", "notes.txt", "photo.jpg"]);
        assert!(ext_ok(Path::new("x/app.py")) && ext_ok(Path::new("site/index.html")) && !ext_ok(Path::new("setup.exe")) && !ext_ok(Path::new("x.dll")));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_folder_comes_out_however_it_is_written() {
        let root = std::env::temp_dir().join(format!("pdfbrick-index-remove-{}", std::process::id()));
        std::fs::create_dir_all(root.join("Docs")).unwrap();
        let other = root.join("Keep");
        std::fs::create_dir_all(&other).unwrap();
        let mut list = vec![root.join("Docs"), other.clone()];
        /* another spelling of the same folder: a trailing separator, a step out and back in */
        let spelled = PathBuf::from(format!("{}{}", root.join("Keep").join("..").join("Docs").display(), std::path::MAIN_SEPARATOR));
        take_out(&mut list, &spelled);
        assert_eq!(list, vec![other.clone()]);
        assert_eq!(add(&mut list, root.join("Docs").join("..").join("Keep")), other.to_string_lossy());
        assert_eq!(list.len(), 1);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn folder_lists_are_written_whole() {
        /* (the two lists are swapped in whole by write_atomic, never written over in place) */
        let plain = concat!("std::fs::", "write(store");
        assert!(!include_str!("index.rs").contains(plain));
        assert!(!include_str!("site.rs").contains(plain));
        assert!(include_str!("site.rs").contains("write_atomic"));
    }

}
