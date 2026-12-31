// Folder search: the folders the user added (through a folder picker this code opens, never a
// path sent from the page), listing their files and reading them for the local search index.
// Nothing outside those folders, and nothing but the supported types, can be read.

use std::path::{Path, PathBuf};
use tauri::ipc::Response;
use tauri::{AppHandle, Manager};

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
    let file = store(app)?;
    let mut list = crate::files::saved_folders(&file)?;
    let out = with(&mut list);
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&file, json.as_bytes())?;
    Ok(out)
}

/// True when `path` is inside one of the added folders (after resolving links and "..").
fn allowed(app: &AppHandle, path: &Path) -> Option<PathBuf> {
    /* a path to another PC is not even looked up unless it is in a folder added here (agents.rs network) */
    let s = path.to_string_lossy();
    if crate::paths::network(&s) && !roots(app).iter().any(|r| *r == path || crate::paths::spelled_in(&s, &r.to_string_lossy())) { return None; }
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
    let Some(one) = crate::files::one_window(&app) else { return Ok(None) };
    let picked = crate::files::file_dialog(&app).blocking_pick_folder();
    drop(one);
    let Some(picked) = picked else { return Ok(None) };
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
            /* (a network or cloud drive is not offered: reading it all would download it all) */
            std::thread::spawn(move || { let _ = tx.send(!remote_drive(Path::new(&root)) && Path::new(&root).is_dir()); });
            (c, rx)
        }).collect();
        let until = std::time::Instant::now() + std::time::Duration::from_secs(15);
        looks.into_iter().filter(|(_, rx)| rx.recv_timeout(until.saturating_duration_since(std::time::Instant::now())).unwrap_or(false)).map(|(c, _)| c).collect()
    }
    #[cfg(not(windows))]
    { Vec::new() }
}

/// Folders never read: programs and the system's own, caches and copies of code, wherever they are.
const SKIP_DIRS: &[&str] = &["program files", "program files (x86)", "programdata", "windows", "appdata", "$recycle.bin", "system volume information", "recovery", "perflogs", "$windows.~bt", "$windows.~ws", "msocache", "node_modules", "__pycache__", "intel", "amd", "nvidia", "site-packages", "dist-packages", "bower_components"];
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
        trash::delete(&real).map_err(|e| format!("The file could not be moved to the {}: {e}", if cfg!(target_os = "linux") { "Trash" } else { "Recycle Bin (is it open?)" }))
    }).await
}

/// Your files' Rename: a file inside a folder the person added gets a new name in the same folder. The kind of file stays
/// (its ending is kept), a file already called that is never replaced, and the name must be one Windows allows. Returns
/// the new path, written the way the index wrote the old one.
#[tauri::command]
pub async fn rename_search_file(app: AppHandle, path: String, name: String) -> Result<String, String> {
    crate::files::off_thread(move || {
        let real = allowed(&app, Path::new(&path)).ok_or("That file is not in your sorted folders.")?;
        if std::fs::symlink_metadata(&path).is_ok_and(|m| m.file_type().is_symlink()) { return Err("That is a link to a file, so it was not renamed.".into()); }
        if !real.is_file() || !ext_ok(&real) { return Err("Only the files Your files lists can be renamed here.".into()); }
        let name = name.trim().to_string();
        name_ok(&name)?;
        let old_ext = real.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        let new_ext = Path::new(&name).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if old_ext != new_ext { return Err(format!("The name must still end in .{old_ext}.")); }
        let to_real = real.with_file_name(&name);
        let to_shown = Path::new(&path).with_file_name(&name);
        /* (only the letter case changes: the same file, which Windows renames in place) */
        let same_file = to_real.to_string_lossy().to_lowercase() == real.to_string_lossy().to_lowercase();
        if !same_file && std::fs::symlink_metadata(&to_real).is_ok() { return Err(format!("There is a file called {name} there already.")); }
        move_no_replace(&real, &to_real).map_err(|e| format!("The file could not be renamed (is it open in another program?): {e}"))?;
        crate::kept::renamed(&real, &to_real);
        crate::files::opened_renamed(&app, &real, &to_real);
        Ok(to_shown.to_string_lossy().to_string())
    }).await
}

/// A file name this system accepts, with no folder in it.
fn name_ok(name: &str) -> Result<(), String> {
    if name.is_empty() || name.chars().count() > 200 { return Err("Give a name of 1 to 200 letters.".into()); }
    if !cfg!(windows) {
        if name.chars().any(|c| c == '/' || c == '\\' || (c as u32) < 32) { return Err("A name can't have / or \\ in it.".into()); }
        if name.starts_with('.') { return Err("A name can't start with a dot.".into()); }
        return if name.len() > 255 { Err("That name is too long.".into()) } else { Ok(()) };
    }
    if name.chars().any(|c| matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || (c as u32) < 32) {
        return Err("A name can't have any of these: < > : \" / \\ | ? *".into());
    }
    if name.ends_with('.') || name.ends_with(' ') || name.starts_with('.') { return Err("A name can't start with a dot, or end with a dot or a space.".into()); }
    let stem = name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((stem.starts_with("COM") || stem.starts_with("LPT")) && stem.len() == 4 && stem.as_bytes()[3].is_ascii_digit());
    if reserved { return Err(format!("Windows keeps the name {stem} for itself.")); }
    Ok(())
}

/// Renames without ever replacing a file that is there (Windows' own rename would replace it).
#[cfg(windows)]
fn move_no_replace(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::Storage::FileSystem::{MoveFileExW, MOVE_FILE_FLAGS};
    let w = |p: &Path| -> Vec<u16> { p.as_os_str().encode_wide().chain([0]).collect() };
    let (a, b) = (w(from), w(to));
    unsafe { MoveFileExW(windows::core::PCWSTR(a.as_ptr()), windows::core::PCWSTR(b.as_ptr()), MOVE_FILE_FLAGS(0)) }.map_err(|e| std::io::Error::other(e.message()))
}
#[cfg(not(windows))]
fn move_no_replace(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::os::unix::fs::MetadataExt;
    /* (only the case of its letters changes on a disk that does not tell them apart: the name "taken" is the file itself.
       Where the disk does tell them apart, Case.pdf and case.pdf are two files) */
    let same = |a: std::fs::Metadata, b: std::fs::Metadata| (a.dev(), a.ino()) == (b.dev(), b.ino());
    let itself = from.to_string_lossy().to_lowercase() == to.to_string_lossy().to_lowercase() && std::fs::symlink_metadata(from).ok().zip(std::fs::symlink_metadata(to).ok()).is_some_and(|(a, b)| same(a, b));
    if itself { return std::fs::rename(from, to); }
    /* (in one step that fails when the name was taken meanwhile; also on a drive without hard links, a USB stick say) */
    crate::bricks::rename_new(from, to).map_err(std::io::Error::other)
}

#[cfg(test)]
mod rename_tests {
    use super::{move_no_replace, name_ok};
    #[test]
    fn names() {
        assert!(name_ok("2026-12-15_Rogers_Invoice_89.99.pdf").is_ok());
        for bad in ["", "a/b.pdf", "a\\b.pdf", ".hidden.pdf"] { assert!(name_ok(bad).is_err(), "{bad} should be refused"); }
        /* (what only Windows keeps for itself) */
        for other in ["a:b.pdf", "a?.pdf", "CON.pdf", "com1.pdf", "x.pdf.", "x .pdf "] { assert_eq!(name_ok(other).is_err(), cfg!(windows), "{other}"); }
        assert!(name_ok("Console.pdf").is_ok());
    }
    #[test]
    fn never_replaces() {
        let d = std::env::temp_dir().join(format!("pb-rename-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let (a, b) = (d.join("a.pdf"), d.join("b.pdf"));
        std::fs::write(&a, b"A").unwrap();
        std::fs::write(&b, b"B").unwrap();
        assert!(move_no_replace(&a, &b).is_err());
        assert_eq!(std::fs::read(&b).unwrap(), b"B");
        /* two files whose names differ in the case of their letters only, where the disk tells them apart */
        let (up, low) = (d.join("Case.pdf"), d.join("case.pdf"));
        std::fs::write(&up, b"UP").unwrap();
        if !low.exists() {
            std::fs::write(&low, b"LOW").unwrap();
            assert!(move_no_replace(&up, &low).is_err());
            assert_eq!((std::fs::read(&up).unwrap(), std::fs::read(&low).unwrap()), (b"UP".to_vec(), b"LOW".to_vec()));
            std::fs::remove_file(&low).unwrap();
        }
        move_no_replace(&up, &low).unwrap();
        assert!(std::fs::read_dir(&d).unwrap().flatten().any(|e| e.file_name() == "case.pdf"));
        let c = d.join("c.pdf");
        move_no_replace(&a, &c).unwrap();
        assert!(!a.exists() && std::fs::read(&c).unwrap() == b"A");
        std::fs::remove_dir_all(&d).ok();
    }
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
    /// Only in the cloud (OneDrive, Dropbox, Google Drive online-only): listed by its name, never read for words, so
    /// the index never downloads it.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    cloud: bool,
}

/// Windows' marks of a file or folder kept only in the cloud: reading its contents (or, for a folder, opening it) makes
/// the sync app download it. Read from the folder listing, which downloads nothing.
#[cfg(windows)]
const CLOUD_MARKS: u32 = 0x1000 /* offline */ | 0x40000 /* recall on open */ | 0x400000 /* recall on data access */;
#[cfg(windows)]
fn in_cloud(m: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    m.file_attributes() & CLOUD_MARKS != 0
}
#[cfg(not(windows))]
fn in_cloud(_m: &std::fs::Metadata) -> bool { false }

#[cfg(windows)]
fn wide(p: &Path) -> Vec<u16> { use std::os::windows::ffi::OsStrExt; p.as_os_str().encode_wide().chain(Some(0)).collect() }
/// The cloud marks of a path, looked at without opening it (opening a file kept only in the cloud can download it).
#[cfg(windows)]
fn path_in_cloud(p: &Path) -> bool {
    let w = wide(p);
    let a = unsafe { windows::Win32::Storage::FileSystem::GetFileAttributesW(windows::core::PCWSTR(w.as_ptr())) };
    a != u32::MAX && a & CLOUD_MARKS != 0
}
#[cfg(not(windows))]
fn path_in_cloud(_p: &Path) -> bool { false }

/// A drive whose every file is fetched over the network when read: a network drive (a NAS, a mapped share), or a cloud
/// drive with no marks on its files (Google Drive's G:, which looks like a disk). Its files are listed by name only.
#[cfg(windows)]
fn remote_drive(p: &Path) -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{GetDriveTypeW, GetVolumeInformationW, GetVolumePathNameW};
    let w = wide(p);
    let mut root = [0u16; 300];
    if unsafe { GetVolumePathNameW(PCWSTR(w.as_ptr()), &mut root) }.is_err() {
        /* (not a path Windows can place on a drive: a share written \\server\share is the network) */
        return p.to_string_lossy().starts_with(r"\\") && !p.to_string_lossy().starts_with(r"\\?\") || p.to_string_lossy().starts_with(r"\\?\UNC\");
    }
    const DRIVE_REMOTE: u32 = 4;
    /* (the type first: it never waits for the network; the name is read only from a drive of this PC) */
    if unsafe { GetDriveTypeW(PCWSTR(root.as_ptr())) } == DRIVE_REMOTE { return true; }
    let mut label = [0u16; 261];
    let mut fs = [0u16; 261];
    if unsafe { GetVolumeInformationW(PCWSTR(root.as_ptr()), Some(&mut label), None, None, None, Some(&mut fs)) }.is_err() { return false; }
    let text = |b: &[u16]| String::from_utf16_lossy(&b[..b.iter().position(|&c| c == 0).unwrap_or(b.len())]).to_lowercase();
    cloud_name(&text(&label), &text(&fs))
}
#[cfg(not(windows))]
fn remote_drive(_p: &Path) -> bool { false }
/// A drive's name or file system that says the cloud (Google Drive names its drive "Google Drive", its file system
/// "GoogleDriveFS" in newer versions).
fn cloud_name(label: &str, fs: &str) -> bool {
    ["google drive", "googledrive", "onedrive", "dropbox", "icloud", "box drive", "pcloud", "megadrive"].iter().any(|n| label.contains(n) || fs.contains(n))
}

/// How long one folder's listing may take: a whole drive over a slow network is listed as far as it got.
const WALK_SECS: u64 = 300;

/// What the index keeps first when a folder has more files than it keeps (MAX_FILES): the person's documents, then
/// notes and data, then pictures, then code, settings and logs; the newest first within each. Without this the first
/// 20,000 found were kept, and on a real 800 GB PC one test folder filled the whole of D: (PC test 2026-12-14).
fn rank(p: &Path) -> u8 {
    match p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
        Some("pdf" | "docx" | "pptx" | "xlsx" | "xlsm" | "epub") => 0,
        Some("txt" | "md" | "csv" | "tsv") => 1,
        Some("png" | "jpg" | "jpeg" | "webp") => 2,
        _ => 3,
    }
}
/// A file found, with what decides whether it is kept. Ordered worst first at the top of the heap, so the worst is
/// the one let go when there are too many: the highest rank, then the oldest, then (for a fixed order) the path.
struct Kept(u8, Found);
impl Kept {
    fn key(&self) -> (u8, std::cmp::Reverse<u64>, &str) { (self.0, std::cmp::Reverse(self.1.modified), self.1.path.as_str()) }
}
impl PartialEq for Kept { fn eq(&self, o: &Self) -> bool { self.key() == o.key() } }
impl Eq for Kept {}
impl PartialOrd for Kept { fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> { Some(self.cmp(o)) } }
impl Ord for Kept { fn cmp(&self, o: &Self) -> std::cmp::Ordering { self.key().cmp(&o.key()) } }

/// The files of a folder the index keeps: at most MAX_FILES, the best of all it finds (rank), never more in memory.
/// Beside them the places that could not be looked into: what the index knows of those is kept.
struct Keep(std::collections::BinaryHeap<Kept>, Vec<String>);
impl Keep {
    fn new() -> Self { Keep(std::collections::BinaryHeap::new(), vec![]) }
    fn push(&mut self, f: Found) {
        let k = Kept(rank(Path::new(&f.path)), f);
        if self.0.len() < MAX_FILES { self.0.push(k); return; }
        /* (full: the new one comes in only if it is better than the worst kept) */
        if self.0.peek().is_some_and(|w| k < *w) { self.0.pop(); self.0.push(k); }
    }
    /// A place not looked into. One that is gone by now is not missed: nothing is there.
    fn missed(&mut self, p: &Path, why: Option<&std::io::Error>) {
        if !why.is_some_and(|e| e.kind() == std::io::ErrorKind::NotFound) { self.1.push(p.to_string_lossy().to_string()); }
    }
    #[cfg(test)]
    fn into_vec(self) -> Vec<Found> { self.0.into_vec().into_iter().map(|k| k.1).collect() }
}

/// Hidden in Windows (desktop.ini, a program's own files), as a leading dot hides a file elsewhere. A file kept in the
/// cloud is not: it has other marks.
#[cfg(windows)]
pub(crate) fn hidden(m: &std::fs::Metadata) -> bool { use std::os::windows::fs::MetadataExt; m.file_attributes() & 0x2 != 0 }
#[cfg(not(windows))]
pub(crate) fn hidden(_m: &std::fs::Metadata) -> bool { false }

fn walk(dir: &Path, depth: usize, out: &mut Keep, until: std::time::Instant) {
    if depth > MAX_DEPTH || std::time::Instant::now() > until {
        out.missed(dir, None);
        return;
    }
    let entries = match std::fs::read_dir(dir) { Ok(x) => x, Err(e) => { out.missed(dir, Some(&e)); return } };
    for e in entries {
        /* (also inside one folder of very many files: listed as far as it got) */
        if std::time::Instant::now() > until { out.missed(dir, None); return; }
        /* (a listing that broke off part way: the rest of this folder was not seen) */
        let e = match e { Ok(x) => x, Err(why) => { out.missed(dir, Some(&why)); continue } };
        let name = e.file_name();
        if name.to_string_lossy().starts_with('.') {
            continue;
        }
        let p = e.path();
        let ft = match e.file_type() { Ok(x) => x, Err(why) => { out.missed(&p, Some(&why)); continue } };
        if ft.is_dir() {
            if skipped_dir(&name.to_string_lossy()) { continue; }
            /* a folder kept only in the cloud is not opened: its listing would be fetched from the cloud */
            if e.metadata().is_ok_and(|m| in_cloud(&m) || hidden(&m)) { continue; }
            // a file in Workflow Studio's Processing\run-… is on its way to Done or Review: found there, not twice
            if name.to_string_lossy().starts_with("run-") && dir.file_name().is_some_and(|d| d == "Processing") { continue; }
            walk(&p, depth + 1, out, until);
        } else if ft.is_file() && ext_ok(&p) {
            match e.metadata() {
                /* (one too large to read is listed all the same: the page keeps it by its name) */
                Ok(m) => if !hidden(&m) { out.push(found(&p, &m)); },
                Err(why) => out.missed(&p, Some(&why)),
            }
        }
    }
}
fn found(p: &Path, m: &std::fs::Metadata) -> Found {
    let modified = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
    Found { path: p.to_string_lossy().to_string(), size: m.len(), modified, cloud: in_cloud(m) }
}
/// One file as `list_search_files` lists it, with its folder: read again at once after words were taken out of it. None
/// when it is not in an added folder (or not one the index lists).
#[derive(serde::Serialize)]
pub struct Placed { folder: String, file: Found }
#[tauri::command]
pub async fn look_search_file(app: AppHandle, path: String) -> Result<Option<Placed>, String> {
    crate::files::off_thread(move || Ok(allowed(&app, Path::new(&path)).and_then(|real| placed(&roots(&app), &real)))).await
}
fn placed(roots: &[PathBuf], real: &Path) -> Option<Placed> {
    let m = std::fs::symlink_metadata(real).ok().filter(|m| m.is_file() && !hidden(m) && ext_ok(real))?;
    let folder = roots.iter().find(|r| r.canonicalize().is_ok_and(|r| real.starts_with(r)))?;
    let mut file = found(real, &m);
    if remote_drive(real) { file.cloud = true; }
    Some(Placed { folder: folder.to_string_lossy().to_string(), file })
}
/// The files of one folder the index keeps (walk, then the best MAX_FILES).
fn look(root: &Path, until: std::time::Instant) -> Listing {
    let mut keep = Keep::new();
    walk(root, 0, &mut keep, until);
    /* (time ran out in a folder of very many: the whole of it counts as not looked into) */
    let missed = if keep.1.len() > 1000 { vec![root.to_string_lossy().to_string()] } else { keep.1 };
    Listing { files: keep.0.into_vec().into_iter().map(|k| k.1).collect(), missed }
}
#[cfg(test)]
fn list(root: &Path, until: std::time::Instant) -> Vec<Found> { look(root, until).files }
/// What `list_search_files` gives: the files, and the folders (or files) under it that could not be looked into now.
#[derive(serde::Serialize)]
pub struct Listing { files: Vec<Found>, missed: Vec<String> }

/// Every supported file in one added folder (links are not followed).
#[tauri::command]
pub async fn list_search_files(app: AppHandle, folder: String) -> Result<Listing, String> {
    crate::files::off_thread(move || {
        let root = allowed(&app, Path::new(&folder)).ok_or("That folder is not in your search folders.")?;
        /* (a folder that cannot be read is not an empty one: the index keeps what it knows of it) */
        std::fs::read_dir(&root).map_err(|e| e.to_string())?;
        let mut out = look(&root, std::time::Instant::now() + std::time::Duration::from_secs(WALK_SECS));
        /* (on a network or cloud drive every file is by its name: none is read, so none is downloaded) */
        if remote_drive(&root) { for f in &mut out.files { f.cloud = true; } }
        Ok(out)
    }).await
}

const IN_CLOUD: &str = "This file is in the cloud or on the network: it is not downloaded to be read.";

/// Why reading files kept in the cloud waits now (Read files kept in the cloud, in Your files): this PC on battery, or
/// less than 5 GB free on its own drive or the file's (a download lands there). None: it may go on.
#[cfg(windows)]
fn cloud_wait(p: &Path) -> Option<&'static str> {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut power = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut power) }.is_ok() && power.ACLineStatus == 0 { return Some("battery"); }
    let sys = format!("{}\\", std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into()));
    let mut places = vec![PathBuf::from(sys)];
    if !remote_drive(p) { places.push(p.to_path_buf()); }
    for place in places {
        let w = wide(&place);
        let mut free = 0u64;
        if unsafe { windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(windows::core::PCWSTR(w.as_ptr()), Some(&mut free), None, None) }.is_ok() && free < 5 * 1024 * 1024 * 1024 {
            return Some("disk");
        }
    }
    None
}
#[cfg(not(windows))]
fn cloud_wait(_p: &Path) -> Option<&'static str> { None }

/// Gives a file read from the cloud back to it: marked to be kept only online again, so the sync app (OneDrive,
/// Dropbox) frees the room it took. A file the person keeps on this PC is never marked: only one that was online-only.
#[cfg(windows)]
fn free_up(p: &Path) {
    use windows::Win32::Storage::FileSystem::{GetFileAttributesW, SetFileAttributesW, FILE_FLAGS_AND_ATTRIBUTES};
    const PINNED: u32 = 0x80000;
    const UNPINNED: u32 = 0x100000;
    /* (the marks a program may set: read-only, hidden, system, archive, normal, temporary, offline, not indexed) */
    const SETTABLE: u32 = 0x1 | 0x2 | 0x4 | 0x20 | 0x80 | 0x100 | 0x1000 | 0x2000;
    let w = wide(p);
    let a = unsafe { GetFileAttributesW(windows::core::PCWSTR(w.as_ptr())) };
    if a == u32::MAX { return; }
    let _ = unsafe { SetFileAttributesW(windows::core::PCWSTR(w.as_ptr()), FILE_FLAGS_AND_ATTRIBUTES((a & SETTABLE & !PINNED) | UNPINNED)) };
}
#[cfg(not(windows))]
fn free_up(_p: &Path) {}
/// Reads one file inside an added folder, for the index.
/// A file kept only in the cloud is read only when the person asked for it (`cloud`: a preview, a flow they run), never
/// for the index, a thumbnail or Ask, so nothing is downloaded behind their back.
/// `free`: the index reading a file kept in the cloud because the person chose Read files kept in the cloud: it waits
/// while the PC is on battery or short of room ("PAUSE:battery", "PAUSE:disk"), and the file is freed up after.
#[tauri::command]
pub async fn read_search_file(app: AppHandle, path: String, cloud: Option<bool>, free: Option<bool>) -> Result<Response, String> {
    crate::files::off_thread(move || {
        /* (looked at before the path is resolved: resolving opens the file, which can download it) */
        let online_only = path_in_cloud(Path::new(&path));
        if online_only || remote_drive(Path::new(&path)) {
            if cloud != Some(true) { return Err(IN_CLOUD.into()); }
            if free == Some(true) { if let Some(why) = cloud_wait(Path::new(&path)) { return Err(format!("PAUSE:{why}")); } }
        }
        let real = allowed(&app, Path::new(&path)).ok_or("That file is not in your search folders.")?;
        if !ext_ok(&real) {
            return Err("Search does not read this type of file.".into());
        }
        if cloud != Some(true) && (path_in_cloud(&real) || remote_drive(&real)) {
            return Err(IN_CLOUD.into());
        }
        let got = crate::files::read_at_most(&real, MAX_BYTES).map_err(|e| e.to_string())?;
        if free == Some(true) && online_only { free_up(&real); }
        got.map(Response::new).ok_or_else(|| "The file is larger than 100 MB.".into())
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn hidden_files_and_folders_are_not_listed() {
        let d = std::env::temp_dir().join(format!("pb-hidden-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        for x in ["Seen", "Hid"] { std::fs::create_dir_all(d.join(x)).unwrap(); std::fs::write(d.join(x).join("in.pdf"), b"x").unwrap(); }
        for x in ["a.pdf", "desktop.ini", "h.pdf"] { std::fs::write(d.join(x), b"x").unwrap(); }
        for (x, marks) in [("desktop.ini", "+s"), ("h.pdf", "-s"), ("Hid", "-s"), ("Seen", "+r")] {
            let hide = if x == "Seen" { "-h" } else { "+h" };
            assert!(std::process::Command::new("attrib").args([marks, hide]).arg(d.join(x)).status().unwrap().success());
        }
        let mut got: Vec<String> = list(&d, std::time::Instant::now() + std::time::Duration::from_secs(20)).into_iter().map(|f| f.path).collect();
        got.sort();
        assert_eq!(got, [d.join("Seen").join("in.pdf"), d.join("a.pdf")].map(|p| p.to_string_lossy().to_string()));
        assert!(placed(&[d.clone()], &d.canonicalize().unwrap().join("h.pdf")).is_none());
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn one_file_is_looked_up_as_the_list_has_it() {
        let d = std::env::temp_dir().join(format!("pb-placed-{}", std::process::id()));
        std::fs::create_dir_all(d.join("sub")).unwrap();
        std::fs::write(d.join("sub").join("a.pdf"), b"%PDF").unwrap();
        let real = d.canonicalize().unwrap();
        let (one, all) = (placed(&[d.clone()], &real.join("sub").join("a.pdf")).unwrap(), list(&real, std::time::Instant::now() + std::time::Duration::from_secs(20)));
        assert_eq!((one.folder, one.file.path, one.file.size, one.file.modified), (d.to_string_lossy().to_string(), all[0].path.clone(), all[0].size, all[0].modified));
        assert!(placed(&[d.join("sub")], &real.join("b.pdf")).is_none());
        let _ = std::fs::remove_dir_all(&d);
    }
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
        for d in ["Program Files", "Windows", "AppData", "node_modules", "site-packages", "Invoices"] { std::fs::create_dir_all(root.join(d)).unwrap(); std::fs::write(root.join(d).join("a.pdf"), b"%PDF-1.7").unwrap(); }
        let out = list(&root, std::time::Instant::now() + std::time::Duration::from_secs(WALK_SECS));
        let _ = std::fs::remove_dir_all(&root);
        assert_eq!(out.len(), 1, "{:?}", out.iter().map(|f| &f.path).collect::<Vec<_>>());
        assert!(out[0].path.contains("Invoices"));
    }

    #[test]
    fn one_folder_of_very_many_files_is_listed_no_longer_than_the_time_allows() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-flat-{}", crate::runs::new_name()));
        std::fs::create_dir_all(&dir).unwrap();
        for i in 0..3000 { std::fs::write(dir.join(format!("{i}.txt")), b"").unwrap(); }
        let l = look(&dir, std::time::Instant::now() + std::time::Duration::from_millis(1));
        assert!(l.files.len() < 3000 && l.missed == [dir.to_string_lossy().to_string()], "{} listed", l.files.len());
        std::fs::remove_dir_all(&dir).unwrap();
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
        let out = list(&root, std::time::Instant::now() + std::time::Duration::from_secs(WALK_SECS));
        let mut names: Vec<String> = out.iter().map(|f| Path::new(&f.path).file_name().unwrap().to_string_lossy().to_string()).collect();
        names.sort();
        /* pictures are listed (Your files sorts them by name); programs and hidden folders never are */
        assert_eq!(names, vec!["a.pdf", "b.DOCX", "c.cfg", "notes.txt", "photo.jpg"]);
        assert!(ext_ok(Path::new("x/app.py")) && ext_ok(Path::new("site/index.html")) && !ext_ok(Path::new("setup.exe")) && !ext_ok(Path::new("x.dll")));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn what_could_not_be_looked_into_is_named() {
        let root = std::env::temp_dir().join(format!("pb-missed-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let soon = || std::time::Instant::now() + std::time::Duration::from_secs(20);
        let name = |p: &Path| p.to_string_lossy().to_string();
        /* folders in folders past the depth that is read: the first one not opened is named */
        let mut deep = root.clone();
        for _ in 0..=MAX_DEPTH { deep = deep.join("d"); }
        std::fs::create_dir_all(&deep).unwrap();
        std::fs::write(root.join("a.pdf"), b"x").unwrap();
        std::fs::write(deep.join("b.pdf"), b"x").unwrap();
        let out = look(&root, soon());
        assert_eq!((out.files.len(), out.missed), (1, vec![name(&deep)]));
        /* no time left: nothing was seen, and that is said */
        let out = look(&root, std::time::Instant::now() - std::time::Duration::from_millis(5));
        assert_eq!((out.files.len(), out.missed), (0, vec![name(&root)]));
        /* gone by now: not missed */
        assert!(look(&root.join("gone"), soon()).missed.is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn over_the_limit_the_persons_documents_are_kept_first_newest_first() {
        /* (one folder of code past the limit must not push out the documents: PC test 2026-12-14) */
        let mut keep = Keep::new();
        for i in 0..MAX_FILES as u64 + 500 { keep.push(Found { path: format!("D:/topotest/m{i}.py"), size: 1, modified: 2_000 + i, cloud: false }); }
        for i in 0..300u64 { keep.push(Found { path: format!("D:/Canada/doc{i}.pdf"), size: 1, modified: 10 + i, cloud: false }); }
        keep.push(Found { path: "D:/notes/a.txt".into(), size: 1, modified: 5, cloud: false });
        let out = keep.into_vec();
        assert_eq!(out.len(), MAX_FILES);
        assert_eq!(out.iter().filter(|f| f.path.ends_with(".pdf")).count(), 300);
        assert!(out.iter().any(|f| f.path.ends_with("a.txt")));
        /* (the code files let go are the oldest) */
        assert!(!out.iter().any(|f| f.path == "D:/topotest/m0.py") && out.iter().any(|f| f.path == format!("D:/topotest/m{}.py", MAX_FILES as u64 + 499)));
    }

    #[cfg(windows)]
    #[test]
    fn a_file_read_from_the_cloud_is_given_back_to_it() {
        let f = std::env::temp_dir().join(format!("pb-free-{}.txt", std::process::id()));
        std::fs::write(&f, b"x").unwrap();
        free_up(&f);
        let w = wide(&f);
        let a = unsafe { windows::Win32::Storage::FileSystem::GetFileAttributesW(windows::core::PCWSTR(w.as_ptr())) };
        let _ = std::fs::remove_file(&f);
        /* (outside a sync folder Windows may refuse the mark: then nothing changed, and nothing broke) */
        assert!(a != u32::MAX && a & 0x80000 == 0);
        /* (this PC has room and the test is not on battery or it says so) */
        assert!(matches!(cloud_wait(&std::env::temp_dir()), None | Some("battery") | Some("disk")));
    }

    #[test]
    fn cloud_drives_are_known_by_their_name() {
        assert!(cloud_name("google drive", "fat32") && cloud_name("", "googledrivefs") && cloud_name("icloud drive", ""));
        assert!(!cloud_name("data", "ntfs") && !cloud_name("xbox games", "ntfs") && !cloud_name("", "exfat"));
    }

    #[cfg(windows)]
    #[test]
    fn this_pcs_own_drive_is_not_the_network_and_a_share_is() {
        assert!(!remote_drive(&std::env::temp_dir()));
        assert!(remote_drive(Path::new(r"\\server\share\a.pdf")));
    }

    #[cfg(windows)]
    #[test]
    fn a_file_only_in_the_cloud_is_known_without_opening_it() {
        let f = std::env::temp_dir().join(format!("pb-cloud-{}.txt", std::process::id()));
        std::fs::write(&f, b"x").unwrap();
        assert!(!path_in_cloud(&f));
        /* (offline is the mark a file can be given here: sync apps set the recall marks the same way) */
        let w = wide(&f);
        use windows::Win32::Storage::FileSystem::{SetFileAttributesW, FILE_FLAGS_AND_ATTRIBUTES};
        unsafe { SetFileAttributesW(windows::core::PCWSTR(w.as_ptr()), FILE_FLAGS_AND_ATTRIBUTES(0x1000 | 0x80)) }.unwrap();
        assert!(path_in_cloud(&f));
        let m = std::fs::read_dir(f.parent().unwrap()).unwrap().flatten().find(|e| e.path() == f).unwrap().metadata().unwrap();
        assert!(in_cloud(&m));
        unsafe { SetFileAttributesW(windows::core::PCWSTR(w.as_ptr()), FILE_FLAGS_AND_ATTRIBUTES(0x80)) }.unwrap();
        let _ = std::fs::remove_file(&f);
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
