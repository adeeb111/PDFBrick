// Websites kept as one file (.brickweb, docs/brickweb-1.md): read a piece at a time, as such a file can be larger than
// the PC's memory, and made in a temporary file that takes its place only once it is whole. The page asks for ranges of
// a file the person chose and says what the new one is made of; it never names a place to write to: that is the file it
// was opened from, or one picked in a dialog opened here.

use crate::files;
use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::{Request, Response};

/// The most one ask may read (the page asks for a megabyte or so).
const PIECE: u64 = 64 * 1024 * 1024;
const CHANGED: &str = "CHANGED: The file was changed after you opened it here.";

fn ours(p: &Path) -> bool { p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("brickweb")) }
/// The file, when it is a website file the person chose.
fn allowed(app: &tauri::AppHandle, path: &str) -> Result<PathBuf, String> {
    let p = std::fs::canonicalize(path).map_err(|_| "The file was not found. It may have been moved or deleted.".to_string())?;
    if ours(&p) && files::chosen(app, &p) { Ok(p) } else { Err("PDFBrick opens only files you choose. Open it with Open, or drag it onto the window.".into()) }
}
/// Which version of the file this is: its size and time, and the hash of its end. The end is the ZIP's directory, which
/// holds the checksum of every part, so a change that keeps the size and the time is seen too (PB-S18).
fn version(f: &mut std::fs::File) -> Result<String, String> {
    let no = |e: std::io::Error| format!("The file could not be read: {e}");
    let m = f.metadata().map_err(no)?;
    let end = m.len().min(128 * 1024);
    f.seek(SeekFrom::Start(m.len() - end)).map_err(no)?;
    let h = files::sha256(f.take(end)).map_err(no)?;
    Ok(format!("{}:{}", files::token(Some(files::stamp_of(&m))), h.iter().take(16).map(|b| format!("{b:02x}")).collect::<String>()))
}
fn version_at(p: &Path) -> Result<String, String> { version(&mut std::fs::File::open(p).map_err(|e| format!("The file could not be read: {e}"))?) }
/// The open file, still the one at that path and the version the page knows.
fn open_as(p: &Path, seen: &str) -> Result<std::fs::File, String> {
    let mut f = std::fs::File::open(p).map_err(|e| format!("The file could not be read: {e}"))?;
    if files::opened_path(&f, p).map_err(|e| e.to_string())? != p || version(&mut f)? != seen { return Err(CHANGED.into()); }
    Ok(f)
}

#[derive(serde::Serialize)]
pub struct Opened { size: u64, stamp: String }
#[tauri::command]
pub async fn archive_open(app: tauri::AppHandle, path: String) -> Result<Opened, String> {
    files::off_thread(move || {
        let p = allowed(&app, &path)?;
        let m = std::fs::metadata(&p).map_err(|e| e.to_string())?;
        if !m.is_file() { return Err("That is not a file.".into()); }
        Ok(Opened { size: m.len(), stamp: version_at(&p)? })
    }).await
}
#[tauri::command]
pub async fn archive_read(app: tauri::AppHandle, path: String, at: u64, len: u64, stamp: String) -> Result<Response, String> {
    files::off_thread(move || read_range(&allowed(&app, &path)?, at, len, &stamp).map(Response::new)).await
}
fn read_range(p: &Path, at: u64, len: u64, seen: &str) -> Result<Vec<u8>, String> {
    if len > PIECE { return Err("Too much was asked for at once.".into()); }
    let mut f = open_as(p, seen)?;
    let no = |e: std::io::Error| format!("The file could not be read: {e}");
    f.seek(SeekFrom::Start(at)).map_err(no)?;
    let mut b = Vec::new();
    f.take(len).read_to_end(&mut b).map_err(no)?;
    Ok(b)
}

/// The files being made, by the token handed to the page. Each is in a folder of its own, gone when it is done with.
static MAKING: Mutex<Option<HashMap<String, Making>>> = Mutex::new(None);
struct Making { dir: PathBuf, file: Option<std::fs::File>, size: u64 }
/// The files being made at once, and all they may take of the disk together (PB-S20): one page never needs more than a
/// few, and one that was left behind does not fill the disk.
const AT_ONCE: usize = 4;
const ALL: u64 = 64 * 1024 * 1024 * 1024;
static TAKEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
impl Making {
    /// Room for `n` more bytes, or why not.
    fn grow(&mut self, n: u64) -> Result<(), String> {
        use std::sync::atomic::Ordering::SeqCst;
        if TAKEN.fetch_add(n, SeqCst).saturating_add(n) > ALL { TAKEN.fetch_sub(n, SeqCst); return Err("The websites being saved take too much of the disk together. Finish or stop one first.".into()); }
        self.size += n;
        Ok(())
    }
}
impl Making { fn out(&mut self) -> Result<&mut std::fs::File, String> { self.file.as_mut().ok_or_else(|| "That file is no longer being made.".into()) } }
/* (closed first: Windows keeps a folder while a file in it is open) */
impl Drop for Making { fn drop(&mut self) { self.file = None; TAKEN.fetch_sub(self.size, std::sync::atomic::Ordering::SeqCst); let _ = std::fs::remove_dir_all(&self.dir); } }
fn base() -> PathBuf { crate::runs::base("PDFBrick-website-files") }
fn with<T>(token: &str, f: impl FnOnce(&mut Making) -> Result<T, String>) -> Result<T, String> {
    /* (taken out while it is written to, so a slow disk never holds up another) */
    let mut m = take(token)?;
    let r = f(&mut m);
    MAKING.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).insert(token.into(), m);
    r
}
fn take(token: &str) -> Result<Making, String> { MAKING.lock().unwrap_or_else(|e| e.into_inner()).as_mut().and_then(|m| m.remove(token)).ok_or_else(|| "That file is no longer being made.".into()) }
const FULL: &str = "Writing failed (is the disk full?)";

#[tauri::command]
pub async fn archive_new() -> Result<String, String> { files::off_thread(new).await }
fn new() -> Result<String, String> {
    if MAKING.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|m| m.len() >= AT_ONCE) { return Err("Other websites are still being saved. Wait for one to finish.".into()); }
    /* what a crash left behind goes */
    for d in crate::runs::left_behind(&base(), std::time::Duration::from_secs(24 * 3600)) { let _ = std::fs::remove_dir_all(d); }
    let dir = crate::runs::make(&base()).map_err(|e| format!("{FULL}: {e}"))?;
    let token = dir.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let file = std::fs::OpenOptions::new().write(true).create_new(true).open(dir.join("new")).map_err(|e| format!("{FULL}: {e}"))?;
    MAKING.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).insert(token.clone(), Making { dir, file: Some(file), size: 0 });
    Ok(token)
}
#[tauri::command]
pub async fn archive_add(request: Request<'_>) -> Result<(), String> {
    let token = request.headers().get("x-token").and_then(|v| v.to_str().ok()).ok_or("No file is being made.")?.to_string();
    let bytes = files::body_bytes(&request)?;
    files::off_thread(move || with(&token, |m| { m.grow(bytes.len() as u64)?; m.out()?.write_all(&bytes).map_err(|e| format!("{FULL}: {e}")) })).await
}
/// Bytes of the file it is made from, taken over as they are.
#[tauri::command]
pub async fn archive_copy(app: tauri::AppHandle, token: String, path: String, at: u64, len: u64, stamp: String) -> Result<(), String> {
    files::off_thread(move || { let p = allowed(&app, &path)?; with(&token, |m| { m.grow(len)?; copy_range(m.out()?, &p, at, len, &stamp) }) }).await
}
fn copy_range(to: &mut std::fs::File, p: &Path, at: u64, len: u64, seen: &str) -> Result<(), String> {
    let mut f = open_as(p, seen)?;
    f.seek(SeekFrom::Start(at)).map_err(|e| e.to_string())?;
    let n = std::io::copy(&mut f.take(len), to).map_err(|e| format!("{FULL}: {e}"))?;
    if n == len { Ok(()) } else { Err(CHANGED.into()) }
}
#[tauri::command]
pub async fn archive_drop(token: String) { let _ = files::off_thread(move || take(&token).map(drop)).await; }

/// The version a finished file may take the place of: the one the page made it from, or the one there when the person
/// picked the place (none, for a new name).
enum Seen { Opened(String), Picked(String) }

#[derive(serde::Serialize)]
pub struct Done { path: String, stamp: String }
/// Puts the finished file in its place: over the one it was made from (`over`, only while that is still the version the
/// page knows), or where the person picks. None when they cancelled; the file made is then gone too.
#[tauri::command]
pub async fn archive_done(app: tauri::AppHandle, token: String, over: Option<String>, stamp: Option<String>, name: String, zip: bool) -> Result<Option<Done>, String> {
    let mut m = take(&token)?;
    let (ext, label) = if zip { ("zip", "Zip archive") } else { ("brickweb", "WebBrick website") };
    let (target, seen) = match over {
        Some(p) => (allowed(&app, &p)?, Seen::Opened(stamp.ok_or("No version was given.")?)),
        None => {
            let Some(one) = files::saving_window(&app).await else { return Ok(None) };
            let chosen = files::file_dialog(&app).set_file_name(files::safe_name(&name)).add_filter(label, &[ext]).blocking_save_file();
            drop(one);
            let Some(chosen) = chosen else { return Ok(None) };
            { let to = files::with_ending(chosen.into_path().map_err(|e| e.to_string())?, ext)?; let was = files::token(files::stamp(&to)); (to, Seen::Picked(was)) }
        }
    };
    let app2 = app.clone();
    files::off_thread(move || {
        m.out()?.sync_all().map_err(|e| format!("{FULL}: {e}"))?;
        /* still the version the page knows, to the checksums in its directory; place_file looks at its size and time
           once more as it swaps */
        let seen = match seen { Seen::Opened(s) => { open_as(&target, &s)?; s.split(':').next().map(String::from) } Seen::Picked(s) => Some(s) };
        files::place_file(&target, &m.dir.join("new"), seen)?;
        files::grant(&app2, [target.clone()]);
        let real = std::fs::canonicalize(&target).unwrap_or(target);
        Ok(Some(Done { stamp: version_at(&real)?, path: crate::mcp::usual(&real) }))
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn made_from_ranges_of_another_and_put_in_its_place() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-archive-{}", crate::runs::new_name()));
        std::fs::create_dir_all(&dir).unwrap();
        let dir = std::fs::canonicalize(dir).unwrap();
        let f = dir.join("a.brickweb");
        std::fs::write(&f, b"0123456789").unwrap();
        let seen = version_at(&f).unwrap();
        let plain = files::token(files::stamp(&f));
        assert_eq!(read_range(&f, 2, 3, &seen).unwrap(), b"234");
        assert_eq!(read_range(&f, 8, 30, &seen).unwrap(), b"89");
        assert!(read_range(&f, 0, PIECE + 1, &seen).is_err());
        let t = new().unwrap();
        with(&t, |m| m.out()?.write_all(b"new ").map_err(|e| e.to_string())).unwrap();
        with(&t, |m| copy_range(m.out()?, &f, 4, 3, &seen)).unwrap();
        assert!(with(&t, |m| copy_range(m.out()?, &f, 8, 30, &seen)).is_err(), "past the end");
        assert!(with("run-1-2-3", |_| Ok(())).is_err());
        let m = take(&t).unwrap();
        let made = m.dir.clone();
        files::place_file(&f, &m.dir.join("new"), Some(plain.clone())).unwrap();
        drop(m);
        assert!(!made.exists(), "the temporary folder is gone");
        assert_eq!(std::fs::read(&f).unwrap(), b"new 45689");
        /* the page still knows the version before: nothing is read from this one as if it were that, nor written over */
        assert!(read_range(&f, 0, 1, &seen).unwrap_err().starts_with("CHANGED"));
        let other = dir.join("b");
        std::fs::write(&other, b"late").unwrap();
        assert!(files::place_file(&f, &other, Some(plain)).unwrap_err().starts_with("CHANGED"));
        assert_eq!(std::fs::read(&f).unwrap(), b"new 45689");
        /* the same size and the same time, other contents: not the version the page knows (PB-S18) */
        let (known, time) = (version_at(&f).unwrap(), std::fs::metadata(&f).unwrap().modified().unwrap());
        std::fs::write(&f, b"new 45680").unwrap();
        std::fs::OpenOptions::new().write(true).open(&f).unwrap().set_modified(time).unwrap();
        assert_eq!(files::token(files::stamp(&f)), known.split(':').next().unwrap());
        assert!(read_range(&f, 0, 1, &known).unwrap_err().starts_with("CHANGED"));
        /* no more than a few are made at once, and their bytes are counted and given back (PB-S20) */
        let mut t: Vec<String> = (0..AT_ONCE).map(|_| new().unwrap()).collect();
        assert!(new().is_err());
        assert!(with(&t[0], |m| m.grow(ALL + 1)).is_err());
        with(&t[0], |m| m.grow(ALL)).unwrap();
        assert!(with(&t[1], |m| m.grow(1)).is_err());
        drop(take(&t.remove(0)).unwrap());
        with(&t[0], |m| m.grow(1)).unwrap();
        for x in t { drop(take(&x).unwrap()); }
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn only_website_files() { assert!(ours(Path::new("C:\\a.BrickWeb")) || cfg!(unix)); assert!(ours(Path::new("a.brickweb")) && !ours(Path::new("a.pdf")) && !ours(Path::new("brickweb"))); }
}
