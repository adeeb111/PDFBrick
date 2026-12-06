// The folders a run keeps its temporary files in, under one folder of PDFBrick's own in the system's temporary folder:
// PDFBrick-command-line (a command-line run's browser data) and PDFBrick-mcp (what an AI app's call prints and reads).
// Each is named run-PROCESS-TIME, so a later start can tell a folder of PDFBrick's from anything else, and whether the
// run it belonged to is over. Only a real folder with exactly such a name is ever cleared: never a link, never a file.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// A name no other run has: the process number, the time, and a count for two in the same instant.
pub fn new_name() -> String {
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("run-{}-{nanos:x}-{:x}", std::process::id(), N.fetch_add(1, std::sync::atomic::Ordering::Relaxed))
}

/// The process number in a run folder's name; None for any name `new_name` does not make (or 1.0's, which had no count:
/// what that version left behind goes too).
pub fn process_of(name: &str) -> Option<u32> {
    let mut parts = name.strip_prefix("run-")?.split('-');
    let (pid, time, count) = (parts.next()?, parts.next()?, parts.next().unwrap_or("0"));
    let hex = |s: &str, max: usize| !s.is_empty() && s.len() <= max && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    if parts.next().is_some() || !pid.bytes().all(|b| b.is_ascii_digit()) || !hex(time, 32) || !hex(count, 16) { return None; }
    pid.parse().ok()
}

/// True for a link of any kind: a symbolic link, or on Windows any reparse point (junctions included).
pub fn is_link(m: &std::fs::Metadata) -> bool {
    if m.file_type().is_symlink() { return true; }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 { return true; } /* FILE_ATTRIBUTE_REPARSE_POINT */
    }
    false
}
fn real_dir(p: &Path) -> bool { std::fs::symlink_metadata(p).is_ok_and(|m| m.is_dir() && !is_link(&m)) }

/// Whether the process is known to have ended. Where that cannot be told it counts as running (its age decides).
#[cfg(windows)]
fn ended(pid: u32) -> bool {
    use windows::Win32::Foundation::{CloseHandle, ERROR_INVALID_PARAMETER, WAIT_OBJECT_0};
    use windows::Win32::System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE};
    unsafe {
        match OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
            Ok(h) => { let over = WaitForSingleObject(h, 0) == WAIT_OBJECT_0; let _ = CloseHandle(h); over }
            /* (no process has that number; any other refusal says nothing about it) */
            Err(e) => e.code() == ERROR_INVALID_PARAMETER.to_hresult(),
        }
    }
}
#[cfg(not(windows))]
fn ended(_pid: u32) -> bool { false }

/// The run folders in `base` whose run is over: its process has ended, or the folder is older than any run may last.
pub fn left_behind(base: &Path, longest: Duration) -> Vec<PathBuf> {
    if !real_dir(base) { return vec![]; }
    let Ok(list) = std::fs::read_dir(base) else { return vec![] };
    list.flatten().filter(|e| {
        let Some(pid) = e.file_name().to_str().and_then(process_of) else { return false };
        if !real_dir(&e.path()) { return false; }
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age > longest);
        old || (pid != std::process::id() && ended(pid))
    }).map(|e| e.path()).collect()
}

/// A new, empty run folder in `base` (made if needed). Fails when `base` is a link or not a folder.
pub fn make(base: &Path) -> std::io::Result<PathBuf> {
    #[cfg_attr(not(unix), allow(unused_mut))]
    let mut b = std::fs::DirBuilder::new();
    #[cfg(unix)]
    { use std::os::unix::fs::DirBuilderExt; b.mode(0o700); }
    match b.create(base) { Err(e) if e.kind() != std::io::ErrorKind::AlreadyExists => return Err(e), _ => {} }
    if !real_dir(base) { return Err(std::io::Error::other("the temporary folder is a link")); }
    let dir = base.join(new_name());
    b.create(&dir)?;
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_its_own_names() {
        assert_eq!(process_of(&new_name()), Some(std::process::id()));
        /* (as 1.0 named them) */ assert_eq!(process_of("run-1-ab"), Some(1));
        for n in ["run-1", "run-1-ab-", "run-1-ab-0-x", "run--ab-0", "run-1-AB-0", "run-x-ab-0", "run-1-ab-0.bak", "run-+1-ab-0", "Run-1-ab-0", "run-1--0", "runs", "run-99999999999-a-0", ""] { assert_eq!(process_of(n), None, "{n}"); }
    }
    #[test]
    fn clears_only_runs_that_are_over() {
        let base = std::env::temp_dir().join(format!("pdfbrick-runs-test-{}", new_name()));
        let mine = make(&base).unwrap();
        std::fs::create_dir(base.join("run-notes")).unwrap();
        std::fs::write(base.join("run-1-a-0"), b"a file, not a folder").unwrap();
        assert!(left_behind(&base, Duration::from_secs(3600)).is_empty());
        std::thread::sleep(Duration::from_millis(30));
        assert_eq!(left_behind(&base, Duration::from_millis(1)), vec![mine.clone()]);
        /* a run whose process has ended goes at once, however new it is */
        #[cfg(windows)]
        {
            let mut c = std::process::Command::new("cmd").args(["/c", "exit"]).spawn().unwrap();
            let dead = base.join(format!("run-{}-a-0", c.id()));
            c.wait().unwrap();
            std::fs::create_dir(&dead).unwrap();
            assert_eq!(left_behind(&base, Duration::from_secs(3600)), vec![dead]);
        }
        let _ = std::fs::remove_dir_all(&base);
    }
    #[cfg(windows)]
    #[test]
    fn never_follows_a_junction() {
        let base = std::env::temp_dir().join(format!("pdfbrick-runs-link-{}", new_name()));
        let other = base.join("other");
        std::fs::create_dir_all(&other).unwrap();
        let link = base.join("run-1-a-0");
        assert!(std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(&link).arg(&other).output().unwrap().status.success());
        assert!(left_behind(&base, Duration::ZERO).is_empty());
        assert!(left_behind(&link, Duration::ZERO).is_empty() && make(&link).is_err());
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir_all(&base);
    }
}
