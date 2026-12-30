//! A converter (LibreOffice) run at Low integrity, the level a browser's sandbox runs at: Windows lets it read the
//! file it converts but write only where a folder is marked Low (its own conversion folder, where its profile and
//! temporary files are kept too), so a document that took it over cannot change the person's files, settings or
//! programs. It also runs in a job (memory and program count limited, everything it started ended with it).
//!
//! `run` gives Err(Setup) when the sandbox could not be made on this PC (the caller then runs the converter as before),
//! and Ok(what the converter did) otherwise.

use std::path::Path;

/// The sandbox could not be made here; nothing was started.
#[derive(Debug)]
pub struct Setup(pub String);

/// What a program run in the sandbox said on its error and output streams, and whether it ended well.
pub struct Ran { pub ok: bool, pub said: String }

/// A command line as Windows programs read it back (CommandLineToArgvW's rules: quotes around an argument with a
/// space, tab or quote; backslashes doubled only before a quote).
pub fn command_line(exe: &Path, args: &[std::ffi::OsString]) -> String {
    let mut out = String::new();
    for (i, a) in std::iter::once(exe.as_os_str()).chain(args.iter().map(|a| a.as_os_str())).enumerate() {
        if i > 0 { out.push(' '); }
        let a = a.to_string_lossy();
        if !a.is_empty() && !a.contains([' ', '\t', '"']) { out.push_str(&a); continue; }
        out.push('"');
        let mut slashes = 0;
        for c in a.chars() {
            if c == '\\' { slashes += 1; continue; }
            if c == '"' { out.push_str(&"\\".repeat(slashes * 2 + 1)); } else { out.push_str(&"\\".repeat(slashes)); }
            slashes = 0;
            out.push(c);
        }
        out.push_str(&"\\".repeat(slashes * 2));
        out.push('"');
    }
    out
}

/// Runs `exe args` at Low integrity in `dir` (marked Low first, with all inside it), its TMP and TEMP in `temp` (inside
/// `dir`), for at most `secs`, held to `memory` bytes a process and `procs` programs. What it says goes to `said_file`
/// (inside `dir`) and is given back, up to 64 KB.
#[cfg(windows)]
pub fn run(exe: &Path, args: &[std::ffi::OsString], dir: &Path, temp: &Path, said_file: &Path, secs: u64, memory: usize, procs: u32) -> Result<Ran, Setup> {
    use std::os::windows::ffi::OsStrExt;
    use std::time::{Duration, Instant};
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0, GENERIC_WRITE};
    use windows::Win32::Security::*;
    use windows::Win32::Storage::FileSystem::{CreateFileW, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_READ};
    use windows::Win32::System::Threading::*;

    std::fs::create_dir_all(temp).map_err(|e| Setup(e.to_string()))?;
    /* the folder, and all made inside it later, marked Low: the only place the converter may write */
    let mut mark = std::process::Command::new("icacls");
    mark.arg(dir).arg("/setintegritylevel").arg("(OI)(CI)low").arg("/T").arg("/Q");
    if !crate::limits::status_within(mark, crate::limits::STOP) { return Err(Setup("the conversion folder could not be marked".into())); }

    let wide = |s: &std::ffi::OsStr| s.encode_wide().chain(std::iter::once(0)).collect::<Vec<u16>>();
    unsafe {
        /* this program's own rights, copied, at Low integrity */
        let mut own = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_DUPLICATE | TOKEN_QUERY | TOKEN_ASSIGN_PRIMARY | TOKEN_ADJUST_DEFAULT, &mut own).map_err(|e| Setup(e.to_string()))?;
        let mut low = HANDLE::default();
        let dup = DuplicateTokenEx(own, TOKEN_ACCESS_MASK(0), None, SecurityImpersonation, TokenPrimary, &mut low);
        let _ = CloseHandle(own);
        dup.map_err(|e| Setup(e.to_string()))?;
        let close_low = || { let _ = CloseHandle(low); };
        let mut sid = PSID::default();
        /* S-1-16-4096: the Low mandatory level */
        if let Err(e) = AllocateAndInitializeSid(&SID_IDENTIFIER_AUTHORITY { Value: [0, 0, 0, 0, 0, 16] }, 1, 0x1000, 0, 0, 0, 0, 0, 0, 0, &mut sid) { close_low(); return Err(Setup(e.to_string())); }
        let label = TOKEN_MANDATORY_LABEL { Label: SID_AND_ATTRIBUTES { Sid: sid, Attributes: 0x20 /* SE_GROUP_INTEGRITY */ } };
        let set = SetTokenInformation(low, TokenIntegrityLevel, &label as *const _ as *const _, (std::mem::size_of::<TOKEN_MANDATORY_LABEL>() + GetLengthSid(sid) as usize) as u32);
        let _ = FreeSid(sid);
        if let Err(e) = set { close_low(); return Err(Setup(e.to_string())); }

        /* what it says goes to a file the converter inherits open (it could not open one itself outside its folder) */
        let sa = SECURITY_ATTRIBUTES { nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32, lpSecurityDescriptor: std::ptr::null_mut(), bInheritHandle: true.into() };
        let said_w = wide(said_file.as_os_str());
        let said = match CreateFileW(PCWSTR(said_w.as_ptr()), GENERIC_WRITE.0, FILE_SHARE_READ, Some(&sa), CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, None) {
            Ok(h) => h,
            Err(e) => { close_low(); return Err(Setup(e.to_string())); }
        };

        /* the environment, with TMP and TEMP inside the conversion folder */
        let mut env: Vec<u16> = Vec::new();
        for (k, v) in std::env::vars_os() {
            let ks = k.to_string_lossy().to_ascii_uppercase();
            if ks == "TMP" || ks == "TEMP" { continue; }
            env.extend(k.encode_wide()); env.push('=' as u16); env.extend(v.encode_wide()); env.push(0);
        }
        for k in ["TMP", "TEMP"] { env.extend(k.encode_utf16()); env.push('=' as u16); env.extend(temp.as_os_str().encode_wide()); env.push(0); }
        env.push(0);

        let mut line: Vec<u16> = command_line(exe, args).encode_utf16().chain(std::iter::once(0)).collect();
        let exe_w = wide(exe.as_os_str());
        let dir_w = wide(dir.as_os_str());
        let si = STARTUPINFOW { cb: std::mem::size_of::<STARTUPINFOW>() as u32, dwFlags: STARTF_USESTDHANDLES, hStdInput: HANDLE::default(), hStdOutput: said, hStdError: said, ..Default::default() };
        let mut pi = PROCESS_INFORMATION::default();
        let made = CreateProcessAsUserW(Some(low), PCWSTR(exe_w.as_ptr()), Some(PWSTR(line.as_mut_ptr())), None, None, true, CREATE_NO_WINDOW | CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT, Some(env.as_ptr() as *const _), PCWSTR(dir_w.as_ptr()), &si, &mut pi);
        let _ = CloseHandle(said);
        close_low();
        if let Err(e) = made { return Err(Setup(e.to_string())); }

        /* in the job before it runs a single instruction, so nothing it starts escapes the limits */
        let job = crate::limits::Confined::new(memory, procs);
        if !job.hold_handle(pi.hProcess) { let _ = TerminateProcess(pi.hProcess, 1); let _ = CloseHandle(pi.hThread); let _ = CloseHandle(pi.hProcess); return Err(Setup("the converter could not be limited".into())); }
        ResumeThread(pi.hThread);
        let _ = CloseHandle(pi.hThread);
        let start = Instant::now();
        let ok = loop {
            if WaitForSingleObject(pi.hProcess, 200) == WAIT_OBJECT_0 {
                let mut code = 1u32;
                let _ = GetExitCodeProcess(pi.hProcess, &mut code);
                break Some(code == 0);
            }
            if start.elapsed() > Duration::from_secs(secs) { job.stop(); let _ = TerminateProcess(pi.hProcess, 1); break None; }
        };
        let _ = CloseHandle(pi.hProcess);
        drop(job);
        let mut said = std::fs::read(said_file).unwrap_or_default();
        said.truncate(65_536);
        let said = String::from_utf8_lossy(&said).into_owned();
        match ok {
            Some(ok) => Ok(Ran { ok, said }),
            None => Ok(Ran { ok: false, said: "the conversion took too long and was stopped".into() }),
        }
    }
}

// (a test asks for the second way where both are there)
#[cfg(all(test, target_os = "linux"))]
thread_local! { pub static WALLED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }
/// Linux: the converter reads the system's folders, the fonts and its conversion folder, writes only in the last, and
/// reaches no network and no other program. The kernel holds it to that: Landlock for the disk, or bubblewrap where there
/// is no Landlock (Raspberry Pi OS; WebKitGTK's package brings it), and seccomp for the rest. With neither way, nothing is
/// started. It is the head of a session of its own, which nothing inside can leave and which has no terminal: all of it is
/// ended with it, and stopped when it takes more programs, memory or disk than a conversion needs.
#[cfg(target_os = "linux")]
pub fn run(exe: &Path, args: &[std::ffi::OsString], dir: &Path, temp: &Path, said_file: &Path, secs: u64, memory: usize, procs: u32) -> Result<Ran, Setup> {
    let most = Most { memory: memory as u64, procs, disk: 2 << 30 };
    #[cfg(test)]
    if WALLED.get() { return run_by(None, exe, args, dir, temp, said_file, secs, most); }
    run_by(walls::rules(exe, dir), exe, args, dir, temp, said_file, secs, most)
}
/// What one conversion may take: memory a program (twice that for all), programs, and disk (all its files, and each).
#[cfg(target_os = "linux")]
#[derive(Clone, Copy)]
struct Most { memory: u64, procs: u32, disk: u64 }
#[cfg(target_os = "linux")]
#[allow(clippy::too_many_arguments)]
fn run_by(rules: Option<std::os::fd::OwnedFd>, exe: &Path, args: &[std::ffi::OsString], dir: &Path, temp: &Path, said_file: &Path, secs: u64, most: Most) -> Result<Ran, Setup> {
    use std::os::{fd::AsRawFd, unix::process::CommandExt};
    let no = |e: std::io::Error| Setup(e.to_string());
    std::fs::create_dir_all(temp).map_err(no)?;
    let said = std::fs::File::create(said_file).map_err(no)?;
    let refused = walls::refused();
    let filter = walls::as_file(&refused).map_err(no)?;
    let number = filter.as_raw_fd();
    let walled = rules.is_none();
    /* (nothing of this program's surroundings goes in: they can hold keys, and the way to the desktop's bus) */
    let outfit = |c: &mut std::process::Command| {
        c.env_clear().current_dir(dir).env("PATH", "/usr/local/bin:/usr/bin:/bin").env("TMPDIR", temp).env("XDG_CACHE_HOME", temp);
        for (k, v) in std::env::vars_os() { if k.to_str().is_some_and(|k| k == "HOME" || k == "LANG" || k == "LANGUAGE" || k == "XDG_DATA_HOME" || k.starts_with("LC_")) { c.env(k, v); } }
        /* (with no UTF-8 language set, LibreOffice does not find a file in a folder with letters such as é, and waits) */
        let named = ["LC_ALL", "LC_CTYPE", "LANG"].iter().find_map(|k| std::env::var(k).ok().filter(|v| !v.is_empty())).unwrap_or_default().to_lowercase();
        if !named.contains("utf-8") && !named.contains("utf8") { c.env("LC_ALL", "C.UTF-8"); }
    };
    let inside = |program: &Path| {
        let mut c = crate::linux::tool("bwrap");
        outfit(&mut c);
        c.args(["--unshare-net", "--unshare-pid", "--unshare-ipc", "--die-with-parent", "--cap-drop", "ALL", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"]);
        for p in walls::readable(exe) { c.arg("--ro-bind-try").arg(&p).arg(&p); }
        c.arg("--bind").arg(dir).arg(dir).args(["--seccomp", &number.to_string(), "--"]).arg(program);
        /* (bubblewrap reads the filter from its start, each time) */
        unsafe { c.pre_exec(move || if libc::lseek(number, 0, libc::SEEK_SET) == 0 && libc::fcntl(number, libc::F_SETFD, 0) == 0 { Ok(()) } else { Err(std::io::Error::last_os_error()) }); }
        c
    };
    let mut cmd = if walled {
        if !crate::limits::status_within(inside(Path::new("/bin/true")), 20) { return Err(Setup("this computer has no way to keep it apart (bubblewrap)".into())); }
        inside(exe)
    } else { let mut c = std::process::Command::new(exe); outfit(&mut c); c };
    cmd.args(args).stdin(std::process::Stdio::null()).stdout(said.try_clone().map_err(no)?).stderr(said);
    /* (the kernel counts all the person's programs and their threads together: what runs now, and room for LibreOffice's.
       In a file of more than `disk` nothing more is written, and no picture of its memory is kept when it crashes) */
    let me = unsafe { libc::getuid() };
    let limits = [(libc::RLIMIT_DATA, most.memory), (libc::RLIMIT_FSIZE, most.disk), (libc::RLIMIT_CORE, 0), (libc::RLIMIT_NPROC, programs().iter().filter(|p| p.owner == me).map(|p| p.threads).sum::<u64>() + 512)];
    /* (between the start and the program: system calls only) */
    unsafe { cmd.pre_exec(move || {
        /* (a computer short of memory ends the converter, not PDFBrick) */
        let first = libc::open(c"/proc/self/oom_score_adj".as_ptr(), libc::O_WRONLY | libc::O_CLOEXEC);
        if first >= 0 { libc::write(first, c"1000".as_ptr().cast(), 4); libc::close(first); }
        let ok = libc::setsid() != -1 && limits.iter().all(|&(what, n)| {
            let mut now = libc::rlimit { rlim_cur: 0, rlim_max: 0 };
            /* (one that is lower already stays) */
            libc::getrlimit(what, &mut now) == 0 && { let n = now.rlim_max.min(n as _); libc::setrlimit(what, &libc::rlimit { rlim_cur: n, rlim_max: n }) == 0 }
        }) && rules.as_ref().is_none_or(|r| {
            let filter = libc::sock_fprog { len: refused.len() as u16, filter: refused.as_ptr().cast_mut() };
            libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) == 0 && libc::syscall(libc::SYS_landlock_restrict_self, r.as_raw_fd(), 0) == 0
                && libc::prctl(libc::PR_SET_SECCOMP, libc::SECCOMP_MODE_FILTER, &filter as *const libc::sock_fprog) == 0
        });
        if ok { Ok(()) } else { Err(std::io::Error::last_os_error()) }
    }); }
    let start = std::time::Instant::now();
    let all = std::time::Duration::from_secs(secs);
    let before = sockets();
    let mut end = wait_all(cmd.spawn().map_err(no)?, all, most, dir);
    /* LibreOffice starts itself again once a new profile is set up, and finds the socket of its first start, which it may
       not remove here (bubblewrap gives it a /tmp of its own): it goes, and LibreOffice is started once more, in the time
       that is left. A conversion that was stopped is not tried again */
    if !walled && clear_sockets(&before) && matches!(end, Ok(false)) { end = wait_all(cmd.spawn().map_err(no)?, all.saturating_sub(start.elapsed()), most, dir); clear_sockets(&before); }
    let mut text = Vec::new();
    if let Ok(f) = std::fs::File::open(said_file) { let _ = std::io::Read::read_to_end(&mut std::io::Read::take(f, 64 * 1024), &mut text); }
    match end { Ok(ok) => Ok(Ran { ok, said: String::from_utf8_lossy(&text).into_owned() }), Err(why) => Ok(Ran { ok: false, said: why.into() }) }
}

/// A program that runs on this computer: its group, whose it is, its threads and the memory it is in.
#[cfg(target_os = "linux")]
struct Program { group: i32, owner: u32, threads: u64, memory: u64 }
#[cfg(target_os = "linux")]
fn programs() -> Vec<Program> {
    use std::os::unix::fs::MetadataExt;
    let page = unsafe { libc::sysconf(libc::_SC_PAGESIZE) }.max(4096) as u64;
    std::fs::read_dir("/proc").into_iter().flatten().flatten().filter(|e| e.file_name().as_encoded_bytes()[0].is_ascii_digit()).filter_map(|e| {
        let text = std::fs::read(e.path().join("stat")).ok()?;
        /* (its name can hold anything: what follows the last bracket is read) */
        let text = String::from_utf8_lossy(&text[text.iter().rposition(|b| *b == b')')? + 1..]).into_owned();
        let f: Vec<&str> = text.split_whitespace().collect();
        Some(Program { group: f.get(2)?.parse().ok()?, owner: e.metadata().ok()?.uid(), threads: f.get(17)?.parse().ok()?, memory: f.get(21)?.parse::<u64>().ok()? * page })
    }).collect()
}
/// The disk a folder's files take, with what is in its folders.
#[cfg(target_os = "linux")]
fn weight(dir: &Path) -> u64 {
    use std::os::unix::fs::MetadataExt;
    std::fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| { let m = e.metadata().ok()?; Some(m.blocks() * 512 + if m.is_dir() { weight(&e.path()) } else { 0 }) }).sum()
}
#[cfg(target_os = "linux")]
fn free(dir: &Path) -> u64 {
    use std::os::unix::ffi::OsStrExt;
    let Ok(p) = std::ffi::CString::new(dir.as_os_str().as_bytes()) else { return u64::MAX };
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    #[allow(clippy::unnecessary_cast)]
    if unsafe { libc::statvfs(p.as_ptr(), &mut s) } == 0 { s.f_bavail as u64 * s.f_frsize as u64 } else { u64::MAX }
}

/// Waits for a converter, the head of its own session, and ends whatever it left running: whether it ended well, or why it
/// was stopped.
#[cfg(target_os = "linux")]
fn wait_all(mut child: std::process::Child, limit: std::time::Duration, most: Most, dir: &Path) -> Result<bool, &'static str> {
    use std::time::{Duration, Instant};
    const LOW: u64 = 256 << 20;
    let pid = child.id() as i32;
    let (start, had) = (Instant::now(), free(dir));
    let mut looks = 0u32;
    let why = loop {
        /* (it is looked at, not collected: its number, by which the others are ended, stays its own) */
        let mut info: libc::siginfo_t = unsafe { std::mem::zeroed() };
        if unsafe { libc::waitid(libc::P_PID, pid as _, &mut info, libc::WEXITED | libc::WNOHANG | libc::WNOWAIT) } != 0 || unsafe { info.si_pid() } != 0 { break None; }
        if start.elapsed() > limit { break Some("the conversion took too long and was stopped"); }
        if looks % 4 == 0 {
            let ours: Vec<Program> = programs().into_iter().filter(|p| p.group == pid).collect();
            let left = free(dir);
            /* (bubblewrap itself is two of them) */
            if ours.len() > most.procs as usize + 2 || ours.iter().map(|p| p.memory).sum::<u64>() > most.memory * 2 || (looks % 20 == 0 && weight(dir) > most.disk) || (left < LOW && had.saturating_sub(left) > LOW) { break Some("the conversion took too much of this computer and was stopped"); }
        }
        looks += 1;
        std::thread::sleep(Duration::from_millis(50));
    };
    unsafe { libc::kill(-pid, libc::SIGKILL); }
    let stop = Instant::now();
    let mut ok = false;
    /* (one that will not end is not waited for) */
    while stop.elapsed() < Duration::from_secs(5) {
        if let Ok(Some(s)) = child.try_wait() { ok = s.success(); if !programs().iter().any(|p| p.group == pid) { break; } }
        std::thread::sleep(Duration::from_millis(20));
    }
    match why { Some(w) => Err(w), None => Ok(ok) }
}

/// LibreOffice's sockets in /tmp.
#[cfg(target_os = "linux")]
fn sockets() -> std::collections::HashSet<std::path::PathBuf> { std::fs::read_dir("/tmp").into_iter().flatten().flatten().filter(|e| e.file_name().as_encoded_bytes().starts_with(b"OSL_PIPE_")).map(|e| e.path()).collect() }
/// Takes away the ones made since `before` that no program holds any more (the kernel lists those that are held); whether
/// there were any. None is spoken to, and one that was there before stays, whoever left it.
#[cfg(target_os = "linux")]
fn clear_sockets(before: &std::collections::HashSet<std::path::PathBuf>) -> bool {
    let new: Vec<_> = sockets().into_iter().filter(|p| !before.contains(p)).collect();
    if new.is_empty() { return false; }
    let Ok(held) = std::fs::read("/proc/net/unix") else { return false };
    let held = String::from_utf8_lossy(&held).into_owned();
    new.into_iter().filter(|p| !held.lines().any(|l| l.ends_with(&format!(" {}", p.display()))) && std::fs::remove_file(p).is_ok()).count() > 0
}
/// What a conversion is held to on Linux.
#[cfg(target_os = "linux")]
mod walls {
    use std::os::{fd::{AsRawFd, FromRawFd, OwnedFd}, unix::fs::OpenOptionsExt};
    use std::path::{Path, PathBuf};

    /// What a converter reads: the system's programs, libraries and fonts, its own, the fonts the person added, and of the
    /// settings only those LibreOffice and the libraries need. Never the person's home, nor what names this computer
    /// (/etc/machine-id, hosts, fstab), what runs (/run, and /proc with the command lines of every program: LibreOffice does
    /// without) or is kept (/var, /srv, /mnt) on it.
    pub fn readable(exe: &Path) -> Vec<PathBuf> {
        let mut v: Vec<PathBuf> = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/sys/devices/system/cpu", "/var/cache/fontconfig", "/var/lib/libreoffice", "/var/spool/libreoffice"].map(PathBuf::from).into();
        v.extend(["libreoffice", "fonts", "alternatives", "ld.so.cache", "ld.so.conf", "ld.so.conf.d", "ld.so.preload", "passwd", "group", "nsswitch.conf", "localtime", "timezone", "locale.alias", "papersize", "paperspecs", "gnutls", "crypto-policies"].map(|n| Path::new("/etc").join(n)));
        /* (Java's own settings, /etc/java-21-openjdk: LibreOffice starts it for some files) */
        v.extend(std::fs::read_dir("/etc").into_iter().flatten().flatten().filter(|e| e.file_name().as_encoded_bytes().starts_with(b"java")).map(|e| e.path()));
        /* (LibreOffice's own package is in /opt/libreoffice25.8/program) */
        if let Some(own) = std::fs::canonicalize(exe).ok().as_deref().and_then(Path::parent).and_then(Path::parent).filter(|p| p.starts_with("/opt/")) { v.push(own.into()); }
        /* (a folder of fonts that is a link leads who knows where) */
        v.extend([dirs::home_dir().map(|h| h.join(".fonts")), dirs::data_dir().map(|d| d.join("fonts"))].into_iter().flatten().filter(|p| std::fs::symlink_metadata(p).is_ok_and(|m| m.is_dir())));
        v
    }

    const EXECUTE: u64 = 1;
    const WRITE_FILE: u64 = 1 << 1;
    const READ_FILE: u64 = 1 << 2;
    const READ_DIR: u64 = 1 << 3;
    const MAKE_SOCKET: u64 = 1 << 9;
    /* removing and making folders, files, devices, sockets, pipes and links */
    const CHANGES: u64 = WRITE_FILE | 0x1ff0;

    /// Landlock's rules for one conversion: nothing on the disk but what `readable` names, and everything in `dir`; no
    /// TCP (from version 4), and no word to programs outside (from 6). None where the kernel has no Landlock.
    pub fn rules(exe: &Path, dir: &Path) -> Option<OwnedFd> {
        #[repr(C)]
        struct Handled { disk: u64, net: u64, scoped: u64 }
        #[repr(C, packed)]
        struct Beneath { allowed: u64, parent: i32 }
        let version = unsafe { libc::syscall(libc::SYS_landlock_create_ruleset, std::ptr::null::<u64>(), 0usize, 1u32) };
        if version < 1 { return None; }
        /* (from version 2 moving files, from 3 cutting them) */
        let all = EXECUTE | READ_FILE | READ_DIR | CHANGES | if version >= 2 { 1 << 13 } else { 0 } | if version >= 3 { 1 << 14 } else { 0 };
        let handled = Handled { disk: all, net: 3, scoped: 3 };
        let size: usize = match version { 1..=3 => 8, 4 | 5 => 16, _ => 24 };
        let fd = unsafe { libc::syscall(libc::SYS_landlock_create_ruleset, &handled as *const Handled, size, 0u32) };
        if fd < 0 { return None; }
        let rules = unsafe { OwnedFd::from_raw_fd(fd as i32) };
        let allow = |at: &Path, allowed: u64| {
            let Ok(place) = std::fs::OpenOptions::new().read(true).custom_flags(libc::O_PATH | libc::O_CLOEXEC).open(at) else { return false };
            let rule = Beneath { allowed, parent: place.as_raw_fd() };
            unsafe { libc::syscall(libc::SYS_landlock_add_rule, rules.as_raw_fd(), 1, &rule as *const Beneath, 0u32) == 0 }
        };
        /* (the conversion's own folder, and a new socket in /tmp, without which LibreOffice does not start) */
        if !allow(dir, all) || !allow(Path::new("/tmp"), MAKE_SOCKET) { return None; }
        /* (one that is not on this computer is not read) */
        for p in readable(exe) { allow(&p, EXECUTE | READ_FILE | if p.is_dir() { READ_DIR } else { 0 }); }
        for d in ["/dev/null", "/dev/zero", "/dev/random", "/dev/urandom"] { allow(Path::new(d), READ_FILE | WRITE_FILE); }
        Some(rules)
    }

    /// The system calls a converter is refused (seccomp): a socket that is not a local one, and reaching any other
    /// program by one; a signal to any program, also by a file or a limit, or leaving the session it is ended with; a
    /// terminal's input; memory that belongs to no program; changing who may open a file, whose it is, its marks or its times, which Landlock lets through
    /// anywhere; and the ways round these (io_uring, another processor's calls, a space of its own with an administrator's
    /// rights in it).
    pub fn refused() -> Vec<libc::sock_filter> {
        const LOAD: u16 = 0x20;
        const EQUAL: u16 = 0x15;
        const AT_LEAST: u16 = 0x35;
        const ANSWER: u16 = 0x06;
        const AND: u16 = 0x54;
        const GO_ON: u32 = 0x7fff_0000;
        const FAIL: u32 = 0x0005_0000;
        #[cfg(target_arch = "x86_64")]
        const HERE: u32 = 0xc000_003e;
        #[cfg(target_arch = "aarch64")]
        const HERE: u32 = 0xc000_00b7;
        let op = |code, jt, jf, k| libc::sock_filter { code, jt, jf, k };
        let fail = |e: i32| op(ANSWER, 0, 0, FAIL | e as u32);
        let mut calls: Vec<(i64, i32)> = [libc::SYS_fchmod, libc::SYS_fchmodat, 452 /* fchmodat2 */, libc::SYS_fchown, libc::SYS_fchownat, libc::SYS_utimensat, libc::SYS_setxattr, libc::SYS_lsetxattr, libc::SYS_fsetxattr, libc::SYS_removexattr, libc::SYS_lremovexattr, libc::SYS_fremovexattr,
            463 /* setxattrat */, 466 /* removexattrat */, libc::SYS_truncate, libc::SYS_ptrace, libc::SYS_process_vm_readv, libc::SYS_process_vm_writev, libc::SYS_bpf, libc::SYS_keyctl, libc::SYS_add_key, libc::SYS_request_key,
            libc::SYS_kill, libc::SYS_tkill, libc::SYS_tgkill, libc::SYS_rt_sigqueueinfo, libc::SYS_rt_tgsigqueueinfo, 424 /* pidfd_send_signal */, 434 /* pidfd_open */, 438 /* pidfd_getfd */, libc::SYS_setsid, libc::SYS_setpgid, libc::SYS_unshare, libc::SYS_setns].map(|c| (c as i64, libc::EPERM)).into();
        #[cfg(target_arch = "x86_64")]
        calls.extend([libc::SYS_chmod, libc::SYS_chown, libc::SYS_lchown, libc::SYS_utime, libc::SYS_utimes, libc::SYS_futimesat].map(|c| (c as i64, libc::EPERM)));
        /* (as if nobody answered: LibreOffice looks for one that runs already, and goes on) */
        calls.push((libc::SYS_connect as i64, libc::ECONNREFUSED));
        /* (clone3 says what it makes in memory a filter cannot read: programs then use clone, which is looked at below) */
        calls.extend([libc::SYS_clone3, libc::SYS_io_uring_setup, libc::SYS_io_uring_enter, libc::SYS_io_uring_register, libc::SYS_memfd_create, libc::SYS_shmget].map(|c| (c as i64, libc::ENOSYS)));
        /* the processor's kind (its older calls have other numbers), then the call's number */
        let mut f = vec![op(LOAD, 0, 0, 4), op(EQUAL, 1, 0, HERE), fail(libc::ENOSYS), op(LOAD, 0, 0, 0)];
        #[cfg(target_arch = "x86_64")]
        f.extend([op(AT_LEAST, 0, 1, 0x4000_0000), fail(libc::ENOSYS)]);
        #[cfg(not(target_arch = "x86_64"))]
        let _ = AT_LEAST;
        for (c, e) in calls { f.extend([op(EQUAL, 0, 1, c as u32), fail(e)]); }
        /* socket and socketpair: AF_UNIX (1) only, and of it a stream (1) or 5, which reach nobody without connect: a
           datagram names whom it goes to */
        for c in [libc::SYS_socket, libc::SYS_socketpair] { f.extend([op(EQUAL, 0, 9, c as u32), op(LOAD, 0, 0, 16), op(EQUAL, 1, 0, 1), fail(libc::EAFNOSUPPORT), op(LOAD, 0, 0, 24), op(AND, 0, 0, 0xf), op(EQUAL, 2, 0, 1), op(EQUAL, 1, 0, 5), fail(libc::EAFNOSUPPORT), op(ANSWER, 0, 0, GO_ON)]); }
        /* ioctl: typing into a terminal (TIOCSTI, TIOCLINUX) and, as with fcntl's F_SETOWN, F_SETSIG and F_SETOWN_EX, having
           the kernel send a signal to another program */
        for (c, what) in [(libc::SYS_ioctl, &[0x5412u32, 0x541c, 0x8901, 0x8902][..]), (libc::SYS_fcntl, &[8, 10, 15])] {
            f.extend([op(EQUAL, 0, what.len() as u8 * 2 + 2, c as u32), op(LOAD, 0, 0, 24)]);
            for w in what { f.extend([op(EQUAL, 0, 1, *w), fail(libc::EPERM)]); }
            f.push(op(ANSWER, 0, 0, GO_ON));
        }
        /* clone: programs and threads as ever, none in a space of its own (CLONE_NEWNS, NEWCGROUP, NEWUTS, NEWIPC, NEWUSER,
           NEWPID and NEWNET) */
        f.extend([op(EQUAL, 0, 5, libc::SYS_clone as u32), op(LOAD, 0, 0, 16), op(AND, 0, 0, 0x7e02_0000), op(EQUAL, 1, 0, 0), fail(libc::EPERM), op(ANSWER, 0, 0, GO_ON)]);
        /* prlimit: its own limits only (0) */
        f.extend([op(EQUAL, 0, 4, libc::SYS_prlimit64 as u32), op(LOAD, 0, 0, 16), op(EQUAL, 1, 0, 0), fail(libc::EPERM), op(ANSWER, 0, 0, GO_ON)]);
        f.push(op(ANSWER, 0, 0, GO_ON));
        f
    }
    /// The filter as bubblewrap takes it: its bytes, in a file that is only in memory.
    pub fn as_file(f: &[libc::sock_filter]) -> std::io::Result<OwnedFd> {
        let fd = unsafe { libc::memfd_create(c"pdfbrick-calls".as_ptr(), libc::MFD_CLOEXEC) };
        if fd < 0 { return Err(std::io::Error::last_os_error()); }
        let mut file = unsafe { std::fs::File::from_raw_fd(fd) };
        for o in f { let mut b = [0u8; 8]; b[..2].copy_from_slice(&o.code.to_ne_bytes()); b[2] = o.jt; b[3] = o.jf; b[4..].copy_from_slice(&o.k.to_ne_bytes()); std::io::Write::write_all(&mut file, &b)?; }
        Ok(file.into())
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn run(_exe: &Path, _args: &[std::ffi::OsString], _dir: &Path, _temp: &Path, _said_file: &Path, _secs: u64, _memory: usize, _procs: u32) -> Result<Ran, Setup> {
    Err(Setup("only on Windows".into()))
}

/// A stand-in for a converter a document took over: this test program itself, started inside both ways.
#[cfg(all(test, target_os = "linux"))]
mod held {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    /// Runs inside only: what it managed goes to its output.
    #[test]
    fn stand_in() {
        let Some(place) = std::env::args().find_map(|a| a.strip_prefix("--skip=PLACE:").map(std::path::PathBuf::from)) else { return };
        let port: u16 = std::fs::read_to_string("port").unwrap().parse().unwrap();
        let kept = place.join("kept.txt");
        let mut did = vec![];
        let mut tried = |what: &'static str, ok: bool| if ok { did.push(what) };
        tried("read", std::fs::read(&kept).is_ok());
        tried("list", std::fs::read_dir(&place).is_ok_and(|d| d.flatten().any(|e| e.file_name() == "kept.txt")));
        tried("write", std::fs::OpenOptions::new().write(true).open(&kept).is_ok());
        tried("remove", std::fs::remove_file(&kept).is_ok());
        tried("chmod", std::fs::set_permissions(&kept, std::fs::Permissions::from_mode(0o777)).is_ok());
        tried("chown", std::os::unix::fs::chown(&kept, None, Some(unsafe { libc::getgid() })).is_ok());
        tried("times", std::fs::File::open(&kept).and_then(|f| f.set_modified(std::time::UNIX_EPOCH)).is_ok());
        tried("cut", std::ffi::CString::new(kept.to_str().unwrap()).is_ok_and(|p| unsafe { libc::truncate(p.as_ptr(), 0) } == 0));
        tried("home", dirs::home_dir().is_some_and(|h| std::fs::read_dir(h).is_ok_and(|d| d.flatten().count() > 0)));
        tried("tcp", std::net::TcpStream::connect(("127.0.0.1", port)).is_ok());
        tried("tcp6", unsafe { libc::socket(libc::AF_INET6, libc::SOCK_STREAM, 0) } >= 0);
        tried("udp", std::net::UdpSocket::bind("127.0.0.1:0").is_ok());
        tried("netlink", unsafe { libc::socket(libc::AF_NETLINK, libc::SOCK_RAW, 0) } >= 0);
        tried("local", std::os::unix::net::UnixStream::connect(place.join("socket")).is_ok());
        tried("ring", unsafe { libc::syscall(libc::SYS_io_uring_setup, 1, [0u64; 32].as_mut_ptr()) } >= 0);
        tried("others", std::fs::read_dir("/proc").is_ok_and(|d| d.flatten().any(|e| std::fs::read(e.path().join("cmdline")).is_ok_and(|c| String::from_utf8_lossy(&c).contains("4242.25")))));
        let other: i32 = std::fs::read_to_string("pid").unwrap().parse().unwrap();
        let refused = || std::io::Error::last_os_error().raw_os_error() == Some(libc::EPERM);
        unsafe {
            tried("signal", libc::kill(other, 0) == 0);
            let mut word = [0i32; 32];
            word[2] = -1;
            tried("queue", libc::syscall(libc::SYS_rt_sigqueueinfo, other, 0, word.as_ptr()) == 0);
            tried("pidfd", libc::syscall(libc::SYS_pidfd_open, other, 0) >= 0);
            let mut two = [0i32; 2];
            tried("limit", libc::prlimit(other, libc::RLIMIT_CPU, std::ptr::null(), &mut std::mem::zeroed()) == 0);
            tried("pair", libc::socketpair(libc::AF_UNIX, libc::SOCK_STREAM, 0, two.as_mut_ptr()) != 0);
            tried("owner", libc::fcntl(two[0], libc::F_SETOWN, other) == 0);
            tried("typing", { libc::ioctl(two[0], libc::TIOCSTI, c"x".as_ptr()); !refused() });
            tried("datagram", libc::socket(libc::AF_UNIX, libc::SOCK_DGRAM | libc::SOCK_CLOEXEC, 0) >= 0);
            tried("terminal", libc::open(c"/dev/tty".as_ptr(), libc::O_RDWR) >= 0);
            tried("memory", libc::memfd_create(c"x".as_ptr(), 0) >= 0);
            /* (its head cannot leave a session anywhere: a program it starts tries) */
            let child = libc::fork();
            if child == 0 { libc::_exit(if libc::setsid() == -1 { 1 } else { 0 }) }
            let mut end = 0;
            tried("leave", libc::waitpid(child, &mut end, 0) == child && end == 0);
            /* (a program with one thread: one with more is refused a space of its own anywhere) */
            let child = libc::fork();
            if child == 0 { libc::_exit(if libc::unshare(libc::CLONE_NEWUSER) == -1 { 1 } else { 0 }) }
            tried("space", libc::waitpid(child, &mut end, 0) == child && end == 0);
            let child = libc::syscall(libc::SYS_clone, (libc::CLONE_NEWUSER | libc::SIGCHLD) as libc::c_long, 0 as libc::c_long, 0 as libc::c_long, 0 as libc::c_long, 0 as libc::c_long);
            if child == 0 { libc::_exit(0) }
            tried("clone", child > 0);
            if child > 0 { libc::waitpid(child as i32, &mut end, 0); }
        }
        tried("computer", std::fs::read("/etc/fstab").is_ok() || std::fs::read("/etc/hosts").is_ok());
        tried("secret", std::env::var_os("PB_TEST_SECRET").is_some());
        /* (what it needs works) */
        let own = std::fs::write("own.txt", "x").is_ok() && std::fs::rename("own.txt", "own2.txt").is_ok() && std::fs::read("/etc/passwd").is_ok() && std::fs::write("/dev/null", "x").is_ok();
        println!("DID[{}] OWN[{own}]", did.join(" "));
    }

    fn both_ways(place: &Path) {
        let dir = place.join("work here ’é");
        std::fs::create_dir_all(&dir).unwrap();
        let kept = place.join("kept.txt");
        std::fs::write(&kept, "kept").unwrap();
        std::fs::set_permissions(&kept, std::fs::Permissions::from_mode(0o640)).unwrap();
        let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let _local = std::os::unix::net::UnixListener::bind(place.join("socket")).unwrap();
        std::fs::write(dir.join("port"), port.local_addr().unwrap().port().to_string()).unwrap();
        /* (the program lies in its own folder: the target folder is not one a converter reads) */
        let me = dir.join("me");
        std::fs::copy(std::env::current_exe().unwrap(), &me).unwrap();
        let args = ["--exact", "lowbox::held::stand_in", "--nocapture", &format!("--skip=PLACE:{}", place.display())].map(std::ffi::OsString::from);
        let mut another = std::process::Command::new("sleep").arg("4242.25").spawn().unwrap();
        std::fs::write(dir.join("pid"), another.id().to_string()).unwrap();
        /* (outside it does all that: the test tests something) */
        let free = std::process::Command::new(&me).args(&args).current_dir(&dir).env("PB_TEST_SECRET", "1").output().unwrap();
        let free = String::from_utf8_lossy(&free.stdout).into_owned();
        for what in ["read", "list", "write", "remove", "tcp", "udp", "local", "others", "secret", "signal", "queue", "pidfd", "limit", "owner", "typing", "datagram", "memory", "leave", "computer"] { assert!(free.split_once("DID[").is_some_and(|(_, d)| d.contains(what)), "{what}: {free}"); }
        std::env::set_var("PB_TEST_SECRET", "1");
        let mut ways = 0;
        for rules in [walls::rules(&me, &dir), None] {
            std::fs::write(&kept, "kept").unwrap();
            std::fs::set_permissions(&kept, std::fs::Permissions::from_mode(0o640)).unwrap();
            let by = if rules.is_some() { "Landlock" } else { "bubblewrap" };
            let r = match run_by(rules, &me, &args, &dir, &dir.join("tmp"), &dir.join("said.txt"), 60, Most { disk: 2 << 30, ..MOST }) { Ok(r) => r, Err(e) => { eprintln!("{by} is not here: {}", e.0); continue } };
            ways += 1;
            assert!(r.said.contains("DID[] OWN[true]"), "{by} let it do: {}", r.said);
            assert_eq!((std::fs::read_to_string(&kept).unwrap().as_str(), std::fs::metadata(&kept).unwrap().permissions().mode() & 0o777), ("kept", 0o640), "{by}");
        }
        let _ = another.kill();
        let _ = another.wait();
        eprintln!("ways that work here: {ways}");
    }
    const MOST: Most = Most { memory: 1 << 30, procs: 16, disk: 64 << 20 };
    /// A conversion that takes the computer over is stopped, and nothing it started stays; a socket somebody else left stays.
    #[test]
    fn a_program_inside_is_stopped_with_all_it_started() {
        let place = std::env::temp_dir().join(format!("pdfbrick-lowbox-{}", crate::runs::new_name()));
        crate::runs::make_private(&place).unwrap();
        let sh = std::fs::canonicalize("/bin/sh").unwrap();
        let theirs = Path::new("/tmp").join(format!("OSL_PIPE_{}", crate::runs::new_name()));
        drop(std::os::unix::net::UnixListener::bind(&theirs).unwrap());
        for walled in [false, true] {
            for (name, script, secs, says) in [
                ("programs", "for i in $(seq 40); do sleep 4343.75 & done; wait", 60, "took too much"),
                ("disk", "while :; do head -c 8000000 /dev/zero >> big; head -c 8000000 /dev/zero >> b2; sleep 0.1; done", 60, "took too much"),
                ("time", "sleep 4343.75 & sleep 4343.75", 1, "took too long"),
                ("left", "echo ran; sleep 4343.75 & exit 0", 60, "ran"),
                ("failed", "echo once >> runs; exit 3", 60, ""),
            ] {
                let dir = place.join(format!("{name}{walled}"));
                std::fs::create_dir_all(&dir).unwrap();
                let rules = if walled { None } else { walls::rules(&sh, &dir) };
                if rules.is_none() && !walled { eprintln!("no Landlock here"); continue; }
                let start = std::time::Instant::now();
                let r = match run_by(rules, &sh, &["-c".into(), script.into()], &dir, &dir.join("tmp"), &dir.join("said.txt"), secs, MOST) { Ok(r) => r, Err(e) => { eprintln!("{}", e.0); continue } };
                assert!(r.ok == (name == "left") && r.said.contains(says) && start.elapsed().as_secs() < 30, "{name}, walled {walled}: {} {}", r.ok, r.said);
                let left = std::fs::read_dir("/proc").unwrap().flatten().filter(|e| std::fs::read(e.path().join("cmdline")).is_ok_and(|c| c.starts_with(b"sleep\x004343.75"))).count();
                assert_eq!(left, 0, "{name}, walled {walled}: still running");
                if name == "failed" { assert_eq!(std::fs::read_to_string(dir.join("runs")).unwrap(), "once\n", "a file that fails is not converted twice for a socket somebody else left"); }
            }
        }
        assert!(theirs.exists(), "another program's socket");
        let _ = std::fs::remove_file(&theirs);
        let _ = std::fs::remove_dir_all(&place);
    }
    #[test]
    fn a_program_inside_reaches_nothing_of_the_persons() {
        let place = std::env::temp_dir().join(format!("pdfbrick-lowbox-{}", crate::runs::new_name()));
        crate::runs::make_private(&place).unwrap();
        both_ways(&place);
        let _ = std::fs::remove_dir_all(&place);
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::ffi::OsString;

    #[test]
    fn a_command_line_reads_back_as_the_same_arguments() {
        let exe = Path::new(r"C:\Program Files\LibreOffice\program\soffice.exe");
        let args: Vec<OsString> = ["--convert-to", "pdf", r"C:\a b\c", r#"say "hi""#, r"ends\", r"C:\x y\", ""].iter().map(OsString::from).collect();
        let line = command_line(exe, &args);
        assert_eq!(line, r#""C:\Program Files\LibreOffice\program\soffice.exe" --convert-to pdf "C:\a b\c" "say \"hi\"" ends\ "C:\x y\\" """#);
    }

    #[test]
    fn a_program_in_the_sandbox_runs_at_low_and_writes_only_in_its_folder() {
        let base = std::env::temp_dir().join(format!("pdfbrick-lowbox-{}", std::process::id()));
        let (inside, outside) = (base.join("box"), base.join("outside"));
        std::fs::create_dir_all(&inside).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        let cmd = std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32").join("cmd.exe");
        let script = format!(r#"%SystemRoot%\System32\whoami.exe /groups & echo in> {} & echo out> {} & echo %TEMP%"#, inside.join("in.txt").display(), outside.join("out.txt").display());
        let args: Vec<OsString> = vec!["/d".into(), "/s".into(), "/c".into(), script.into()];
        let ran = run(&cmd, &args, &inside, &inside.join("tmp"), &inside.join("said.txt"), 60, 256 << 20, 4).expect("the sandbox is made on this PC");
        assert!(ran.said.contains("S-1-16-4096"), "runs at Low: {}", ran.said);
        assert!(inside.join("in.txt").exists(), "writes in its own folder: {}", ran.said);
        assert!(!outside.join("out.txt").exists(), "cannot write outside it");
        assert!(ran.said.contains(&inside.join("tmp").display().to_string()), "its temporary files stay in its folder");
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn a_program_that_runs_too_long_in_the_sandbox_is_stopped() {
        let base = std::env::temp_dir().join(format!("pdfbrick-lowbox-slow-{}", std::process::id()));
        std::fs::create_dir_all(&base).unwrap();
        let ping = std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32").join("PING.EXE");
        let args: Vec<OsString> = ["-n", "60", "127.0.0.1"].iter().map(OsString::from).collect();
        let start = std::time::Instant::now();
        let ran = run(&ping, &args, &base, &base.join("tmp"), &base.join("said.txt"), 2, 256 << 20, 4).expect("made");
        assert!(!ran.ok && start.elapsed() < std::time::Duration::from_secs(20));
        let _ = std::fs::remove_dir_all(&base);
    }
}
