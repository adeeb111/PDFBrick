// Kept copies: before PDFBrick writes over a file of the person's (Save over the file opened, a command-line run told to
// write to that exact path), the version on disk is copied into PDFBrick's own folder, so a save can be taken back
// (Your files ▸ History and versions ▸ Kept copies). At most CAP bytes in all, the oldest dropped first; a file larger
// than MAX_ONE is not kept. Best effort: a copy that cannot be made never stops the save. Kept in the local data folder
// (never a roaming profile, which would carry gigabytes between PCs), found the same way by the app and by `pdfbrick`.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// All kept copies together: at most this much.
const CAP: u64 = 2 << 30;
/// A file larger than this is not kept (it would push out most of the rest).
const MAX_ONE: u64 = 512 << 20;
/// At most this many copies.
const MOST: usize = 2000;
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Kept {
    /// the copy's name in the folder (time and a count, then the file's own extension)
    pub id: String,
    /// the file it was the version of
    pub path: String,
    /// when it was kept (ms since 1970), and its size
    pub at: u64,
    pub size: u64,
}

/// The folder: PDFBrick's local data folder (Tauri's app local data folder), then "kept".
pub fn dir() -> Option<PathBuf> {
    let base = if cfg!(windows) { std::env::var_os("LOCALAPPDATA").map(PathBuf::from) }
        else if cfg!(target_os = "macos") { std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library").join("Application Support")) }
        else { std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share"))) };
    base.map(|b| b.join(env!("PDFBRICK_IDENT")).join("kept"))
}
fn list_file(d: &Path) -> PathBuf { d.join("kept.json") }
fn load(d: &Path) -> Vec<Kept> {
    std::fs::read(list_file(d)).ok().and_then(|b| serde_json::from_slice::<Vec<Kept>>(&b).ok()).unwrap_or_default()
        .into_iter().filter(|k| id_ok(&k.id)).collect()
}
fn store(d: &Path, list: &[Kept]) -> Result<(), String> {
    let json = serde_json::to_vec(list).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&list_file(d), &json)
}
/// A copy's name as this file writes it: hex digits and dashes, then a short extension. Nothing else is ever opened.
fn id_ok(id: &str) -> bool {
    let (stem, ext) = id.split_once('.').unwrap_or((id, ""));
    !stem.is_empty() && stem.len() <= 40 && stem.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
        && ext.len() <= 8 && ext.chars().all(|c| c.is_ascii_alphanumeric())
}
/// Two spellings of one file are one ("C:\\A.pdf" and "c:\\a.pdf" on Windows).
fn same(a: &str, b: &str) -> bool { if cfg!(windows) { a.eq_ignore_ascii_case(b) } else { a == b } }
fn now_ms() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }

/// Keeps the version of `target` on disk before it is written over. Never an error: what cannot be kept is skipped.
pub fn keep(target: &Path) {
    /* (tests of saving write real files: they never fill the test PC's own folder) */
    if cfg!(test) { return; }
    if let Some(d) = dir() { let _ = keep_in(&d, target); }
}
pub(crate) fn keep_in(d: &Path, target: &Path) -> Result<Option<Kept>, String> {
    let m = match std::fs::symlink_metadata(target) { Ok(m) if m.file_type().is_file() => m, _ => return Ok(None) };
    if m.len() == 0 || m.len() > MAX_ONE { return Ok(None); }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let ext: String = target.extension().map(|e| e.to_string_lossy().chars().filter(|c| c.is_ascii_alphanumeric()).take(8).collect()).unwrap_or_default();
    let at = now_ms();
    let id = format!("{at:x}-{:x}{}", N.fetch_add(1, std::sync::atomic::Ordering::Relaxed), if ext.is_empty() { String::new() } else { format!(".{}", ext.to_ascii_lowercase()) });
    let copy = d.join(&id);
    std::fs::copy(target, &copy).map_err(|e| e.to_string())?;
    if crate::files::hash_file(target).map_err(|e| e.to_string())? != crate::files::hash_file(&copy).map_err(|e| e.to_string())? {
        let _ = std::fs::remove_file(&copy);
        return Err("the copy did not read back the same".into());
    }
    let one = Kept { id, path: target.to_string_lossy().into_owned(), at, size: m.len() };
    let mut list = load(d);
    list.push(one.clone());
    prune(d, &mut list);
    store(d, &list)?;
    Ok(Some(one))
}
/// Drops the oldest copies until all of them fit CAP and MOST.
fn prune(d: &Path, list: &mut Vec<Kept>) {
    list.sort_by_key(|k| k.at);
    let mut total: u64 = list.iter().map(|k| k.size).sum();
    while !list.is_empty() && (total > CAP || list.len() > MOST) {
        let k = list.remove(0);
        total -= k.size;
        let _ = std::fs::remove_file(d.join(&k.id));
    }
}
/// The copies kept of one file, newest first.
pub(crate) fn of(d: &Path, path: &str) -> Vec<Kept> {
    let mut v: Vec<Kept> = load(d).into_iter().filter(|k| same(&k.path, path) && d.join(&k.id).is_file()).collect();
    v.sort_by(|a, b| b.at.cmp(&a.at));
    v
}
fn find(d: &Path, id: &str) -> Result<Kept, String> {
    if !id_ok(id) { return Err("No such kept copy.".into()); }
    load(d).into_iter().find(|k| k.id == id).ok_or_else(|| "That kept copy is gone (the oldest are removed to save space).".into())
}
/// Puts a kept copy back in its file's place; the version there now is kept first, so this can be taken back too.
pub(crate) fn restore_in(d: &Path, id: &str) -> Result<String, String> {
    let k = find(d, id)?;
    let bytes = std::fs::read(d.join(&k.id)).map_err(|e| format!("The kept copy could not be read: {e}"))?;
    let target = PathBuf::from(&k.path);
    if !target.parent().is_some_and(Path::is_dir) { return Err("The folder the file was in is gone.".into()); }
    if target.is_file() { keep_in(d, &target)?; }
    crate::files::write_atomic(&target, &bytes)?;
    Ok(k.path)
}

#[tauri::command]
pub fn kept_list(path: String) -> Vec<Kept> { dir().map(|d| of(&d, &path)).unwrap_or_default() }

#[tauri::command]
pub async fn kept_read(id: String) -> Result<tauri::ipc::Response, String> {
    let d = dir().ok_or("No folder for kept copies.")?;
    crate::files::off_thread(move || {
        let k = find(&d, &id)?;
        std::fs::read(d.join(&k.id)).map(tauri::ipc::Response::new).map_err(|e| format!("The kept copy could not be read: {e}"))
    }).await
}

#[tauri::command]
pub async fn kept_restore(id: String) -> Result<String, String> {
    let d = dir().ok_or("No folder for kept copies.")?;
    crate::files::off_thread(move || restore_in(&d, &id)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("pdfbrick-kept-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    #[test]
    fn keeps_restores_and_restore_is_kept_too() {
        let root = tmp("a");
        let (d, f) = (root.join("kept"), root.join("Lease.pdf"));
        std::fs::write(&f, b"%PDF one").unwrap();
        let k1 = keep_in(&d, &f).unwrap().unwrap();
        std::fs::write(&f, b"%PDF two").unwrap();
        assert_eq!(of(&d, &f.to_string_lossy()).len(), 1);
        restore_in(&d, &k1.id).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF one");
        let now = of(&d, &f.to_string_lossy());
        assert_eq!(now.len(), 2);
        assert_eq!(std::fs::read(d.join(&now[0].id)).unwrap(), b"%PDF two");
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn nothing_kept_for_a_new_file_an_empty_one_or_a_folder() {
        let root = tmp("b");
        let d = root.join("kept");
        assert_eq!(keep_in(&d, &root.join("new.pdf")).unwrap(), None);
        std::fs::write(root.join("empty.pdf"), b"").unwrap();
        assert_eq!(keep_in(&d, &root.join("empty.pdf")).unwrap(), None);
        assert_eq!(keep_in(&d, &root).unwrap(), None);
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn only_its_own_names_are_opened() {
        let root = tmp("c");
        let d = root.join("kept");
        for bad in ["../x", "a/b", "C:\\x", "", "ab.pdf/..", "zz"] { assert!(find(&d, bad).is_err(), "{bad}"); }
        assert!(id_ok("18d2f-3.pdf") && !id_ok("x.pdf") && !id_ok("1.toolongext"));
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn the_oldest_go_first() {
        let root = tmp("d");
        let d = root.join("kept");
        std::fs::create_dir_all(&d).unwrap();
        let mut list: Vec<Kept> = (0..3).map(|i| { let id = format!("{i:x}-0.pdf"); std::fs::write(d.join(&id), b"x").unwrap(); Kept { id, path: "p".into(), at: i, size: CAP / 2 } }).collect();
        prune(&d, &mut list);
        assert_eq!(list.iter().map(|k| k.at).collect::<Vec<_>>(), vec![1, 2]);
        assert!(!d.join("0-0.pdf").exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
