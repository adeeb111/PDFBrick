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
    /// what the save after it left in the file (its size and hash): a file of that content whose old name is gone is the
    /// same file, renamed or moved outside PDFBrick (`follow`)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left: Option<(u64, u64)>,
}

/// (Linux: a folder of that setting that is empty or not a full path does not count, as for the rest of the app: taken as
/// written, the copies were in whatever folder PDFBrick was started from.)
/// The folder: PDFBrick's local data folder (Tauri's app local data folder), then "kept".
pub fn dir() -> Option<PathBuf> {
    let base = if cfg!(windows) { std::env::var_os("LOCALAPPDATA").map(PathBuf::from) }
        else if cfg!(target_os = "macos") { std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library").join("Application Support")) }
        else { std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).filter(|p| p.is_absolute()).or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share"))) };
    base.map(|b| b.join(env!("PDFBRICK_IDENT")).join("kept"))
}
fn list_file(d: &Path) -> PathBuf { d.join("kept.json") }
/// The list; empty when there is none yet. Err when it is there and cannot be read, or is damaged: it is then never
/// taken for an empty one, which would lose every copy.
fn load(d: &Path) -> Result<Vec<Kept>, String> {
    let bytes = match std::fs::read(list_file(d)) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.to_string()),
    };
    Ok(serde_json::from_slice::<Vec<Kept>>(&bytes).map_err(|e| format!("the list of kept copies is damaged: {e}"))?.into_iter().filter(|k| id_ok(&k.id)).collect())
}
/// Removes copies the list does not name (a run stopped between the two): they would take room for ever, uncounted.
/// Only while the list is held.
fn sweep(d: &Path, list: &[Kept]) {
    for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if name.contains('-') && id_ok(&name) && !list.iter().any(|k| k.id == name) { let _ = std::fs::remove_file(e.path()); }
    }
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
/// A file as these copies know it: its real full path, the same however the file is spelled. Save knows a file by the
/// path the disk gives ("\\\\?\\C:\\A.pdf" on Windows) and Your files by the one it lists ("C:\\A.pdf"): compared as written,
/// no copy was ever found again.
fn key(path: &str) -> String { crate::files::lock_key(Path::new(path)) }
/// The same for a path in the list, which was the full one when it was put there: the disk is not asked again for each
/// (one on a network drive that stopped answering would hold up every other).
fn listed(k: &Kept) -> String { crate::files::loose(Path::new(&k.path)) }

/// Held while the list is read and written: by this program and by `pdfbrick` runs beside it, which each would otherwise
/// write their own list over the other's. Dropped with the file. Err when another program holds it for 5 seconds.
struct Held { _here: std::sync::MutexGuard<'static, ()>, _file: std::fs::File }
fn hold(d: &Path) -> Result<Held, String> {
    let here = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
    let file = std::fs::OpenOptions::new().create(true).truncate(false).write(true).open(d.join("kept.lock")).map_err(|e| e.to_string())?;
    let until = std::time::Instant::now() + std::time::Duration::from_secs(5);
    loop {
        match file.try_lock() {
            Ok(()) => return Ok(Held { _here: here, _file: file }),
            Err(std::fs::TryLockError::Error(e)) => return Err(e.to_string()),
            Err(std::fs::TryLockError::WouldBlock) if std::time::Instant::now() < until => std::thread::sleep(std::time::Duration::from_millis(50)),
            Err(_) => return Err("The kept copies are in use by another PDFBrick.".into()),
        }
    }
}
/// A copy only this person can open, whatever the file it is of allows others.
fn copy_private(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::copy(from, to)?;
    #[cfg(unix)]
    { use std::os::unix::fs::PermissionsExt; std::fs::set_permissions(to, std::fs::Permissions::from_mode(0o600))?; }
    Ok(())
}
fn now_ms() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }

/// Keeps the version of `target` on disk before it is written over. Never an error: what cannot be kept is skipped.
pub fn keep(target: &Path) {
    /* (tests of saving write real files: they never fill the test PC's own folder) */
    if cfg!(test) { return; }
    if let Some(d) = dir() { let _ = keep_in(&d, target); }
}
pub(crate) fn keep_in(d: &Path, target: &Path) -> Result<Option<Kept>, String> { keep_as(d, target, target) }
/// A version of `target` that is in another file now (left by a save that was cut short) goes to its kept copies: whether it
/// did.
#[cfg(target_os = "linux")]
pub fn keep_version(from: &Path, target: &Path) -> bool { !cfg!(test) && dir().is_some_and(|d| matches!(keep_as(&d, from, target), Ok(Some(_)))) }
fn keep_as(d: &Path, from: &Path, target: &Path) -> Result<Option<Kept>, String> {
    let m = match std::fs::symlink_metadata(from) { Ok(m) if m.file_type().is_file() => m, _ => return Ok(None) };
    if m.len() == 0 || m.len() > MAX_ONE { return Ok(None); }
    let _g = hold(d)?;
    let mut list = load(d)?;
    sweep(d, &list);
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let ext: String = target.extension().map(|e| e.to_string_lossy().chars().filter(|c| c.is_ascii_alphanumeric()).take(8).collect()).unwrap_or_default();
    let at = now_ms();
    /* (the program's number too: two at work in one millisecond never take one name) */
    let id = format!("{at:x}-{:x}-{:x}{}", std::process::id(), N.fetch_add(1, std::sync::atomic::Ordering::Relaxed), if ext.is_empty() { String::new() } else { format!(".{}", ext.to_ascii_lowercase()) });
    let copy = d.join(&id);
    if let Err(e) = copy_private(from, &copy) { let _ = std::fs::remove_file(&copy); return Err(e.to_string()); }
    if crate::files::hash_file(from).map_err(|e| e.to_string())? != crate::files::hash_file(&copy).map_err(|e| e.to_string())? {
        let _ = std::fs::remove_file(&copy);
        return Err("the copy did not read back the same".into());
    }
    let real = std::fs::canonicalize(target).unwrap_or_else(|_| target.to_path_buf());
    let one = Kept { id, path: real.to_string_lossy().into_owned(), at, size: m.len(), left: None };
    list.push(one.clone());
    prune(d, &mut list);
    store(d, &list)?;
    Ok(Some(one))
}
/// After a save: what the file holds now, noted with the newest of its copies. Best effort.
pub fn saved(target: &Path) {
    if cfg!(test) { return; }
    if let Some(d) = dir() { let _ = saved_in(&d, target); }
}
pub(crate) fn saved_in(d: &Path, target: &Path) -> Result<(), String> {
    let want = key(&target.to_string_lossy());
    if !load(d)?.iter().any(|k| listed(k) == want) { return Ok(()); }
    let now = content(target)?;
    let _g = hold(d)?;
    let mut list = load(d)?;
    if let Some(k) = list.iter_mut().rfind(|k| listed(k) == want) { k.left = Some(now); }
    store(d, &list)
}
fn content(p: &Path) -> Result<(u64, u64), String> {
    let size = std::fs::metadata(p).map_err(|e| e.to_string())?.len();
    Ok((size, crate::files::hash_file(p).map_err(|e| e.to_string())?))
}
/// A file renamed or moved in Explorer: its copies are under its old name. They follow it only when that is sure: it holds
/// exactly what PDFBrick last left in a file whose name is gone from a folder that is still there (a drive taken out is not
/// a rename), and in one such file only. Looked at before the file is written over, and when its copies are asked for.
pub fn follow(target: &Path) {
    if cfg!(test) { return; }
    if let Some(d) = dir() { let _ = follow_in(&d, target); }
}
pub(crate) fn follow_in(d: &Path, target: &Path) -> Result<(), String> {
    let list = load(d)?;
    if list.iter().all(|k| k.left.is_none()) { return Ok(()); }
    let size = std::fs::metadata(target).map_err(|e| e.to_string())?.len();
    /* (the newest copy of each file says what the file was left with; the file itself is read only if one has its size) */
    let mut last: std::collections::HashMap<String, &Kept> = std::collections::HashMap::new();
    for k in &list { last.insert(listed(k), k); }
    let gone = |k: &Kept| { let p = Path::new(&k.path); matches!(std::fs::symlink_metadata(p), Err(e) if e.kind() == std::io::ErrorKind::NotFound) && p.parent().is_some_and(Path::is_dir) };
    let could: Vec<&Kept> = last.into_values().filter(|k| k.left.is_some_and(|l| l.0 == size) && gone(k)).collect();
    if could.is_empty() { return Ok(()); }
    let now = content(target)?;
    let mut same = could.into_iter().filter(|k| k.left == Some(now));
    match (same.next(), same.next()) { (Some(k), None) => renamed_in(d, Path::new(&k.path), target), _ => Ok(()) }
}
/// Drops the oldest copies until all of them fit CAP and MOST. The list is in the order they were kept: by the clock, one set
/// back made the copy just kept the oldest.
fn prune(d: &Path, list: &mut Vec<Kept>) {
    let mut total: u64 = list.iter().map(|k| k.size).sum();
    while !list.is_empty() && (total > CAP || list.len() > MOST) {
        let k = list.remove(0);
        total -= k.size;
        let _ = std::fs::remove_file(d.join(&k.id));
    }
}
/// The copies kept of one file, newest first. Err when the list cannot be read: that is never shown as "none".
pub(crate) fn of(d: &Path, path: &str) -> Result<Vec<Kept>, String> {
    let want = key(path);
    let mut v: Vec<Kept> = load(d)?.into_iter().filter(|k| listed(k) == want && d.join(&k.id).is_file()).collect();
    /* (the list is in the order they were kept: two in one millisecond stay in it) */
    v.reverse();
    v.sort_by(|a, b| b.at.cmp(&a.at));
    Ok(v)
}
fn find(d: &Path, id: &str) -> Result<Kept, String> {
    if !id_ok(id) { return Err("No such kept copy.".into()); }
    load(d)?.into_iter().find(|k| k.id == id).ok_or_else(|| "That kept copy is gone (the oldest are removed to save space).".into())
}
/// A copy set aside while it is put back: "putting-back", then a name of its own, as two PDFBricks can do this at once.
const ASIDE: &str = "putting-back";
/// Puts a kept copy back in its file's place; the version there now is kept first, so this can be taken back too.
pub(crate) fn restore_in(d: &Path, id: &str) -> Result<String, String> {
    let k = find(d, id)?;
    /* (set aside first: keeping the version there now may drop the oldest copy, which can be this one) */
    let aside = d.join(format!("{ASIDE}-{}.tmp", crate::runs::new_name()));
    copy_private(&d.join(&k.id), &aside).map_err(|e| format!("The kept copy could not be read: {e}"))?;
    let done = put_back(d, &k, &aside, || ());
    let _ = std::fs::remove_file(&aside);
    done
}
/// `between`: what happens after the version there is kept and before the old one goes in (nothing, but in a test).
fn put_back(d: &Path, k: &Kept, from: &Path, between: impl FnOnce()) -> Result<String, String> {
    let target = PathBuf::from(&k.path);
    if !target.parent().is_some_and(Path::is_dir) { return Err("The folder the file was in is gone.".into()); }
    /* the version there now is only written over once it is kept: that is what the person was told */
    let there = std::fs::metadata(&target).is_ok_and(|m| m.is_file() && m.len() > 0);
    /* (and only that version: one saved in between was not kept) */
    let seen = there.then(|| crate::files::token(crate::files::stamp(&target)));
    if there && keep_in(d, &target)?.is_none() {
        return Err("The version there now is too large to keep, so nothing was changed. Open the kept copy and use Save as.".into());
    }
    between();
    crate::files::place_file(&target, from, seen).map_err(|e| if e == crate::files::CHANGED { "The file was saved again while its earlier version was being put back, so nothing was changed. Try again.".into() } else { e })?;
    let _ = saved_in(d, &target);
    Ok(k.path.clone())
}
/// Removes the copies kept of one file, or every one (`path` None). Err when one could not be removed: it stays listed.
pub(crate) fn forget_in(d: &Path, path: Option<&str>) -> Result<(), String> {
    if !d.is_dir() { return Ok(()); }
    let _g = hold(d)?;
    let (want, mut left) = (path.map(key), 0);
    /* (every copy goes, listed or not: a damaged list does not stop that) */
    let mut list = if path.is_none() { load(d).unwrap_or_default() } else { load(d)? };
    list.retain(|k| {
        if want.as_ref().is_some_and(|w| listed(k) != *w) { return true; }
        match std::fs::remove_file(d.join(&k.id)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => { left += 1; true }
            _ => false,
        }
    });
    sweep(d, &list);
    /* (left by a run that stopped while it put a copy back) */
    for e in std::fs::read_dir(d).into_iter().flatten().flatten() { if e.file_name().to_string_lossy().starts_with(ASIDE) { let _ = std::fs::remove_file(e.path()); } }
    store(d, &list)?;
    if left > 0 { Err(format!("{left} kept copies could not be removed (open in another program?).")) } else { Ok(()) }
}
/// The copies of a file go, as part of a save with words taken out of it. What fails is said by the page's own look
/// after the save (redact-hold.ts).
pub fn forget(target: &Path) {
    if cfg!(test) { return; }
    if let Some(d) = dir() { let _ = forget_in(&d, Some(&target.to_string_lossy())); }
}
/// A file renamed in Your files, or it or its folder moved by a flow or the Terminal (bricks.rs): its copies go with it.
/// Left under the old path, a redaction of the file would not find them. Best effort.
pub fn renamed(from: &Path, to: &Path) {
    if cfg!(test) { return; }
    if let Some(d) = dir() { let _ = renamed_in(&d, from, to); }
}
pub(crate) fn renamed_in(d: &Path, from: &Path, to: &Path) -> Result<(), String> {
    if !d.is_dir() { return Ok(()); }
    let was = key(&from.to_string_lossy());
    let under = format!("{}{}", was.trim_end_matches(std::path::MAIN_SEPARATOR), std::path::MAIN_SEPARATOR);
    let moved = |k: &Kept| { let l = listed(k); l == was || l.starts_with(&under) };
    /* (looked at first: a flow moves many files, most with no copies, and none of them waits for the list) */
    if !load(d)?.iter().any(moved) { return Ok(()); }
    let _g = hold(d)?;
    let mut list = load(d)?;
    let (now, deep) = (std::fs::canonicalize(to).unwrap_or_else(|_| to.to_path_buf()), Path::new(&was).components().count());
    for k in list.iter_mut().filter(|k| moved(k)) {
        let below: PathBuf = Path::new(&k.path).components().skip(deep).collect();
        k.path = if below.as_os_str().is_empty() { now.clone() } else { now.join(below) }.to_string_lossy().into_owned();
    }
    store(d, &list)
}

#[tauri::command]
pub async fn kept_list(path: String) -> Result<Vec<Kept>, String> {
    let Some(d) = dir() else { return Ok(Vec::new()) };
    crate::files::off_thread(move || { let _ = follow_in(&d, Path::new(&path)); of(&d, &path) }).await
}

/// Clear in Settings ▸ Privacy and data (no path), Remove in a file's History, and a save with words blacked out.
#[tauri::command]
pub async fn kept_forget(path: Option<String>) -> Result<(), String> {
    let Some(d) = dir() else { return Ok(()) };
    crate::review::forget(path.as_deref().map(Path::new));
    crate::files::off_thread(move || forget_in(&d, path.as_deref())).await
}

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
        assert_eq!(of(&d, &f.to_string_lossy()).unwrap().len(), 1);
        restore_in(&d, &k1.id).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF one");
        let now = of(&d, &f.to_string_lossy()).unwrap();
        assert_eq!(now.len(), 2);
        assert_eq!(std::fs::read(d.join(&now[0].id)).unwrap(), b"%PDF two");
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn the_copy_just_kept_stays_whatever_the_clock_says() {
        let root = tmp("clock");
        let (d, f) = (root.join("kept"), root.join("a.pdf"));
        std::fs::write(&f, b"%PDF now").unwrap();
        let k = keep_in(&d, &f).unwrap().unwrap();
        let mut list: Vec<Kept> = (0..MOST).map(|i| Kept { id: format!("{i:x}-1-1"), path: "/x".into(), at: u64::MAX, size: 1, left: None }).collect();
        list.push(k.clone());
        prune(&d, &mut list);
        assert!(list.len() == MOST && list.last() == Some(&k) && d.join(&k.id).is_file());
        /* a version left in another file, under the file's own name; and nobody else can open a copy */
        std::fs::write(root.join("other"), b"%PDF before").unwrap();
        let v = keep_as(&d, &root.join("other"), &f).unwrap().unwrap();
        assert_eq!((std::fs::read(d.join(&v.id)).unwrap(), of(&d, &f.to_string_lossy()).unwrap().len()), (b"%PDF before".to_vec(), 2));
        #[cfg(unix)]
        { use std::os::unix::fs::PermissionsExt; assert_eq!(std::fs::metadata(d.join(&v.id)).unwrap().permissions().mode() & 0o777, 0o600); }
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn a_version_saved_while_a_copy_is_put_back_is_never_lost() {
        let root = tmp("between");
        let (d, f) = (root.join("kept"), root.join("a.pdf"));
        std::fs::write(&f, b"%PDF old").unwrap();
        let k = keep_in(&d, &f).unwrap().unwrap();
        std::fs::write(&f, b"%PDF newer").unwrap();
        let aside = root.join("aside");
        std::fs::copy(d.join(&k.id), &aside).unwrap();
        assert!(put_back(&d, &k, &aside, || std::fs::write(&f, b"%PDF saved just now").unwrap()).unwrap_err().contains("saved again"));
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF saved just now");
        put_back(&d, &k, &aside, || ()).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF old");
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn copies_put_back_at_once_never_change_places() {
        let root = tmp("atonce");
        let d = root.join("kept");
        let all: Vec<_> = (0..4).map(|i| { let f = root.join(format!("{i}.pdf")); let was = format!("%PDF {i} ").repeat(20_000); std::fs::write(&f, &was).unwrap(); let k = keep_in(&d, &f).unwrap().unwrap(); std::fs::write(&f, b"%PDF new").unwrap(); (f, was, k) }).collect();
        std::thread::scope(|s| for (_, _, k) in &all { let d = &d; s.spawn(move || restore_in(d, &k.id).unwrap()); });
        for (f, was, _) in &all { assert!(std::fs::read_to_string(f).unwrap() == *was); }
        assert!(!std::fs::read_dir(&d).unwrap().flatten().any(|e| e.file_name().to_string_lossy().starts_with(ASIDE)));
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn a_damaged_list_never_costs_the_copies() {
        let root = tmp("damaged");
        let (d, f) = (root.join("kept"), root.join("Lease.pdf"));
        std::fs::write(&f, b"%PDF one").unwrap();
        let k = keep_in(&d, &f).unwrap().unwrap();
        std::fs::write(list_file(&d), b"[{").unwrap();
        assert!(keep_in(&d, &f).is_err());
        assert!(d.join(&k.id).is_file());
        assert!(forget_in(&d, Some(&f.to_string_lossy())).is_err());
        forget_in(&d, None).unwrap();
        assert!(!d.join(&k.id).exists());
        assert!(keep_in(&d, &f).unwrap().is_some());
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
        assert!(id_ok("18d2f-1a-3.pdf") && id_ok("18d2f-3.pdf") && !id_ok("x.pdf") && !id_ok("1.toolongext"));
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn found_by_the_path_as_your_files_writes_it() {
        /* Save hands over the disk's own spelling, History the one in the list: on Windows they are never the same text */
        let root = tmp("e");
        let (d, f) = (root.join("kept"), root.join("Lease.pdf"));
        std::fs::write(&f, b"%PDF one").unwrap();
        keep_in(&d, &std::fs::canonicalize(&f).unwrap()).unwrap().unwrap();
        assert_eq!(of(&d, &f.to_string_lossy()).unwrap().len(), 1);
        assert_eq!(of(&d, &root.join("kept").join("..").join("Lease.pdf").to_string_lossy()).unwrap().len(), 1);
        if cfg!(windows) { assert_eq!(of(&d, &f.to_string_lossy().to_uppercase()).unwrap().len(), 1); }
        assert_eq!(of(&d, &root.join("Other.pdf").to_string_lossy()).unwrap().len(), 0);
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn forgotten_for_one_file_then_for_all() {
        let root = tmp("f");
        let (d, a, b) = (root.join("kept"), root.join("a.pdf"), root.join("b.pdf"));
        for f in [&a, &b] { std::fs::write(f, b"%PDF").unwrap(); keep_in(&d, f).unwrap().unwrap(); }
        forget_in(&d, Some(&a.to_string_lossy())).unwrap();
        assert_eq!((of(&d, &a.to_string_lossy()).unwrap().len(), of(&d, &b.to_string_lossy()).unwrap().len()), (0, 1));
        /* (a copy no list names goes too) */
        std::fs::write(d.join("1-2-3.pdf"), b"left behind").unwrap();
        forget_in(&d, None).unwrap();
        let left: Vec<_> = std::fs::read_dir(&d).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| n.ends_with(".pdf")).collect();
        assert!(left.is_empty(), "{left:?}");
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn a_renamed_file_keeps_its_copies() {
        let root = tmp("g");
        let (d, a, b) = (root.join("kept"), root.join("a.pdf"), root.join("b.pdf"));
        std::fs::write(&a, b"%PDF").unwrap();
        keep_in(&d, &a).unwrap().unwrap();
        std::fs::rename(&a, &b).unwrap();
        renamed_in(&d, &a, &b).unwrap();
        assert_eq!((of(&d, &a.to_string_lossy()).unwrap().len(), of(&d, &b.to_string_lossy()).unwrap().len()), (0, 1));
        /* the folder it is in moved (mv in the Terminal): it is still the same file's, one beside it with a longer name not */
        let (old, new, like) = (root.join("Old"), root.join("New"), root.join("Old papers"));
        for f in [&old, &like] { std::fs::create_dir(f).unwrap(); std::fs::write(f.join("c.pdf"), b"%PDF").unwrap(); keep_in(&d, &f.join("c.pdf")).unwrap().unwrap(); }
        std::fs::rename(&old, &new).unwrap();
        renamed_in(&d, &old, &new).unwrap();
        assert_eq!((of(&d, &new.join("c.pdf").to_string_lossy()).unwrap().len(), of(&d, &like.join("c.pdf").to_string_lossy()).unwrap().len()), (1, 1));
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn copies_follow_a_file_renamed_in_explorer_only_when_it_is_surely_the_same() {
        let root = tmp("k");
        let (d, usb) = (root.join("kept"), root.join("usb"));
        std::fs::create_dir(&usb).unwrap();
        let save = |f: &Path, was: &[u8], now: &[u8]| { std::fs::write(f, was).unwrap(); keep_in(&d, f).unwrap().unwrap(); std::fs::write(f, now).unwrap(); saved_in(&d, f).unwrap(); };
        let n = |f: &Path| { let _ = follow_in(&d, f); of(&d, &f.to_string_lossy()).unwrap().len() };
        let (a, b, copy) = (root.join("a.pdf"), root.join("b.pdf"), root.join("copy.pdf"));
        save(&a, b"%PDF one", b"%PDF two"); save(&a, b"%PDF two", b"%PDF three");
        /* a copy of it, while it is there: not it */
        std::fs::copy(&a, &copy).unwrap();
        assert_eq!((n(&copy), n(&a)), (0, 2));
        std::fs::remove_file(&copy).unwrap();
        std::fs::rename(&a, &b).unwrap();
        assert_eq!((n(&b), n(&a)), (2, 0));
        /* renamed and changed in another program: not sure, so left */
        std::fs::rename(&b, &copy).unwrap();
        std::fs::write(&copy, b"%PDF threx").unwrap();
        assert_eq!(n(&copy), 0);
        /* the same content on a drive taken out: that one was not renamed */
        save(&usb.join("u.pdf"), b"%PDF u", b"%PDF uu");
        std::fs::write(root.join("v.pdf"), b"%PDF uu").unwrap();
        std::fs::rename(&usb, root.join("away")).unwrap();
        assert_eq!(n(&root.join("v.pdf")), 0);
        /* two files left alike, both gone: which one it was is not known */
        for x in ["x.pdf", "y.pdf"] { save(&root.join(x), b"%PDF x", b"%PDF xx"); }
        std::fs::remove_file(root.join("y.pdf")).unwrap();
        std::fs::rename(root.join("x.pdf"), root.join("z.pdf")).unwrap();
        assert_eq!(n(&root.join("z.pdf")), 0);
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn a_damaged_list_is_never_no_copies() {
        let root = tmp("damaged-said"); let (d, f) = (root.join("kept"), root.join("a.pdf")); std::fs::write(&f, b"%PDF one").unwrap();
        assert!(of(&d, &f.to_string_lossy()).unwrap().is_empty());
        keep_in(&d, &f).unwrap().unwrap(); std::fs::write(list_file(&d), b"[{\"id\":").unwrap();
        assert!(of(&d, &f.to_string_lossy()).unwrap_err().contains("damaged"));
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn a_drive_that_went_away_loses_nothing() {
        let root = tmp("i");
        let (d, usb) = (root.join("kept"), root.join("usb"));
        let f = usb.join("a.pdf");
        std::fs::create_dir(&usb).unwrap();
        std::fs::write(&f, b"%PDF one").unwrap();
        let k = keep_in(&d, &f).unwrap().unwrap();
        std::fs::rename(&usb, root.join("away")).unwrap();
        assert_eq!(of(&d, &f.to_string_lossy()).unwrap().len(), 1);
        assert!(keep_in(&d, &f).unwrap().is_none());
        assert!(restore_in(&d, &k.id).unwrap_err().contains("folder"));
        std::fs::rename(root.join("away"), &usb).unwrap();
        std::fs::write(&f, b"%PDF two").unwrap();
        restore_in(&d, &k.id).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF one");
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn a_long_path_and_name() {
        let root = tmp("j");
        let deep = (0..8).fold(root.clone(), |p, _| p.join("a folder with quite a long name in it")).join("x");
        std::fs::create_dir_all(&deep).unwrap();
        let (d, f) = (root.join("kept"), deep.join(format!("{}.pdf", "é".repeat(120))));
        std::fs::write(&f, b"%PDF one").unwrap();
        let k = keep_in(&d, &f).unwrap().unwrap();
        std::fs::write(&f, b"%PDF two").unwrap();
        restore_in(&d, &k.id).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF one");
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn a_list_that_cannot_be_read_is_not_an_empty_one() {
        let root = tmp("h");
        let (d, f) = (root.join("kept"), root.join("a.pdf"));
        std::fs::write(&f, b"%PDF").unwrap();
        let k = keep_in(&d, &f).unwrap().unwrap();
        std::fs::remove_file(list_file(&d)).unwrap();
        std::fs::create_dir(list_file(&d)).unwrap();
        assert!(keep_in(&d, &f).is_err());
        assert!(d.join(&k.id).exists(), "the copy stays");
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn the_oldest_go_first() {
        let root = tmp("d");
        let d = root.join("kept");
        std::fs::create_dir_all(&d).unwrap();
        let mut list: Vec<Kept> = (0..3).map(|i| { let id = format!("{i:x}-0.pdf"); std::fs::write(d.join(&id), b"x").unwrap(); Kept { id, path: "p".into(), at: i, size: CAP / 2, left: None } }).collect();
        prune(&d, &mut list);
        assert_eq!(list.iter().map(|k| k.at).collect::<Vec<_>>(), vec![1, 2]);
        assert!(!d.join("0-0.pdf").exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
