//! Files that come from a phone ("From my phone", src/pair): written to Downloads ▸ From my phone a part at a time, so a
//! long video never has to fit in memory. The page gives a name and the bytes; where they go is decided here, nothing
//! that is there is written over, and on Windows each file is marked, before it has its name, as one that came from
//! somewhere else, so it asks before it runs a program among them (a drive that cannot hold the mark, FAT or exFAT, keeps
//! none, as with a file from a browser). (Linux has no such mark that its desktops act on; a file written here is never
//! one that may be run.)

use crate::files::{body_bytes, grant, off_thread, percent_decode, safe_name};
use crate::limits::Slot;
use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::Request;

/// The folder in Downloads, and the ending of a file that is still arriving.
const FOLDER: &str = "From my phone";
const PART: &str = "pdfbrick-part";
/// The largest file taken, and how many may arrive at once.
const LARGEST: u64 = 100 << 30;
const AT_ONCE: usize = 4;

struct Incoming { file: std::fs::File, part: PathBuf, name: String, size: u64, had: u64, _slot: Slot }
/// (one that is being written to at this moment is out of NOW, and counted here all the same)
static ARRIVING: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
static NOW: Mutex<Option<HashMap<u64, Incoming>>> = Mutex::new(None);
static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
fn with<R>(f: impl FnOnce(&mut HashMap<u64, Incoming>) -> R) -> R { f(NOW.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new)) }

/// Only a name: no folders, nothing Windows reads as something else (a stream, a device), not hidden, not too long.
fn clean(name: &str) -> String {
    let flat: String = name.chars().map(|c| if c.is_control() || r#"\/:*?"<>|"#.contains(c) || ('\u{202a}'..='\u{202e}').contains(&c) || ('\u{2066}'..='\u{2069}').contains(&c) { ' ' } else { c }).collect();
    let flat = flat.trim_start_matches(['.', ' ']).trim_end_matches(['.', ' ']);
    let (stem, ext) = match flat.rsplit_once('.') { Some((s, e)) if !s.is_empty() && e.len() <= 12 => (s, Some(e)), _ => (flat, None) };
    let mut stem: String = stem.chars().take(120).collect();
    /* (Linux and macOS count a name's bytes, 255 at most, and a letter can be four: room is left for the ending and " (9999)") */
    if !cfg!(windows) { while stem.len() > 230 { stem.pop(); } }
    let n = safe_name(&match ext { Some(e) => format!("{}.{e}", stem.trim_end()), None => stem });
    if n.is_empty() { "file".into() } else { n }
}
/// The name of a part as `begin` writes it: the program's number and the file's, never a name a person would give.
fn is_part(name: &str) -> bool { name.strip_suffix(PART).and_then(|n| n.strip_suffix('.')).and_then(|n| n.split_once('-')).is_some_and(|(a, b)| [a, b].iter().all(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()))) }
/// The parts of files that never came to their end (the app was closed): gone after a day.
fn sweep(dir: &Path) {
    for f in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        if !f.file_name().to_str().is_some_and(is_part) || !f.file_type().is_ok_and(|t| t.is_file()) { continue; }
        let old = f.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d.as_secs() > 86_400);
        if old { let _ = std::fs::remove_file(f.path()); }
    }
}
fn begin(dir: &Path, name: &str, size: u64) -> Result<u64, String> {
    if size > LARGEST { return Err("The file is too large.".into()); }
    let slot = Slot::take(&ARRIVING, AT_ONCE).ok_or("Too many files are arriving at once.")?;
    std::fs::create_dir_all(dir).map_err(|e| format!("The folder in Downloads could not be made: {e}"))?;
    sweep(dir);
    let id = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let part = dir.join(format!("{}-{id}.{PART}", std::process::id()));
    let file = std::fs::OpenOptions::new().write(true).create_new(true).open(&part).map_err(|e| format!("Downloads could not be written to: {e}"))?;
    /* (the room is taken now: a full disk says so before the phone has sent anything) */
    if let Err(e) = file.set_len(size) { drop(file); let _ = std::fs::remove_file(&part); return Err(format!("There is no room for this file: {e}")); }
    with(|m| m.insert(id, Incoming { file, part, name: clean(name), size, had: 0, _slot: slot }));
    Ok(id)
}
/// Takes the file out while it is written, so one slow disk call never holds the others.
fn write(id: u64, bytes: &[u8]) -> Result<(), String> {
    let mut f = with(|m| m.remove(&id)).ok_or("That file is not arriving any more.")?;
    let done = if f.had + bytes.len() as u64 > f.size { Err("More came than was announced.".to_string()) } else { f.file.write_all(bytes).map_err(|e| format!("The file could not be written: {e}")) };
    match done {
        Ok(()) => { f.had += bytes.len() as u64; with(|m| m.insert(id, f)); Ok(()) }
        Err(e) => { drop(f.file); let _ = std::fs::remove_file(&f.part); Err(e) }
    }
}
fn finish(id: u64) -> Result<PathBuf, String> {
    let f = with(|m| m.remove(&id)).ok_or("That file is not arriving any more.")?;
    let gone = |e: String| { let _ = std::fs::remove_file(&f.part); e };
    if f.had != f.size { return Err(gone("The file did not arrive whole.".into())); }
    let kept = f.file.sync_all(); drop(f.file); kept.map_err(|e| gone(format!("The file could not be written: {e}")))?;
    #[cfg(windows)]
    { let mut s = f.part.as_os_str().to_owned(); s.push(":Zone.Identifier"); let _ = std::fs::write(PathBuf::from(s), b"[ZoneTransfer]\r\nZoneId=3\r\n"); }
    let dir = f.part.parent().ok_or("No folder.")?;
    let (stem, ext) = match f.name.rsplit_once('.') { Some((s, e)) => (s.to_string(), format!(".{e}")), None => (f.name.clone(), String::new()) };
    for k in 1..10_000 {
        let to = dir.join(if k == 1 { f.name.clone() } else { format!("{stem} ({k}){ext}") });
        /* (the whole file gets the name in one step that fails when it is taken: nothing there is written over, and no
           empty file ever stands under it) */
        match crate::cli::take_name(&f.part, &to) {
            Some(Ok(_)) => { let _ = std::fs::remove_file(&f.part); return Ok(to); }
            None => {}
            Some(Err(e)) => return Err(gone(format!("The file could not be given its name: {e}"))),
        }
    }
    Err(gone("No free name in the folder.".into()))
}
fn drop_it(id: u64) { if let Some(f) = with(|m| m.remove(&id)) { drop(f.file); let _ = std::fs::remove_file(&f.part); } }

#[tauri::command]
pub async fn incoming_new(app: tauri::AppHandle, name: String, size: u64) -> Result<u64, String> {
    use tauri::Manager;
    let dir = app.path().download_dir().map_err(|_| "There is no Downloads folder.")?.join(FOLDER);
    off_thread(move || begin(&dir, &percent_decode(&name)?, size)).await
}
#[tauri::command]
pub async fn incoming_write(request: Request<'_>) -> Result<(), String> {
    let id = request.headers().get("x-id").and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok()).ok_or("No file.")?;
    let bytes = body_bytes(&request)?;
    off_thread(move || write(id, &bytes)).await
}
#[tauri::command]
pub async fn incoming_done(app: tauri::AppHandle, id: u64) -> Result<String, String> {
    let to = off_thread(move || finish(id)).await?;
    grant(&app, [to.clone()]);
    Ok(to.to_string_lossy().into_owned())
}
#[tauri::command]
pub async fn incoming_drop(id: u64) -> Result<(), String> { off_thread(move || { drop_it(id); Ok(()) }).await }

#[cfg(test)]
mod tests {
    use super::*;
    /* (one test: the files arriving are one list for the whole program) */
    #[test]
    fn a_file_arrives_in_parts_whole_and_over_nothing() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-incoming-{}", std::process::id())); let _ = std::fs::remove_dir_all(&dir);
        let names = || { let mut v: Vec<String> = std::fs::read_dir(&dir).unwrap().flatten().map(|f| f.file_name().to_string_lossy().into_owned()).collect(); v.sort(); v };
        let send = |name: &str, body: &[u8]| { let id = begin(&dir, name, body.len() as u64).unwrap(); for c in body.chunks(3) { write(id, c).unwrap(); } finish(id).unwrap() };
        assert_eq!(std::fs::read(send("clip.mov", b"0123456789")).unwrap(), b"0123456789");
        assert_eq!(std::fs::read(send("clip.mov", b"second")).unwrap(), b"second");
        assert_eq!(std::fs::read(dir.join("clip.mov")).unwrap(), b"0123456789");
        assert_eq!(send("empty", b"").file_name().unwrap(), "empty");
        assert_eq!(names(), ["clip (2).mov", "clip.mov", "empty"]);
        /* the mark is there once the file has its name (where the drive keeps one) */
        #[cfg(windows)]
        assert!(std::fs::read_to_string(format!("{}:Zone.Identifier", dir.join("clip (2).mov").display())).unwrap().contains("ZoneId=3"));
        /* cut short, too long, given up: nothing is left behind */
        let id = begin(&dir, "a.bin", 10).unwrap(); write(id, b"123").unwrap(); assert!(finish(id).is_err());
        let id = begin(&dir, "a.bin", 2).unwrap(); assert!(write(id, b"123").is_err()); assert!(write(id, b"1").is_err());
        let id = begin(&dir, "a.bin", 2).unwrap(); drop_it(id); assert!(finish(id).is_err());
        assert!(begin(&dir, "a.bin", LARGEST + 1).is_err());
        let ids: Vec<u64> = (0..AT_ONCE).map(|_| begin(&dir, "a.bin", 1).unwrap()).collect(); assert!(begin(&dir, "a.bin", 1).is_err()); ids.into_iter().for_each(drop_it);
        /* many asked for at the same moment: no more than that */
        let ids: Vec<u64> = std::thread::scope(|s| (0..16).map(|_| s.spawn(|| begin(&dir, "a.bin", 1))).collect::<Vec<_>>().into_iter().filter_map(|t| t.join().unwrap().ok()).collect()); assert_eq!(ids.len(), AT_ONCE); ids.into_iter().for_each(drop_it);
        assert_eq!(names().len(), 3);
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn a_long_name_in_any_writing_fits_and_only_parts_of_ours_are_swept() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-incoming-names-{}", std::process::id())); let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        for n in ["\u{99b}".repeat(120), "\u{1f600}".repeat(120), "a".repeat(400)] { let n = clean(&format!("{n}.pdf")); assert!(n.ends_with(".pdf")); std::fs::write(dir.join(n.replace(".pdf", " (9999).pdf")), b"x").unwrap(); }
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 86_400);
        for n in ["mine.pdfbrick-part", "2026-lease.pdfbrick-part", "77-3.pdfbrick-part"] { std::fs::File::create(dir.join(n)).unwrap().set_modified(old).unwrap(); }
        sweep(&dir);
        assert!(dir.join("mine.pdfbrick-part").exists() && dir.join("2026-lease.pdfbrick-part").exists() && !dir.join("77-3.pdfbrick-part").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn only_a_name() {
        assert_eq!(clean("../../a.pdf"), "a.pdf".to_string()); assert_eq!(clean(r"C:\x\b.pdf"), "C  x b.pdf");
        assert_eq!(clean("CON.pdf"), "CON_.pdf"); assert_eq!(clean("a.pdf:evil.exe"), "a.pdf evil.exe"); assert_eq!(clean("..."), "file"); assert_eq!(clean("x. "), "x");
        assert_eq!(clean("cv\u{202e}fdp.exe"), "cv fdp.exe"); assert_eq!(clean("ছবি ১.jpg"), "ছবি ১.jpg"); assert!(clean(&"a".repeat(500)).len() <= 130);
    }
}
