// Opening files by path: from the command line (Explorer's right-click menu and "Open with"),
// from a second launch (forwarded to the window that is already open), and from Recent.
// Also adds or removes PDFBrick's entries in Explorer's right-click menu, for this user only
// (HKEY_CURRENT_USER), so no admin rights are needed.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};

/// PDFs the person opened (or saved with Save as) in this session: the only files Save may write back to. Each keeps
/// the size and modified time it had when PDFBrick last read or wrote it, so a change made by another program since
/// then is noticed before Save would overwrite it.
#[derive(Clone, Copy, PartialEq, Debug)]
pub(crate) struct Stamp { len: u64, modified: Option<std::time::SystemTime> }
/// None: no file is there. One that Windows will not speak of for a moment (a scanner has it, just after a save) is asked for
/// again: taken as gone, the next save said that another program had saved it.
pub(crate) fn stamp(p: &Path) -> Option<Stamp> {
    for wait in [5, 10, 20, 40, 80, 0] {
        match std::fs::metadata(p) {
            Ok(m) => return Some(stamp_of(&m)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return None,
            Err(_) => std::thread::sleep(std::time::Duration::from_millis(wait)),
        }
    }
    None
}
pub(crate) fn stamp_of(m: &std::fs::Metadata) -> Stamp { Stamp { len: m.len(), modified: m.modified().ok() } }
static SAVABLE: Mutex<Option<HashMap<PathBuf, Option<Stamp>>>> = Mutex::new(None);
/// Files being saved right now: a second save of the same file waits until the first has ended.
static SAVING: Mutex<Option<HashSet<String>>> = Mutex::new(None);
static SAVED: std::sync::Condvar = std::sync::Condvar::new();
/// How long it waits: a file on a share that stopped answering would hold every later save of it for ever.
const SAVE_WAIT: std::time::Duration = std::time::Duration::from_secs(if cfg!(test) { 1 } else { 120 });
fn allow_save(p: &Path) {
    if let Ok(c) = std::fs::canonicalize(p) {
        let st = stamp(&c);
        allow_save_as(c, st);
    }
}
/// As allow_save, for a resolved path whose stamp is already known (asked of the open file, not of the path again).
fn allow_save_as(real: PathBuf, st: Option<Stamp>) {
    SAVABLE.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).insert(real, st);
}
/// A stamp as text the page keeps for each tab: the file as that tab last read or wrote it. The page hands it back with
/// Save, so a tab whose file was saved since (by another tab, a second read of the path or another program) is
/// noticed, even though the path's own stamp above moved on with that later read or write (R1 stale save).
pub(crate) fn token(st: Option<Stamp>) -> String {
    match st {
        Some(Stamp { len, modified }) => {
            let nanos = modified.and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_nanos()).unwrap_or(0);
            format!("{len}-{nanos}")
        }
        None => "none".into(),
    }
}
/// Tokens waiting for the page, by the ticket it sent with read_file or Save as. Taken once by read_stamp.
static TICKETS: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
fn keep_ticket(ticket: Option<String>, st: Option<Stamp>) {
    if let Some(t) = ticket.filter(|t| !t.is_empty() && t.len() <= 64) {
        let mut g = TICKETS.lock().unwrap_or_else(|e| e.into_inner());
        let m = g.get_or_insert_with(HashMap::new);
        /* tickets nobody collected (a read that failed in the page) never pile up */
        if m.len() > 256 { m.clear(); }
        m.insert(t, token(st));
    }
}
/// The token kept for a ticket sent with read_file or Save as; each is handed out once.
#[tauri::command]
pub fn read_stamp(ticket: String) -> Option<String> {
    TICKETS.lock().unwrap_or_else(|e| e.into_inner()).as_mut()?.remove(&ticket)
}
/// Whether Save must stop because the file is not as this tab knows it: `seen` is the tab's token (from the page), or
/// without one the path's stamp from its last read or write here.
fn stale(target: &Path, seen: Option<&str>, was: Option<Stamp>) -> bool {
    match seen {
        Some(t) => token(stamp(target)) != t,
        None => was.is_some() && stamp(target) != was,
    }
}
/// What each version read or written here held (a hash of its bytes), by its path and token. A size and a time alone can
/// name two different versions (a program that puts the old time back, a drive that keeps whole seconds), so Save also
/// compares what the file holds (PB-A04). Only in this run: for a version it does not know, the token alone decides.
static CONTENTS: Mutex<Option<HashMap<(PathBuf, String), (u64, u64)>>> = Mutex::new(None);
/// How many versions are remembered (some 15 MB at most). Past it the older half goes, not all: a file still open keeps its
/// hash also while a long run saves thousands of others.
const REMEMBERED: usize = 65_536;
/// Two different contents were seen under one token: that token no longer names a version, so Save asks.
const UNSURE: u64 = 0;
fn remember_contents(p: &Path, tok: String, hash: u64) {
    let Ok(real) = std::fs::canonicalize(p) else { return };
    let mut g = CONTENTS.lock().unwrap_or_else(|e| e.into_inner());
    let m = g.get_or_insert_with(HashMap::new);
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let next = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    if m.len() >= REMEMBERED { let mut l: Vec<u64> = m.values().map(|(_, at)| *at).collect(); l.sort_unstable(); let half = l[l.len() / 2]; m.retain(|_, (_, at)| *at > half); }
    m.entry((real, tok)).and_modify(|(h, at)| { if *h != hash { *h = UNSURE } *at = next; }).or_insert((hash, next));
}
/// The hash of a file's bytes, read a megabyte at a time.
pub(crate) fn hash_file(p: &Path) -> std::io::Result<u64> {
    use std::{hash::Hasher, io::Read};
    let (mut f, mut buf, mut h) = (std::fs::File::open(p)?, vec![0u8; 1 << 20], std::collections::hash_map::DefaultHasher::new());
    loop {
        match f.read(&mut buf)? { 0 => return Ok(h.finish()), n => h.write(&buf[..n]) }
    }
}
fn hash_bytes(bytes: &[u8]) -> u64 {
    use std::hash::Hasher;
    let mut h = std::collections::hash_map::DefaultHasher::new();
    h.write(bytes);
    h.finish()
}
/// The version of a file a save was made from: only that version may be replaced by it.
struct Known { token: String, hash: Option<u64> }
impl Known {
    fn of(target: &Path, token: String) -> Self {
        let hash = CONTENTS.lock().unwrap_or_else(|e| e.into_inner()).as_ref().and_then(|m| m.get(&(target.to_path_buf(), token.clone())).map(|(h, _)| *h));
        Known { token, hash }
    }
    fn same_stamp(&self, p: &Path) -> bool { token(stamp(p)) == self.token }
    fn is(&self, p: &Path) -> std::io::Result<bool> {
        if !self.same_stamp(p) { return Ok(false); }
        self.holds(p)
    }
    /// Whether a file (a copy of it, say) holds what the version known held.
    fn holds(&self, p: &Path) -> std::io::Result<bool> {
        match self.hash { None => Ok(true), Some(UNSURE) => Ok(false), Some(h) => Ok(hash_file(p)? == h) }
    }
}
pub(crate) fn may_save(p: &Path) -> Option<(PathBuf, Option<Stamp>)> {
    let c = std::fs::canonicalize(p).ok()?;
    let st = *SAVABLE.lock().unwrap_or_else(|e| e.into_inner()).as_ref()?.get(&c)?;
    Some((c, st))
}
/// A file opened here that is no longer there: matched by its spelling, as the disk cannot resolve it.
fn was_savable(p: &Path) -> bool {
    let Some(want) = spelled(p).map(|s| loose(&s)) else { return false };
    SAVABLE.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|m| m.keys().any(|k| loose(k) == want))
}
/// A file as the save lock knows it: its real full path (the folder resolved on the disk, so a file not written yet
/// is known too), compared without regard to case on Windows. Two spellings of one file (a mapped drive and its
/// network path, "..", a short name, other letter case) are one file here.
pub(crate) fn lock_key(p: &Path) -> String {
    let real = std::fs::canonicalize(p).ok()
        .or_else(|| p.parent().and_then(|d| std::fs::canonicalize(if d.as_os_str().is_empty() { Path::new(".") } else { d }).ok()).zip(p.file_name()).map(|(d, n)| d.join(n)))
        .or_else(|| spelled(p))
        .unwrap_or_else(|| p.to_path_buf());
    loose(&real)
}

/// Held while one file is written; dropping it lets the next save of that file in.
struct SaveLock(String);
impl SaveLock {
    fn take(p: &Path) -> Result<Self, String> {
        let key = lock_key(p);
        let g = SAVING.lock().unwrap_or_else(|e| e.into_inner());
        let (mut g, _) = SAVED.wait_timeout_while(g, SAVE_WAIT, |g| g.as_ref().is_some_and(|s| s.contains(&key))).unwrap_or_else(|e| e.into_inner());
        if !g.get_or_insert_with(HashSet::new).insert(key.clone()) {
            return Err("This file is already being saved. Try again in a moment.".into());
        }
        Ok(SaveLock(key))
    }
}
impl Drop for SaveLock {
    fn drop(&mut self) {
        if let Some(g) = SAVING.lock().unwrap_or_else(|e| e.into_inner()).as_mut() { g.remove(&self.0); }
        SAVED.notify_all();
    }
}

/// Windows: held while a file is swapped in, by one PDFBrick program at a time (the window, the command line, the AI door).
/// ReplaceFile is several steps: two programs in it at once find the file gone for a moment, or put the old one back over
/// the new one. Where it cannot be had, the looks before and after the swap still stand.
/// Elsewhere it is a lock on the file's folder (flock), which leaves no file behind and holds between two people too.
/// It is held for the whole of a write, and by whoever reads a file (shared: see `whole`), so nobody meets half of one.
struct Between(#[cfg(windows)] Option<windows::Win32::Foundation::HANDLE>, #[cfg(not(windows))] #[allow(dead_code)] Option<Held>);
#[cfg(not(windows))]
const BEING_SAVED: &str = "This file is already being saved. Try again in a moment.";
impl Between {
    /// Windows goes on when the turn does not come, as the swap there is looked at before and after. Elsewhere a file may be
    /// written in place: never while somebody else is at it. (A drive that knows no such lock gives none, and does not stop.)
    fn turn(p: &Path) -> Result<Self, String> {
        #[cfg(windows)]
        return Ok(Self::take(p));
        #[cfg(not(windows))]
        Held::wait(p, libc::LOCK_EX, 120).map(Between).map_err(|_| BEING_SAVED.into())
    }
    #[cfg(windows)]
    fn take(p: &Path) -> Self {
        use windows::Win32::Foundation::{CloseHandle, WAIT_ABANDONED, WAIT_OBJECT_0};
        use windows::Win32::System::Threading::{CreateMutexW, WaitForSingleObject};
        let name: Vec<u16> = format!("Local\\PDFBrick-save-{:x}", hash_bytes(lock_key(p).to_lowercase().as_bytes())).encode_utf16().chain([0]).collect();
        let Ok(h) = (unsafe { CreateMutexW(None, false, windows::core::PCWSTR(name.as_ptr())) }) else { return Between(None) };
        /* (a program that ended while it held this leaves it to the next one: abandoned) */
        let got = unsafe { WaitForSingleObject(h, 30_000) };
        if got == WAIT_OBJECT_0 || got == WAIT_ABANDONED { return Between(Some(h)); }
        let _ = unsafe { CloseHandle(h) };
        Between(None)
    }
}
#[cfg(windows)]
impl Drop for Between {
    fn drop(&mut self) {
        if let Some(h) = self.0.take() { unsafe { let _ = windows::Win32::System::Threading::ReleaseMutex(h); let _ = windows::Win32::Foundation::CloseHandle(h); } }
    }
}

/// A lock (flock) on an open file or folder. Let go of by saying so, not only by closing it: a program being started at that
/// moment has a copy of everything open here for an instant, and the lock stayed with that copy.
#[cfg(not(windows))]
struct Held(std::fs::File);
#[cfg(not(windows))]
impl Held {
    /// Err at once when somebody else has it.
    fn now(p: &Path, how: libc::c_int) -> std::io::Result<Held> {
        use std::os::fd::AsRawFd;
        let f = std::fs::File::open(p)?;
        if unsafe { libc::flock(f.as_raw_fd(), how | libc::LOCK_NB) } == 0 { Ok(Held(f)) } else { Err(std::io::Error::last_os_error()) }
    }
    /// The lock on a file's folder, waited for; None on a drive that knows no such lock, Err when the time is over.
    fn wait(p: &Path, how: libc::c_int, secs: u64) -> Result<Option<Held>, ()> {
        /* (the folder the file really is in, also when it is reached through a link) */
        let real = std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
        let Some(dir) = real.parent().map(|d| if d.as_os_str().is_empty() { Path::new(".") } else { d }) else { return Ok(None) };
        let until = std::time::Instant::now() + std::time::Duration::from_secs(secs);
        loop {
            match Held::now(dir, how) {
                Ok(h) => return Ok(Some(h)),
                Err(e) if e.raw_os_error() != Some(libc::EWOULDBLOCK) => return Ok(None),
                Err(_) if std::time::Instant::now() > until => return Err(()),
                Err(_) => std::thread::sleep(std::time::Duration::from_millis(10)),
            }
        }
    }
}
#[cfg(not(windows))]
impl Drop for Held {
    fn drop(&mut self) { use std::os::fd::AsRawFd; unsafe { libc::flock(self.0.as_raw_fd(), libc::LOCK_UN); } }
}

/// Linux: held while a file is read. A save that writes into the file itself (write_into) is waited for, so half a file is
/// never taken for the whole; one that goes on and on is said. (Another file of the folder being saved for that long is no
/// reason to refuse this one.)
#[cfg(target_os = "linux")]
fn whole(p: &Path) -> std::io::Result<Option<Held>> {
    match Held::wait(p, libc::LOCK_SH, if cfg!(test) { 1 } else { 60 }) {
        Ok(h) => Ok(h),
        Err(()) if !kept_beside(&std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())).is_empty() => Err(std::io::Error::other(BEING_SAVED)),
        Err(()) => Ok(None),
    }
}
/// Linux: the writes going on in this program, so that closing it waits for them: ended half way, one that writes into the
/// file itself leaves it damaged. Once it is ending (`true`) no other begins.
#[cfg(target_os = "linux")]
static WRITES: (Mutex<(usize, bool)>, std::sync::Condvar) = (Mutex::new((0, false)), std::sync::Condvar::new());
#[cfg(target_os = "linux")]
thread_local! { static WRITING_HERE: std::cell::Cell<usize> = const { std::cell::Cell::new(0) }; }
#[cfg(target_os = "linux")]
struct Writing;
#[cfg(target_os = "linux")]
impl Writing {
    /// (a write that is part of one already going on, on the same thread, is let through: that one has to come to its end)
    fn begin() -> Result<Writing, String> {
        let mut g = WRITES.0.lock().unwrap_or_else(|e| e.into_inner());
        if g.1 && WRITING_HERE.get() == 0 { return Err("PDFBrick is closing, so nothing was saved.".into()); }
        g.0 += 1;
        WRITING_HERE.set(WRITING_HERE.get() + 1);
        Ok(Writing)
    }
}
#[cfg(target_os = "linux")]
impl Drop for Writing { fn drop(&mut self) { WRITING_HERE.set(WRITING_HERE.get().saturating_sub(1)); WRITES.0.lock().unwrap_or_else(|e| e.into_inner()).0 -= 1; WRITES.1.notify_all(); } }
/// Waits until no write goes on (ten minutes at most: a drive can stop answering). `ending`: and none begins after.
#[cfg(target_os = "linux")]
pub fn writes_done(ending: bool) {
    let g = WRITES.0.lock().unwrap_or_else(|e| e.into_inner());
    let (mut g, _) = WRITES.1.wait_timeout_while(g, std::time::Duration::from_secs(600), |g| g.0 > 0).unwrap_or_else(|e| e.into_inner());
    if ending { g.1 = true; }
}
/// The page asks this before it closes the window: answered once every write has ended (Linux; elsewhere at once, as a file
/// is only ever swapped in there).
#[tauri::command]
pub async fn saves_done() -> Result<(), String> {
    #[cfg(target_os = "linux")]
    return off_thread(|| { writes_done(false); Ok(()) }).await;
    #[cfg(not(target_os = "linux"))]
    Ok(())
}

/// Which save is the newer: the page numbers each as it takes the content (x-turn: its session, a dot, the number). The
/// order they arrive or end in says nothing (a large project, a slow disk, a dialog left open). A page loaded again
/// numbers from one: a session heard of later is newer than any before it. Each page names its session as it starts
/// (saves_from), so a page is as old as it is, not as its first save.
#[derive(Clone, Copy, PartialEq, PartialOrd, Debug)]
struct Turn { session: u64, n: u64 }
#[derive(Default)]
struct Turns { sessions: HashMap<String, u64>, last: HashMap<String, (Turn, String)> }
static TURNS: Mutex<Option<Turns>> = Mutex::new(None);
fn turns<R>(f: impl FnOnce(&mut Turns) -> R) -> R { f(TURNS.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(Turns::default)) }
/// The turn a request names, noted as it arrives.
fn turn_of(request: &Request<'_>) -> Option<Turn> { header(request, "x-turn").and_then(parse_turn) }
fn parse_turn(s: &str) -> Option<Turn> {
    let (session, n) = s.split_once('.')?;
    if session.is_empty() || session.len() > 32 { return None; }
    let n = n.parse().ok()?;
    turns(|t| { let next = t.sessions.len() as u64; Some(Turn { session: *t.sessions.entry(session.to_string()).or_insert(next), n }) })
}
/// A page has started: its saves are newer than those of the pages before it, and older than those of a page after it.
#[tauri::command]
pub fn saves_from(session: String) { let _ = parse_turn(&format!("{session}.0")); }
/// Said when a newer save of the file is already in its place. Only with the file's SaveLock held.
const OLDER: &str = "A newer save of this file is already in its place, so this older one was not written over it.";
fn not_older(target: &Path, turn: Option<Turn>) -> Result<(), String> {
    let key = lock_key(target);
    if turn.is_some_and(|x| turns(|t| t.last.get(&key).is_some_and(|(last, _)| x < *last))) { Err(OLDER.into()) } else { Ok(()) }
}
/// A save that is in its place: the newest of its file, and how it left it.
fn landed(target: &Path, turn: Option<Turn>) {
    let (key, now) = (lock_key(target), token(stamp(target)));
    turns(|t| {
        if t.last.len() > 4096 { t.last.clear(); }
        if let Some(x) = turn { t.last.insert(key, (x, now)); } else if let Some(l) = t.last.get_mut(&key) { l.1 = now; }
    });
}
/// Whether what a file holds now is what a save from here left in it.
fn ours(target: &Path) -> bool { let key = lock_key(target); let now = token(stamp(target)); turns(|t| t.last.get(&key).is_some_and(|(_, left)| *left == now)) }

/// File types PDFBrick opens. The right-click menu is added for these only.
pub const OPENS: &[&str] = &["pdf", "docx", "pptx", "xlsx", "xlsm", "csv", "tsv", "md", "markdown", "json", "png", "jpg", "jpeg", "vsdx", "drawio", "dio", "excalidraw", "svg", "mmd", "mermaid", "webp", "gif", "bmp", "avif", "ico", "rtf", "odt", "ods", "pcap", "pcapng", "cap", "brick", "brickweb", "wacz", "warc", "ics", "vcf", "epub", "mobi", "azw", "azw3", "prc", "eml", "mbox", "html", "htm", "xhtml", "mhtml", "mht", "opml", "ged", "cbz", "ofx", "qfx", "qif", "camt", "camt053", "gpx", "kml", "geojson", "bib", "ris", "fasta", "fa", "fna", "faa", "ffn", "sav", "zsav", "dta", "srt", "vtt", "stl", "obj", "glb", "dxf", "dcm", "dicom", "heic", "heif", "hif", "psd", "psb", "cr2", "cr3", "nef", "nrw", "arw", "srf", "sr2", "dng", "orf", "rw2", "raf", "pef", "srw", "3fr", "iiq", "erf", "kdc", "mrw", "x3f", "ipynb", "parquet", "sqlite", "sqlite3", "db3", "har", "graphml", "gexf"];
/// Opened from PDFBrick (its Open window lists these too), but not offered in a right-click menu.
pub const NOT_IN_MENU: &[&str] = &["doc", "dot", "xls", "xlt", "ppt", "pps", "pot", "txt", "text", "log", "cfg", "conf", "config", "ini", "toml", "yaml", "yml", "env", "properties", "sh", "bash", "zsh", "ps1", "bat", "cmd", "py", "js", "mjs", "ts", "tsx", "jsx", "css", "scss", "sql", "go", "rs", "java", "c", "h", "cpp", "hpp", "cs", "rb", "php", "pl", "lua", "r", "swift", "kt", "tf", "diff", "patch", "tex", "rst", "adoc", "odp", "tif", "tiff"];
/// Opened only when the contents say what they are (never in Explorer's menu).
pub const BY_CONTENT: &[&str] = &["xml"];
/// Files of Office 97 to 2003: opened as an editable copy, and not offered in Explorer's menu.
pub const OLD_OFFICE: &[&str] = &["doc", "dot", "xls", "xlt", "ppt", "pps", "pot"];
/// Files PDFBrick is offered for in Windows' "Open with" (for a PC without Office or another app for them), with the
/// name Windows shows. Each shows PDFBrick's own icon for its kind when PDFBrick opens it (reader::file_icon).
#[cfg_attr(not(windows), allow(dead_code))]
pub const BACKUP_OPENS: &[(&str, &str)] = &[("docx", "Word document"), ("pptx", "PowerPoint presentation"), ("xlsx", "Excel workbook"), ("xlsm", "Excel workbook"), ("csv", "CSV table"), ("md", "Markdown document"), ("sqlite", "SQLite database"), ("sqlite3", "SQLite database"), ("db3", "SQLite database"), ("brick", "PDFBrick project"), ("brickweb", "WebBrick website")];
/// Types saved back in place by Ctrl+S: PDFs, and the Word, PowerPoint and Excel files PDFBrick opens and writes again
/// (office/origin.ts). Each is checked to be what its name says before it is written.
/// EPUB and zip: books and LaTeX folders Publish made, written again by Rebuild (zip packages, checked as such).
/// CSV and TSV: a table opened in Sheets, saved back as text (checked to be text).
pub const SAVES_IN_PLACE: &[&str] = &["pdf", "docx", "pptx", "xlsx", "html", "htm", "epub", "zip", "csv", "tsv"];
/// Text files the code editor writes back in place (src/code/editor.ts). Not the ones a PC runs when they are opened (bat,
/// ps1, js, sh, py...): the page never writes over those by itself, only where the person points in Save as.
const TEXT_IN_PLACE: &[&str] = &["txt", "text", "log", "cfg", "conf", "config", "ini", "toml", "yaml", "yml", "env", "properties", "ts", "tsx", "jsx", "css", "scss", "sql", "go", "rs", "java", "c", "h", "cpp", "hpp", "cs", "r", "swift", "kt", "tf", "dockerfile", "gitignore", "diff", "patch", "tex", "rst", "adoc"];
/// Whether files with this ending are written back in place.
fn in_place(ext: &str) -> bool { SAVES_IN_PLACE.contains(&ext) || TEXT_IN_PLACE.contains(&ext) }
/// Types that "Combine into one PDF" accepts (pages and pictures).
#[cfg_attr(not(windows), allow(dead_code))]
pub const COMBINES: &[&str] = &["pdf", "png", "jpg", "jpeg"];
/// Types that "Convert to PDF" accepts (everything that is not already a PDF).
#[cfg_attr(not(windows), allow(dead_code))]
/// The types Explorer offers "Edit with PDFBrick Web Studio" for: a web page, opened for editing as a page.
pub const STUDIO: &[&str] = &["html", "htm"];
/// The types Explorer offers "Markdown with PDFBrick" for (the ones src/formats/to-markdown.ts reads).
#[cfg_attr(not(windows), allow(dead_code))]
pub const MARKDOWNS: &[&str] = &["pdf", "docx", "doc", "rtf", "odt", "pptx", "ppt", "xlsx", "xlsm", "xls", "ods", "odp", "csv", "tsv", "html", "htm", "xhtml", "mhtml", "mht", "epub", "mobi", "azw", "azw3", "prc", "eml", "mbox", "ipynb", "ics", "vcf", "srt", "vtt", "png", "jpg", "jpeg", "webp", "gif", "bmp", "json", "xml", "txt", "log", "yaml", "yml", "toml", "ini", "cfg", "conf", "zip", "mp4", "m4v", "mov", "webm", "svg", "avif", "psd", "cbz", "vsdx", "dxf", "opml", "ged", "gpx", "kml", "geojson", "har", "pcap", "pcapng", "cap", "parquet", "sqlite", "sqlite3", "db3", "sav", "dta", "bib", "ris", "ofx", "qfx", "qif", "camt", "graphml", "gexf", "mmd", "sql", "py", "js", "ts", "css", "sh", "ps1", "bat"];
pub const CONVERTS: &[&str] = &["docx", "pptx", "xlsx", "xlsm", "csv", "tsv", "png", "jpg", "jpeg"];

const MAX_BYTES: u64 = 512 * 1024 * 1024;

fn opens(ext: &str) -> bool {
    OPENS.contains(&ext) || OLD_OFFICE.contains(&ext) || BY_CONTENT.contains(&ext)
}

/// Every type the Open window lists.
fn in_open_window(ext: &str) -> bool { opens(ext) || NOT_IN_MENU.contains(&ext) }

fn ext_of(path: &str) -> String {
    Path::new(path).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase()
}

/// The arguments PDFBrick was started with: an optional --combine, --convert, --markdown or --studio, then file paths.
/// (Markdown reads kinds the window does not open by themselves, a ZIP or a log: taken only with its flag. Linux offers
/// programs by what a file is, not by its ending, so every file is taken there and one that does not open is said. A file
/// given by its name alone may be any type the Open window lists.)
pub fn file_args(args: impl IntoIterator<Item = String>) -> Vec<String> {
    let args: Vec<String> = args.into_iter().collect();
    let mut md = args.iter().any(|a| a == "--markdown");
    /* (the Store's copy can be made the app that opens such a file: a double-click on it says no more than its name) */
    let only_md = |a: &String| !a.starts_with('-') && !opens(&ext_of(a)) && MARKDOWNS.contains(&ext_of(a).as_str());
    let mut first = None;
    if !cfg!(target_os = "linux") && !args.iter().any(|a| a.starts_with("--") || opens(&ext_of(a))) && args.iter().any(only_md) { md = true; first = Some("--markdown".to_string()); }
    let alone = first.is_none() && !args.iter().any(|a| matches!(a.as_str(), "--combine" | "--convert" | "--markdown" | "--studio"));
    first.into_iter().chain(args)
        .filter(|a| matches!(a.as_str(), "--combine" | "--convert" | "--markdown" | "--studio") || (!a.starts_with('-') && (cfg!(target_os = "linux") && !a.is_empty() || opens(&ext_of(a)) || alone && in_open_window(&ext_of(a)) || md && MARKDOWNS.contains(&ext_of(a).as_str()))))
        .collect()
}

/// The files (and flag) this start was given. Linux: with their full paths, as Recent keeps them ("report.pdf" typed in a
/// terminal is another file, or none, from another folder).
pub fn startup_args() -> Vec<String> {
    let args = file_args(std::env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned()));
    if !cfg!(target_os = "linux") { return args; }
    args.into_iter().map(|a| if a.starts_with("--") { a } else { std::path::absolute(&a).map(|p| p.to_string_lossy().into_owned()).unwrap_or(a) }).collect()
}

/// Files a second launch handed over before the page was listening for them (Some while it is not yet): kept here and
/// sent once it asks for `startup_paths`, so files opened during start-up are not lost.
static WAITING: Mutex<Option<Vec<Vec<String>>>> = Mutex::new(Some(Vec::new()));

/// Hands a second launch's files to the page, or keeps them until the page is listening.
pub fn hand_over(app: &tauri::AppHandle, files: Vec<String>) {
    use tauri::Emitter;
    if let Some(q) = WAITING.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        q.push(files);
        return;
    }
    let _ = app.emit("open-args", files);
}

/// The page asks this once it listens for "open-args": the files this start was given are returned, and any a second
/// launch handed over in the meantime are sent to it now.
#[tauri::command]
pub fn startup_paths(app: tauri::AppHandle) -> Vec<String> {
    use tauri::Emitter;
    let waiting = WAITING.lock().unwrap_or_else(|e| e.into_inner()).take().unwrap_or_default();
    for files in waiting {
        let _ = app.emit("open-args", files);
    }
    startup_args()
}

/// Files the person chose: the files PDFBrick was started with (Explorer's right-click menu, "Open with"), the files
/// a second launch handed over, the files picked in the open dialog (opened here, so the page never names them), the
/// files dropped on the window, and the files saved with Save as. Only these (and files inside the folders added to
/// folder search) can be read by `read_file`, so a script in the page cannot read any other file on the PC. The list
/// is kept in the app's data folder, so Recent, pinned tabs and the reading library still open the same files after a
/// restart. Paths are kept resolved (no "..", no links, the case as on disk), newest last.
/// `handed` keeps the spelling of a path that was handed over but cannot be found (a right-click on a file deleted
/// since, a shortcut to a moved file), so reading it says "not found"; only for this run, and never read from the disk.
/// `unkept`: those in `list` that a cleared Recent (or pinned tabs, or library) named: readable until PDFBrick closes, as
/// one may be open, and no longer written down.
struct Granted { list: Vec<PathBuf>, handed: Vec<PathBuf>, unkept: std::collections::HashSet<PathBuf>, store: Option<PathBuf>, first_run: bool }
static GRANTED: Mutex<Option<Granted>> = Mutex::new(None);
const MAX_GRANTED: usize = 2000;

impl Granted {
    fn load(store: Option<PathBuf>) -> Self {
        let list = store.as_ref().and_then(|s| std::fs::read_to_string(s).ok()).and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok());
        // no list yet: the first start of a version that keeps one (see import_recent)
        let first_run = list.is_none();
        Granted { list: list.unwrap_or_default().into_iter().map(PathBuf::from).collect(), handed: Vec::new(), unkept: Default::default(), store, first_run }
    }
    fn add(&mut self, paths: impl IntoIterator<Item = PathBuf>) {
        let mut changed = false;
        for p in paths {
            let Ok(c) = std::fs::canonicalize(&p) else {
                if let Some(s) = spelled(&p) {
                    self.handed.retain(|x| x != &s);
                    self.handed.push(s);
                    if self.handed.len() > MAX_GRANTED { self.handed.remove(0); }
                }
                continue;
            };
            if !c.is_file() { continue; }
            self.list.retain(|x| x != &c);
            self.unkept.remove(&c);
            self.list.push(c);
            changed = true;
        }
        if self.list.len() > MAX_GRANTED {
            let extra = self.list.len() - MAX_GRANTED;
            self.list.drain(..extra);
        }
        if changed { let _ = self.save(); }
    }
    /// The page's lists were cleared: only what the others still name (`keep`) stays written down.
    fn forget(&mut self, keep: &std::collections::HashSet<String>) -> Result<(), String> {
        self.unkept = self.list.iter().filter(|x| !keep.contains(&loose(x))).cloned().collect();
        self.save()
    }
    /// Those paths as the list has them (one whose file is away for now, by its spelling). It asks the disk, so it is done
    /// before the list is locked.
    fn as_listed(paths: &[PathBuf]) -> std::collections::HashSet<String> { paths.iter().filter_map(|p| std::fs::canonicalize(p).ok().or_else(|| spelled(p))).map(|p| loose(&p)).collect() }
    /// A file renamed in Your files is the one the person chose, under its new name.
    fn moved(&mut self, from: &Path, to: &Path) {
        let Some(at) = self.list.iter().position(|x| x == from) else { return };
        self.list[at] = to.to_path_buf();
        if self.unkept.remove(from) { self.unkept.insert(to.to_path_buf()); }
        let _ = self.save();
    }
    /// Opened again: it counts as new, so a pinned file is not the first to leave a full list. (Written only when it has
    /// become one of the older ones.)
    fn used(&mut self, real: &Path) {
        if self.list.len() < MAX_GRANTED / 2 { return; }
        let Some(i) = self.list.iter().position(|x| x == real).filter(|i| *i < self.list.len() / 2) else { return };
        let p = self.list.remove(i);
        self.list.push(p);
        let _ = self.save();
    }
    #[cfg_attr(not(test), allow(dead_code))]
    fn has(&self, p: &Path) -> bool {
        std::fs::canonicalize(p).is_ok_and(|c| self.holds(&c))
    }
    /// A path already resolved: no disk call, so it may be asked while the list is locked.
    fn holds(&self, real: &Path) -> bool { self.list.iter().any(|x| x == real) }
    /// A file that was chosen but cannot be found now (moved or deleted since), or a path that was handed over but
    /// could not be found then: matched by its spelling, as the disk cannot resolve it.
    fn had(&self, p: &Path) -> bool {
        let Some(want) = spelled(p).map(|s| loose(&s)) else { return false };
        self.list.iter().chain(&self.handed).any(|x| loose(x) == want)
    }
    fn save(&self) -> Result<(), String> {
        let Some(store) = &self.store else { return Ok(()) };
        let list: Vec<String> = self.list.iter().filter(|p| !self.unkept.contains(*p)).map(|p| p.to_string_lossy().into_owned()).collect();
        /* swapped in whole: a crash mid-write never leaves an empty or cut list (which reads as none, a first start) */
        write_atomic(store, serde_json::to_string(&list).map_err(|e| e.to_string())?.as_bytes())
    }
}

fn granted_store(app: &tauri::AppHandle) -> Option<PathBuf> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join("granted-files.json"))
}

fn with_granted<R>(app: &tauri::AppHandle, f: impl FnOnce(&mut Granted) -> R) -> R {
    let mut g = GRANTED.lock().unwrap_or_else(|e| e.into_inner());
    f(g.get_or_insert_with(|| Granted::load(granted_store(app))))
}

/// Lets the page read these files: the person chose them (see `Granted`).
pub fn grant(app: &tauri::AppHandle, paths: impl IntoIterator<Item = PathBuf>) {
    with_granted(app, |g| g.add(paths));
}

/// The file paths among the arguments a start or a second launch was given (not the --combine or --convert flag).
pub fn grant_args(app: &tauri::AppHandle, args: &[String]) {
    grant(app, args.iter().filter(|a| !a.starts_with("--")).map(PathBuf::from));
}

/// The open dialog, opened here so the files it returns are known to be the person's choice. Returns their paths.
#[tauri::command]
pub async fn pick_files(app: tauri::AppHandle, multiple: bool) -> Result<Vec<String>, String> {
    let exts: Vec<&str> = OPENS.iter().chain(BY_CONTENT).chain(NOT_IN_MENU).copied().collect();
    /* (GTK shows only names that match to the letter: REPORT.PDF and a camera's IMG_1.JPG too) */
    #[cfg(target_os = "linux")]
    let exts: Vec<String> = exts.into_iter().flat_map(|e| [e.to_string(), e.to_uppercase()]).collect();
    let Some(one) = one_window(&app) else { return Ok(Vec::new()) };
    #[cfg(target_os = "linux")]
    let exts: Vec<&str> = exts.iter().map(String::as_str).collect();
    let dialog = file_dialog(&app).add_filter("Files PDFBrick opens", &exts);
    let chosen = if multiple { dialog.blocking_pick_files().unwrap_or_default() } else { dialog.blocking_pick_file().into_iter().collect() };
    drop(one);
    let paths: Vec<PathBuf> = chosen.into_iter().filter_map(|f| f.into_path().ok()).collect();
    grant(&app, paths.iter().cloned());
    Ok(paths.into_iter().map(|p| p.to_string_lossy().into_owned()).collect())
}

/// Once, on the first start of a version that keeps the list of chosen files: the files the person opened before
/// (Recent, pinned tabs, the reading library), which the page remembers, are added so they still open. Refused at any
/// other time, so the page cannot add files later.
#[tauri::command]
pub fn import_recent(app: tauri::AppHandle, paths: Vec<String>) {
    with_granted(&app, |g| {
        if !g.first_run { return; }
        g.first_run = false;
        g.add(paths.into_iter().take(MAX_GRANTED).filter(|p| in_open_window(&ext_of(p))).map(PathBuf::from));
        // written even when nothing was added, so the next start is not a first start
        let _ = g.save();
    });
}
/// Recent, the pinned tabs or the reading library was cleared: the list of files that may be opened again keeps only those
/// the page still names (`keep`). It can only get shorter.
#[tauri::command]
pub async fn forget_opened(app: tauri::AppHandle, keep: Vec<String>) -> Result<(), String> {
    off_thread(move || { let keep = Granted::as_listed(&keep.into_iter().map(PathBuf::from).collect::<Vec<_>>()); with_granted(&app, |g| g.forget(&keep)) }).await
}
/// A file renamed in Your files.
pub(crate) fn opened_renamed(app: &tauri::AppHandle, from: &Path, to: &Path) { with_granted(app, |g| g.moved(from, to)); }

/// In a development build only: the folder of test files the end-to-end scripts open (tools/e2e/README.md).
fn test_file(p: &Path) -> bool {
    if !cfg!(debug_assertions) { return false; }
    let Some(dir) = std::env::var_os("PDFBRICK_TEST_DIR").and_then(|d| std::fs::canonicalize(d).ok()) else { return false };
    std::fs::canonicalize(p).is_ok_and(|c| c.starts_with(dir))
}

/// Reads one file the person chose (right-click, Recent or the open dialog). Only the types
/// PDFBrick opens, only regular files, and at most 512 MB.
/// async: a command without it runs on the window's thread, and reading a large file there froze the window.
#[tauri::command]
pub async fn read_file(app: tauri::AppHandle, path: String, ticket: Option<String>) -> Result<Response, String> {
    off_thread(move || read_chosen(&app, &path, ticket)).await
}

fn read_chosen(app: &tauri::AppHandle, path: &str, ticket: Option<String>) -> Result<Response, String> {
    const GONE: &str = "The file was not found. It may have been moved or deleted.";
    /* (a ZIP or a log is read to be made into Markdown; like every file, only one the person chose) */
    /* (a name in no known alphabet, as an old ZIP can leave one: what the page has of it is not the file's name) */
    if cfg!(target_os = "linux") && path.contains('\u{fffd}') { return Err("The name of this file has letters that cannot be read. Rename the file, then open it again.".into()); }
    if !in_open_window(&ext_of(path)) && !MARKDOWNS.contains(&ext_of(path).as_str()) {
        return Err("PDFBrick does not open this type of file.".into());
    }
    let p = Path::new(path);
    // "not chosen" is decided first, so a path that was never chosen gets the same answer whether it exists or not
    // (the page cannot use this to learn which files are on the PC). A chosen file that is gone (a Recent entry moved
    // or deleted since) or a path handed over that could not be found (see `Granted::handed`) says "not found".
    let real = std::fs::canonicalize(p).ok();
    let found = real.is_some();
    /* (the file it led to when it was checked is the one read, even if a link in the path is changed meanwhile) */
    let p = real.as_deref().unwrap_or(p);
    let chosen = if found { chosen(app, p) } else { with_granted(app, |g| g.had(p)) };
    if !chosen {
        return Err("PDFBrick opens only files you choose. Open it with Open, or drag it onto the window.".into());
    }
    if !found {
        return Err(GONE.into());
    }
    let meta = std::fs::metadata(p).map_err(|_| GONE.to_string())?;
    if !meta.is_file() {
        return Err("That is not a file.".into());
    }
    let (bytes, real, st) = read_opened(p, MAX_BYTES, |real| real == p || self::chosen(app, real))?;
    with_granted(app, |g| g.used(&real));
    if in_place(&ext_of(path)) {
        remember_contents(&real, token(Some(st)), hash_bytes(&bytes));
        keep_ticket(ticket, Some(st));
        allow_save_as(real, Some(st));
    }
    Ok(Response::new(bytes))
}

/// A file's bytes, where the file that was opened really is, and its stamp, all from one open file (PB-A06): the path
/// may lead to another file by the time it is opened, and a file can grow after it is measured. `may` says whether the
/// file that was opened may be read; at most `max` bytes are, counted while they are read. The stamp is taken before
/// the read: a change made while it is read makes the next Save ask, never pass.
fn read_opened(p: &Path, max: u64, may: impl FnOnce(&Path) -> bool) -> Result<(Vec<u8>, PathBuf, Stamp), String> {
    let no = |e: std::io::Error| format!("The file could not be read: {e}");
    let f = std::fs::File::open(p).map_err(no)?;
    let real = opened_path(&f, p).map_err(no)?;
    if !may(&real) {
        return Err("PDFBrick opens only files you choose. Open it with Open, or drag it onto the window.".into());
    }
    #[cfg(target_os = "linux")]
    let _whole = whole(&real).map_err(|e| e.to_string())?;
    let m = f.metadata().map_err(no)?;
    if !m.is_file() { return Err("That is not a file.".into()); }
    let bytes = read_open_at_most(f, max).map_err(no)?.ok_or("The file is larger than 512 MB.")?;
    Ok((bytes, real, stamp_of(&m)))
}

/// Runs blocking file work (reads and writes of up to 512 MB, a network drive that is slow to answer) on a thread
/// kept for that, not on the async runtime's few threads, which other commands share.
pub(crate) async fn off_thread<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| format!("The file work stopped unexpectedly: {e}"))?
}

/// A file the page may read: chosen (see `Granted`), inside a folder added to folder search, or a test file.
pub(crate) fn chosen(app: &tauri::AppHandle, p: &Path) -> bool {
    /* the disk is asked before the list is locked: a share that stopped answering held the lock, and with it every
       other file command, for as long as the share took */
    let real = std::fs::canonicalize(p).ok();
    real.as_deref().is_some_and(|c| with_granted(app, |g| g.holds(c))) || crate::index::in_search_folder(app, p) || test_file(p)
}

/// A path made full, with `.` and `..` worked out from its spelling alone (the disk is not asked), in the form
/// `canonicalize` gives (on Windows with the \\?\ prefix), so it compares with the resolved paths kept in `Granted`.
fn spelled(p: &Path) -> Option<PathBuf> {
    let mut out = unprefixed(p)?;
    /* the deepest folder that is still there is asked of the disk, so a short name (RUNNER~1), a link or a mapped
       drive in it reads as `canonicalize` gives it; the rest, gone, is kept as spelled */
    let mut base = out.clone();
    let mut rest = Vec::new();
    while !base.exists() {
        let Some(name) = base.file_name().map(|n| n.to_os_string()) else { break };
        rest.push(name);
        if !base.pop() { break; }
    }
    if let Ok(real) = std::fs::canonicalize(&base) {
        out = rest.into_iter().rev().fold(real, |p, n| p.join(n));
    }
    Some(prefixed(out))
}
/// A path made full, with `.` and `..` worked out from its spelling alone: the disk is not asked at all.
fn lexical(p: &Path) -> Option<PathBuf> { unprefixed(p).map(prefixed) }
fn unprefixed(p: &Path) -> Option<PathBuf> {
    use std::path::Component;
    let mut out = PathBuf::new();
    for c in std::path::absolute(p).ok()?.components() {
        match c {
            Component::ParentDir => { out.pop(); }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    Some(out)
}
/// On Windows, the \\?\ form `canonicalize` gives.
fn prefixed(out: PathBuf) -> PathBuf {
    #[cfg(windows)]
    {
        let s = out.to_string_lossy().into_owned();
        if !s.starts_with(r"\\?\") {
            return PathBuf::from(match s.strip_prefix(r"\\") { Some(unc) => format!(r"\\?\UNC\{unc}"), None => format!(r"\\?\{s}") });
        }
    }
    out
}

/// A path as compared: on Windows the case of its letters does not matter.
pub(crate) fn loose(p: &Path) -> String {
    let s = p.to_string_lossy();
    if cfg!(windows) { s.to_lowercase() } else { s.into_owned() }
}

/// A file's real full path (links, `..` and a mapped drive worked out to the network path), so the page knows two
/// spellings of one file as one and never opens it in two tabs (each would save over the other's work). Only a file
/// the page may read is looked up on the disk; any other path gets its spelled-out form whether it exists or not, so
/// this never tells the page which files are on the PC.
/// Off the window with a time limit: a share that stopped answering gives the spelled-out key, never a held window.
#[tauri::command]
pub async fn file_key(app: tauri::AppHandle, path: String) -> Option<String> {
    let fallback = unchosen_key(Path::new(&path)).map(|c| c.to_string_lossy().into_owned());
    crate::limits::within(crate::limits::LOOK, fallback, move || {
        let p = Path::new(&path);
        let real = if chosen(&app, p) { std::fs::canonicalize(p).ok() } else { None };
        real.or_else(|| unchosen_key(p)).map(|c| c.to_string_lossy().into_owned())
    }).await
}
/// The key of a path the page may not read: from its spelling alone. `spelled` asks the disk for the deepest folder
/// that is there, and the case and long names it gives back would tell the page which folders and files exist.
fn unchosen_key(p: &Path) -> Option<PathBuf> { lexical(p) }

/// Windows' device names (CON, PRN, AUX, NUL, CONIN$, CONOUT$, CLOCK$, COM0-9, LPT0-9, also with ¹ ² ³): a file by one of these names, with any
/// ending and in any case ("nul.pdf", "Com1.tar.gz", "AUX .pdf"), is not a file but the device, so what is written to
/// it is lost.
pub(crate) fn device_name(name: &str) -> bool {
    let base = name.split('.').next().unwrap_or("").trim_end_matches(' ').to_ascii_uppercase();
    if matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$" | "CLOCK$") { return true; }
    let Some(n) = base.strip_prefix("COM").or_else(|| base.strip_prefix("LPT")) else { return false };
    let mut c = n.chars();
    matches!((c.next(), c.next()), (Some('0'..='9' | '¹' | '²' | '³'), None))
}

/// A file name that is safe to write on Windows: dots and spaces at the end (which Windows drops, so the file would
/// land under another name) are taken off, and a device name gets "_" after its first part ("CON.pdf" → "CON_.pdf").
pub(crate) fn safe_name(name: &str) -> String {
    let t = name.trim_end_matches(['.', ' ']);
    if !device_name(t) { return t.to_string(); }
    let i = t.find('.').unwrap_or(t.len());
    format!("{}_{}", t[..i].trim_end_matches(' '), &t[i..])
}

#[cfg(windows)]
mod menu {
    use super::{COMBINES, CONVERTS, MARKDOWNS, OPENS, STUDIO};
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    const BASE: &str = r"Software\Classes\SystemFileAssociations";

    fn verbs() -> Vec<(&'static str, &'static str, &'static str, &'static [&'static str])> {
        vec![
            ("PDFBrick.open", "Open with PDFBrick", "", OPENS),
            ("PDFBrick.combine", "Combine into one PDF with PDFBrick", "--combine ", COMBINES),
            ("PDFBrick.convert", "Convert to PDF with PDFBrick", "--convert ", CONVERTS),
            ("PDFBrick.markdown", "Markdown with PDFBrick", "--markdown ", MARKDOWNS),
            ("PDFBrick.studio", "Edit with PDFBrick Web Studio", "--studio ", STUDIO),
        ]
    }

    pub fn set(enable: bool) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let exe = exe.to_string_lossy().to_string();
        let mut stayed = Ok(());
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
                    /* (one that cannot be removed is said, and the others still go) */
                    stayed = stayed.and(gone(hkcu.delete_subkey_all(&key)));
                }
            }
        }
        stayed
    }
    /// An entry that was not there is gone too.
    pub(super) fn gone(removed: std::io::Result<()>) -> Result<(), String> {
        match removed { Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()), _ => Ok(()) }
    }
}

#[cfg(windows)]
mod reader {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    use super::BACKUP_OPENS;

    const PROGID: &str = r"Software\Classes\PDFBrick.pdf";
    const CAPS: &str = r"Software\PDFBrick\Capabilities";

    /// The icon Explorer shows for a file PDFBrick opens: the one for its kind (installed beside the program, in
    /// filetypes), else PDFBrick's.
    fn file_icon(exe: &str, ext: &str) -> String {
        let kind = match ext {
            "pdf" => "pdf", "docx" => "docx", "pptx" => "pptx", "xlsx" | "xlsm" => "xlsx", "csv" => "csv", "md" => "md",
            "sqlite" | "sqlite3" | "db3" => "db", "brick" | "brickweb" => "brick", _ => return format!("\"{exe}\",0"),
        };
        let ico = std::path::Path::new(exe).parent().map(|d| d.join("filetypes").join(format!("{kind}.ico")));
        match ico { Some(p) if p.is_file() => format!("\"{}\",0", p.to_string_lossy()), _ => format!("\"{exe}\",0") }
    }

    /// Offers PDFBrick as a PDF reader: Windows lists it in "Open with" and in Default apps. It does not take over
    /// .pdf; the person chooses it there (Windows asks them to). Word, PowerPoint and Excel files are offered the
    /// same way, so a PC without Office still has something to open them with (never made their default).
    pub fn register() -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let exe = std::env::current_exe().map_err(|e| e.to_string())?.to_string_lossy().to_string();
        let e = |r: std::io::Result<()>| r.map_err(|e| e.to_string());
        let (p, _) = hkcu.create_subkey(PROGID).map_err(|e| e.to_string())?;
        e(p.set_value("", &"PDF document"))?;
        e(p.set_value("FriendlyTypeName", &"PDF document"))?;
        let (i, _) = hkcu.create_subkey(format!(r"{PROGID}\DefaultIcon")).map_err(|e| e.to_string())?;
        e(i.set_value("", &file_icon(&exe, "pdf")))?;
        let (c, _) = hkcu.create_subkey(format!(r"{PROGID}\shell\open\command")).map_err(|e| e.to_string())?;
        e(c.set_value("", &format!("\"{exe}\" \"%1\"")))?;
        let (o, _) = hkcu.create_subkey(r"Software\Classes\.pdf\OpenWithProgids").map_err(|e| e.to_string())?;
        e(o.set_value("PDFBrick.pdf", &""))?;
        let (k, _) = hkcu.create_subkey(CAPS).map_err(|e| e.to_string())?;
        e(k.set_value("ApplicationName", &"PDFBrick"))?;
        e(k.set_value("ApplicationDescription", &"Read, edit, sign and convert PDFs, and open Word, Excel and PowerPoint files, offline."))?;
        e(k.set_value("ApplicationIcon", &format!("\"{exe}\",0")))?;
        let (f, _) = hkcu.create_subkey(format!(r"{CAPS}\FileAssociations")).map_err(|e| e.to_string())?;
        e(f.set_value(".pdf", &"PDFBrick.pdf"))?;
        for (ext, kind) in BACKUP_OPENS {
            let id = format!("PDFBrick.{ext}");
            let (p, _) = hkcu.create_subkey(format!(r"Software\Classes\{id}")).map_err(|e| e.to_string())?;
            e(p.set_value("", kind))?;
            e(p.set_value("FriendlyTypeName", kind))?;
            let (i, _) = hkcu.create_subkey(format!(r"Software\Classes\{id}\DefaultIcon")).map_err(|e| e.to_string())?;
            e(i.set_value("", &file_icon(&exe, ext)))?;
            let (c, _) = hkcu.create_subkey(format!(r"Software\Classes\{id}\shell\open\command")).map_err(|e| e.to_string())?;
            e(c.set_value("", &format!("\"{exe}\" \"%1\"")))?;
            let (o, _) = hkcu.create_subkey(format!(r"Software\Classes\.{ext}\OpenWithProgids")).map_err(|e| e.to_string())?;
            e(o.set_value(&id, &""))?;
            e(f.set_value(format!(".{ext}"), &id))?;
        }
        /* .brick is PDFBrick's own kind of file: nothing else opens it, so it is PDFBrick's by default */
        let (b, _) = hkcu.create_subkey(r"Software\Classes\.brick").map_err(|e| e.to_string())?;
        e(b.set_value("", &"PDFBrick.brick"))?;
        /* and so is .brickweb, a website kept as one file */
        let (b, _) = hkcu.create_subkey(r"Software\Classes\.brickweb").map_err(|e| e.to_string())?;
        e(b.set_value("", &"PDFBrick.brickweb"))?;
        let (r, _) = hkcu.create_subkey(r"Software\RegisteredApplications").map_err(|e| e.to_string())?;
        e(r.set_value("PDFBrick", &CAPS))?;
        Ok(())
    }
}

/// Lists PDFBrick as a PDF reader (Open with, Default apps); with `settings`, also opens Windows' Default apps page
/// at PDFBrick, where the person makes it their PDF reader. False where there is no Windows.
/// On Linux the package lists it, and `settings` makes it the default at once, for PDFs or (`documents`) Word, Excel and
/// PowerPoint files.
#[tauri::command]
pub fn pdf_reader(settings: bool, documents: Option<bool>) -> Result<bool, String> {
    #[cfg(not(target_os = "linux"))]
    let _ = documents;
    #[cfg(windows)]
    {
        /* (the Store copy's file types are in its package) */
        if !crate::store::packaged() { reader::register()?; }
        if settings {
            open_shell(&crate::store::default_apps_page()).map_err(|e| format!("Settings could not be opened: {e}"))?;
        }
        Ok(true)
    }
    #[cfg(target_os = "linux")]
    { if settings { crate::linux::make_default(documents == Some(true))?; } Ok(settings) }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        let _ = settings;
        Ok(false)
    }
}

/// Shows a file (or a workspace folder) in its folder, picked out: Explorer, Finder or the Linux file manager. Only a file the person opened
/// or saved here (so the page cannot use this to learn which files are on the PC), with a full path; nothing is opened
/// or run, the folder is only shown.
#[tauri::command]
pub async fn show_in_folder(app: tauri::AppHandle, path: String) -> Result<(), String> {
    crate::limits::within(crate::limits::LOOK, Err("The folder is not answering.".into()), move || show_now(&app, &path)).await
}
/// Whether a folder is one the person picked as a workspace (together.rs keeps the list).
fn workspace(app: &tauri::AppHandle, p: &Path) -> bool {
    use tauri::Manager;
    let Some(list) = app.path().app_config_dir().ok().and_then(|d| saved_folders(&d.join("workspaces.json")).ok()) else { return false };
    std::fs::canonicalize(p).is_ok_and(|c| list.iter().any(|w| w.canonicalize().is_ok_and(|w| w == c)))
}
fn show_now(app: &tauri::AppHandle, path: &str) -> Result<(), String> {
    let (app, path) = (app, path.to_string());
    let p = Path::new(&path);
    if !p.is_absolute() || path.len() > 4096 || path.chars().any(|c| c.is_control() || c == '"') || !(chosen(app, p) || may_save(p).is_some() || workspace(app, p)) || !(p.is_file() || p.is_dir()) {
        return Err("The file is no longer there.".into());
    }
    #[cfg(windows)]
    let shown = {
        use std::os::windows::process::CommandExt;
        /* Explorer reads "/select," and the path as one argument, quoted as it expects */
        std::process::Command::new("explorer").raw_arg(format!("/select,\"{}\"", dialog_dir(&path).display())).spawn()
    };
    #[cfg(target_os = "macos")]
    let shown = std::process::Command::new("open").arg("-R").arg(&path).spawn();
    #[cfg(target_os = "linux")]
    let shown = crate::linux::show(p);
    shown.map(|_| ()).map_err(|e| format!("The folder could not be shown: {e}"))
}

/// Opens an address or a file with the program Windows has for it. (Explorer was asked before: it reads some addresses with
/// a "?", "=" or "," as arguments of its own, and shows the Documents folder.)
#[cfg(windows)]
pub(crate) fn open_shell(what: &str) -> std::io::Result<()> {
    use windows::{core::{w, HSTRING, PCWSTR}, Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL}};
    let done = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(what), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
    /* (an answer over 32 means it was opened) */
    if done.0 as usize > 32 { Ok(()) } else { Err(std::io::Error::last_os_error()) }
}

/// A list of folders the app keeps (search, workflows, websites): empty when there is none yet or it is damaged. Err when
/// it is there and cannot be read just now (held by another program): it was then taken for an empty one, and adding a
/// folder wrote a list with that one alone.
pub(crate) fn saved_folders(file: &Path) -> Result<Vec<PathBuf>, String> {
    match std::fs::read(file) {
        Ok(b) => Ok(serde_json::from_slice::<Vec<String>>(&b).unwrap_or_default().into_iter().map(PathBuf::from).collect()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(format!("The list of folders could not be read: {e}")),
    }
}

/// Opens a web or mail link found in a PDF, after the person said yes to it. Only http, https and mailto.
#[tauri::command]
pub fn open_pdf_link(url: String) -> Result<(), String> {
    let url = pdf_link(&url).ok_or("Only web and email links can be opened.")?;
    #[cfg(windows)]
    let opened = open_shell(&url);
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "linux")]
    let opened = crate::linux::open(&url);
    opened.map(|_| ()).map_err(|e| format!("The link could not be opened: {e}"))
}

/// A link from a PDF as it may be handed to the system: parsed, only http and https with a host or mailto, and written
/// out again in its plain form (spaces and other letters a program could read as more than one argument are escaped).
fn pdf_link(url: &str) -> Option<String> {
    if url.len() > 2048 || url.chars().any(|c| c.is_control() || c == '"') { return None; }
    let u = url::Url::parse(url.trim()).ok()?;
    let ok = match u.scheme() { "http" | "https" => u.host_str().is_some_and(|h| !h.is_empty()), "mailto" => true, _ => false };
    let out = u.as_str().to_string();
    (ok && !out.contains([' ', '"']) && !out.starts_with('-') && !out.starts_with('/')).then_some(out)
}

/// Adds (true) or removes (false) the right-click menu entries. Returns false where there is
/// no Explorer (the browser preview, macOS, Linux).
#[tauri::command]
pub fn context_menu(enable: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        /* the Store copy's menu is part of its package, always there */
        if crate::store::packaged() { return Ok(true); }
        menu::set(enable)?;
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = enable;
        Ok(false)
    }
}

/// The SHA-256 of all that can be read from `r`, a part at a time.
pub fn sha256(mut r: impl std::io::Read) -> std::io::Result<[u8; 32]> {
    use sha2::Digest;
    let (mut h, mut part) = (sha2::Sha256::new(), vec![0u8; 64 * 1024]);
    loop {
        match r.read(&mut part) {
            Ok(0) => return Ok(h.finalize().into()),
            Ok(n) => h.update(&part[..n]),
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
            Err(e) => return Err(e),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_one_previous_copy_replaced_each_time() {
        let dir = std::env::temp_dir().join(format!("pb-prev-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("Book.pdf");
        std::fs::write(&f, b"one").unwrap();
        keep_previous(&f, "previous").unwrap();
        std::fs::write(&f, b"two").unwrap();
        keep_previous(&f, "previous").unwrap();
        assert_eq!(std::fs::read(dir.join("Book (previous).pdf")).unwrap(), b"two");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 2);
        /* the copy kept before stays when a new one cannot be made whole (Linux: nobody can know the name it is made under,
           the_previous_copy_is_never_written_through_a_link) */
        #[cfg(not(target_os = "linux"))]
        {
        let part = dir.join(format!(".Book.{:x}-previous.pdfbrick-saving", std::process::id()));
        std::fs::create_dir(&part).unwrap();
        std::fs::write(&f, b"three").unwrap();
        assert!(keep_previous(&f, "previous").is_err());
        assert_eq!(std::fs::read(dir.join("Book (previous).pdf")).unwrap(), b"two");
        std::fs::remove_dir(&part).unwrap();
        }
        /* a folder in the copy's place is never written over */
        let g = dir.join("Other.pdf");
        std::fs::write(&g, b"x").unwrap();
        std::fs::create_dir(dir.join("Other (previous).pdf")).unwrap();
        assert!(keep_previous(&g, "previous").is_err());
        /* nothing to keep: no file yet */
        assert!(keep_previous(&dir.join("New.pdf"), "previous").is_ok());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn previous_word_is_letters_only() {
        assert!(previous_word_ok("previous") && previous_word_ok("version précédente") && previous_word_ok("上一版"));
        for w in ["", "../x", "a/b", "x.pdf", &"a".repeat(31)] { assert!(!previous_word_ok(w)); }
    }

    #[test]
    fn keeps_supported_files_and_flags_only() {
        let args = ["--combine", "C:\\a\\One.PDF", "notes.txt", "--other", "b.docx"].map(String::from);
        assert_eq!(file_args(args), if cfg!(target_os = "linux") { vec!["--combine", "C:\\a\\One.PDF", "notes.txt", "b.docx"] } else { vec!["--combine", "C:\\a\\One.PDF", "b.docx"] });
    }

    #[test]
    fn edit_in_web_studio_is_offered_for_web_pages_and_passed_on() {
        let args = ["--studio", "C:\\site\\index.html"].map(String::from);
        assert_eq!(file_args(args), vec!["--studio", "C:\\site\\index.html"]);
        /* (a double-click on a kind only Markdown reads, where PDFBrick was made its app; never one that no part of it reads) */
        let one = |a: &str| file_args([a.to_string()]);
        #[cfg(not(target_os = "linux"))]
        { assert_eq!(one("C:\\a\\old.zip"), vec!["--markdown", "C:\\a\\old.zip"]); assert!(one("C:\\a\\run.exe").is_empty()); }
        assert_eq!(one("C:\\a\\b.pdf"), vec!["C:\\a\\b.pdf"]);
        /* (every type the Open window lists opens by its name alone too, a TIFF or a code file) */
        for f in ["C:\\a\\photo.TIF", "C:\\a\\notes.rs", "C:\\a\\talk.xml"] { assert_eq!(one(f), vec![f]); }
        assert!(NOT_IN_MENU.iter().chain(OPENS).chain(BY_CONTENT).all(|e| in_open_window(e)) && !in_open_window("exe"));
        assert!(STUDIO.iter().all(|e| OPENS.contains(e)), "a page Web Studio edits is one PDFBrick opens");
    }

    #[test]
    fn device_names_get_a_safe_name() {
        for d in ["CON", "con.pdf", "Nul.tar.gz", "AUX .pdf", "prn", "COM1.pdf", "lpt9.PDF", "com0", "COM¹.pdf", "conin$.pdf", "CONOUT$", "clock$.pdf"] {
            assert!(device_name(d), "{d}");
        }
        for ok in ["CONsole.pdf", "COM10.pdf", "LPT.pdf", "a CON.pdf", "Report.pdf", "COMA.pdf"] {
            assert!(!device_name(ok), "{ok}");
        }
        assert_eq!(safe_name("CON.pdf"), "CON_.pdf");
        assert_eq!(safe_name("nul"), "nul_");
        assert_eq!(safe_name("AUX .tar.gz"), "AUX_.tar.gz");
        assert_eq!(safe_name("com1.pdf. . "), "com1_.pdf");
        assert_eq!(safe_name("Report v1.2.pdf"), "Report v1.2.pdf");
        assert_eq!(safe_name("Report."), "Report");
    }

    #[test]
    fn a_chosen_file_that_is_gone_is_still_known_by_its_spelling() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-gone-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        let a = dir.join("a.pdf");
        std::fs::write(&a, b"x").unwrap();
        let mut g = Granted::load(None);
        g.add([a.clone()]);
        std::fs::remove_file(&a).unwrap();
        assert!(!g.has(&a));
        assert!(g.had(&a));
        assert!(g.had(&dir.join("sub").join("..").join("a.pdf")));
        assert!(!g.had(&dir.join("never.pdf")));
        // the spelled-out form is the resolved one for a file that is there
        assert_eq!(loose(&spelled(&dir).unwrap()), loose(&std::fs::canonicalize(&dir).unwrap()));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_list_of_chosen_files_is_written_whole_or_not_at_all() {
        /* it was written in place: a crash or power cut mid-write left it empty or cut, which reads as no list at all,
           so every file chosen before was refused ("PDFBrick opens only files you choose") and the next start was taken
           for a first one (import_recent open again). The other lists (watched, search, site folders) are swapped in */
        let dir = std::env::temp_dir().join(format!("pdfbrick-grant-whole-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let a = dir.join("a.pdf");
        std::fs::write(&a, b"x").unwrap();
        let store = dir.join("granted-files.json");
        let mut g = Granted::load(Some(store.clone()));
        g.add([a.clone()]);
        assert!(Granted::load(Some(store.clone())).has(&a));
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 2, "no temporary file is left beside it");
        let src = include_str!("files.rs");
        let save = &src[src.find(concat!("fn save(&self)", " ")).unwrap()..];
        let save = &save[..save.find("let Some(store)").map(|i| i + 500).unwrap_or(save.len()).min(save.len())];
        assert!(save.contains("write_atomic(") && !save.contains(concat!("std::fs::", "write(")), "{save}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_key_of_a_path_not_chosen_does_not_tell_what_is_on_the_disk() {
        /* file_key gave a path the page may not read in the case (and long names) the disk has for its deepest folder
           that is there: "C:\USERS\X\SECRET\A.PDF" came back as "...\Users\x\Secret\A.PDF" when that folder was there,
           so a script could find out which folders and files are on the PC */
        let dir = std::env::temp_dir().join(format!("pdfbrick-key-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("secret")).unwrap();
        std::fs::write(dir.join("secret").join("a.pdf"), b"x").unwrap();
        let dir = std::fs::canonicalize(&dir).unwrap();
        let there = dir.join("SECRET").join("A.PDF");
        let folder = dir.join("SECRET").join("B.PDF");
        let gone = dir.join("NOTHERE").join("A.PDF");
        let plain = |p: &Path| unchosen_key(p).unwrap().to_string_lossy().into_owned();
        for p in [&there, &folder, &gone] {
            assert_eq!(plain(p), p.to_string_lossy(), "spelled as given, whatever is on the disk: {p:?}");
        }
        assert_eq!(plain(&dir.join("SECRET").join("..").join("SECRET").join("A.PDF")), there.to_string_lossy());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_handed_over_path_that_does_not_exist_is_not_found_but_others_are_not_told() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-handed-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let gone = dir.join("deleted.pdf");
        let mut g = Granted::load(None);
        g.add([gone.clone()]);
        assert!(g.list.is_empty());
        assert!(g.had(&gone), "handed over: reads as not found");
        assert!(!g.had(&dir.join("probe.pdf")), "never handed over: reads as not chosen");
        // if the path later exists, it is still not granted (it was never resolved to a file the person chose)
        std::fs::write(&gone, b"x").unwrap();
        assert!(!g.has(&gone));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn a_menu_entry_that_stays_is_said_and_one_that_was_not_there_is_not() {
        let none = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).delete_subkey_all(r"Software\Classes\SystemFileAssociations\.pdfbrick-none\shell\none");
        assert!(none.is_err() && menu::gone(none).is_ok());
        assert!(menu::gone(Err(std::io::Error::from(std::io::ErrorKind::PermissionDenied))).is_err());
    }
    #[test]
    fn what_an_open_file_held_is_still_known_after_thousands_of_other_saves() {
        let f = std::env::temp_dir().join(format!("pdfbrick-many-{}.pdf", std::process::id()));
        std::fs::write(&f, b"x").unwrap();
        let real = std::fs::canonicalize(&f).unwrap();
        remember_contents(&f, "open".into(), 7);
        for i in 0..4200 { remember_contents(&f, format!("n{i}"), 9); }
        assert_eq!(Known::of(&real, "open".into()).hash, Some(7));
        std::fs::remove_file(&f).unwrap();
    }

    /// The uninstaller (windows/hooks.nsh) removes the right-click entry of every type the app adds one for.
    #[test]
    fn the_uninstaller_removes_every_menu_entry() {
        let nsh = include_str!("../windows/hooks.nsh");
        let mut want = Vec::new();
        for (verb, exts) in [("PDFBrick.open", OPENS), ("PDFBrick.combine", COMBINES), ("PDFBrick.convert", CONVERTS), ("PDFBrick.markdown", MARKDOWNS), ("PDFBrick.studio", STUDIO)] {
            for ext in exts {
                want.push(format!(r#"DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.{ext}\shell\{verb}""#));
            }
        }
        let missing: Vec<&String> = want.iter().filter(|w| !nsh.lines().any(|l| l.trim() == w.as_str())).collect();
        assert!(missing.is_empty(), "add to NSIS_HOOK_PREUNINSTALL in windows/hooks.nsh:\n{}", missing.iter().map(|m| format!("  {m}")).collect::<Vec<_>>().join("\n"));
    }

    /// The uninstaller also takes PDFBrick out of "Open with" for every Office type it was offered for.
    #[test]
    fn the_uninstaller_removes_every_open_with_entry() {
        let nsh = include_str!("../windows/hooks.nsh");
        for (ext, _) in BACKUP_OPENS {
            for want in [format!(r#"DeleteRegValue HKCU "Software\Classes\.{ext}\OpenWithProgids" "PDFBrick.{ext}""#), format!(r#"DeleteRegKey HKCU "Software\Classes\PDFBrick.{ext}""#)] {
                assert!(nsh.lines().any(|l| l.trim() == want), "add to NSIS_HOOK_PREUNINSTALL in windows/hooks.nsh:\n  {want}");
            }
            assert!(OPENS.contains(ext), "{ext} is offered in Open with but the app does not open it");
        }
    }

    #[test]
    fn refuses_other_types() {
        assert!(!opens(&ext_of("C:\\Windows\\system.ini")));
    }

    #[test]
    fn a_cleared_recent_leaves_no_list_of_what_was_opened() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-forget-{}", std::process::id())); let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        let dir = std::fs::canonicalize(&dir).unwrap(); let store = dir.join("granted-files.json");
        let f = |n: &str| { let p = dir.join(n); std::fs::write(&p, b"x").unwrap(); p };
        let (tax, pinned, away) = (f("tax.pdf"), f("pinned.pdf"), f("away.pdf"));
        let mut g = Granted::load(Some(store.clone())); g.add([tax.clone(), pinned.clone(), away.clone()]); std::fs::remove_file(&away).unwrap();
        g.forget(&Granted::as_listed(&[pinned.clone(), away.clone(), dir.join("never-opened.pdf")])).unwrap();
        let kept = || Granted::load(Some(store.clone())).list;
        assert_eq!(kept(), [pinned.clone(), away.clone()]);
        /* (open now: read and saved until PDFBrick closes, and still not written down when another file is opened) */
        assert!(g.holds(&tax)); let new = f("new.pdf"); g.add([new.clone()]); assert_eq!(kept(), [pinned.clone(), away.clone(), new]);
        g.add([tax.clone()]); assert!(kept().contains(&tax));
        /* a file renamed in Your files goes on under its new name */
        let now = dir.join("pinned 2.pdf"); std::fs::rename(&pinned, &now).unwrap(); g.moved(&pinned, &now); assert!(g.holds(&now) && kept().contains(&now) && !kept().contains(&pinned));
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn only_chosen_files_are_granted_and_the_list_is_kept() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-grant-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        let (a, b) = (dir.join("a.pdf"), dir.join("b.pdf"));
        std::fs::write(&a, b"x").unwrap();
        std::fs::write(&b, b"x").unwrap();
        let store = dir.join("granted-files.json");
        let mut g = Granted::load(Some(store.clone()));
        assert!(g.first_run);
        g.add([a.clone(), dir.join("missing.pdf"), dir.join("sub")]);
        assert!(g.has(&a));
        // the same file by another spelling (".." in the path)
        assert!(g.has(&dir.join("sub").join("..").join("a.pdf")));
        assert!(!g.has(&b));
        assert_eq!(g.list.len(), 1, "missing files and folders are not added");
        // a missing path that was handed over is known by its spelling (it then reads as "not found"), not granted
        assert!(g.had(&dir.join("missing.pdf")) && !g.has(&dir.join("missing.pdf")));
        assert!(g.had(&dir.join("sub").join("..").join("missing.pdf")));
        // a path never handed over is not known, whether or not it exists
        assert!(!g.had(&dir.join("other.pdf")));
        // kept for the next start, which is then not a first start
        let again = Granted::load(Some(store));
        assert!(!again.first_run);
        assert!(again.has(&a) && !again.has(&b));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}

/// Opens one of PDFBrick's own web pages (the website, or a pre-filled GitHub issue) in the default browser. Only
/// those two addresses are allowed, so nothing in a document can make PDFBrick open another site.
#[tauri::command]
pub fn open_link(url: String) -> Result<(), String> {
    const ALLOWED: [&str; 3] = ["https://github.com/adeeb111/PDFBrick/", "https://pdfbrick.com/", "https://paypal.me/adeeb1111/"];
    // the donate page: the PayPal link alone, or with an amount (paypal.me/adeeb1111/10CAD)
    let donate = url == "https://paypal.me/adeeb1111";
    if !(donate || ALLOWED.iter().any(|p| url.starts_with(p))) || url.len() > 8000 || url.chars().any(|c| c.is_control() || c == '"' || c == ' ') {
        return Err("PDFBrick only opens its own web pages.".into());
    }
    #[cfg(windows)]
    let opened = open_shell(&url);
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "linux")]
    let opened = crate::linux::open(&url);
    opened.map(|_| ()).map_err(|e| format!("The browser could not be opened: {e}"))
}

/// A file's bytes, or None when it holds more than `max`: counted while it is read, as it can grow after it is measured.
pub(crate) fn read_at_most(p: &std::path::Path, max: u64) -> std::io::Result<Option<Vec<u8>>> {
    #[cfg(target_os = "linux")]
    let _whole = whole(p)?;
    read_open_at_most(std::fs::File::open(p)?, max)
}

/// The file at `p`, at most `max` bytes, only if the file that was opened is inside one of the `allowed` folders
/// (resolved, as std::fs::canonicalize gives them). It is the opened file that is checked, not the path before it is
/// opened: a link swapped in between a check and the open (pdfbrick mcp --folder) cannot lead outside.
pub(crate) fn read_at_most_within(p: &std::path::Path, max: u64, allowed: &[std::path::PathBuf]) -> std::io::Result<Option<Vec<u8>>> {
    let f = std::fs::File::open(p)?;
    let real = opened_path(&f, p)?;
    if !allowed.iter().any(|a| real.starts_with(a)) { return Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "it is not in a folder PDFBrick may use here")); }
    #[cfg(target_os = "linux")]
    let _whole = whole(&real)?;
    read_open_at_most(f, max)
}

/// Where an open file really is. Windows asks the handle itself; elsewhere the path is resolved and must name the very
/// file that is open (same device and inode), or the open file is taken to be somewhere else.
#[cfg(windows)]
pub(crate) fn opened_path(f: &std::fs::File, _p: &std::path::Path) -> std::io::Result<std::path::PathBuf> {
    use std::os::windows::{ffi::OsStringExt, io::AsRawHandle};
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Storage::FileSystem::{GetFinalPathNameByHandleW, GETFINALPATHNAMEBYHANDLE_FLAGS};
    let mut buf = vec![0u16; 1024];
    loop {
        let n = unsafe { GetFinalPathNameByHandleW(HANDLE(f.as_raw_handle()), &mut buf, GETFINALPATHNAMEBYHANDLE_FLAGS(0)) } as usize;
        if n == 0 { return Err(std::io::Error::last_os_error()); }
        if n < buf.len() { return Ok(std::path::PathBuf::from(std::ffi::OsString::from_wide(&buf[..n]))); }
        if n > 32_768 { return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "path too long")); }
        buf.resize(n + 1, 0);
    }
}
#[cfg(unix)]
pub(crate) fn opened_path(f: &std::fs::File, p: &std::path::Path) -> std::io::Result<std::path::PathBuf> {
    use std::os::unix::fs::MetadataExt;
    let (open, real) = (f.metadata()?, std::fs::canonicalize(p)?);
    let named = std::fs::metadata(&real)?;
    if open.dev() == named.dev() && open.ino() == named.ino() { Ok(real) } else { Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "the file changed while it was opened")) }
}

fn read_open_at_most(f: std::fs::File, max: u64) -> std::io::Result<Option<Vec<u8>>> {
    use std::io::Read;
    let len = f.metadata()?.len();
    if len > max { return Ok(None); }
    let mut b = Vec::with_capacity(len as usize + 1);
    f.take(max + 1).read_to_end(&mut b)?;
    Ok((b.len() as u64 <= max).then_some(b))
}

/// The PDF bytes and the target path of a save, sent as a raw body with the path in a header (no number arrays).
/// The bytes a command was sent. Usually raw; but when the page cannot use Tauri's fast channel (a filtering proxy
/// such as AdGuard blocks it) Tauri falls back to postMessage and sends them as a JSON list of numbers. Taking only
/// raw bytes made Save fail there with "No file was sent".
pub(crate) fn body_bytes(request: &Request<'_>) -> Result<Vec<u8>, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        InvokeBody::Json(serde_json::Value::Array(list)) if !list.is_empty() => list
            .iter()
            .map(|v| v.as_u64().filter(|n| *n <= 255).map(|n| n as u8))
            .collect::<Option<Vec<u8>>>()
            .ok_or_else(|| "What was sent is not a file.".to_string()),
        _ => Err("No file was sent.".into()),
    }
}

pub(crate) fn pdf_body(request: &Request<'_>) -> Result<Vec<u8>, String> {
    let bytes = body_bytes(request)?;
    if !complete_pdf(&bytes) {
        return Err("What would be written is not a complete PDF, so nothing was saved.".into());
    }
    Ok(bytes)
}

/// A PDF starts %PDF- and ends with %%EOF; anything else is never written. Padding after the %%EOF (spaces, line ends
/// or zeros, as some programs and scanners leave) is allowed: the file opened with it, so it saves with it.
fn complete_pdf(bytes: &[u8]) -> bool {
    let end = bytes.iter().rposition(|&b| !matches!(b, b' ' | b'\t' | b'\r' | b'\n' | b'\0' | 0x0c)).map_or(0, |i| i + 1);
    let tail = &bytes[end.saturating_sub(1024)..end];
    bytes.starts_with(b"%PDF-") && tail.windows(5).any(|w| w == b"%%EOF")
}

fn header_path(request: &Request<'_>) -> Result<PathBuf, String> {
    let raw = request.headers().get("x-path").and_then(|v| v.to_str().ok()).ok_or("No file name was given.")?;
    Ok(PathBuf::from(percent_decode(raw)?))
}

pub(crate) fn percent_decode(s: &str) -> Result<String, String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let h = std::str::from_utf8(&b[i + 1..i + 3]).map_err(|_| "Bad file name.")?;
            out.push(u8::from_str_radix(h, 16).map_err(|_| "Bad file name.")?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "Bad file name.".to_string())
}

/// Whether the file holds exactly these bytes, read back a megabyte at a time.
fn reads_back(p: &Path, bytes: &[u8]) -> std::io::Result<bool> {
    use std::io::Read;
    let (mut f, mut buf, mut at) = (std::fs::File::open(p)?, vec![0u8; 1 << 20], 0usize);
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 { return Ok(at == bytes.len()); }
        if at + n > bytes.len() || buf[..n] != bytes[at..at + n] { return Ok(false); }
        at += n;
    }
}

/// Said when the file is no longer the version a save was made from: the page asks before overwriting ("CHANGED:"
/// marks this).
pub(crate) const CHANGED: &str = "CHANGED: The file was changed after you opened it here.";

/// Writes beside the target, reads it back and compares, then swaps it in. On any failure the target is untouched
/// and the temporary file is removed.
pub(crate) fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> { write_over(target, bytes, None, false) }

/// As write_atomic, but only over the version the save was made from (PB-A04). Looked at just before the swap, and
/// once more after it: the swap sets the replaced file aside, so a version another program saved in the last moment is
/// found in it and put back. `clearing`: words were taken out, so no version from before may stay.
fn write_over(target: &Path, bytes: &[u8], known: Option<&Known>, clearing: bool) -> Result<(), String> {
    use std::io::Write;
    place(target, known, clearing, |f| f.write_all(bytes), |p| reads_back(p, bytes))
}
/// Puts a finished file in a target's place, as write_over does with bytes held in memory: a website file of gigabytes is
/// copied a piece at a time (archive.rs). `seen`: the token of the version it was made from.
pub(crate) fn place_file(target: &Path, made: &Path, seen: Option<String>) -> Result<(), String> {
    let target = &led_to(target);
    let _lock = SaveLock::take(target)?;
    let want = hash_file(made).map_err(|e| format!("The new file could not be read: {e}"))?;
    let known = seen.map(|t| Known::of(target, t));
    place(target, known.as_ref(), false, |f| std::io::copy(&mut std::fs::File::open(made)?, f).map(|_| ()), |p| Ok(hash_file(p)? == want))
}
/// Fills a file beside the target (`fill`), checks what it holds (`same`) and swaps it in.
fn place(target: &Path, known: Option<&Known>, clearing: bool, fill: impl Fn(&mut std::fs::File) -> std::io::Result<()>, same: impl Fn(&Path) -> std::io::Result<bool>) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    let _writing = Writing::begin()?;
    #[cfg(not(target_os = "linux"))]
    let _ = clearing;
    let dir = target.parent().ok_or("The folder was not found.")?;
    let name = target.file_name().ok_or("No file name.")?.to_string_lossy().to_string();
    // a name no other save uses, created only if it does not exist yet (never an existing file). It starts with at most
    // 40 characters of the file's name, so a file whose name is near the 255-character limit can still be saved
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let short: String = name.chars().take(40).collect();
    let temp = dir.join(format!(".{short}.{:x}-{nanos:x}-{}.pdfbrick-saving", std::process::id(), N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
    // a read-only file is not replaced (on Unix the swap alone would replace it, as it needs only the folder): the
    // person is told, and Save as keeps the changes
    let old = std::fs::metadata(target).ok();
    /* (Linux: a list of people on the file can let one write whom its mode does not) */
    #[cfg(target_os = "linux")]
    let by_list = listed(target);
    #[cfg(not(target_os = "linux"))]
    let by_list = false;
    if !by_list && old.as_ref().is_some_and(|m| m.permissions().readonly()) {
        return Err("The file is read-only. Use Save as to keep your changes in a new file.".into());
    }
    /* (the mode alone does not say so for a file of another person, or on a drive that is read-only) */
    #[cfg(target_os = "linux")]
    if old.is_some() && !writable(target) { return Err("The file is read-only. Use Save as to keep your changes in a new file.".into()); }
    let mut created = false;
    let result = (|| -> Result<(), String> {
        let mut o = std::fs::OpenOptions::new();
        o.write(true).create_new(true);
        /* the copy of a private file is private from its first byte, not only once it is written */
        #[cfg(unix)]
        if old.is_some() { use std::os::unix::fs::OpenOptionsExt; o.mode(0o600); }
        /* Windows: hidden while it is written, as a leading dot hides it elsewhere, so one a crash leaves behind does
           not show in the folder (R5C-09). It is shown again just before it takes the file's place */
        #[cfg(windows)]
        { use std::os::windows::fs::OpenOptionsExt; o.attributes(0x2); }
        let mut f = o.open(&temp).map_err(|e| {
            if e.kind() == std::io::ErrorKind::PermissionDenied {
                "You can't save in this folder (no permission). Use Save as to put it somewhere else.".to_string()
            } else {
                format!("The folder could not be written to: {e}")
            }
        })?;
        created = true;
        fill(&mut f).map_err(|e| format!("Writing failed (is the disk full?): {e}"))?;
        f.sync_all().map_err(|e| format!("Writing failed: {e}"))?;
        drop(f);
        /* compared a piece at a time: a 2 GB result is not held a second time to check it */
        if !same(&temp).map_err(|e| format!("The saved copy could not be read back: {e}"))? {
            return Err("The saved copy did not read back the same, so the file was not replaced.".into());
        }
        /* the new file keeps who may read and change the old one (a private 0600 file stays private), or the old one
           stays (PB-A05). On Windows the swap itself carries them over (see swap_in) */
        /* a file whose owner, group or list of people cannot be given to a new one is written into itself */
        #[cfg(target_os = "linux")]
        if let Some(m) = &old {
            if !same_people(m, target, &temp) {
                let _between = Between::turn(target)?;
                write_into(&temp, target, known, &same)?;
                let _ = std::fs::remove_file(&temp);
                settle(target, clearing);
                return Ok(());
            }
        }
        #[cfg(unix)]
        if let Some(m) = &old { keep_access(m, &temp).map_err(|_| NOT_KEPT.to_string())?; }
        /* (Windows: no longer hidden, unless the file it replaces was) */
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if !old.as_ref().is_some_and(|m| m.file_attributes() & 0x2 != 0) {
                unhide(&temp).map_err(|e| format!("The file could not be replaced: {e}"))?;
            }
        }
        // replaces the original in one step, tried again for a moment while another program briefly holds the file
        // (R5C-03)
        let aside = temp.with_extension("was.pdfbrick-saving");
        let is_file = std::fs::symlink_metadata(target).is_ok_and(|m| m.is_file());
        let mut replaced = None;
        let _between = Between::turn(target)?;
        rename_retrying(&temp, target, |a, b| {
            if known.is_some_and(|k| !k.same_stamp(b)) { return Err(std::io::Error::other(CHANGED)); }
            /* (nothing was there: a file another program put there in this moment is not replaced) */
            replaced = if is_file { swap_in(a, b, &aside)? } else if known.is_some_and(|k| k.token == token(None)) { rename_free(a, b)?; None } else { std::fs::rename(a, b)?; None };
            Ok(())
        }, std::thread::sleep).map_err(|e| {
            if held(&e) {
                "The file is open in another program or is read-only. Close it there, or use Save as.".to_string()
            } else if e.to_string() == CHANGED || e.to_string() == NOT_KEPT {
                e.to_string()
            } else {
                format!("The file could not be replaced: {e}")
            }
        })?;
        /* from here the temporary name may hold the replaced file, which is not this save's to throw away */
        created = false;
        if let Some(was) = replaced {
            /* a program that still has the replaced file open for writing would go on writing into a file about to be
               thrown away: it is asked for with nobody else writing to it, and kept from being written to while it is
               looked at. One that does not let go has its file back (PB-A04) */
            let quiet = match known { Some(_) => hold_still(&was), None => Ok(None) };
            if quiet.is_err() {
                let said = put_back(&was, target, &same);
                return Err(if said == CHANGED { "The file is open in another program or is read-only. Close it there, or use Save as.".into() } else { said });
            }
            if known.is_some_and(|k| !k.is(&was).unwrap_or(false)) { drop(quiet); return Err(put_back(&was, target, &same)); }
            drop(quiet);
            /* (tried again for a moment: a scanner may be looking at it) */
            let _ = rename_retrying(&was, &was, |a, _| std::fs::remove_file(a), std::thread::sleep);
        }
        #[cfg(target_os = "linux")]
        settle(target, clearing);
        /* the swap itself written to disk too, so a power cut just after it keeps the new file. Unix: the folder's own
           entry. Windows: the move does not wait for the disk (no write-through), so the new file is flushed, which
           commits NTFS's log and the rename in it; best effort, as a program holding the file can refuse the open (R5C-08) */
        #[cfg(unix)]
        if let Ok(d) = std::fs::File::open(dir) {
            let _ = d.sync_all();
        }
        #[cfg(windows)]
        if let Ok(f) = std::fs::OpenOptions::new().write(true).open(target) {
            let _ = f.sync_all();
        }
        Ok(())
    })();
    if result.is_err() && created {
        let _ = std::fs::remove_file(&temp);
    }
    if result.is_ok() {
        clear_old_temps(dir, &short);
    }
    result
}

/// Renames to a name that is free, in one step: CHANGED when it was taken meanwhile.
fn rename_free(from: &Path, to: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    let done = {
        use windows::core::PCWSTR;
        use windows::Win32::Storage::FileSystem::{MoveFileExW, MOVE_FILE_FLAGS};
        let (a, b) = (wide(from)?, wide(to)?);
        unsafe { MoveFileExW(PCWSTR(a.as_ptr()), PCWSTR(b.as_ptr()), MOVE_FILE_FLAGS(0)) }.map_err(|e| std::io::Error::from_raw_os_error(e.code().0 & 0xffff))
    };
    #[cfg(not(windows))]
    let done = crate::bricks::rename_new(from, to).map_err(std::io::Error::other);
    if done.is_err() && std::fs::symlink_metadata(to).is_ok() { return Err(std::io::Error::other(CHANGED)); }
    done
}

const NOT_KEPT: &str = "Who may open this file could not be kept on the new version, so nothing was saved over it. Use Save as.";

/// Linux: whether an ordinary write to the file would be let through. It is opened for it and nothing is written.
#[cfg(target_os = "linux")]
fn writable(p: &Path) -> bool {
    use std::os::unix::fs::OpenOptionsExt;
    !std::fs::OpenOptions::new().write(true).custom_flags(libc::O_NONBLOCK).open(p).is_err_and(|e| matches!(e.raw_os_error(), Some(libc::EACCES | libc::EPERM | libc::EROFS)))
}
/// Linux: whether a new file can have the same people as the old one: its owner, its group, and no list of others (ACL).
#[cfg(target_os = "linux")]
fn same_people(old: &std::fs::Metadata, target: &Path, new: &Path) -> bool {
    use std::os::unix::{ffi::OsStrExt, fs::MetadataExt};
    if listed(target) { return false; }
    /* (a list the folder gives every new file would let people in who could not open the old one) */
    if listed(new) { if let Ok(p) = std::ffi::CString::new(new.as_os_str().as_bytes()) { unsafe { libc::removexattr(p.as_ptr(), PEOPLE.as_ptr()); } } }
    let Ok(m) = std::fs::metadata(new) else { return false };
    let owner = m.uid() == old.uid() || std::os::unix::fs::chown(new, Some(old.uid()), None).is_ok();
    !listed(new) && owner && (std::fs::metadata(new).is_ok_and(|m| m.gid() == old.gid()) || std::os::unix::fs::chown(new, None, Some(old.gid())).is_ok()) && same_notes(target, new)
}
#[cfg(target_os = "linux")]
const PEOPLE: &std::ffi::CStr = c"system.posix_acl_access";
/// Linux: whether a file has a list of people of its own (an ACL).
#[cfg(target_os = "linux")]
fn listed(p: &Path) -> bool {
    use std::os::unix::ffi::OsStrExt;
    std::ffi::CString::new(p.as_os_str().as_bytes()).is_ok_and(|p| unsafe { libc::getxattr(p.as_ptr(), PEOPLE.as_ptr(), std::ptr::null_mut(), 0) } > 0)
}
/// Linux: gives the new file what people and programs noted on the old one (its user.* attributes: tags, a rating, where it
/// came from). False when one could not be given: the file is then written into itself, which keeps them.
#[cfg(target_os = "linux")]
fn same_notes(from: &Path, to: &Path) -> bool {
    use std::{ffi::{CStr, CString}, os::unix::ffi::OsStrExt};
    let (Ok(a), Ok(b)) = (CString::new(from.as_os_str().as_bytes()), CString::new(to.as_os_str().as_bytes())) else { return true };
    let read = |get: &dyn Fn(*mut libc::c_void, usize) -> isize| -> Option<Vec<u8>> {
        let mut v = vec![0u8; usize::try_from(get(std::ptr::null_mut(), 0)).ok()?];
        if v.is_empty() { return Some(v); }
        let n = usize::try_from(get(v.as_mut_ptr().cast(), v.len())).ok()?;
        v.truncate(n);
        Some(v)
    };
    /* (none on a drive that knows no such notes) */
    let Some(names) = read(&|to, n| unsafe { libc::listxattr(a.as_ptr(), to.cast(), n) }) else { return true };
    names.split_inclusive(|c| *c == 0).filter_map(|n| CStr::from_bytes_with_nul(n).ok()).filter(|n| n.to_bytes().starts_with(b"user.")).all(|n| {
        read(&|to, len| unsafe { libc::getxattr(a.as_ptr(), n.as_ptr(), to, len) }).is_some_and(|v| unsafe { libc::setxattr(b.as_ptr(), n.as_ptr(), v.as_ptr().cast(), v.len(), 0) } == 0)
    })
}
/// The two versions of an in-place save (write_into), beside the file while it goes on: `was`, the one that was there, and
/// `new`, the finished one. Their names say whose they are and what each holds, so a save that was cut short is known by
/// that (cut_save): `was` is there only once both are whole on the disk, before the file itself is touched.
#[cfg(target_os = "linux")]
struct Versions { was: PathBuf, new: PathBuf, holds_was: String, holds_new: String }
#[cfg(target_os = "linux")]
const KEPT_MARK: &str = ".pdfbrick-kept.";
#[cfg(target_os = "linux")]
fn short_hash(r: impl std::io::Read) -> std::io::Result<String> { Ok(sha256(r)?[..8].iter().map(|b| format!("{b:02x}")).collect()) }
#[cfg(target_os = "linux")]
fn short_hash_of(p: &Path) -> std::io::Result<String> { short_hash(std::fs::File::open(p)?) }
#[cfg(target_os = "linux")]
fn name_hash(target: &Path) -> Option<String> { use std::os::unix::ffi::OsStrExt; short_hash(target.file_name()?.as_bytes()).ok() }
#[cfg(target_os = "linux")]
impl Versions {
    fn named(target: &Path, holds_was: String, holds_new: String) -> Option<Versions> {
        let one = format!("{KEPT_MARK}{}.{holds_was}.{holds_new}.{}", name_hash(target)?, crate::runs::new_name());
        Some(Versions { was: target.with_file_name(format!("{one}.was.pdfbrick-saving")), new: target.with_file_name(format!("{one}.new.pdfbrick-saving")), holds_was, holds_new })
    }
    /// The ones left beside a file, the newest first: this person's own plain files only (another could put some there to
    /// have them opened).
    fn left(target: &Path) -> Vec<Versions> {
        use std::os::unix::fs::MetadataExt;
        let Some(dir) = target.parent() else { return vec![] };
        let mut found: Vec<_> = kept_beside(target).into_iter().filter(|(m, ..)| m.uid() == unsafe { libc::geteuid() }).map(|(m, one, was, new)| (m.modified().ok(), one, was, new)).collect();
        found.sort_by(|a, b| b.cmp(a));
        let mut seen = HashSet::new();
        found.retain(|x| seen.insert(x.1.clone()));
        found.into_iter().map(|(_, one, holds_was, holds_new)| Versions { was: dir.join(format!("{one}.was.pdfbrick-saving")), new: dir.join(format!("{one}.new.pdfbrick-saving")), holds_was, holds_new }).collect()
    }
    fn remove(&self) { for p in [&self.was, &self.new] { let _ = std::fs::remove_file(p); } }
    /// Gives one of them a name people see, beside the file, for the same people; where it is then.
    fn show(from: &Path, target: &Path, what: &str) -> PathBuf {
        let (stem, ext) = (target.file_stem().unwrap_or_default().to_string_lossy(), target.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
        (1..1000).map(|k| target.with_file_name(if k == 1 { format!("{stem} ({what}){ext}") } else { format!("{stem} ({what} {k}){ext}") })).find(|p| rename_free(from, p).is_ok())
            .inspect(|p| if let Ok(m) = std::fs::metadata(target) { let _ = keep_access(&m, p); })
            .unwrap_or_else(|| from.to_path_buf())
    }
    /// It is answered for: each version still whole goes to the file's earlier versions (History), or, where that cannot take
    /// it, beside the file under a name people see. Nothing whole is thrown away, unless words were taken out (`clearing`).
    fn retire(&self, target: &Path, clearing: bool) {
        for (p, holds, what) in [(&self.was, &self.holds_was, "kept version"), (&self.new, &self.holds_new, "unfinished save")] {
            if !p.exists() { continue; }
            if clearing || short_hash_of(p).is_ok_and(|h| h != *holds) || crate::kept::keep_version(p, target) { let _ = std::fs::remove_file(p); } else { Versions::show(p, target, what); }
        }
    }
}
/// Every version kept beside a file by an in-place save, whoever made it: its metadata, its name up to the ending, and what
/// that says the two hold.
#[cfg(target_os = "linux")]
fn kept_beside(target: &Path) -> Vec<(std::fs::Metadata, String, String, String)> {
    let (Some(dir), Some(name)) = (target.parent(), name_hash(target)) else { return vec![] };
    let mark = format!("{KEPT_MARK}{name}.");
    std::fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| {
        let n = e.file_name().into_string().ok()?;
        let one = n.strip_suffix(".was.pdfbrick-saving").or_else(|| n.strip_suffix(".new.pdfbrick-saving"))?;
        let mut parts = one.strip_prefix(&mark)?.split('.');
        let (was, new) = (parts.next()?.to_string(), parts.next()?.to_string());
        Some((e.metadata().ok().filter(|m| m.is_file())?, one.to_string(), was, new))
    }).collect()
}
/// After a whole save: what earlier saves that were cut short left beside the file is no longer asked about. Only with the
/// folder's turn held. (One a save still holds is let be.)
#[cfg(target_os = "linux")]
fn settle(target: &Path, clearing: bool) {
    for v in Versions::left(target) {
        let held = if v.was.exists() { let Some(h) = hold(&v.was) else { continue }; Some(h) } else { None };
        v.retire(target, clearing);
        drop(held);
    }
}
/// Whether all a file holds is the one version from its start and the other after, as a save cut short leaves it (or, after a
/// power cut, some pieces of each, or empty ones). Anything else in it was written by somebody since.
#[cfg(target_os = "linux")]
fn torn(file: &Path, new: &Path, was: &Path) -> std::io::Result<bool> {
    use std::io::Read;
    const PIECE: usize = 1 << 20;
    let mut open = [file, new, was].map(std::fs::File::open);
    let mut next = |i: usize| -> std::io::Result<Vec<u8>> {
        let mut b = Vec::with_capacity(PIECE);
        match &mut open[i] { Ok(f) => f.take(PIECE as u64).read_to_end(&mut b)?, Err(e) => return Err(e.kind().into()) };
        Ok(b)
    };
    loop {
        let (f, n, w) = (next(0)?, next(1)?, next(2)?);
        if f.is_empty() { return Ok(true); }
        for (k, x) in f.chunks(512).enumerate() {
            let of = |v: &'_ [u8]| -> Vec<u8> { v[(k * 512).min(v.len())..(k * 512 + x.len()).min(v.len())].to_vec() };
            let (n, w) = (of(&n), of(&w));
            let same = x.iter().zip(&n).take_while(|(a, b)| a == b).count();
            if x[same..] != w[same.min(w.len())..] && !x.iter().all(|c| *c == 0) { return Ok(false); }
        }
    }
}
/// Held on `was` by the save that made it, for as long as it runs: the system lets go of it however that one ends.
#[cfg(target_os = "linux")]
fn hold(p: &Path) -> Option<Held> { Held::now(p, libc::LOCK_EX).ok() }

/// Linux: writes a finished file into the target itself, which so keeps its owner, group and mode. The version there is
/// kept beside it until the new one is on the disk and reads back the same; when that fails it is written back.
#[cfg(target_os = "linux")]
fn write_into(new: &Path, target: &Path, known: Option<&Known>, same: &dyn Fn(&Path) -> std::io::Result<bool>) -> Result<(), String> {
    use std::os::unix::fs::OpenOptionsExt;
    let (was, at) = (new.with_extension("was.pdfbrick-saving"), stamp(target));
    let kept = (|| {
        let mut to = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&was)?;
        std::io::copy(&mut std::fs::File::open(target)?, &mut to)?;
        to.sync_all()
    })();
    if let Err(e) = kept { let _ = std::fs::remove_file(&was); return Err(format!("The file was not replaced, as the version there could not be kept meanwhile: {e}")); }
    if known.is_some_and(|k| token(at) != k.token || !k.holds(&was).unwrap_or(false)) { let _ = std::fs::remove_file(&was); return Err(CHANGED.into()); }
    /* (both whole and named for what they hold before the file is touched, and that written to the disk too) */
    let named = (|| {
        let v = Versions::named(target, short_hash_of(&was)?, short_hash_of(new)?).ok_or(std::io::ErrorKind::InvalidInput)?;
        let held = hold(&was);
        rename_free(new, &v.new)?;
        if let Err(e) = rename_free(&was, &v.was) { let _ = std::fs::remove_file(&v.new); return Err(e); }
        if let Some(d) = target.parent().and_then(|d| std::fs::File::open(d).ok()) { let _ = d.sync_all(); }
        Ok((v, held))
    })();
    let (v, _held) = match named { Ok(v) => v, Err(e) => { let _ = std::fs::remove_file(&was); return Err(format!("The file was not replaced, as the version there could not be kept meanwhile: {e}")); } };
    /* (once more right before the first byte: what is kept is what is there, or another program saved it in between) */
    if stamp(target) != at { v.remove(); return Err(if known.is_some() { CHANGED } else { MEANWHILE }.into()); }
    let into = |from: &Path| -> std::io::Result<()> {
        /* (never cut first: written over from the start, and what is left of a longer one cut off after) */
        let mut to = std::fs::OpenOptions::new().write(true).open(target)?;
        let n = std::io::copy(&mut std::fs::File::open(from)?, &mut to)?;
        to.set_len(n)?;
        to.sync_all()
    };
    let done = into(&v.new).and_then(|()| if same(target)? { Ok(()) } else { Err(std::io::Error::other("it did not read back the same")) });
    let Err(e) = done else { v.remove(); return Ok(()) };
    /* (another program wrote to it meanwhile: its version is not written over, and the one from before stays beside it) */
    if torn(target, &v.new, &v.was).is_ok_and(|t| !t) {
        let _ = std::fs::remove_file(&v.new);
        return Err(format!("Another program saved this file at the same moment, and its version was left there. The one from before was kept as {}.", Versions::show(&v.was, target, "kept version").to_string_lossy()));
    }
    if into(&v.was).is_ok() && short_hash_of(target).is_ok_and(|h| h == v.holds_was) { v.remove(); return Err(format!("The file could not be replaced: {e}")); }
    let _ = std::fs::remove_file(&v.new);
    Err(format!("The file could not be replaced: {e}. The version that was there was kept as {}.", Versions::show(&v.was, target, "other version").to_string_lossy()))
}

/// A save cut short half way (a crash, a power cut): the versions it kept, and those of a later one that began with the
/// file already damaged (another try, or the kept version being put back).
#[cfg(target_os = "linux")]
struct Cut { v: Versions, held: Held, later: Vec<Versions>, _helds: Vec<Held> }
/// None when nothing is kept, a save is still going on, or the file is whole: it is one of the two versions, or somebody
/// saved it since. What was left beside it is then settled. Only with the folder's turn held.
#[cfg(target_os = "linux")]
fn cut_short(target: &Path) -> Option<Cut> {
    let mut left = Versions::left(target);
    if left.is_empty() { return None; }
    let holds = short_hash_of(target).ok()?;
    let mut helds = vec![];
    for v in &left { helds.push(if v.was.exists() { Some(hold(&v.was)?) } else { None }); }
    /* from the newest on: which one cut the file short, and whether the version it kept was itself one cut short before */
    let (mut damaged, mut has, mut cut) = (target.to_path_buf(), holds.clone(), None);
    for (i, v) in left.iter().enumerate() {
        if has == v.holds_new { break; }
        if has == v.holds_was { continue; }
        if !torn(&damaged, &v.new, &v.was).unwrap_or(v.was.exists() && !v.new.exists()) { break; }
        if helds[i].is_none() || !short_hash_of(&v.was).is_ok_and(|h| h == v.holds_was) { break; }
        (damaged, has, cut) = (v.was.clone(), v.holds_was.clone(), Some(i));
    }
    let Some(i) = cut else {
        for v in left { if holds == v.holds_was || holds == v.holds_new { v.remove(); } else { v.retire(target, false); } }
        return None;
    };
    let (held, v) = (helds.remove(i)?, left.remove(i));
    left.truncate(i);
    Some(Cut { v, held, later: left, _helds: helds.into_iter().flatten().collect() })
}
/// How the last save of a file the person opens ended (Linux: write_into): "mine" when it was cut short and the version
/// before it is kept, "theirs" when it was another person's (their versions are theirs to put back), else None.
#[tauri::command]
pub async fn cut_save(app: tauri::AppHandle, path: String) -> Result<Option<&'static str>, String> {
    #[cfg(target_os = "linux")]
    return crate::limits::within(300, Err("The folder is not answering. It may be a network or cloud folder that is offline.".into()), move || {
        let Some(target) = std::fs::canonicalize(&path).ok().filter(|t| t.is_file() && chosen(&app, t)) else { return Ok(None) };
        /* (nearly always: nothing is kept, and nothing is waited for; a save that is just beginning is waited for as it is read) */
        if kept_beside(&target).is_empty() { return Ok(None); }
        let _lock = SaveLock::take(&target)?;
        let _between = Between::turn(&target)?;
        Ok(if cut_short(&target).is_some() { Some("mine") } else if cut_by_another(&target) { Some("theirs") } else { None })
    }).await;
    #[cfg(not(target_os = "linux"))]
    { let _ = (app, path); Ok(None) }
}
/// Whether another person's save of the file was cut short: they left versions of it, it is neither of the two, and nobody
/// wrote to it since that save (their versions cannot be read, so only its time tells).
#[cfg(target_os = "linux")]
fn cut_by_another(target: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    let (Ok(m), Ok(holds)) = (std::fs::metadata(target), short_hash_of(target)) else { return false };
    kept_beside(target).iter().any(|(k, _, was, new)| k.uid() != unsafe { libc::geteuid() } && holds != *was && holds != *new && (0..600).contains(&(m.mtime() - k.ctime())))
}
/// The person's answer: the kept version written back into the file, or (`beside`) given a name of its own next to it.
/// Returns that file. The version that was being saved gets a name of its own too: nothing whole is thrown away.
#[tauri::command]
pub async fn cut_save_end(app: tauri::AppHandle, path: String, beside: bool) -> Result<String, String> {
    #[cfg(target_os = "linux")]
    return off_thread(move || {
        let target = std::fs::canonicalize(&path).ok().filter(|t| t.is_file() && chosen(&app, t)).ok_or("The file was not found. It may have been moved or deleted.")?;
        let at = end_cut_save(&target, beside)?;
        grant(&app, [at.clone()]);
        Ok(at.to_string_lossy().into_owned())
    }).await;
    #[cfg(not(target_os = "linux"))]
    { let _ = (app, path, beside); Err("Nothing is kept.".into()) }
}
#[cfg(target_os = "linux")]
fn end_cut_save(target: &Path, beside: bool) -> Result<PathBuf, String> {
    let _writing = Writing::begin()?;
    let _lock = SaveLock::take(target)?;
    /* (from the look on: a save another PDFBrick makes meanwhile is waited for and seen, never written over) */
    let _between = Between::turn(target)?;
    let Cut { v, held, later, _helds } = cut_short(target).ok_or("The kept version is no longer there.")?;
    /* (what was being saved, by this save and by a later one that began with the damaged file; `later` kept only that) */
    let unfinished = || {
        for x in later.iter().chain([&v]) {
            if x.holds_new != v.holds_was && short_hash_of(&x.new).is_ok_and(|h| h == x.holds_new) && Versions::show(&x.new, target, "unfinished save") == x.new { crate::kept::keep_version(&x.new, target); }
        }
        for x in &later { let _ = std::fs::remove_file(&x.was); let _ = std::fs::remove_file(&x.new); }
    };
    if beside {
        let at = Versions::show(&v.was, target, "kept version");
        if at == v.was { return Err("You can't save in this folder (no permission). Use Save as to put it somewhere else.".into()); }
        unfinished();
        return Ok(at);
    }
    if !writable(target) { return Err("The file is read-only. Use Save as to keep your changes in a new file.".into()); }
    /* (what the file holds now goes to its earlier versions first, as before any save) */
    crate::kept::follow(target);
    crate::kept::keep(target);
    let again = target.with_file_name(format!(".{}.pdfbrick-saving", crate::runs::new_name()));
    let copied = (|| {
        use std::os::unix::fs::OpenOptionsExt;
        let mut to = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&again)?;
        std::io::copy(&mut std::fs::File::open(&v.was)?, &mut to)?;
        to.sync_all()
    })();
    let done = copied.map_err(|e| format!("The file could not be replaced: {e}")).and_then(|()| write_into(&again, target, None, &|p| Ok(short_hash_of(p)? == v.holds_was)));
    let _ = std::fs::remove_file(&again);
    done?;
    unfinished();
    let _ = std::fs::remove_file(&v.was);
    drop(held);
    settle(target, false);
    Ok(target.to_path_buf())
}

/// Unix: gives the new file the old one's group and mode, and checks that it has them.
#[cfg(unix)]
fn keep_access(old: &std::fs::Metadata, new: &Path) -> std::io::Result<()> {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    if std::fs::metadata(new)?.gid() != old.gid() { std::os::unix::fs::chown(new, None, Some(old.gid()))?; }
    /* (a drive without modes of its own refuses the change, but already shows every file alike: only the result counts) */
    let set = std::fs::set_permissions(new, old.permissions());
    if std::fs::metadata(new)?.permissions().mode() & 0o777 == old.permissions().mode() & 0o777 { return Ok(()); }
    set.and(Err(std::io::ErrorKind::PermissionDenied.into()))
}

/// Puts `new` in the place of the file `target` in one step and says where the replaced file is now, or None on a drive
/// that can only replace it outright.
#[cfg(unix)]
fn swap_in(new: &Path, target: &Path, aside: &Path) -> std::io::Result<Option<PathBuf>> {
    use std::os::unix::ffi::OsStrExt;
    let c = |p: &Path| std::ffi::CString::new(p.as_os_str().as_bytes()).map_err(std::io::Error::other);
    let (a, b) = (c(new)?, c(target)?);
    #[cfg(target_os = "linux")]
    let done = !cannot_swap() && unsafe { libc::syscall(libc::SYS_renameat2, libc::AT_FDCWD, a.as_ptr(), libc::AT_FDCWD, b.as_ptr(), libc::RENAME_EXCHANGE) } == 0;
    #[cfg(target_os = "macos")]
    let done = unsafe { libc::renamex_np(a.as_ptr(), b.as_ptr(), libc::RENAME_SWAP) } == 0;
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    let done = { let _ = (&a, &b); false };
    /* the two changed places: the replaced file has the new one's old name */
    if done { return Ok(Some(new.to_path_buf())); }
    let e = if cannot_swap() { std::io::Error::from_raw_os_error(libc::EINVAL) } else { std::io::Error::last_os_error() };
    if !matches!(e.raw_os_error(), Some(libc::EINVAL | libc::ENOSYS | libc::ENOTSUP)) { return Err(e); }
    /* (a drive that cannot do that: the file there gets a second name first, so that it can be looked at, and put back) */
    let kept = std::fs::hard_link(target, aside).is_ok();
    if let Err(e) = std::fs::rename(new, target) { if kept { let _ = std::fs::remove_file(aside); } return Err(e); }
    Ok(kept.then(|| aside.to_path_buf()))
}
/// A test stands in here for a drive that cannot change two files' places.
#[cfg(unix)]
fn cannot_swap() -> bool {
    #[cfg(test)]
    return NO_SWAP.get();
    #[cfg(not(test))]
    false
}
#[cfg(test)]
thread_local! { static NO_SWAP: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }
/// Windows: ReplaceFile, made for this. The new file takes over the old one's access list, encryption, other marks and
/// named streams (the "came from the internet" mark is one), and the old file is set aside. Asked to fail when it
/// cannot carry them over, never to go on without them (PB-A05).
#[cfg(windows)]
fn swap_in(new: &Path, target: &Path, aside: &Path) -> std::io::Result<Option<PathBuf>> {
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{ReplaceFileW, REPLACE_FILE_FLAGS};
    let (t, n, w) = (wide(target)?, wide(new)?, wide(aside)?);
    let Err(e) = (unsafe { ReplaceFileW(PCWSTR(t.as_ptr()), PCWSTR(n.as_ptr()), PCWSTR(w.as_ptr()), REPLACE_FILE_FLAGS(0), None, None) }) else { return Ok(Some(aside.to_path_buf())) };
    /* (a Win32 error number is the low half of its HRESULT) */
    let e = std::io::Error::from_raw_os_error(e.code().0 & 0xffff);
    /* stopped half way (ERROR_UNABLE_TO_MOVE_REPLACEMENT_2): the old file is set aside and nothing is in its place */
    /* (never over a file another program has put there since) */
    if !target.exists() && aside.exists() { rename_free(aside, target)?; }
    if held(&e) { return Err(e); }
    /* gone for a moment: another program is replacing it too. Tried again, and then seen to be changed */
    if !target.exists() { return Err(std::io::Error::from_raw_os_error(32)); }
    /* a drive that does not do this (some network ones and USB sticks): replaced outright, as before, but only when
       the new file is as protected as the old one already */
    if same_protection(new, target) { std::fs::rename(new, target).map(|()| None) } else { Err(std::io::Error::other(NOT_KEPT)) }
}
/// Windows: a path for a system call: full, so a long one works, and ended with a zero.
#[cfg(windows)]
fn wide(p: &Path) -> std::io::Result<Vec<u16>> {
    use std::os::windows::ffi::OsStrExt;
    let full = lexical(p).ok_or(std::io::ErrorKind::InvalidInput)?;
    Ok(full.as_os_str().encode_wide().chain([0]).collect())
}
/// Windows: whether two files have the same access list, and neither is encrypted. Not known counts as no.
#[cfg(windows)]
fn same_protection(a: &Path, b: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    let plain = |p: &Path| std::fs::metadata(p).is_ok_and(|m| m.file_attributes() & 0x4000 == 0);
    let (x, y) = (access_list(a), access_list(b));
    plain(a) && plain(b) && x.is_some() && x == y
}
/// Windows: a file's access list (its DACL), as the system gives it.
#[cfg(windows)]
fn access_list(p: &Path) -> Option<Vec<u8>> {
    use windows::core::PCWSTR;
    use windows::Win32::Security::{GetFileSecurityW, DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR};
    let name = wide(p).ok()?;
    let mut need = 0u32;
    let _ = unsafe { GetFileSecurityW(PCWSTR(name.as_ptr()), DACL_SECURITY_INFORMATION.0, None, 0, &mut need) };
    if need == 0 { return None; }
    let mut buf = vec![0u8; need as usize];
    unsafe { GetFileSecurityW(PCWSTR(name.as_ptr()), DACL_SECURITY_INFORMATION.0, Some(PSECURITY_DESCRIPTOR(buf.as_mut_ptr().cast())), need, &mut need) }.as_bool().then_some(buf)
}

/// Opens a file so that nobody can write to it while the handle is held; an error when somebody still has it open for
/// writing. Only Windows can say so: elsewhere there is nothing to hold.
#[cfg(not(windows))]
fn hold_still(_p: &Path) -> std::io::Result<Option<std::fs::File>> { Ok(None) }
#[cfg(windows)]
fn hold_still(p: &Path) -> std::io::Result<Option<std::fs::File>> {
    use std::os::windows::fs::OpenOptionsExt;
    let mut held_open = None;
    /* (others may read it and take it away, FILE_SHARE_READ | FILE_SHARE_DELETE, but not write) */
    rename_retrying(p, p, |a, _| { held_open = Some(std::fs::OpenOptions::new().read(true).share_mode(1 | 4).open(a)?); Ok(()) }, std::thread::sleep)?;
    Ok(held_open)
}

/// Another program saved the file in the moment before the swap, and `was` is its version: put back in its place. When
/// that cannot be done (or it saved once more since), its version is kept beside the file under a name people see.
/// Returns what to tell the page.
fn put_back(was: &Path, target: &Path, ours: impl Fn(&Path) -> std::io::Result<bool>) -> String {
    #[cfg(windows)]
    if ours(target).unwrap_or(false) && rename_retrying(was, target, |a, b| std::fs::rename(a, b), std::thread::sleep).is_ok() { return CHANGED.into(); }
    /* (elsewhere the two change places, and what comes out is looked at: a third save in this very moment goes back) */
    #[cfg(not(windows))]
    let out = {
        let aside = || target.with_file_name(format!(".{}.pdfbrick-saving", crate::runs::new_name()));
        let mut out = was.to_path_buf();
        if ours(target).unwrap_or(false) {
            match swap_in(was, target, &aside()) {
                Ok(None) => return CHANGED.into(),
                Ok(Some(o)) if ours(&o).unwrap_or(false) => { let _ = std::fs::remove_file(&o); return CHANGED.into(); }
                Ok(Some(o)) => out = swap_in(&o, target, &aside()).ok().flatten().unwrap_or(o),
                Err(_) => {}
            }
        }
        out
    };
    #[cfg(not(windows))]
    let was = out.as_path();
    let (stem, ext) = (target.file_stem().unwrap_or_default().to_string_lossy(), target.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
    let free = (1..1000).map(|k| target.with_file_name(format!("{stem} (other version {k}){ext}"))).find(|p| !p.exists());
    let kept = free.filter(|p| std::fs::rename(was, p).is_ok()).unwrap_or_else(|| was.to_path_buf());
    format!("Another program saved this file at the same moment. Its version was kept as {}.", kept.to_string_lossy())
}

/// Whether an error is another program holding the file for a moment: access denied, or on Windows a sharing or lock
/// violation (antivirus, the search indexer and OneDrive open a file just written or synced), which ReplaceFile can also
/// tell as 1175 (the file could not be moved out of the way; nothing was changed).
fn held(e: &std::io::Error) -> bool {
    e.kind() == std::io::ErrorKind::PermissionDenied || (cfg!(windows) && matches!(e.raw_os_error(), Some(32 | 33 | 1175)))
}

/// Renames, trying again for about 2 s while the file is held (held above); any other error, or still held after the
/// last wait, is returned. `rename` and `wait` are passed in so a test can stand in for them.
fn rename_retrying(from: &Path, to: &Path, mut rename: impl FnMut(&Path, &Path) -> std::io::Result<()>, mut wait: impl FnMut(std::time::Duration)) -> std::io::Result<()> {
    const WAITS_MS: [u64; 8] = [20, 50, 100, 150, 250, 350, 450, 600];
    let mut waits = WAITS_MS.iter();
    loop {
        match rename(from, to) {
            Err(e) if held(&e) => match waits.next() {
                Some(ms) => wait(std::time::Duration::from_millis(*ms)),
                None => return Err(e),
            },
            done => return done,
        }
    }
}

/// Windows: takes the hidden mark off a save's temporary file (only that mark), through a handle, so a long path works.
#[cfg(windows)]
pub(crate) fn unhide(p: &Path) -> std::io::Result<()> {
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Storage::FileSystem::{FileBasicInfo, SetFileInformationByHandle, FILE_BASIC_INFO};
    /* FILE_READ_ATTRIBUTES | FILE_WRITE_ATTRIBUTES, sharing everything: a scanner reading it does not stop this */
    let f = std::fs::OpenOptions::new().access_mode(0x80 | 0x100).share_mode(7).open(p)?;
    let attrs = f.metadata()?.file_attributes();
    if attrs & 0x2 == 0 {
        return Ok(());
    }
    /* (times left at 0 are left as they are; attributes of 0 would also mean "leave", so a file with no other mark
       gets FILE_ATTRIBUTE_NORMAL) */
    let rest = attrs & !0x2;
    let info = FILE_BASIC_INFO { FileAttributes: if rest == 0 { 0x80 } else { rest }, ..Default::default() };
    unsafe { SetFileInformationByHandle(HANDLE(f.as_raw_handle()), FileBasicInfo, std::ptr::addr_of!(info).cast(), std::mem::size_of::<FILE_BASIC_INFO>() as u32) }
        .map_err(|e| std::io::Error::other(e.to_string()))
}

/// Temporary files of this file's earlier saves that a crash left behind, once they are more than a week old: a younger
/// one may be another PDFBrick window's save that is still running, so it stays.
fn clear_old_temps(dir: &Path, short: &str) {
    let prefix = format!(".{short}.");
    let week = std::time::Duration::from_secs(7 * 24 * 60 * 60);
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let n = e.file_name().to_string_lossy().to_string();
        if !n.starts_with(&prefix) || !n.ends_with(".pdfbrick-saving") {
            continue;
        }
        let Ok(m) = e.metadata() else { continue };
        if m.is_file() && m.modified().ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age > week) {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

/// Save: back to a PDF the person opened in this session, safely. async: off the window's thread (see read_file).
#[tauri::command]
pub async fn save_to(request: Request<'_>) -> Result<String, String> {
    let path = header_path(&request)?;
    // moved, renamed or deleted since it was opened: the page offers Save as ("MISSING:" marks this)
    // (only for a file opened here: any other path gets one answer whether it is there or not, so this never tells the
    // page which files are on the PC)
    if !path.exists() && was_savable(&path) {
        return Err("MISSING: The file is no longer where it was opened from.".into());
    }
    let (target, was) = may_save(&path).ok_or("That file was not opened in PDFBrick, so it is not written to. Use Save as.")?;
    let ext = ext_of(&target.to_string_lossy());
    if !in_place(&ext) {
        return Err("Only PDF, Word, PowerPoint, Excel, CSV, web page, EPUB and zip files are saved in place.".into());
    }
    // a Word, PowerPoint or Excel file is a zip package, a web page and a CSV are text: anything else is never written
    // over one
    let bytes = if ext == "pdf" { pdf_body(&request)? } else if ext == "html" || ext == "htm" { html_body(&request)? } else if ext == "csv" || ext == "tsv" { table_body(&request)? } else if TEXT_IN_PLACE.contains(&ext.as_str()) { text_body(&request)? } else { zip_body(&request)? };
    let clearing = request.headers().get("x-clearing").is_some_and(|v| v == "1");
    let force = request.headers().get("x-force").is_some_and(|v| v == "1");
    let seen = request.headers().get("x-stamp").and_then(|v| v.to_str().ok()).map(str::to_string);
    let previous = header(&request, "x-previous").map(percent_decode).transpose()?.filter(|w| previous_word_ok(w));
    let turn = turn_of(&request);
    off_thread(move || {
        let _lock = SaveLock::take(&target)?;
        not_older(&target, turn)?;
        // changed since this tab read or saved it (another program, or this file saved from another tab): the page asks
        // before overwriting ("CHANGED:" marks this)
        if !force && stale(&target, seen.as_deref(), was) {
            return Err(CHANGED.into());
        }
        if let Some(word) = previous { keep_previous(&target, &word)?; }
        /* the version on disk is kept in PDFBrick's own folder first, so this save can be taken back (kept.rs) */
        /* (words were taken out of it: no copy with them in it is made, and the earlier ones go) */
        crate::kept::follow(&target);
        if !clearing { crate::kept::keep(&target); }
        let known = seen.or_else(|| was.map(|w| token(Some(w)))).filter(|_| !force).map(|t| Known::of(&target, t));
        write_over(&target, &bytes, known.as_ref(), clearing)?;
        landed(&target, turn);
        if clearing { crate::kept::forget(&target); } else { crate::kept::saved(&target); }
        Ok(token(written(&target, &bytes)))
    }).await
}

/// After a write: the file may be saved again, and the version now there is known by what was written. Another program's
/// save just after the swap is then seen at the next one: what the file holds is not this.
fn written(p: &Path, bytes: &[u8]) -> Option<Stamp> {
    let st = stamp(p);
    remember_contents(p, token(st), hash_bytes(bytes));
    if let Ok(real) = std::fs::canonicalize(p) { allow_save_as(real, st); }
    st
}

/// The word put in the kept copy's name ("Book (previous).pdf"), in the person's language: letters and spaces only.
fn previous_word_ok(w: &str) -> bool {
    !w.is_empty() && w.chars().count() <= 30 && w.chars().all(|c| c.is_alphabetic() || c == ' ')
}
/// Before a file is written again (Rebuild), the one it replaces is kept beside it as "name (previous).ext": one copy,
/// replaced each time, so they never pile up. Never written over: anything there that is not a plain file.
fn keep_previous(target: &Path, word: &str) -> Result<(), String> {
    if !target.is_file() { return Ok(()); }
    let stem = target.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let ext = target.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let dir = target.parent().ok_or("No folder.")?;
    let copy = dir.join(format!("{stem} ({word}){ext}"));
    if let Ok(m) = std::fs::symlink_metadata(&copy) {
        #[cfg(target_os = "linux")]
        if m.file_type().is_file() && !writable(&copy) { return Err("The copy of the last version kept beside the file is read-only, so nothing was saved.".into()); }
        if !m.file_type().is_file() { return Err("The copy of the last version could not be kept beside the file, so nothing was saved.".into()); }
    }
    /* made whole under another name, checked, and only then put in the last one's place (PB-A16): stopped part way,
       the copy kept before is still there */
    let no = |e: std::io::Error| format!("The copy of the last version could not be kept: {e}");
    #[cfg(target_os = "linux")]
    let part = dir.join(format!(".{}.{}-previous.pdfbrick-saving", stem.chars().take(40).collect::<String>(), crate::runs::unguessable()));
    #[cfg(not(target_os = "linux"))]
    let part = dir.join(format!(".{}.{:x}-previous.pdfbrick-saving", stem.chars().take(40).collect::<String>(), std::process::id()));
    let made = (|| -> std::io::Result<()> {
        #[cfg(target_os = "linux")]
        copy_new(target, &part)?;
        #[cfg(not(target_os = "linux"))]
        std::fs::copy(target, &part)?;
        std::fs::OpenOptions::new().write(true).open(&part)?.sync_all()?;
        if hash_file(&part)? != hash_file(target)? { return Err(std::io::Error::other("it did not read back the same")); }
        same_access(target, &part)?;
        rename_retrying(&part, &copy, |a, b| std::fs::rename(a, b), std::thread::sleep)
    })();
    if made.is_err() { let _ = std::fs::remove_file(&part); }
    made.map_err(no)
}
/// Linux: a copy under a name nothing has: a link somebody put there is never written through. For the same people as the
/// file, or, where their group cannot be given to it, for this person only.
#[cfg(target_os = "linux")]
fn copy_new(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
    let (mut f, m) = (std::fs::File::open(from)?, std::fs::metadata(from)?);
    std::io::copy(&mut f, &mut std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(to)?)?;
    if keep_access(&m, to).is_err() { std::fs::set_permissions(to, std::fs::Permissions::from_mode(0o600))?; }
    Ok(())
}
/// Gives a copy the access list of the file it was made from: a copy of a private file is as private (the system gives
/// a new file its folder's). Elsewhere the copy has the file's mode already.
#[cfg(not(windows))]
fn same_access(_from: &Path, _to: &Path) -> std::io::Result<()> { Ok(()) }
#[cfg(windows)]
fn same_access(from: &Path, to: &Path) -> std::io::Result<()> {
    use windows::core::PCWSTR;
    use windows::Win32::Security::{SetFileSecurityW, DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR};
    let Some(mut list) = access_list(from) else { return Ok(()) };
    if access_list(to).as_ref() == Some(&list) { return Ok(()); }
    let name = wide(to)?;
    if unsafe { SetFileSecurityW(PCWSTR(name.as_ptr()), DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR(list.as_mut_ptr().cast())) }.as_bool() { Ok(()) } else { Err(std::io::Error::last_os_error()) }
}

/// A file the person chose before (opened, or saved with Save as) made writable again in this session, for Rebuild,
/// which writes the same files as the last build. Only files chosen by the person (not every file of a searched
/// folder) and only the types saved in place. Answers whether it may be written; its stamp goes to the ticket.
#[tauri::command]
pub async fn allow_again(app: tauri::AppHandle, path: String, ticket: Option<String>) -> Result<bool, String> {
    off_thread(move || {
        let Ok(p) = std::fs::canonicalize(&path) else { return Ok(false) };
        if !in_place(&ext_of(&path)) || !p.is_file() || !with_granted(&app, |g| g.holds(&p)) { return Ok(false); }
        keep_ticket(ticket, stamp(&p));
        allow_save(&p);
        Ok(true)
    }).await
}

/// What each kind of file is called in the Save as dialog, and its ending ("*": a file a tool made keeps its own).
fn kind_label(kind: &str) -> (&'static str, &'static str) {
    match kind {
        "brick" => ("brick", "PDFBrick project"),
        "docx" => ("docx", "Word document"),
        "pptx" => ("pptx", "PowerPoint presentation"),
        "xlsx" => ("xlsx", "Excel workbook"),
        "csv" => ("csv", "CSV"),
        "zip" => ("zip", "Zip archive"),
        // any other file a tool makes (a picture, Markdown, text, an attachment taken out of a PDF): its own ending
        "file" => ("*", "File"),
        _ => ("pdf", "PDF"),
    }
}

fn usable(ending: &str) -> bool { !ending.is_empty() && ending.len() <= 10 && ending.chars().all(|c| c.is_ascii_alphanumeric()) }

/// The bytes the page sent, checked to be what the ending says before anything is written.
fn body_for(ext: &str, request: &Request<'_>) -> Result<Vec<u8>, String> {
    match ext {
        "pdf" => pdf_body(request),
        "brick" | "docx" | "pptx" | "xlsx" | "zip" => zip_body(request),
        _ => body_bytes(request),
    }
}

/// The path the dialog gave, with the ending added when the name typed had none (added, not swapped:
/// set_extension made "Report v1.2" into "Report v1.pdf").
pub(crate) fn with_ending(mut path: PathBuf, ext: &str) -> Result<PathBuf, String> {
    if ext_of(&path.to_string_lossy()) != ext {
        let mut s = path.into_os_string();
        s.push(format!(".{ext}"));
        path = PathBuf::from(s);
        // the dialog asked about the name as typed, not this one: never replace a file nobody was asked about
        if path.exists() {
            let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            return Err(format!("{shown} already exists, so nothing was saved. Use Save as again and choose another name."));
        }
    }
    Ok(path)
}

/// A file as it was when the person picked it in a dialog (they said yes to replacing that version, or there was none): its
/// size and time, and what it held, as those two can name another version by the time the file to write is made.
fn picked(path: &Path) -> Known { Known { token: token(stamp(path)), hash: hash_file(path).ok() } }

/// Writes a file to a path the person chose in the dialog, then lets the app read and save it later. `was`: the file as
/// it was when it was picked.
async fn write_chosen(app: &tauri::AppHandle, path: PathBuf, ext: String, bytes: Vec<u8>, ticket: Option<String>, was: Known, turn: Option<Turn>) -> Result<String, String> {
    let path = off_thread(move || { write_picked(&path, &ext, &bytes, ticket, &was, turn)?; Ok(path) }).await?;
    grant(app, [path.clone()]);
    Ok(path.to_string_lossy().to_string())
}
/// Only over the version picked, or one saved from here since by an older save: another program's (a second PDFBrick's
/// too), saved while this one was being made, is not what the person agreed to replace. Looked at as the file is swapped in.
fn write_picked(path: &Path, ext: &str, bytes: &[u8], ticket: Option<String>, was: &Known, turn: Option<Turn>) -> Result<(), String> {
    let path = &led_to(path);
    let _lock = SaveLock::take(path)?;
    not_older(path, turn)?;
    let real = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let here;
    let known = if was.is(path).unwrap_or(false) { was } else if ours(path) { here = Known::of(&real, token(stamp(path))); &here } else { return Err(MEANWHILE.into()) };
    /* (written over a file renamed outside PDFBrick: its copies are found by what it holds until now) */
    crate::kept::follow(path);
    /* (one yes too many in the file window: the version there can be taken back from History) */
    if cfg!(target_os = "linux") { crate::kept::keep(path); }
    write_over(path, bytes, Some(known), false).map_err(|e| if e == CHANGED { MEANWHILE.into() } else { e })?;
    landed(path, turn);
    crate::kept::saved(path);
    if in_place(ext) { keep_ticket(ticket, written(path, bytes)); }
    Ok(())
}
const MEANWHILE: &str = "Another program saved this file while this save was being made, so it was not written over. Save again.";

/// Where a link the person picked leads, so the file itself is written and the link stays (also one whose file is not there
/// yet). Windows: the path as it is.
pub(crate) fn led_to(path: &Path) -> PathBuf {
    let mut at = path.to_path_buf();
    if cfg!(windows) { return at; }
    for _ in 0..40 {
        let Ok(to) = std::fs::read_link(&at) else { return at };
        at = at.parent().map(|d| d.join(&to)).unwrap_or(to);
    }
    path.to_path_buf()
}

fn header<'a>(request: &'a Request<'_>, name: &str) -> Option<&'a str> {
    request.headers().get(name).and_then(|v| v.to_str().ok())
}

/// A file window that belongs to PDFBrick's own: it stays in front of it. (Without one, a click on PDFBrick put the open
/// file window behind it, and it looked as if nothing had happened.)
pub(crate) fn file_dialog(app: &tauri::AppHandle) -> tauri_plugin_dialog::FileDialogBuilder<tauri::Wry> {
    use tauri::Manager;
    use tauri_plugin_dialog::DialogExt;
    let dialog = app.dialog().file();
    /* (an AppImage runs inside its own unpacked copy, and GTK's window would begin there) */
    #[cfg(target_os = "linux")]
    let dialog = match crate::linux::persons_folder() { Some(d) => dialog.set_directory(d), None => dialog };
    match app.get_webview_window("main") { Some(w) => dialog.set_parent(&w), None => dialog }
}

/// One file window at a time on Linux: GTK's does not hold the window behind it, and every click there opened another.
/// PDFBrick's window takes no clicks while this is held; None while a file window is open (as if it was cancelled).
pub(crate) struct OneWindow(#[cfg(target_os = "linux")] Option<tauri::WebviewWindow>);
#[cfg(target_os = "linux")]
static ASKING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// The same for a file to be saved: it waits until the other window is closed, as the file would be lost without a word.
pub(crate) async fn saving_window(app: &tauri::AppHandle) -> Option<OneWindow> {
    #[cfg(target_os = "linux")]
    loop {
        if let Some(w) = one_window(app) { return Some(w); }
        off_thread(|| { std::thread::sleep(std::time::Duration::from_millis(200)); Ok(()) }).await.ok()?;
    }
    #[cfg(not(target_os = "linux"))]
    one_window(app)
}
pub(crate) fn one_window(app: &tauri::AppHandle) -> Option<OneWindow> {
    #[cfg(target_os = "linux")]
    {
        use tauri::Manager;
        if ASKING.swap(true, std::sync::atomic::Ordering::SeqCst) { return None; }
        let w = app.get_webview_window("main");
        if let Some(w) = &w { let _ = w.set_enabled(false); }
        Some(OneWindow(w))
    }
    #[cfg(not(target_os = "linux"))]
    { let _ = app; Some(OneWindow()) }
}
#[cfg(target_os = "linux")]
impl Drop for OneWindow {
    fn drop(&mut self) {
        if let Some(w) = &self.0 {
            let _ = w.set_enabled(true);
            let _ = w.set_focus();
            /* (the page itself too: it lost the keyboard while the window took no clicks) */
            let page: &tauri::Webview = w.as_ref();
            let _ = page.set_focus();
        }
        ASKING.store(false, std::sync::atomic::Ordering::SeqCst);
    }
}

/// A question in a box that belongs to PDFBrick's window, so it cannot end up behind it.
pub(crate) fn question(app: &tauri::AppHandle, text: impl Into<String>) -> tauri_plugin_dialog::MessageDialogBuilder<tauri::Wry> {
    use tauri::Manager;
    use tauri_plugin_dialog::DialogExt;
    let dialog = app.dialog().message(text);
    match app.get_webview_window("main") { Some(w) => dialog.parent(&w), None => dialog }
}

/// A path as Windows' own dialogs and Explorer take it: they ignore one written "\\?\C:\Work" (how files opened from Explorer
/// come), and showed C:\ instead of the file's folder.
pub(crate) fn dialog_dir(dir: &str) -> PathBuf {
    match dir.strip_prefix(r"\\?\") {
        Some(rest) if rest.to_lowercase().starts_with(r"unc\") => PathBuf::from(format!(r"\\{}", &rest[4..])),
        Some(rest) => PathBuf::from(rest),
        None => PathBuf::from(dir),
    }
}

/// Save as: the person picks where (the dialog is opened here, so the page never names a path); returns that path.
/// The dialog opens in the folder the page suggests (x-dir: where a restored crash copy came from). With x-kind
/// "brick" it saves a project file (a zip) instead of a PDF.
#[tauri::command]
pub async fn save_as(app: tauri::AppHandle, request: Request<'_>) -> Result<Option<String>, String> {
    // what is saved: a PDF (the default), a project, or an Office file or CSV exported from Write, Slides or Sheets
    // (those once went quietly to Downloads: PB-R1-004). Each is checked to be what its name says before it is written
    let kind = header(&request, "x-kind").unwrap_or("pdf").to_string();
    let (ext, label) = kind_label(&kind);
    let name = header(&request, "x-name").map(percent_decode).transpose()?.unwrap_or_else(|| format!("Document.{ext}"));
    let own = ext_of(&name);
    /* (Linux: a README or .gitignore taken out of a PDF is saved under the name it has, or the one typed) */
    let ext: String = if ext == "*" && cfg!(target_os = "linux") && !usable(&own) { String::new() } else if ext == "*" {
        if own.is_empty() || own.len() > 10 || !own.chars().all(|c| c.is_ascii_alphanumeric()) { return Err("That file has no usable ending, so nothing was saved.".into()); }
        own
    } else { ext.to_string() };
    let (bytes, turn) = (body_for(&ext, &request)?, turn_of(&request));
    let dir = header(&request, "x-dir").map(percent_decode).transpose()?.map(|d| dialog_dir(&d)).filter(|d| d.is_dir());
    let Some(one) = saving_window(&app).await else { return Ok(None) };
    let mut dialog = file_dialog(&app).set_file_name(safe_name(&name));
    if !ext.is_empty() { dialog = dialog.add_filter(label, &[ext.as_str()]); }
    if let Some(d) = dir { dialog = dialog.set_directory(d); }
    let chosen = dialog.blocking_save_file();
    drop(one);
    let Some(chosen) = chosen else { return Ok(None) };
    let path = chosen.into_path().map_err(|e| e.to_string())?;
    let path = if ext.is_empty() { path } else { with_ending(path, &ext)? };
    let ticket = header(&request, "x-ticket").map(str::to_string);
    let (was, path) = off_thread(move || Ok((picked(&path), path))).await?;
    write_chosen(&app, path, ext, bytes, ticket, was, turn).await.map(Some)
}

/// Places picked in a Save as dialog that offered more than one type, waiting for their file: by the one-time token
/// handed to the page. The page never names a path; it can only fill the place the person chose.
struct Pick { path: PathBuf, was: Known, ext: String, at: std::time::Instant }
/// How long a picked place waits for its file.
const PICK_LIFE: std::time::Duration = std::time::Duration::from_secs(600);
static PICKS: Mutex<Option<HashMap<String, Pick>>> = Mutex::new(None);

/// The type a chosen name is saved as: its own ending when that is one of the types offered, else the first offered.
fn kind_from_name(path: &str, kinds: &[String]) -> String {
    let own = ext_of(path);
    kinds.iter().find(|k| kind_label(k).0 == own).cloned().unwrap_or_else(|| kinds[0].clone())
}

/// Linux: the types a name can be typed with, on the file window's one line: "Word document (.docx), PDF (.pdf)".
fn all_kinds(kinds: &[String]) -> String { kinds.iter().map(|k| { let (e, l) = kind_label(k); format!("{l} (.{e})") }).collect::<Vec<_>>().join(", ") }

/// Save as with every type the work can be (a Write document as Word or PDF; a deck as PowerPoint or PDF; a workbook as
/// Excel, PDF or CSV): the person picks the place and the type together, and only then does the page make the file
/// (save_picked). x-kinds: the types, the suggested one first. Returns {token, kind, path}, or null when cancelled.
#[tauri::command]
pub async fn pick_save(app: tauri::AppHandle, request: Request<'_>) -> Result<Option<serde_json::Value>, String> {
    let kinds: Vec<String> = header(&request, "x-kinds").unwrap_or("pdf").split(',').map(str::trim)
        .filter(|k| !k.is_empty() && *k != "file").map(str::to_string).take(6).collect();
    if kinds.is_empty() { return Err("Nothing to save as.".into()); }
    let first = kind_label(&kinds[0]).0;
    let name = header(&request, "x-name").map(percent_decode).transpose()?.unwrap_or_else(|| format!("Document.{first}"));
    let dir = header(&request, "x-dir").map(percent_decode).transpose()?.map(|d| dialog_dir(&d)).filter(|d| d.is_dir());
    let Some(one) = saving_window(&app).await else { return Ok(None) };
    let mut dialog = file_dialog(&app).set_file_name(safe_name(&name));
    // the suggested type first: Windows shows the first filter and adds its ending; changing the type changes the ending.
    // Linux's dialog does not say which type was chosen, so it has one line that names them all; a name typed with another
    // offered ending (Report.pdf) is saved as that type
    if cfg!(target_os = "linux") {
        let ends: Vec<&str> = kinds.iter().map(|k| kind_label(k).0).collect();
        dialog = dialog.add_filter(all_kinds(&kinds), &ends);
    } else { for k in &kinds { let (e, l) = kind_label(k); dialog = dialog.add_filter(l, &[e]); } }
    if let Some(d) = dir { dialog = dialog.set_directory(d); }
    let chosen = dialog.blocking_save_file();
    drop(one);
    let Some(chosen) = chosen else { return Ok(None) };
    let chosen = chosen.into_path().map_err(|e| e.to_string())?;
    let kind = kind_from_name(&chosen.to_string_lossy(), &kinds);
    let ext = kind_label(&kind).0.to_string();
    let path = with_ending(chosen, &ext)?;
    let (was, path) = off_thread(move || Ok((picked(&path), path))).await?;
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let seed = std::collections::hash_map::RandomState::new();
    let tok = format!("{:x}{:x}", std::hash::BuildHasher::hash_one(&seed, N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)), std::process::id());
    {
        let mut g = PICKS.lock().unwrap_or_else(|e| e.into_inner());
        let m = g.get_or_insert_with(HashMap::new);
        /* a place picked and never filled (the file could not be made) is forgotten after ten minutes */
        m.retain(|_, p| p.at.elapsed() < PICK_LIFE);
        m.insert(tok.clone(), Pick { was, path: path.clone(), ext, at: std::time::Instant::now() });
    }
    Ok(Some(serde_json::json!({ "token": tok, "kind": kind, "path": path.to_string_lossy() })))
}

/// A place picked with pick_save that the page will not fill (the person stopped, or the file could not be made).
#[tauri::command]
pub fn forget_pick(token: String) {
    if let Some(m) = PICKS.lock().unwrap_or_else(|e| e.into_inner()).as_mut() { m.remove(&token); }
}

/// Writes the file for a place picked with pick_save (x-pick: its token, used once). The bytes must be the type chosen.
#[tauri::command]
pub async fn save_picked(app: tauri::AppHandle, request: Request<'_>) -> Result<String, String> {
    let tok = header(&request, "x-pick").ok_or("Nothing was picked, so nothing was saved.")?;
    let pick = PICKS.lock().unwrap_or_else(|e| e.into_inner()).as_mut().and_then(|m| m.remove(tok))
        .filter(|p| p.at.elapsed() < PICK_LIFE)
        .ok_or("That place was already used or has expired. Use Save as again.")?;
    let bytes = body_for(&pick.ext, &request)?;
    let ticket = header(&request, "x-ticket").map(str::to_string);
    write_chosen(&app, pick.path, pick.ext, bytes, ticket, pick.was, turn_of(&request)).await
}

/// A web page written back (Web Studio): text in UTF-8 that starts with a tag, never a binary file in its place.
fn html_body(request: &Request<'_>) -> Result<Vec<u8>, String> {
    let bytes = body_bytes(request)?;
    if !looks_like_html(&bytes) {
        return Err("What would be written is not a web page, so nothing was saved.".into());
    }
    Ok(bytes)
}
pub(crate) fn looks_like_html(bytes: &[u8]) -> bool {
    let Ok(text) = std::str::from_utf8(bytes) else { return false };
    !text.contains('\0') && text.trim_start_matches('\u{feff}').trim_start().starts_with('<')
}

/// A CSV or TSV: text, never a PDF or a zip package sent by mistake. It goes back in the encoding it came in: UTF-8,
/// UTF-16 with its mark, or Windows text (one byte a letter).
fn table_body(request: &Request<'_>) -> Result<Vec<u8>, String> {
    let bytes = body_bytes(request)?;
    if !looks_like_table(&bytes) {
        return Err("What would be written is not a CSV file, so nothing was saved.".into());
    }
    Ok(bytes)
}
/// Plain text: checked as a table is.
fn text_body(request: &Request<'_>) -> Result<Vec<u8>, String> {
    let bytes = body_bytes(request)?;
    if !looks_like_table(&bytes) { return Err("What would be written is not text, so nothing was saved.".into()); }
    Ok(bytes)
}
fn looks_like_table(bytes: &[u8]) -> bool {
    if bytes.starts_with(b"%PDF-") || bytes.starts_with(b"PK\x03\x04") { return false; }
    let wide = match bytes { [0xff, 0xfe, rest @ ..] => Some((rest, false)), [0xfe, 0xff, rest @ ..] => Some((rest, true)), _ => None };
    if let Some((rest, big)) = wide {
        let units = rest.chunks_exact(2).map(|p| if big { u16::from_be_bytes([p[0], p[1]]) } else { u16::from_le_bytes([p[0], p[1]]) });
        return rest.len() % 2 == 0 && char::decode_utf16(units).all(|c| c.is_ok_and(|c| c != '\0'));
    }
    if std::str::from_utf8(bytes).is_ok() { return !bytes.contains(&0); }
    /* Windows text: no control bytes but tab, line ends and form feed, which a picture or a program has at once */
    bytes.iter().all(|b| *b >= 0x20 || matches!(b, b'\t' | b'\n' | b'\r' | 0x0c))
}

/// A project file: a zip, so it starts with a zip's local header.
fn zip_body(request: &Request<'_>) -> Result<Vec<u8>, String> {
    let bytes = body_bytes(request)?;
    if !bytes.starts_with(b"PK\x03\x04") {
        return Err("What would be written is not a complete file, so nothing was saved.".into());
    }
    Ok(bytes)
}

#[cfg(test)]
mod save_tests {
    use super::*;

    #[test]
    fn a_save_is_checked_a_piece_at_a_time() {
        let p = std::env::temp_dir().join(format!("pdfbrick-reads-back-{}", std::process::id()));
        let big: Vec<u8> = (0..(3usize << 20) + 5).map(|i| (i % 251) as u8).collect();
        std::fs::write(&p, &big).unwrap();
        assert!(reads_back(&p, &big).unwrap());
        let mut other = big.clone();
        other[(2 << 20) + 1] ^= 1;
        assert!(!reads_back(&p, &other).unwrap());
        assert!(!reads_back(&p, &big[..big.len() - 1]).unwrap());
        assert!(!reads_back(&p, &[big.as_slice(), b"x"].concat()).unwrap());
        let _ = std::fs::remove_file(&p);
        /* (write_atomic never reads the whole saved copy back into memory) */
        assert!(!include_str!("files.rs").contains(concat!("std::fs::", "read(&temp)")));
    }

    #[test]
    fn a_web_page_is_written_back_only_as_text() {
        assert!(looks_like_html(b"<!doctype html><p>Hi</p>"));
        assert!(looks_like_html("\u{feff}\n  <html></html>".as_bytes()));
        assert!(!looks_like_html(b"PK\x03\x04 not a page"));
        assert!(!looks_like_html(b"<p>a\0b</p>"));
        assert!(!looks_like_html(&[0x3c, 0xff, 0xfe]));
        assert!(SAVES_IN_PLACE.contains(&"html") && SAVES_IN_PLACE.contains(&"htm"));
        assert!(SAVES_IN_PLACE.contains(&"epub") && SAVES_IN_PLACE.contains(&"zip"));
        assert!(SAVES_IN_PLACE.contains(&"csv") && SAVES_IN_PLACE.contains(&"tsv"));
        /* text goes back in place; what a PC runs when it is opened does not */
        assert!(in_place("txt") && in_place("yaml") && ["bat", "cmd", "ps1", "js", "mjs", "sh", "bash", "zsh", "py", "rb", "php", "pl", "lua", "exe"].iter().all(|e| !in_place(e)));
        assert!(looks_like_table("\u{feff}a,b\r\n1,2".as_bytes()) && !looks_like_table(b"%PDF-1.7") && !looks_like_table(b"a\0b"));
    }

    #[test]
    fn a_csv_is_written_back_in_the_encoding_it_came_in() {
        let text = "Name;Betrag\r\nCaf\u{e9} M\u{fc}ller;1,50 \u{20ac}\r\n";
        let wide = |big: bool| -> Vec<u8> { format!("\u{feff}{text}").encode_utf16().flat_map(|u| if big { u.to_be_bytes() } else { u.to_le_bytes() }).collect() };
        assert!(looks_like_table(text.as_bytes()) && looks_like_table(&wide(false)) && looks_like_table(&wide(true)));
        assert!(looks_like_table(b"Name;Betrag\r\nCaf\xe9 M\xfcller;1,50 \x80\r\n"));
        /* half a letter, a letter cut in two, a zero inside, and files that are not text */
        assert!(!looks_like_table(&wide(false)[..5]) && !looks_like_table(&[0xff, 0xfe, 0x00, 0xd8]) && !looks_like_table(&[0xff, 0xfe, 0, 0]));
        assert!(!looks_like_table(b"\xff\xd8\xff\xe0\0\x10JFIF") && !looks_like_table(b"\x89PNG\r\n\x1a\n") && !looks_like_table(b"caf\xe9\0"));
    }

    #[test]
    fn decodes_percent_paths() {
        assert_eq!(percent_decode("C%3A%5CUsers%5Cme%5CR%C3%A9sum%C3%A9.pdf").unwrap(), "C:\\Users\\me\\Résumé.pdf");
        assert!(percent_decode("%ZZ").is_err());
    }

    #[test]
    fn a_picked_name_saves_as_the_type_its_ending_says() {
        let k = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(kind_from_name("C:\\a\\Report.pdf", &k(&["docx", "pdf"])), "pdf");
        assert_eq!(kind_from_name("C:\\a\\Report.DOCX", &k(&["docx", "pdf"])), "docx");
        // no ending, or one not offered: the suggested type (its ending is then added)
        assert_eq!(kind_from_name("C:\\a\\Report", &k(&["docx", "pdf"])), "docx");
        assert_eq!(kind_from_name("C:\\a\\Report v1.2", &k(&["pptx", "pdf"])), "pptx");
        assert_eq!(kind_from_name("/a/b.csv", &k(&["xlsx", "pdf", "csv"])), "csv");
    }

    #[test]
    fn complete_pdfs_may_have_padding_after_the_end() {
        assert!(complete_pdf(b"%PDF-1.7 body %%EOF"));
        assert!(complete_pdf(b"%PDF-1.7 body %%EOF\r\n"));
        let mut padded = b"%PDF-1.7 body %%EOF\n".to_vec();
        padded.extend(std::iter::repeat_n(0u8, 4096));
        assert!(complete_pdf(&padded));
        assert!(!complete_pdf(b"%PDF-1.7 cut off in the mid"));
        let mut junk = b"%PDF-1.7 body %%EOF".to_vec();
        junk.extend(std::iter::repeat_n(b'x', 2048));
        assert!(!complete_pdf(&junk));
        assert!(!complete_pdf(b""));
    }

    #[test]
    fn saves_a_file_whose_name_is_near_the_limit() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-long-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join(format!("{}.pdf", "L".repeat(240)));
        std::fs::write(&target, b"%PDF-1.7 old %%EOF").unwrap();
        write_atomic(&target, b"%PDF-1.7 new %%EOF").unwrap();
        assert_eq!(std::fs::read(&target).unwrap(), b"%PDF-1.7 new %%EOF");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn writes_then_swaps_and_leaves_no_temp() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-save-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join("a.pdf");
        std::fs::write(&target, b"%PDF-1.7 old %%EOF").unwrap();
        write_atomic(&target, b"%PDF-1.7 new %%EOF").unwrap();
        assert_eq!(std::fs::read(&target).unwrap(), b"%PDF-1.7 new %%EOF");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1, "the temporary file is gone");
        // a file left by an earlier crashed save is never written over, and stays for a week (another window's save
        // may still be running); one more than a week old goes with the next save
        let stale = dir.join(".a.pdf.pdfbrick-saving");
        std::fs::write(&stale, b"keep").unwrap();
        write_atomic(&target, b"%PDF-1.7 again %%EOF").unwrap();
        assert_eq!(std::fs::read(&stale).unwrap(), b"keep");
        let old = dir.join(".a.pdf.1-2-3.pdfbrick-saving");
        std::fs::write(&old, b"old").unwrap();
        let eight_days = std::time::SystemTime::now() - std::time::Duration::from_secs(8 * 24 * 60 * 60);
        std::fs::File::options().write(true).open(&old).unwrap().set_modified(eight_days).unwrap();
        let other = dir.join(".b.pdf.1-2-3.pdfbrick-saving");
        std::fs::write(&other, b"other").unwrap();
        std::fs::File::options().write(true).open(&other).unwrap().set_modified(eight_days).unwrap();
        write_atomic(&target, b"%PDF-1.7 third %%EOF").unwrap();
        assert!(!old.exists(), "a week-old temporary file of this file is removed");
        assert!(stale.exists(), "a newer one stays");
        assert!(other.exists(), "another file's is left alone");
        std::fs::remove_file(&stale).unwrap();
        std::fs::remove_file(&other).unwrap();
        // a folder that cannot be written keeps the original untouched
        assert!(write_atomic(&dir.join("missing").join("b.pdf"), b"%PDF-").is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_file_held_for_a_moment_is_replaced_after_a_short_wait() {
        /* R5C-03: antivirus, the indexer or OneDrive hold a just-written file for a moment; the rename is tried again */
        let dir = std::env::temp_dir().join(format!("pdfbrick-held-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (from, to) = (dir.join(".a.pdf.saving"), dir.join("a.pdf"));
        std::fs::write(&from, b"new").unwrap();
        std::fs::write(&to, b"old").unwrap();
        let (mut tries, mut waited) = (0, std::time::Duration::ZERO);
        let held_err = || std::io::Error::from(std::io::ErrorKind::PermissionDenied);
        rename_retrying(&from, &to, |a, b| { tries += 1; if tries <= 3 { Err(held_err()) } else { std::fs::rename(a, b) } }, |d| waited += d).unwrap();
        assert_eq!((tries, std::fs::read(&to).unwrap()), (4, b"new".to_vec()));
        assert!(waited < std::time::Duration::from_millis(500), "{waited:?}");
        /* held the whole time: about 2 s of waits, then the error */
        let (mut tries, mut waited) = (0, std::time::Duration::ZERO);
        let e = rename_retrying(&from, &to, |_, _| { tries += 1; Err(held_err()) }, |d| waited += d).unwrap_err();
        assert!(held(&e));
        assert_eq!(tries, 9);
        assert!(waited >= std::time::Duration::from_millis(1500) && waited <= std::time::Duration::from_millis(2100), "{waited:?}");
        /* any other error is not waited for */
        let (mut tries, mut waited) = (0, std::time::Duration::ZERO);
        assert!(rename_retrying(&from, &to, |_, _| { tries += 1; Err(std::io::Error::from(std::io::ErrorKind::NotFound)) }, |d| waited += d).is_err());
        assert_eq!((tries, waited), (1, std::time::Duration::ZERO));
        std::fs::remove_dir_all(&dir).unwrap();
        /* write_atomic goes through it */
        assert!(include_str!("files.rs").contains(concat!("rename_retrying(&temp, ", "target")));
    }

    #[test]
    fn a_read_only_file_is_not_replaced() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-readonly-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join("a.pdf");
        std::fs::write(&target, b"%PDF-1.7 old %%EOF").unwrap();
        let mut p = std::fs::metadata(&target).unwrap().permissions();
        p.set_readonly(true);
        std::fs::set_permissions(&target, p).unwrap();
        assert!(write_atomic(&target, b"%PDF-1.7 new %%EOF").unwrap_err().contains("read-only"));
        assert_eq!(std::fs::read(&target).unwrap(), b"%PDF-1.7 old %%EOF");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1, "no temporary file is left");
        let mut p = std::fs::metadata(&target).unwrap().permissions();
        #[allow(clippy::permissions_set_readonly_false)]
        p.set_readonly(false);
        std::fs::set_permissions(&target, p).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// An in-place save killed by the system in the middle of writing: what is left is known, offered, and never lost.
    #[cfg(target_os = "linux")]
    #[test]
    fn a_save_cut_short_is_known_and_put_back() {
        use std::os::unix::process::ExitStatusExt;
        const WAS: &[u8] = b"%PDF the version before %%EOF";
        let new = b"%PDF new ".repeat(4000);
        if let Ok(d) = std::env::var("PB_CUT_SAVE") {
            let dir = Path::new(&d);
            std::fs::write(dir.join(".x.pdfbrick-saving"), &new).unwrap();
            /* (this process may make no file longer than 8 KB: the write into the file goes past it, and it is killed) */
            let most = libc::rlimit { rlim_cur: 8192, rlim_max: 8192 };
            unsafe { libc::signal(libc::SIGXFSZ, libc::SIG_DFL); libc::setrlimit(libc::RLIMIT_FSIZE, &most); }
            let _ = write_into(&dir.join(".x.pdfbrick-saving"), &dir.join("Plan.pdf"), None, &|_| Ok(true));
            unreachable!("it was to be killed");
        }
        let start = |name: &str| {
            let dir = std::env::temp_dir().join(format!("pdfbrick-cut-{name}-{}", crate::runs::new_name()));
            std::fs::create_dir_all(&dir).unwrap();
            let f = dir.join("Plan.pdf");
            std::fs::write(&f, WAS).unwrap();
            let o = std::process::Command::new(std::env::current_exe().unwrap()).args(["--exact", "files::save_tests::a_save_cut_short_is_known_and_put_back"]).env("PB_CUT_SAVE", &dir).output().unwrap();
            assert_eq!(o.status.signal(), Some(libc::SIGXFSZ), "{}", String::from_utf8_lossy(&o.stdout));
            let has = std::fs::read(&f).unwrap();
            assert!(has != WAS && has != new && !has.is_empty(), "the file is damaged");
            (dir, f)
        };
        let names = |d: &Path| { let mut v: Vec<String> = std::fs::read_dir(d).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect(); v.sort(); v };
        let (dir, f) = start("back");
        assert!(cut_short(&f).is_some() && cut_short(&f).is_some(), "asked about until it is answered");
        assert!(cut_short(&dir.join("Plan.pdf.pdf")).is_none() && names(&dir).len() == 3);
        /* years later, and after another save in the folder, both are still there */
        for v in Versions::left(&f) { for p in [&v.was, &v.new] { std::fs::File::options().write(true).open(p).unwrap().set_modified(std::time::UNIX_EPOCH).unwrap(); } }
        clear_old_temps(&dir, "Plan.pdf");
        assert_eq!(names(&dir).len(), 3);
        assert_eq!(end_cut_save(&f, false).unwrap(), f);
        assert_eq!(std::fs::read(&f).unwrap(), WAS);
        assert_eq!(names(&dir), ["Plan (unfinished save).pdf", "Plan.pdf"]);
        assert_eq!(std::fs::read(dir.join("Plan (unfinished save).pdf")).unwrap(), new);
        std::fs::remove_dir_all(&dir).unwrap();

        let (dir, f) = start("beside");
        let damaged = std::fs::read(&f).unwrap();
        assert_eq!(end_cut_save(&f, true).unwrap(), dir.join("Plan (kept version).pdf"));
        assert_eq!((std::fs::read(&f).unwrap(), std::fs::read(dir.join("Plan (kept version).pdf")).unwrap()), (damaged, WAS.to_vec()));
        assert!(cut_short(&f).is_none() && names(&dir).len() == 3);
        std::fs::remove_dir_all(&dir).unwrap();

        /* the file is whole again, as one of the two: nothing is asked, and what was left goes */
        for whole in [WAS, &new[..]] {
            let (dir, f) = start("whole");
            let held = hold(&Versions::left(&f)[0].was).unwrap();
            std::fs::write(&f, whole).unwrap();
            assert!(cut_short(&f).is_none() && names(&dir).len() == 3, "a save going on is let be");
            drop(held);
            assert!(cut_short(&f).is_none());
            assert_eq!(names(&dir), ["Plan.pdf"]);
            std::fs::remove_dir_all(&dir).unwrap();
        }
    }
    /// A folder with a file and the versions a save that was cut short left of it: (was, new), as it is in the file now.
    #[cfg(target_os = "linux")]
    fn left_there(f: &Path, was: &[u8], new: &[u8], now: &[u8]) -> Versions {
        let h = |b: &[u8]| short_hash(b).unwrap();
        let v = Versions::named(f, h(was), h(new)).unwrap();
        std::fs::write(&v.was, was).unwrap();
        std::fs::write(&v.new, new).unwrap();
        std::fs::write(f, now).unwrap();
        v
    }
    /// The first `n` bytes of the new version, then what is left of the one before: a save that stopped there.
    #[cfg(target_os = "linux")]
    fn half(was: &[u8], new: &[u8], n: usize) -> Vec<u8> { [&new[..n], &was[n.min(was.len())..]].concat() }
    #[cfg(target_os = "linux")]
    #[test]
    fn a_whole_save_after_one_cut_short_is_not_asked_about() {
        let (old, new) = (b"%PDF old ".repeat(900), b"%PDF new one ".repeat(900));
        let cut = half(&old, &new, 5000);
        let has = |d: &Path, what: &[u8]| std::fs::read_dir(d).unwrap().flatten().any(|e| !e.file_name().to_string_lossy().starts_with('.') && std::fs::read(e.path()).unwrap() == what);
        /* by PDFBrick, by another program, and by a program that shortened it */
        for how in 0..3 {
            let d = own_dir(&format!("settled{how}")); let f = d.join("Plan.pdf");
            left_there(&f, &old, &new, &cut);
            assert!(cut_short(&f).is_some());
            match how { 0 => write_atomic(&f, b"%PDF whole %%EOF").unwrap(), 1 => std::fs::write(&f, b"%PDF whole %%EOF").unwrap(), _ => std::fs::write(&f, &new[..200]).and_then(|()| std::fs::OpenOptions::new().append(true).open(&f).and_then(|mut f| std::io::Write::write_all(&mut f, b"theirs"))).unwrap() }
            let now = std::fs::read(&f).unwrap();
            assert!(cut_short(&f).is_none() && Versions::left(&f).is_empty(), "{how}");
            /* and nothing whole is lost: both versions are there to be found */
            assert!(std::fs::read(&f).unwrap() == now && has(&d, &old) && has(&d, &new), "{how}: {:?}", names(&d));
            std::fs::remove_dir_all(&d).unwrap();
        }
        /* words taken out: no version from before stays */
        let d = own_dir("cleared"); let f = d.join("Plan.pdf");
        left_there(&f, &old, &new, &cut);
        write_over(&f, b"%PDF without %%EOF", None, true).unwrap();
        assert_eq!(names(&d), ["Plan.pdf"]);
        std::fs::remove_dir_all(&d).unwrap();
        /* two were cut short and the newer one's file is whole now: the older is not offered over it */
        let d = own_dir("two"); let f = d.join("Plan.pdf");
        let first = left_there(&f, &old, &new, &cut);
        for p in [&first.was, &first.new] { std::fs::File::options().write(true).open(p).unwrap().set_modified(std::time::UNIX_EPOCH).unwrap(); }
        let last = b"%PDF the last ".repeat(700);
        left_there(&f, &cut, &last, &last);
        assert!(cut_short(&f).is_none() && std::fs::read(&f).unwrap() == last);
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(target_os = "linux")]
    #[test]
    fn putting_back_that_is_cut_short_too_still_gives_the_whole_version() {
        let (old, new) = (b"%PDF old ".repeat(900), b"%PDF new one ".repeat(900));
        let cut = half(&old, &new, 5000);
        for (n, then, more) in [(0, old.clone(), false), (1, b"%PDF work after ".repeat(800), true)] {
            let d = own_dir(&format!("again{n}")); let f = d.join("Plan.pdf");
            let first = left_there(&f, &old, &new, &cut);
            for p in [&first.was, &first.new] { std::fs::File::options().write(true).open(p).unwrap().set_modified(std::time::UNIX_EPOCH).unwrap(); }
            left_there(&f, &cut, &then, &half(&cut, &then, 700));
            end_cut_save(&f, false).unwrap();
            assert!(std::fs::read(&f).unwrap() == old);
            let mut want = vec!["Plan (unfinished save).pdf".to_string(), "Plan.pdf".into()];
            if more { want.insert(0, "Plan (unfinished save 2).pdf".into()); assert!([1, 2].iter().any(|k| std::fs::read(d.join(if *k == 1 { "Plan (unfinished save).pdf" } else { "Plan (unfinished save 2).pdf" })).unwrap() == then)); }
            want.sort();
            assert_eq!(names(&d), want);
            std::fs::remove_dir_all(&d).unwrap();
        }
    }
    #[cfg(target_os = "linux")]
    #[test]
    fn a_file_being_saved_is_read_only_once_it_is_whole() {
        let d = own_dir("reading"); let f = d.join("Plan.pdf");
        let v = left_there(&f, b"before", b"after!", b"aftore");
        let (turn, going) = (Between::turn(&f).unwrap(), hold(&v.was));
        std::thread::scope(|s| {
            let r = s.spawn(|| read_opened(&f, 100, |_| true));
            std::thread::sleep(std::time::Duration::from_millis(100));
            std::fs::write(&f, b"after!").unwrap(); v.remove(); drop((turn, going));
            assert_eq!(r.join().unwrap().unwrap().0, b"after!");
        });
        /* one that goes on and on is said; another file of the folder is read */
        let v = left_there(&f, b"before", b"after!", b"aftore");
        std::fs::write(d.join("Other.pdf"), b"other").unwrap();
        let turn = Between::turn(&f).unwrap();
        assert!(read_opened(&f, 100, |_| true).unwrap_err().contains("already being saved") && read_at_most(&f, 100).is_err());
        assert_eq!(read_opened(&d.join("Other.pdf"), 100, |_| true).unwrap().0, b"other");
        drop(turn); drop(v);
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(target_os = "linux")]
    #[test]
    fn another_programs_save_into_the_file_is_never_written_over() {
        let d = own_dir("into"); let (f, new) = (d.join("Plan.pdf"), d.join(".n.pdfbrick-saving"));
        /* it saves while the new version is being looked at in its place */
        std::fs::write(&f, b"%PDF before %%EOF").unwrap(); std::fs::write(&new, b"%PDF mine %%EOF").unwrap();
        let said = write_into(&new, &f, None, &|p| { std::fs::write(p, b"%PDF theirs, whole %%EOF")?; Ok(false) }).unwrap_err();
        assert!(said.contains("left there"), "{said}");
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF theirs, whole %%EOF");
        assert_eq!(std::fs::read(d.join("Plan (kept version).pdf")).unwrap(), b"%PDF before %%EOF");
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(unix)]
    #[test]
    fn a_drive_that_cannot_swap_loses_no_version_either() {
        let d = own_dir("noswap"); let f = d.join("a.pdf");
        NO_SWAP.set(true);
        std::fs::write(&f, b"%PDF mine %%EOF").unwrap();
        let st = written(&f, b"%PDF mine %%EOF");
        let known = Known::of(&f, token(st));
        std::fs::write(&f, b"%PDF them %%EOF").unwrap();
        std::fs::File::options().write(true).open(&f).unwrap().set_modified(st.unwrap().modified.unwrap()).unwrap();
        assert_eq!(write_over(&f, b"%PDF mine, edited %%EOF", Some(&known), false).unwrap_err(), CHANGED);
        assert_eq!((std::fs::read(&f).unwrap(), names(&d)), (b"%PDF them %%EOF".to_vec(), vec!["a.pdf".to_string()]));
        write_over(&f, b"%PDF again %%EOF", None, false).unwrap();
        assert_eq!((std::fs::read(&f).unwrap(), names(&d)), (b"%PDF again %%EOF".to_vec(), vec!["a.pdf".to_string()]));
        NO_SWAP.set(false);
        /* a third save in the moment a version is put back: it stays, and the other goes beside it */
        let was = d.join(".a.pdf.was.pdfbrick-saving");
        std::fs::write(&was, b"theirs").unwrap(); std::fs::write(&f, b"ours").unwrap();
        let said = put_back(&was, &f, |p| { let mine = std::fs::read(p)? == b"ours"; if mine && p == f { std::fs::write(p, b"a third")?; } Ok(mine) });
        assert!(said.contains("a (other version 1).pdf"), "{said}");
        assert_eq!((std::fs::read(&f).unwrap(), std::fs::read(d.join("a (other version 1).pdf")).unwrap()), (b"a third".to_vec(), b"theirs".to_vec()));
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(unix)]
    #[test]
    fn save_as_onto_a_link_writes_the_file_it_leads_to() {
        let d = own_dir("link"); let (real, link) = (d.join("real.pdf"), d.join("link.pdf"));
        std::fs::write(&real, b"%PDF old").unwrap();
        std::os::unix::fs::symlink("real.pdf", &link).unwrap();
        write_picked(&link, "pdf", b"%PDF new", None, &picked(&link), parse_turn("ln.1")).unwrap();
        assert!(std::fs::symlink_metadata(&link).unwrap().file_type().is_symlink());
        assert_eq!(std::fs::read(&real).unwrap(), b"%PDF new");
        /* and one whose file is not there yet */
        std::fs::remove_file(&real).unwrap();
        write_picked(&link, "pdf", b"%PDF made", None, &picked(&link), parse_turn("ln.2")).unwrap();
        assert_eq!(std::fs::read(&real).unwrap(), b"%PDF made");
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn a_version_saved_after_the_place_was_picked_is_not_written_over() {
        /* (of the same size and time: only what it holds tells) */
        let d = turn_dir("picked"); let f = d.join("a.pdf");
        std::fs::write(&f, b"%PDF one").unwrap();
        let (was, at) = (picked(&f), stamp(&f).unwrap().modified.unwrap());
        std::fs::write(&f, b"%PDF two").unwrap();
        std::fs::File::options().write(true).open(&f).unwrap().set_modified(at).unwrap();
        assert_eq!(write_picked(&f, "pdf", b"%PDF mine", None, &was, parse_turn("pk.1")).unwrap_err(), MEANWHILE);
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF two");
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(target_os = "linux")]
    #[test]
    fn closing_waits_for_a_write() {
        let one = Writing::begin().unwrap();
        let start = std::time::Instant::now();
        std::thread::scope(|s| { s.spawn(move || { std::thread::sleep(std::time::Duration::from_millis(150)); drop(one); }); tauri::async_runtime::block_on(saves_done()).unwrap(); });
        assert!(start.elapsed() >= std::time::Duration::from_millis(140));
    }
    #[cfg(target_os = "linux")]
    #[test]
    fn notes_on_a_file_stay_and_the_folders_people_do_not_come_in() {
        use std::os::unix::{ffi::OsStrExt, fs::PermissionsExt};
        let d = own_dir("notes"); let f = d.join("a.pdf");
        std::fs::write(&f, b"%PDF old").unwrap();
        std::fs::set_permissions(&f, std::fs::Permissions::from_mode(0o640)).unwrap();
        let p = std::ffi::CString::new(f.as_os_str().as_bytes()).unwrap();
        if unsafe { libc::setxattr(p.as_ptr(), c"user.note".as_ptr(), b"blue".as_ptr().cast(), 4, 0) } != 0 { eprintln!("no notes on this drive"); return; }
        let lists = std::process::Command::new("setfacl").args(["-d", "-m", "u:4000:rw"]).arg(&d).status().is_ok_and(|s| s.success());
        write_atomic(&f, b"%PDF new").unwrap();
        let mut b = [0u8; 8];
        assert_eq!((unsafe { libc::getxattr(p.as_ptr(), c"user.note".as_ptr(), b.as_mut_ptr().cast(), 8) }, &b[..4]), (4, &b"blue"[..]));
        assert!(!listed(&f), "nobody new may open it");
        assert_eq!(std::fs::metadata(&f).unwrap().permissions().mode() & 0o777, 0o640);
        /* a list of its own lets people write whom its mode does not: it is written, and the list stays */
        if lists && std::process::Command::new("setfacl").args(["-m", "u:4000:rw"]).arg(&f).status().is_ok_and(|s| s.success()) {
            write_atomic(&f, b"%PDF by list").unwrap();
            assert!(listed(&f) && std::fs::read(&f).unwrap() == b"%PDF by list");
        }
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(target_os = "linux")]
    #[test]
    fn the_previous_copy_is_never_written_through_a_link() {
        let d = own_dir("planted"); let (f, copy, victim) = (d.join("Book.pdf"), d.join("Book (previous).pdf"), d.join("victim.txt"));
        std::fs::write(&f, b"%PDF book").unwrap(); std::fs::write(&victim, b"mine").unwrap();
        std::os::unix::fs::symlink(&victim, d.join(format!(".Book.{:x}-previous.pdfbrick-saving", std::process::id()))).unwrap();
        keep_previous(&f, "previous").unwrap();
        assert_eq!((std::fs::read(&victim).unwrap(), std::fs::read(&copy).unwrap()), (b"mine".to_vec(), b"%PDF book".to_vec()));
        assert!(copy_new(&f, &d.join(format!(".Book.{:x}-previous.pdfbrick-saving", std::process::id()))).is_err());
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn a_file_opened_again_is_not_the_first_to_leave_a_full_list() {
        let mut g = Granted { list: (0..MAX_GRANTED).map(|i| PathBuf::from(format!("/x/{i}"))).collect(), handed: vec![], store: None, first_run: false, ..Granted::load(None) };
        g.used(Path::new("/x/0"));
        assert!(g.list.last().unwrap() == Path::new("/x/0") && g.list.len() == MAX_GRANTED);
    }
    #[test]
    fn a_name_without_a_usable_ending_and_the_types_of_one_window() {
        assert!(usable("svg") && !usable("") && !usable("12345678901") && !usable("a b"));
        assert_eq!(all_kinds(&["docx".into(), "pdf".into()]), "Word document (.docx), PDF (.pdf)");
        assert!(["odp", "txt", "rs"].iter().all(|e| NOT_IN_MENU.contains(e) && !OPENS.contains(e)));
    }

    /// What an ordinary person's save does to files that are not (only) theirs: run by root, which can become them.
    #[cfg(target_os = "linux")]
    #[test]
    fn a_save_never_takes_a_file_over() {
        use std::os::unix::{fs::{chown, MetadataExt, PermissionsExt}, process::CommandExt};
        if let Ok(d) = std::env::var("PB_SAVE_AS_SOMEBODY") {
            let f = |n: &str| Path::new(&d).join(n);
            for n in ["other.pdf", "roots.pdf"] { assert!(write_atomic(&f(n), b"%PDF mine %%EOF").unwrap_err().contains("read-only"), "{n}"); }
            for n in ["group.pdf", "lost-group.pdf", "own.pdf"] { write_atomic(&f(n), b"%PDF mine %%EOF").unwrap(); }
            let known = Known::of(&f("group.pdf"), "1-1".into());
            assert_eq!(write_over(&f("group.pdf"), b"%PDF stale %%EOF", Some(&known), false).unwrap_err(), CHANGED);
            /* a write that fails half way: the version there is back, whole */
            std::fs::write(f("new"), b"%PDF new %%EOF").unwrap();
            assert!(write_into(&f("new"), &f("group.pdf"), None, &|_| Ok(false)).is_err());
            return;
        }
        if unsafe { libc::geteuid() } != 0 { eprintln!("not run by root: nobody to save as"); return; }
        let dir = std::env::temp_dir().join(format!("pdfbrick-owner-{}", crate::runs::new_name()));
        std::fs::create_dir_all(&dir).unwrap();
        const ME: u32 = 65534;
        /* (name, owner, group, mode): the person is ME, in the group 4242 too, not in 4243 */
        let files = [("other.pdf", 4000, 4000, 0o644), ("roots.pdf", 0, 0, 0o644), ("group.pdf", 4000, 4242, 0o664), ("lost-group.pdf", ME, 4243, 0o640), ("own.pdf", ME, ME, 0o600)];
        for (n, u, g, m) in files {
            std::fs::write(dir.join(n), b"%PDF theirs, and a good deal longer than the new one %%EOF").unwrap();
            chown(dir.join(n), Some(u), Some(g)).unwrap();
            std::fs::set_permissions(dir.join(n), std::fs::Permissions::from_mode(m)).unwrap();
        }
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o777)).unwrap();
        let me = dir.join("me");
        std::fs::copy(std::env::current_exe().unwrap(), &me).unwrap();
        let mut c = std::process::Command::new(&me);
        c.args(["--exact", "files::save_tests::a_save_never_takes_a_file_over", "--nocapture"]).env("PB_SAVE_AS_SOMEBODY", &dir).current_dir(&dir);
        unsafe { c.pre_exec(|| { let g = [4242]; if libc::setgroups(1, g.as_ptr()) == 0 && libc::setgid(ME) == 0 && libc::setuid(ME) == 0 { Ok(()) } else { Err(std::io::Error::last_os_error()) } }); }
        let o = c.output().unwrap();
        assert!(o.status.success(), "{}{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr));
        for (n, u, g, m) in files {
            let is = std::fs::metadata(dir.join(n)).unwrap();
            assert_eq!((is.uid(), is.gid(), is.mode() & 0o777), (u, g, m), "{n}");
            let has = std::fs::read(dir.join(n)).unwrap();
            assert_eq!(has == b"%PDF mine %%EOF", !matches!(n, "other.pdf" | "roots.pdf"), "{n}: {}", String::from_utf8_lossy(&has));
        }
        assert!(!std::fs::read_dir(&dir).unwrap().flatten().any(|e| e.file_name().to_string_lossy().contains("pdfbrick-saving")), "nothing is left beside them");
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[cfg(unix)]
    #[test]
    fn a_saved_file_keeps_its_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("pdfbrick-mode-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join("a.pdf");
        std::fs::write(&target, b"%PDF-1.7 old %%EOF").unwrap();
        std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o600)).unwrap();
        write_atomic(&target, b"%PDF-1.7 new %%EOF").unwrap();
        assert_eq!(std::fs::read(&target).unwrap(), b"%PDF-1.7 new %%EOF");
        assert_eq!(std::fs::metadata(&target).unwrap().permissions().mode() & 0o777, 0o600);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_save_that_fails_at_the_swap_leaves_the_original_and_no_temp() {
        // the swap itself fails (here: a folder is where the file would go, as a locked file or a full disk fails it):
        // what was there is untouched and nothing is left beside it
        let dir = std::env::temp_dir().join(format!("pdfbrick-swapfail-{}", std::process::id()));
        let target = dir.join("a.pdf");
        std::fs::create_dir_all(target.join("inside")).unwrap();
        std::fs::write(target.join("inside").join("keep.txt"), b"keep").unwrap();
        assert!(write_atomic(&target, b"%PDF-1.7 new %%EOF").is_err());
        assert_eq!(std::fs::read(target.join("inside").join("keep.txt")).unwrap(), b"keep");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1, "no temporary file left");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_tab_cannot_save_over_a_newer_save_of_its_file() {
        /* R1 stale save: two readers of one path (two tabs, or a second Open of a file already open after another
           program changed it) each refreshed the path's stamp, so the older tab's Save went through */
        let dir = std::env::temp_dir().join(format!("pdfbrick-stale-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let a = dir.join("report.pdf");
        std::fs::write(&a, b"%PDF original").unwrap();
        keep_ticket(Some("tab-a".into()), stamp(&a));
        allow_save(&a);
        let tab_a = read_stamp("tab-a".into()).unwrap();
        assert!(read_stamp("tab-a".into()).is_none(), "a ticket is handed out once");
        keep_ticket(Some("tab-b".into()), stamp(&a));
        allow_save(&a);
        let tab_b = read_stamp("tab-b".into()).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        /* tab B saves: its token matches the file */
        let (t, was) = may_save(&a).unwrap();
        assert!(!stale(&t, Some(&tab_b), was));
        write_atomic(&t, b"%PDF original + tab B").unwrap();
        allow_save(&t);
        let tab_b = token(stamp(&t));
        /* tab A saves its older edit: refused, B's work stays */
        let (t, was) = may_save(&a).unwrap();
        assert!(stale(&t, Some(&tab_a), was));
        assert_eq!(std::fs::read(&a).unwrap(), b"%PDF original + tab B");
        /* B saves again, fine; with no token the path stamp still guards another program's change */
        assert!(!stale(&t, Some(&tab_b), was));
        std::thread::sleep(std::time::Duration::from_millis(20));
        std::fs::write(&a, b"%PDF changed elsewhere, longer").unwrap();
        assert!(stale(&t, None, was));
        assert!(stale(&t, Some(&tab_b), was));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// A folder of its own for one test, resolved as the save path has it.
    fn own_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pdfbrick-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::canonicalize(&dir).unwrap()
    }
    fn names(dir: &Path) -> Vec<String> {
        let mut n: Vec<_> = std::fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).collect();
        n.sort();
        n
    }

    #[test]
    fn a_version_saved_in_the_last_moment_is_put_back() {
        /* PB-A04: another program's version with the same size and time passes every look at the path, as one saved
           between the last look and the swap would: it is found in the file the swap set aside */
        let dir = own_dir("race");
        let f = dir.join("a.pdf");
        std::fs::write(&f, b"%PDF mine %%EOF").unwrap();
        let st = written(&f, b"%PDF mine %%EOF");
        let known = Known::of(&f, token(st));
        std::fs::write(&f, b"%PDF them %%EOF").unwrap();
        std::fs::File::options().write(true).open(&f).unwrap().set_modified(st.unwrap().modified.unwrap()).unwrap();
        assert!(!stale(&f, Some(&known.token), None), "its size and time tell nothing");
        assert_eq!(write_over(&f, b"%PDF mine, edited %%EOF", Some(&known), false).unwrap_err(), CHANGED);
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF them %%EOF");
        assert_eq!(names(&dir), ["a.pdf"]);
        /* asked and told to overwrite: no version is asked for */
        write_over(&f, b"%PDF mine, edited %%EOF", None, false).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF mine, edited %%EOF");
        /* changed while the new copy was being written: seen by the look just before the swap */
        assert_eq!(write_over(&f, b"%PDF x %%EOF", Some(&known), false).unwrap_err(), CHANGED);
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF mine, edited %%EOF");
        /* the version it was made from: saved, and nothing is left beside it */
        let known = Known::of(&f, token(written(&f, b"%PDF mine, edited %%EOF")));
        write_over(&f, b"%PDF again %%EOF", Some(&known), false).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF again %%EOF");
        assert_eq!(names(&dir), ["a.pdf"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_version_that_cannot_be_put_back_is_kept_beside_the_file() {
        let dir = own_dir("kept");
        let (f, was) = (dir.join("a.pdf"), dir.join(".a.pdf.was.pdfbrick-saving"));
        std::fs::write(&f, b"a third save").unwrap();
        std::fs::write(&was, b"theirs").unwrap();
        assert!(put_back(&was, &f, |p| reads_back(p, b"ours")).contains("a (other version 1).pdf"));
        assert_eq!(std::fs::read(&f).unwrap(), b"a third save");
        assert_eq!(std::fs::read(dir.join("a (other version 1).pdf")).unwrap(), b"theirs");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn what_a_version_held_is_known_by_its_bytes() {
        let dir = own_dir("hash");
        let f = dir.join("a.pdf");
        let big: Vec<u8> = (0..(2usize << 20) + 7).map(|i| (i % 253) as u8).collect();
        std::fs::write(&f, &big).unwrap();
        assert_eq!(hash_file(&f).unwrap(), hash_bytes(&big));
        /* one token, two contents: neither passes */
        remember_contents(&f, token(stamp(&f)), hash_bytes(&big));
        assert!(Known::of(&f, token(stamp(&f))).is(&f).unwrap());
        remember_contents(&f, token(stamp(&f)), hash_bytes(b"other"));
        assert!(!Known::of(&f, token(stamp(&f))).is(&f).unwrap());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_file_that_was_opened_is_the_one_judged_measured_and_stamped() {
        /* PB-A06 */
        let dir = own_dir("opened");
        let f = dir.join("a.pdf");
        std::fs::write(&f, b"0123456789").unwrap();
        let (bytes, real, st) = read_opened(&f, 10, |p| p == f).unwrap();
        assert_eq!((bytes.as_slice(), real, Some(st)), (b"0123456789".as_slice(), f.clone(), stamp(&f)));
        assert!(read_opened(&f, 9, |_| true).unwrap_err().contains("larger"));
        assert!(read_opened(&f, 10, |_| false).unwrap_err().contains("only files you choose"));
        /* a link put in the path's place: judged by where it leads */
        #[cfg(unix)]
        {
            let l = dir.join("l.pdf");
            std::os::unix::fs::symlink(&f, &l).unwrap();
            assert!(read_opened(&l, 10, |p| p == l).is_err());
            /* a file with no end and no size (as one that grows while it is read): stopped at the limit */
            assert!(read_open_at_most(std::fs::File::open("/dev/zero").unwrap(), 1000).unwrap().is_none());
        }
        /* the page's way in goes through it */
        let src = include_str!("files.rs").replace('\r', "");
        let body = &src[src.find(concat!("fn read_chosen", "(app")).unwrap()..];
        let body = &body[..body.find("\n}\n").unwrap()];
        assert!(body.contains("read_opened(") && !body.contains(concat!("std::fs::", "read(")), "{body}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn a_saved_file_keeps_its_access_list_marks_and_streams() {
        /* PB-A05: a list of its own (nothing inherited), the hidden mark and the "came from the internet" stream */
        let dir = own_dir("acl");
        let f = dir.join("a.pdf");
        std::fs::write(&f, b"%PDF old %%EOF").unwrap();
        let plain = f.to_string_lossy().trim_start_matches(r"\\?\").to_string();
        let run = |args: &[&str]| { let o = std::process::Command::new("icacls").arg(&plain).args(args).output().unwrap(); assert!(o.status.success(), "{o:?}"); String::from_utf8_lossy(&o.stdout).to_string() };
        let me = std::env::var("USERNAME").unwrap();
        run(&["/inheritance:r", "/grant:r", &format!("{me}:(F)"), "/grant", "*S-1-5-32-546:(R)"]);
        let mark = format!("{plain}:Zone.Identifier");
        std::fs::write(&mark, b"[ZoneTransfer]\r\nZoneId=3\r\n").unwrap();
        assert!(std::process::Command::new("attrib").args(["+h", &plain]).status().unwrap().success());
        let before = run(&[]);
        let fresh = dir.join("b.pdf");
        std::fs::write(&fresh, b"x").unwrap();
        assert!(!same_protection(&f, &fresh) && same_protection(&f, &f));
        let known = Known::of(&f, token(written(&f, b"%PDF old %%EOF")));
        write_over(&f, b"%PDF new %%EOF", Some(&known), false).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF new %%EOF");
        assert_eq!(run(&[]), before);
        assert_eq!(std::fs::read(&mark).unwrap(), b"[ZoneTransfer]\r\nZoneId=3\r\n");
        /* a copy of the last version is as private (PB-A16) */
        keep_previous(&f, "previous").unwrap();
        let kept = dir.join("a (previous).pdf");
        let list = |p: &Path| { let p = p.to_string_lossy().trim_start_matches(r"\\?\").to_string(); let o = std::process::Command::new("icacls").arg(&p).output().unwrap(); String::from_utf8_lossy(&o.stdout).replace(&p, "") .split_whitespace().collect::<Vec<_>>().join(" ") };
        assert_eq!(list(&kept), list(&f));
        std::fs::remove_file(&kept).unwrap();
        /* a program that has it open for writing, though it lets it be replaced: nothing is saved over it, and what it
           writes next is in the file (PB-A04) */
        use std::os::windows::fs::OpenOptionsExt;
        let mut other = std::fs::OpenOptions::new().write(true).share_mode(7).open(&f).unwrap();
        let known = Known::of(&f, token(stamp(&f)));
        assert!(write_over(&f, b"%PDF lost? %%EOF", Some(&known), false).unwrap_err().contains("open in another program"));
        std::io::Write::write_all(&mut other, b"%PDF own %%EOF").unwrap();
        drop(other);
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF own %%EOF");
        use std::os::windows::fs::MetadataExt;
        assert!(std::fs::metadata(&f).unwrap().file_attributes() & 0x2 != 0, "still hidden");
        assert_eq!(names(&dir), ["a.pdf", "b.pdf"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_opened_pdfs_may_be_saved() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-allow-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (a, b) = (dir.join("a.pdf"), dir.join("b.pdf"));
        std::fs::write(&a, b"x").unwrap();
        std::fs::write(&b, b"x").unwrap();
        allow_save(&a);
        assert!(may_save(&a).is_some());
        assert!(may_save(&b).is_none());
        // another program changes it: the stamp no longer matches
        let (_, was) = may_save(&a).unwrap();
        std::fs::write(&a, b"changed elsewhere").unwrap();
        assert_ne!(stamp(&a), was);
        // one save at a time per file: the next waits for it (a moment here, two minutes in the app)
        let l = SaveLock::take(&a).unwrap();
        assert!(SaveLock::take(&a).is_err());
        drop(l);
        assert!(SaveLock::take(&a).is_ok());
        // another spelling of the same file (through "..", other letter case on Windows) waits too, and so does one
        // that is not written yet
        let l = SaveLock::take(&a).unwrap();
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        assert!(SaveLock::take(&dir.join("sub").join("..").join("a.pdf")).is_err());
        #[cfg(windows)]
        assert!(SaveLock::take(&dir.join("A.PDF")).is_err());
        drop(l);
        let fresh = SaveLock::take(&dir.join("new.pdf")).unwrap();
        assert!(SaveLock::take(&dir.join(".").join("new.pdf")).is_err());
        drop(fresh);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn turn_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("pdfbrick-turn-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d.canonicalize().unwrap()
    }
    #[test]
    fn an_older_save_never_takes_the_place_of_a_newer_one() {
        let d = turn_dir("order");
        let f = d.join("plan.brick");
        let t = |s: &str| parse_turn(s);
        let (one, two, three) = (t("p1.1"), t("p1.2"), t("p1.3"));
        /* both picked the place before either was written; the newer ends first */
        let was = picked(&f);
        write_picked(&f, "brick", b"NEW", None, &was, two).unwrap();
        assert_eq!(write_picked(&f, "brick", b"OLD", None, &was, one).unwrap_err(), OLDER);
        assert_eq!(std::fs::read(&f).unwrap(), b"NEW");
        /* in order: the newer goes over the older, though it was picked before that was there */
        write_picked(&f, "brick", b"NEWER", None, &was, three).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"NEWER");
        /* a page loaded again numbers from one, and is newer than all before it */
        let again = t("p2.1");
        write_picked(&f, "brick", b"AGAIN", None, &picked(&f), again).unwrap();
        assert_eq!(write_picked(&f, "brick", b"LATE", None, &picked(&f), t("p1.9")).unwrap_err(), OLDER);
        assert_eq!(std::fs::read(&f).unwrap(), b"AGAIN");
        /* a page that started before another is older than it, though its first save arrives after the other's */
        saves_from("p3".into()); saves_from("p4".into());
        write_picked(&f, "brick", b"FOUR", None, &picked(&f), t("p4.1")).unwrap();
        assert_eq!(write_picked(&f, "brick", b"THREE", None, &picked(&f), t("p3.1")).unwrap_err(), OLDER);
        assert_eq!(std::fs::read(&f).unwrap(), b"FOUR");
        /* a newer save that fails leaves the older one's file whole, and does not count as the newest */
        let gone = d.join("gone.brick");
        std::fs::write(&gone, b"FIRST").unwrap();
        let was = picked(&gone);
        let mut ro = std::fs::metadata(&gone).unwrap().permissions();
        ro.set_readonly(true); std::fs::set_permissions(&gone, ro.clone()).unwrap();
        assert!(write_picked(&gone, "brick", b"SECOND", None, &was, t("p2.5")).is_err());
        assert_eq!(std::fs::read(&gone).unwrap(), b"FIRST");
        #[allow(clippy::permissions_set_readonly_false)]
        ro.set_readonly(false); std::fs::set_permissions(&gone, ro).unwrap();
        write_picked(&gone, "brick", b"EARLIER", None, &picked(&gone), t("p2.4")).unwrap();
        assert_eq!(std::fs::read(&gone).unwrap(), b"EARLIER");
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn a_file_whose_size_and_time_named_two_versions_can_be_picked_again() {
        let d = turn_dir("unsure");
        let f = d.join("a.pdf");
        std::fs::write(&f, b"%PDF one").unwrap();
        remember_contents(&f, picked(&f).token, hash_bytes(b"%PDF one"));
        remember_contents(&f, picked(&f).token, hash_bytes(b"%PDF two"));
        /* (said yes to replacing what is there: asked again and again, it was refused every time) */
        write_picked(&f, "pdf", b"%PDF three", None, &picked(&f), parse_turn("u1.1")).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"%PDF three");
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn many_saves_crossing_end_as_the_newest_that_got_through() {
        let d = turn_dir("cross");
        let f = d.join("plan.brick");
        let was = picked(&f);
        for round in 0..10u64 {
            let said = Mutex::new(vec![]);
            std::thread::scope(|s| for n in 0..8u64 {
                let (f, was, said) = (&f, &was, &said);
                let turn = parse_turn(&format!("x1.{}", round * 8 + n));
                s.spawn(move || { std::thread::sleep(std::time::Duration::from_millis((n * 7 + round) % 5)); /* (the app waits two minutes for its turn, a test one second: a slow disk is not what is looked at here) */
                    let r = loop { match write_picked(f, "brick", format!("{}", round * 8 + n).repeat(5000).as_bytes(), None, was, turn) { Err(e) if e.contains("already being saved") => {} r => break r } }; said.lock().unwrap().push((round * 8 + n, r)); });
            });
            /* the newest save that was told it is in the file is what the file holds: none is lost without a word. (On a busy
               disk the very newest may be refused, and says so: Windows answered late about the file just swapped in.) */
            let said = said.into_inner().unwrap();
            let newest = said.iter().filter(|(_, r)| r.is_ok()).map(|(n, _)| *n).max().expect("a save got through");
            assert!(std::fs::read(&f).unwrap() == format!("{newest}").repeat(5000).as_bytes(), "round {round}: {said:?}");
        }
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1, "no temporary file is left");
        std::fs::remove_dir_all(&d).unwrap();
    }
    /// Not a test of its own: the second PDFBrick of the one below, started with these set.
    #[test]
    fn another_pdfbrick() {
        let (Some(f), Some(n)) = (std::env::var_os("PB_TURN_FILE"), std::env::var("PB_TURN_N").ok()) else { return };
        let f = PathBuf::from(f);
        let was = picked(&f);
        std::fs::write(f.with_extension(format!("ready{n}")), b"").unwrap();
        while !f.with_extension("go").exists() { std::thread::sleep(std::time::Duration::from_millis(1)); }
        let said = write_picked(&f, "brick", format!("from {n} ").repeat(200_000).as_bytes(), None, &was, parse_turn("p.1"));
        std::fs::write(f.with_extension(format!("said{n}")), said.err().unwrap_or("saved".into())).unwrap();
    }
    /// Off Windows: one at a time in a folder, the next one as soon as it is let go.
    #[cfg(not(windows))]
    #[test]
    fn saves_in_a_folder_take_turns() {
        use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
        let d = turn_dir("turns"); let (inside, f) = (AtomicU32::new(0), d.join("a.pdf"));
        std::thread::scope(|s| for _ in 0..6 { s.spawn(|| for _ in 0..10 {
            let b = Between::turn(&f).unwrap(); assert!(b.0.is_some());
            assert_eq!(inside.fetch_add(1, SeqCst), 0, "two at once"); std::thread::sleep(std::time::Duration::from_millis(1)); inside.fetch_sub(1, SeqCst);
        }); });
        std::fs::remove_dir_all(&d).unwrap();
    }
    /// Three PDFBricks save one file at one moment, again and again: one is told it was saved and the file is that one's,
    /// whole; the others are told it was not. `there` puts the file there before a round, `program` starts the nth one.
    fn saved_at_once(d: &Path, there: impl Fn(&Path, usize), program: impl Fn(usize) -> std::process::Command) {
        for round in 0..30 {
            let f = d.join(format!("plan{round}.brick"));
            there(&f, round);
            let mut kids: Vec<_> = (0..3).map(|n| program(n).args(["--exact", "files::save_tests::another_pdfbrick"])
                .env("PB_TURN_FILE", &f).env("PB_TURN_N", n.to_string()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().unwrap()).collect();
            let until = std::time::Instant::now() + std::time::Duration::from_secs(30);
            while !(0..3).all(|n| f.with_extension(format!("ready{n}")).exists()) { assert!(std::time::Instant::now() < until); std::thread::sleep(std::time::Duration::from_millis(2)); }
            std::fs::write(f.with_extension("go"), b"").unwrap();
            for k in &mut kids { assert!(k.wait().unwrap().success()); }
            let said: Vec<String> = (0..3).map(|n| std::fs::read_to_string(f.with_extension(format!("said{n}"))).unwrap()).collect();
            let won: Vec<usize> = (0..3).filter(|n| said[*n] == "saved").collect();
            /* one was saved, the others were told, and the file is that one's, whole */
            assert_eq!(won.len(), 1, "{said:?}");
            assert!(said.iter().enumerate().all(|(n, s)| n == won[0] || s.contains("not written over") || s.contains("at the same moment")), "{said:?}");
            assert!(std::fs::read(&f).unwrap() == format!("from {} ", won[0]).repeat(200_000).as_bytes());
        }
    }
    #[test]
    fn two_programs_never_replace_each_others_save() {
        let d = turn_dir("two");
        saved_at_once(&d, |f, round| if round % 2 == 0 { std::fs::write(f, b"before").unwrap(); }, |_| std::process::Command::new(std::env::current_exe().unwrap()));
        std::fs::remove_dir_all(&d).unwrap();
    }
    /// The same by three people who share the file through their group: the owner's save swaps it, the others' write into it.
    #[cfg(target_os = "linux")]
    #[test]
    fn people_sharing_a_file_never_lose_a_save() {
        use std::os::unix::{fs::{chown, PermissionsExt}, process::CommandExt};
        if unsafe { libc::geteuid() } != 0 { eprintln!("not run by root: nobody to save as"); return; }
        let d = turn_dir("people");
        std::fs::set_permissions(&d, std::fs::Permissions::from_mode(0o777)).unwrap();
        let me = d.join("me");
        std::fs::copy(std::env::current_exe().unwrap(), &me).unwrap();
        saved_at_once(&d, |f, _| {
            std::fs::write(f, b"before").unwrap();
            chown(f, Some(4000), Some(4242)).unwrap();
            std::fs::set_permissions(f, std::fs::Permissions::from_mode(0o664)).unwrap();
        }, |n| { let mut c = std::process::Command::new(&me); c.uid(4000 + n as u32).gid(4242).current_dir(&d); c });
        std::fs::remove_dir_all(&d).unwrap();
    }
}

// ---------------------------------------------------------------- shared through a cloud folder (1.1 Part 6)
/// The stamp a file opened here has on disk now, so the page can tell it was changed elsewhere (a cloud folder synced
/// someone's save). Only for files the person opened (or saved) here.
/// Asked every few seconds while a file is open: off the window, and a share that stopped answering gives None (no
/// change seen) in 20 s, never a held window.
#[tauri::command]
pub async fn file_stamp(path: String) -> Option<String> {
    crate::limits::within(crate::limits::LOOK, None, move || {
        let (target, _) = may_save(Path::new(&path))?;
        Some(token(stamp(&target)))
    }).await
}

/// The owner file Word, Excel and PowerPoint leave beside a file they have open ("~$Report.docx"): Word shortens
/// long names (its first one or two letters give way to "~$"). Each name it may have.
fn owner_paths(target: &Path) -> Vec<PathBuf> {
    let (Some(dir), Some(name)) = (target.parent(), target.file_name().and_then(|n| n.to_str())) else { return vec![] };
    // Word shortens a long name: 7 letters before the dot lose 1, 8 or more lose 2 (~$arterly.docx beside
    // Quarterly.docx); Excel and PowerPoint always use the whole name
    let word = name.rsplit_once('.').is_some_and(|(_, e)| e.eq_ignore_ascii_case("docx") || e.eq_ignore_ascii_case("docm") || e.eq_ignore_ascii_case("doc"));
    let stem_len = name.rsplit_once('.').map(|(s, _)| s.chars().count()).unwrap_or(name.chars().count());
    let skip = if !word { 0 } else if stem_len >= 8 { 2 } else if stem_len == 7 { 1 } else { 0 };
    vec![dir.join(format!("~${}", name.chars().skip(skip).collect::<String>()))]
}
/// The person's name in an owner file: a length byte and that many bytes (the Windows code page), padded to 53, then
/// the name again in UTF-16 at 54 with its own length (in UTF-16 units); the UTF-16 one is read when it is there.
fn owner_name(b: &[u8]) -> Option<String> {
    if b.is_empty() { return None; }
    if b.len() >= 56 {
        let u = b[54] as usize;
        if u > 0 && u <= 53 && b.len() >= 56 + u * 2 {
            let w: Vec<u16> = b[56..56 + u * 2].chunks(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
            if let Ok(s) = String::from_utf16(&w) { if !s.trim().is_empty() && !s.contains('\0') { return Some(s.trim().to_string()); } }
        }
    }
    let n = b[0] as usize;
    if n == 0 || n > 53 || b.len() < 1 + n { return None; }
    let s: String = b[1..1 + n].iter().map(|&c| c as char).collect();
    let s = s.trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}
fn owner_file(p: &Path) -> std::io::Result<Option<Vec<u8>>> { read_open_at_most(std::fs::File::open(p)?, 4095) }
/// Who else has the file open, as their Office program says (its owner file); None when nobody does.
#[tauri::command]
pub async fn file_owner(path: String) -> Option<String> {
    crate::limits::within(crate::limits::LOOK, None, move || {
        let (target, _) = may_save(Path::new(&path))?;
        /* (PDFBrick's own, left by a run that has ended, is nobody's: claim_file takes it away) */
        owner_paths(&target).into_iter().find_map(|p| owner_file(&p).ok().flatten().filter(|b| !left_by_ended_run(b)).and_then(|b| owner_name(&b)))
    }).await
}
/// PDFBrick's mark after the 162 bytes Office reads in an owner file: this PC (as a hash, so the PC's name is not
/// written into a shared folder) and the process that wrote it, so one that a crash or power cut left behind can be
/// told from a live one and taken away (R5C-06). None where the PC's name is not known: then no mark, as before.
fn owner_mark(pid: u32) -> Option<Vec<u8>> {
    Some(format!("\0PDFBrick-owner {:016x} {pid}", this_pc()?).into_bytes())
}
/// This PC's name, hashed (FNV-1a), or None when it is not known.
fn this_pc() -> Option<u64> {
    /* (Linux: from the number the system made up for this computer, as a name could be guessed from its hash) */
    #[cfg(target_os = "linux")]
    if let Some(id) = std::fs::read_to_string("/etc/machine-id").ok().filter(|s| s.trim().len() >= 32) {
        return sha256(format!("PDFBrick owner file {}", id.trim()).as_bytes()).ok().map(|h| u64::from_le_bytes(h[..8].try_into().unwrap_or_default()));
    }
    let n = std::env::var("COMPUTERNAME").ok().or_else(|| std::fs::read_to_string("/etc/hostname").ok())?;
    let n = n.trim();
    if n.is_empty() { return None; }
    Some(n.bytes().fold(0xcbf2_9ce4_8422_2325u64, |h, c| (h ^ u64::from(c)).wrapping_mul(0x0100_0000_01b3)))
}
/// Whether an owner file is one PDFBrick left on this PC in a run that has ended: its mark names this PC and a process
/// that is gone. Office's own, an older PDFBrick's (no mark) and another PC's are never taken for one.
fn left_by_ended_run(b: &[u8]) -> bool {
    let Some(m) = b.get(162..).and_then(|r| std::str::from_utf8(r).ok()).and_then(|r| r.strip_prefix("\0PDFBrick-owner ")) else { return false };
    let Some((pc, pid)) = m.split_once(' ') else { return false };
    let (Ok(pc), Ok(pid)) = (u64::from_str_radix(pc, 16), pid.parse::<u32>()) else { return false };
    this_pc() == Some(pc) && pid != std::process::id() && !process_alive(pid)
}
/// Whether a process of that number is running (one that is there but may not be looked at counts as running).
#[cfg(windows)]
fn process_alive(pid: u32) -> bool {
    use windows::Win32::Foundation::{CloseHandle, E_ACCESSDENIED};
    use windows::Win32::System::Threading::{GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    match unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) } {
        Ok(h) => {
            let mut code = 0u32;
            let read = unsafe { GetExitCodeProcess(h, &mut code) }.is_ok();
            let _ = unsafe { CloseHandle(h) };
            /* 259: STILL_ACTIVE */
            !read || code == 259
        }
        Err(e) => e.code() == E_ACCESSDENIED,
    }
}
#[cfg(unix)]
pub(crate) fn process_alive(pid: u32) -> bool {
    let Ok(p) = i32::try_from(pid) else { return true };
    let there = unsafe { libc::kill(p, 0) } == 0;
    there || std::io::Error::last_os_error().raw_os_error() == Some(libc::EPERM)
}
#[cfg(not(any(windows, unix)))]
fn process_alive(_pid: u32) -> bool { true }
/// An owner file as Office writes one, so people opening the file in Word, Excel or PowerPoint see who has it.
fn owner_bytes(who: &str) -> Vec<u8> {
    // at most 53 UTF-16 units, never half a letter (an emoji is two)
    let mut who_cut = String::new();
    for c in who.chars().filter(|c| !c.is_control()) { if who_cut.encode_utf16().count() + c.len_utf16() > 53 { break; } who_cut.push(c); }
    let who = who_cut;
    let ansi: Vec<u8> = who.chars().take(53).map(|c| if (c as u32) < 128 { c as u8 } else { b'?' }).collect();
    let mut b = vec![0u8; 162];
    b[0] = ansi.len() as u8;
    b[1..1 + ansi.len()].copy_from_slice(&ansi);
    let u: Vec<u16> = who.encode_utf16().collect();
    b[54] = u.len() as u8;
    for (i, ch) in u.iter().enumerate() { b[56 + i * 2..58 + i * 2].copy_from_slice(&ch.to_le_bytes()); }
    if let Some(m) = owner_mark(std::process::id()) { b.extend(m); }
    b
}
/// Marks the file as open here (PDFBrick's own owner file, hidden as Office's are), unless someone else's is there.
/// Returns whether it was written.
#[tauri::command]
pub async fn claim_file(path: String, who: String) -> bool {
    /* one that answers after its time ran out is taken away again: the page was told there is none, so it would never
       ask for that itself (PB-A14) */
    let late = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let gone = late.clone();
    let ok = crate::limits::within(crate::limits::LOOK, false, move || {
        let ok = claim_now(&path, &who);
        if ok && gone.load(std::sync::atomic::Ordering::SeqCst) { release_now(&path, &who); }
        ok
    }).await;
    if !ok { late.store(true, std::sync::atomic::Ordering::SeqCst); }
    ok
}
fn claim_now(path: &str, who: &str) -> bool {
    let Some((target, _)) = may_save(Path::new(path)) else { return false };
    let Some(own) = owner_paths(&target).into_iter().next() else { return false };
    /* one PDFBrick left here in a run that crashed or lost power goes: it was warned about at every open, and never
       replaced (R5C-06) */
    for p in owner_paths(&target) {
        if owner_file(&p).ok().flatten().is_some_and(|b| left_by_ended_run(&b)) { let _ = std::fs::remove_file(&p); }
    }
    if owner_paths(&target).iter().any(|p| p.exists()) { return false; }
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(windows)]
    { use std::os::windows::fs::OpenOptionsExt; o.attributes(0x2); }
    let bytes = owner_bytes(who);
    match o.open(&own) {
        Ok(mut f) => {
            use std::io::Write;
            let ok = f.write_all(&bytes).is_ok();
            if ok { CLAIMED.lock().unwrap_or_else(|e| e.into_inner()).push((own, bytes)); }
            ok
        }
        Err(_) => false,
    }
}
/// PDFBrick's owner files written in this run, taken away when it ends even if a window did not get to (release_all).
static CLAIMED: Mutex<Vec<(PathBuf, Vec<u8>)>> = Mutex::new(Vec::new());
/// Takes away every owner file this run wrote that is still there and still its own (when the app ends).
pub fn release_all() {
    for (p, b) in CLAIMED.lock().unwrap_or_else(|e| e.into_inner()).drain(..) {
        if std::fs::read(&p).ok().as_deref() == Some(b.as_slice()) { let _ = std::fs::remove_file(p); }
    }
}
/// Takes PDFBrick's owner file away again (only one it wrote: the name in it is checked). A file deleted or renamed
/// while open is no longer one PDFBrick may save to, but its owner file still goes when this run wrote it.
#[tauri::command]
pub async fn release_file(path: String, who: String) {
    crate::limits::within(crate::limits::LOOK, (), move || release_now(&path, &who)).await
}
fn release_now(path: &str, who: &str) {
    let bytes = owner_bytes(who);
    let own = match may_save(Path::new(&path)) {
        Some((target, _)) => owner_paths(&target).into_iter().next(),
        None => owner_paths(Path::new(&path)).into_iter().next().filter(|o| CLAIMED.lock().unwrap_or_else(|e| e.into_inner()).iter().any(|(p, _)| p == o)),
    };
    let Some(own) = own else { return };
    if std::fs::read(&own).ok().as_deref() == Some(bytes.as_slice()) { let _ = std::fs::remove_file(&own); }
    CLAIMED.lock().unwrap_or_else(|e| e.into_inner()).retain(|(p, b)| !(p == &own && b == &bytes));
}
/// Both saves kept: when the file was changed elsewhere, this work is written beside it under the name the page gives
/// (a file name only, the same ending, never one that is there), and that file is then the one Save writes to.
#[tauri::command]
pub async fn save_beside(app: tauri::AppHandle, request: Request<'_>) -> Result<String, String> {
    let path = header_path(&request)?;
    let (target, _) = may_save(&path).ok_or("That file was not opened in PDFBrick.")?;
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).map(percent_decode).transpose()?.ok_or("No name.")?;
    if name.contains(['/', '\\', ':']) || name.starts_with('.') || ext_of(&name) != ext_of(&target.to_string_lossy()) { return Err("That name cannot be used.".into()); }
    let ext = ext_of(&name);
    let bytes = if ext == "pdf" { pdf_body(&request)? } else { zip_body(&request)? };
    let dir = target.parent().ok_or("No folder.")?.to_path_buf();
    off_thread(move || {
        /* (Linux: whole before it has its name, so a crash leaves no empty file there, and for the people of the first) */
        #[cfg(target_os = "linux")]
        {
            let _writing = Writing::begin()?;
            let out = crate::cli::write_new(&dir.join(&name), &bytes)?;
            if let Ok(m) = std::fs::metadata(&target) { let _ = keep_access(&m, &out); }
            let st = written(&out, &bytes);
            Ok((out, st))
        }
        #[cfg(not(target_os = "linux"))]
        {
        let (stem, ext) = name.rsplit_once('.').map(|(s, e)| (s.to_string(), e.to_string())).unwrap_or((name.clone(), String::new()));
        // the name is taken as the file is made (create_new), so a file synced in meanwhile, or a second save at the
        // same moment, is never written over
        let mut out = None;
        for k in 1..1000 {
            let p = if k == 1 { dir.join(&name) } else { dir.join(format!("{stem} ({k}).{ext}")) };
            match std::fs::OpenOptions::new().write(true).create_new(true).open(&p) {
                Ok(_) => { out = Some(p); break; }
                // the name is in use (a folder of that name can say "no permission"): the next one
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists || p.exists() => {}
                Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => return Err("You can't save in this folder (no permission). Use Save as to put it somewhere else.".into()),
                Err(e) => return Err(format!("The folder could not be written to: {e}")),
            }
        }
        let out = out.ok_or("No free name beside the file.")?;
        let _lock = match SaveLock::take(&out) { Ok(l) => l, Err(e) => { let _ = std::fs::remove_file(&out); return Err(e); } };
        if let Err(e) = write_atomic(&out, &bytes) { let _ = std::fs::remove_file(&out); return Err(e); }
        let st = written(&out, &bytes);
        Ok((out, st))
        }
    }).await.map(|(out, st): (PathBuf, Option<Stamp>)| {
        // the copy can be opened again here (Compare, Open it as it is now, Recent), as a file chosen in Save as can
        grant(&app, [out.clone()]);
        format!("{}\n{}", out.to_string_lossy(), token(st))
    })
}

#[cfg(test)]
mod cloud_tests {
    use super::*;
    #[test]
    fn owner_file_round_trip() {
        assert_eq!(owner_name(&owner_bytes("Sam Lee")), Some("Sam Lee".into()));
        assert_eq!(owner_name(&owner_bytes("টন্ড্রা")), Some("টন্ড্রা".into()));
        assert_eq!(owner_name(&[]), None);
        assert_eq!(owner_name(&[60, b'a']), None);
    }
    #[test]
    fn word_owner_names() {
        let name = |p: &str| owner_paths(Path::new(p)).into_iter().map(|p| p.file_name().unwrap().to_string_lossy().to_string()).collect::<Vec<_>>();
        assert_eq!(name("/x/Quarterly.docx"), vec!["~$arterly.docx"]);
        assert_eq!(name("/x/Reports.docx"), vec!["~$eports.docx"]);
        assert_eq!(name("/x/Report.docx"), vec!["~$Report.docx"]);
        /* Excel and PowerPoint keep the whole name */
        assert_eq!(name("/x/Quarterly.xlsx"), vec!["~$Quarterly.xlsx"]);
        assert_eq!(name("/x/Quarterly.pptx"), vec!["~$Quarterly.pptx"]);
    }
    #[test]
    fn office_owner_names_in_other_scripts() {
        /* Office's own: the code-page bytes padded with zeros, the UTF-16 name at 54 with its own length */
        let mut b = vec![0u8; 162];
        b[0] = 4; b[1..5].copy_from_slice(&[0xD5, 0xC5, 0xC8, 0xFD]);
        let u: Vec<u16> = "张三".encode_utf16().collect();
        b[54] = u.len() as u8;
        for (i, c) in u.iter().enumerate() { b[56 + i * 2..58 + i * 2].copy_from_slice(&c.to_le_bytes()); }
        assert_eq!(owner_name(&b), Some("张三".into()));
        assert_eq!(owner_name(&owner_bytes("Sam 😀")), Some("Sam 😀".into()));
        /* 53 UTF-16 units at most, never half an emoji */
        let long = "😀".repeat(30);
        let back = owner_name(&owner_bytes(&long)).unwrap();
        assert_eq!(back, "😀".repeat(26));
    }
    #[test]
    fn missing_is_said_only_of_files_opened_here() {
        let dir = std::env::temp_dir().join(format!("pb-missing-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let f = dir.join("Opened.pdf");
        std::fs::write(&f, b"%PDF").unwrap();
        allow_save(&f);
        std::fs::remove_file(&f).unwrap();
        assert!(was_savable(&f) && !was_savable(&dir.join("Other.pdf")));
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn an_owner_file_left_by_a_crashed_run_is_taken_away() {
        use tauri::async_runtime::block_on;
        /* R5C-06: after a crash PDFBrick's own ~$ file stayed, and every later open warned "open in Office by <you>" */
        let ended = { let mut c = std::process::Command::new(if cfg!(windows) { "cmd" } else { "true" }); if cfg!(windows) { c.args(["/C", "exit"]); } let mut c = c.spawn().unwrap(); let id = c.id(); c.wait().unwrap(); id };
        let mine = owner_bytes("Sam");
        assert_eq!(owner_name(&mine), Some("Sam".into()));
        if this_pc().is_none() { return; }
        assert!(mine.len() > 162 && !left_by_ended_run(&mine), "this run's own is live");
        let mut left = mine[..162].to_vec();
        left.extend(owner_mark(ended).unwrap());
        assert!(left_by_ended_run(&left));
        assert_eq!(owner_name(&left), Some("Sam".into()), "Office still reads the name");
        /* another PC's, an older PDFBrick's (no mark) and Office's own are left alone */
        let mut other_pc = mine[..162].to_vec();
        other_pc.extend(format!("\0PDFBrick-owner {:016x} {ended}", this_pc().unwrap() ^ 1).into_bytes());
        assert!(!left_by_ended_run(&other_pc) && !left_by_ended_run(&mine[..162]) && !left_by_ended_run(&[0u8; 165]));
        /* opening the file again: nobody else has it, and PDFBrick's own owner file takes its place */
        let dir = std::env::temp_dir().join(format!("pb-stale-owner-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let f = dir.join("Report.xlsx");
        std::fs::write(&f, b"PK").unwrap();
        allow_save(&f);
        let path = std::fs::canonicalize(&f).unwrap().to_string_lossy().to_string();
        let own = dir.join("~$Report.xlsx");
        std::fs::write(&own, &left).unwrap();
        assert_eq!(block_on(file_owner(path.clone())), None);
        assert!(block_on(claim_file(path.clone(), "Sam".into())));
        assert_eq!(std::fs::read(&own).unwrap(), mine);
        block_on(release_file(path.clone(), "Sam".into()));
        /* someone's live Office file still counts */
        std::fs::write(&own, &mine[..162]).unwrap();
        assert_eq!(block_on(file_owner(path.clone())), Some("Sam".into()));
        assert!(!block_on(claim_file(path, "Sam".into())));
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn a_pdf_link_is_handed_on_only_as_a_plain_web_or_mail_address() {
        assert_eq!(pdf_link("https://example.com/a b").as_deref(), Some("https://example.com/a%20b"));
        assert_eq!(pdf_link("HTTP://Example.com/x,y").as_deref(), Some("http://example.com/x,y"));
        assert!(pdf_link("mailto:someone@example.com").is_some());
        for bad in ["file:///C:/Windows/System32/calc.exe", "javascript:alert(1)", "https://", "/select,C:\\x", "-e https://x.com", "https://x.com/\"q", "ms-settings:privacy", "\\\\server\\share\\a.exe"] {
            assert!(pdf_link(bad).is_none(), "{bad} was let through");
        }
    }
    #[test]
    fn dialogs_get_a_folder_they_take() {
        assert_eq!(super::dialog_dir(r"\\?\C:\Work\Letters"), std::path::PathBuf::from(r"C:\Work\Letters"));
        assert_eq!(super::dialog_dir(r"\\?\UNC\server\share"), std::path::PathBuf::from(r"\\server\share"));
        assert_eq!(super::dialog_dir("/home/a"), std::path::PathBuf::from("/home/a"));
    }

    #[test]
    fn released_after_the_file_went() {
        let dir = std::env::temp_dir().join(format!("pb-cloud-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let f = dir.join("Gone.xlsx");
        std::fs::write(&f, b"PK").unwrap();
        allow_save(&f);
        let path = std::fs::canonicalize(&f).unwrap().to_string_lossy().to_string();
        assert!(tauri::async_runtime::block_on(claim_file(path.clone(), "Sam".into())));
        let own = dir.join("~$Gone.xlsx");
        assert!(own.exists());
        std::fs::remove_file(&f).unwrap();
        tauri::async_runtime::block_on(release_file(path, "Sam".into()));
        assert!(!own.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod sha_tests {
    /* (a known answer, and one longer than a part: the notes of earlier saves are compared with these) */
    #[test]
    fn sha256_is_the_standard_one_however_long() {
        let hex = |b: &[u8]| super::sha256(b).unwrap().iter().map(|x| format!("{x:02x}")).collect::<String>();
        assert_eq!(hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(hex(&vec![b'a'; 1_000_000]), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
    }
}
