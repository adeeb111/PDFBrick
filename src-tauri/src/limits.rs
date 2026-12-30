//! Time limits for everything that can wait on something outside PDFBrick: a folder on a network share that stopped
//! answering, a printer or scanner driver, a program that never ends. Nothing here may hold the window ("Not
//! responding"), and nothing may wait for ever: a call that runs out of time gives its fallback and the work it left
//! is let finish on its own thread (a stuck disk call cannot be cancelled), never waited for.

use std::process::{Child, Command, Output, Stdio};
use std::sync::atomic::{AtomicU8, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// A quick look at the disk (a file's stamp, an owner file, a folder's real path): a share that dropped answers in
/// 20-60 s, a disk that is there in well under one. Generous: a slow PC that is busy can take seconds for any call.
pub const LOOK: u64 = 20;
/// Reading or writing a list kept by the app, a drive listed.
pub const LIST: u64 = 60;
/// Stopping a program (taskkill, Stop-Process): it had no limit.
pub const STOP: u64 = 60;

/// Runs `work` on a thread of its own, off the window and off the async runtime's few threads, and gives its answer,
/// or `fallback` when it has not answered in `secs` (the thread is let finish and its answer dropped).
pub async fn within<T: Send + 'static>(secs: u64, fallback: T, work: impl FnOnce() -> T + Send + 'static) -> T {
    tauri::async_runtime::spawn_blocking(move || wait_within(secs, work)).await.ok().flatten().unwrap_or(fallback)
}

/// How many calls that ran out of time may still be stuck on their threads (a dead network drive does not answer for
/// minutes, and a stuck disk call cannot be cancelled): past this, a new call is not started at all and gives its
/// fallback at once, so clicking again and again on a dead drive cannot pile up threads.
pub const MOST_STUCK: usize = 8;
static STUCK: AtomicUsize = AtomicUsize::new(0);
const RUNNING: u8 = 0;
const DONE: u8 = 1;
const LEFT: u8 = 2;

/// `within` for a caller that is already on a thread of its own (not the window, not the async runtime).
pub fn wait_within<T: Send + 'static>(secs: u64, work: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    wait_within_for(&STUCK, Duration::from_secs(secs), work)
}

fn wait_within_for<T: Send + 'static>(count: &'static AtomicUsize, limit: Duration, work: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    if count.load(Ordering::Acquire) >= MOST_STUCK { return None; }
    let (tx, rx) = mpsc::channel();
    let state = Arc::new(AtomicU8::new(RUNNING));
    let mine = state.clone();
    std::thread::Builder::new().name("pdfbrick-limited".into()).spawn(move || {
        let _ = tx.send(work());
        /* a call its caller stopped waiting for is no longer stuck once it ends */
        if mine.compare_exchange(RUNNING, DONE, Ordering::AcqRel, Ordering::Acquire).is_err() { count.fetch_sub(1, Ordering::AcqRel); }
    }).ok()?;
    match rx.recv_timeout(limit) {
        Ok(v) => Some(v),
        /* (the work panicked: its thread is gone, so nothing is stuck; counted, it was never given back, and eight
           panics made every later call give its fallback at once) */
        Err(mpsc::RecvTimeoutError::Disconnected) => None,
        Err(mpsc::RecvTimeoutError::Timeout) => {
            /* counted first, so the thread never takes away what was not yet added; given back when it already ended */
            count.fetch_add(1, Ordering::AcqRel);
            if state.compare_exchange(RUNNING, LEFT, Ordering::AcqRel, Ordering::Acquire).is_err() { count.fetch_sub(1, Ordering::AcqRel); }
            None
        }
    }
}

/// Starts `cmd` with no window and no input, reads what it says while it runs (a program that says more than a pipe
/// holds would otherwise wait for ever), and stops it with every program it started when it has run `secs`.
/// What it said is kept up to 1 MB each.
pub fn output_within(mut cmd: Command, secs: u64) -> Result<Output, String> {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); /* CREATE_NO_WINDOW */
    let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    let read = |s: Option<Box<dyn std::io::Read + Send>>| {
        let (tx, rx) = mpsc::channel();
        if let Some(mut s) = s {
            std::thread::spawn(move || {
                let (mut kept, mut buf) = (Vec::new(), [0u8; 8192]);
                while let Ok(n) = s.read(&mut buf) {
                    if n == 0 { break; }
                    if kept.len() < 1 << 20 { kept.extend_from_slice(&buf[..n]); }
                }
                let _ = tx.send(kept);
            });
        }
        rx
    };
    let out = read(child.stdout.take().map(|s| Box::new(s) as Box<dyn std::io::Read + Send>));
    let err = read(child.stderr.take().map(|s| Box::new(s) as Box<dyn std::io::Read + Send>));
    let status = wait_or_stop(&mut child, secs).ok_or("it took too long and was stopped")?;
    /* (a program it started can keep a pipe open: not waited for long) */
    let got = |rx: mpsc::Receiver<Vec<u8>>| rx.recv_timeout(Duration::from_secs(2)).unwrap_or_default();
    Ok(Output { status, stdout: got(out), stderr: got(err) })
}

/// Runs `cmd` (no window, nothing read from or shown) for at most `secs`; whether it ended well.
pub fn status_within(mut cmd: Command, secs: u64) -> bool {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    let Ok(mut child) = cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() else { return false };
    wait_or_stop(&mut child, secs).is_some_and(|s| s.success())
}

/// Waits for `child` at most `secs`; past that it is stopped with every program it started, and None.
pub fn wait_or_stop(child: &mut Child, secs: u64) -> Option<std::process::ExitStatus> {
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(s)) => return Some(s),
            Ok(None) => {}
            Err(_) => { kill_tree(child); return None; }
        }
        if start.elapsed() > Duration::from_secs(secs) { kill_tree(child); return None; }
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// Stops a program with every program it started (LibreOffice starts soffice.bin). taskkill itself is given a limit.
pub fn kill_tree(child: &mut Child) {
    #[cfg(windows)]
    {
        let mut k = Command::new("taskkill");
        k.args(["/T", "/F", "/PID", &child.id().to_string()]);
        let _ = status_plain(k, STOP);
    }
    /* (a program started as the head of its own group ends with all it started: soffice is a script that starts the rest) */
    #[cfg(target_os = "linux")]
    if let Ok(pid) = i32::try_from(child.id()) { if unsafe { libc::getpgid(pid) } == pid { unsafe { libc::kill(-pid, libc::SIGKILL); } } }
    let _ = child.kill();
    /* (a child that will not end is not waited for: try_wait, not wait) */
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(5) {
        if !matches!(child.try_wait(), Ok(None)) { break; }
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// `status_within` without the taskkill on overrun (taskkill stopping taskkill would go round).
fn status_plain(mut cmd: Command, secs: u64) -> bool {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    let Ok(mut child) = cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() else { return false };
    let start = Instant::now();
    loop {
        if let Ok(Some(s)) = child.try_wait() { return s.success(); }
        if start.elapsed() > Duration::from_secs(secs) { let _ = child.kill(); return false; }
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// A Windows Job Object for a converter working on a file that came from anywhere (LibreOffice): Windows itself holds
/// it to `memory` bytes a process and `procs` processes, and ends it with everything it started when the job is
/// dropped, so a hostile file can neither eat the PC's memory nor leave programs running. Off Windows, nothing.
pub struct Confined {
    #[cfg(windows)]
    job: Option<windows::Win32::Foundation::HANDLE>,
}
impl Confined {
    pub fn new(memory: usize, procs: u32) -> Self {
        #[cfg(windows)]
        {
            use windows::Win32::System::JobObjects::*;
            unsafe {
                let Ok(job) = CreateJobObjectW(None, None) else { return Confined { job: None } };
                let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_PROCESS_MEMORY | JOB_OBJECT_LIMIT_ACTIVE_PROCESS | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION;
                info.BasicLimitInformation.ActiveProcessLimit = procs;
                info.ProcessMemoryLimit = memory;
                let set = SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as *const _, std::mem::size_of_val(&info) as u32);
                if set.is_err() { let _ = windows::Win32::Foundation::CloseHandle(job); return Confined { job: None }; }
                Confined { job: Some(job) }
            }
        }
        #[cfg(not(windows))]
        { let _ = (memory, procs); Confined {} }
    }
    /// Puts a started program in the job (what it starts after this goes in with it). False when it could not be.
    pub fn hold(&self, child: &Child) -> bool {
        #[cfg(windows)]
        {
            use std::os::windows::io::AsRawHandle;
            let Some(job) = self.job else { return false };
            unsafe { windows::Win32::System::JobObjects::AssignProcessToJobObject(job, windows::Win32::Foundation::HANDLE(child.as_raw_handle())).is_ok() }
        }
        #[cfg(not(windows))]
        { let _ = child; false }
    }
    /// `hold` for a program started without std (lowbox: at Low integrity).
    #[cfg(windows)]
    pub fn hold_handle(&self, process: windows::Win32::Foundation::HANDLE) -> bool {
        let Some(job) = self.job else { return false };
        unsafe { windows::Win32::System::JobObjects::AssignProcessToJobObject(job, process).is_ok() }
    }
    /// Ends every program in the job now.
    #[cfg(windows)]
    pub fn stop(&self) {
        if let Some(job) = self.job { unsafe { let _ = windows::Win32::System::JobObjects::TerminateJobObject(job, 1); } }
    }
}
#[cfg(windows)]
impl Drop for Confined {
    fn drop(&mut self) {
        if let Some(job) = self.job.take() { unsafe { let _ = windows::Win32::Foundation::CloseHandle(job); } }
    }
}

/// One of a few places (a file that arrives, a website being made), taken before any work is done for it and held for as
/// long as it lasts: counted in one step, so many asked for at the same moment never all get one.
pub struct Slot(&'static AtomicUsize);
impl Slot {
    pub fn take(count: &'static AtomicUsize, most: usize) -> Option<Slot> {
        /* (made before it is looked at, so that one too many gives its own count back as it goes) */
        let one = Slot(count);
        (count.fetch_add(1, Ordering::AcqRel) < most).then_some(one)
    }
}
impl Drop for Slot { fn drop(&mut self) { self.0.fetch_sub(1, Ordering::AcqRel); } }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calls_stuck_past_their_time_are_capped_and_counted_down_when_they_end() {
        /* (a count of its own: the app's is shared with every other test running at the same time) */
        static MINE: AtomicUsize = AtomicUsize::new(0);
        let stuck = || MINE.load(Ordering::Acquire);
        let release = Arc::new(std::sync::Barrier::new(MOST_STUCK + 1));
        for _ in 0..MOST_STUCK {
            let r = release.clone();
            assert_eq!(wait_within_for(&MINE, Duration::from_millis(30), move || { r.wait(); 1 }), None);
        }
        assert!(stuck() >= MOST_STUCK);
        let start = Instant::now();
        assert_eq!(wait_within_for(&MINE, Duration::from_secs(30), || 2), None, "no new thread while too many are stuck");
        assert!(start.elapsed() < Duration::from_secs(1));
        release.wait();
        let start = Instant::now();
        while stuck() > 0 && start.elapsed() < Duration::from_secs(10) { std::thread::sleep(Duration::from_millis(20)); }
        assert_eq!(stuck(), 0);
        assert_eq!(wait_within_for(&MINE, Duration::from_secs(30), || 3), Some(3));
    }
    #[test]
    fn only_so_many_places_are_given_however_many_ask_at_once() {
        static MINE: AtomicUsize = AtomicUsize::new(0);
        let got: Vec<Option<Slot>> = std::thread::scope(|s| (0..32).map(|_| s.spawn(|| Slot::take(&MINE, 4))).collect::<Vec<_>>().into_iter().map(|t| t.join().unwrap()).collect());
        assert_eq!(got.iter().flatten().count(), 4);
        drop(got);
        assert!(Slot::take(&MINE, 4).is_some() && MINE.load(Ordering::Acquire) == 0);
    }
    #[test]
    fn work_that_panics_is_not_counted_as_stuck() {
        static MINE: AtomicUsize = AtomicUsize::new(0);
        assert_eq!(wait_within_for(&MINE, Duration::from_secs(30), || -> u8 { panic!("broken") }), None);
        assert_eq!(MINE.load(Ordering::Acquire), 0);
    }
    #[test]
    fn slow_work_gives_the_fallback_and_quick_work_its_answer() {
        assert_eq!(wait_within(5, || 7), Some(7));
        let t = Instant::now();
        assert_eq!(wait_within(1, || { std::thread::sleep(Duration::from_secs(4)); 7 }), None);
        assert!(t.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn a_program_that_runs_too_long_is_stopped() {
        let t = Instant::now();
        #[cfg(windows)]
        let cmd = { let mut c = Command::new("powershell"); c.args(["-NoProfile", "-Command", "Start-Sleep 30"]); c };
        #[cfg(not(windows))]
        let cmd = { let mut c = Command::new("sleep"); c.arg("30"); c };
        assert!(output_within(cmd, 2).is_err());
        assert!(t.elapsed() < Duration::from_secs(20), "stopped in {:?}", t.elapsed());
    }

    #[test]
    fn a_program_that_ends_is_read() {
        #[cfg(windows)]
        let cmd = { let mut c = Command::new("cmd"); c.args(["/C", "echo hello"]); c };
        #[cfg(not(windows))]
        let cmd = { let mut c = Command::new("echo"); c.arg("hello"); c };
        let out = output_within(cmd, 30).unwrap();
        assert!(out.status.success() && String::from_utf8_lossy(&out.stdout).contains("hello"));
    }

    #[cfg(windows)]
    #[test]
    fn a_confined_program_cannot_take_more_memory_than_its_job_allows() {
        /* PowerShell itself needs about 80 MB: 300 MB lets it start, the 1 GB array is refused */
        let job = Confined::new(300 << 20, 4);
        let mut c = Command::new("powershell");
        c.args(["-NoProfile", "-Command", "$ErrorActionPreference = 'Stop'; $a = New-Object byte[] (1GB); $a[0] = 1; exit 0"]).stdout(Stdio::null()).stderr(Stdio::null()).creation_flags(0x0800_0000);
        let mut child = c.spawn().unwrap();
        assert!(job.hold(&child));
        let s = wait_or_stop(&mut child, 60).expect("ended");
        assert!(!s.success(), "a 1 GB array was allowed under a 300 MB job");
    }
}
