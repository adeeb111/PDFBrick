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

/// Linux: the converter may read what the person can, and write only in its conversion folder: held to that by the kernel
/// itself (Landlock), or by bubblewrap where the kernel has no Landlock (Raspberry Pi OS; WebKitGTK's package brings it).
/// With neither, nothing is started.
#[cfg(target_os = "linux")]
pub fn run(exe: &Path, args: &[std::ffi::OsString], dir: &Path, temp: &Path, said_file: &Path, secs: u64, memory: usize, _procs: u32) -> Result<Ran, Setup> {
    run_by(kernel_rules(dir), exe, args, dir, temp, said_file, secs, memory)
}
#[cfg(target_os = "linux")]
#[allow(clippy::too_many_arguments)]
fn run_by(rules: Option<std::os::fd::OwnedFd>, exe: &Path, args: &[std::ffi::OsString], dir: &Path, temp: &Path, said_file: &Path, secs: u64, memory: usize) -> Result<Ran, Setup> {
    use std::os::{fd::AsRawFd, unix::process::CommandExt};
    let no = |e: std::io::Error| Setup(e.to_string());
    std::fs::create_dir_all(temp).map_err(no)?;
    let said = std::fs::File::create(said_file).map_err(no)?;
    let mut cmd = if rules.is_some() { crate::linux::tool(exe) } else {
        let walled = |inside: &Path| { let mut c = crate::linux::tool("bwrap"); c.args(["--ro-bind", "/", "/", "--dev", "/dev", "--tmpfs", "/tmp", "--bind"]).arg(dir).arg(dir).args(["--unshare-net", "--die-with-parent", "--"]).arg(inside); c };
        if !crate::limits::status_within(walled(Path::new("/bin/true")), 20) { return Err(Setup("this computer has no way to keep it apart (bubblewrap)".into())); }
        walled(exe)
    };
    cmd.args(args).current_dir(dir).env("TMPDIR", temp).env("XDG_CACHE_HOME", temp).process_group(0);
    cmd.stdin(std::process::Stdio::null()).stdout(said.try_clone().map_err(no)?).stderr(said);
    let held = libc::rlimit { rlim_cur: memory as _, rlim_max: memory as _ };
    /* (between the start and the program: system calls only) */
    unsafe { cmd.pre_exec(move || {
        let ok = libc::setrlimit(libc::RLIMIT_DATA, &held) == 0 && rules.as_ref().is_none_or(|r| libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) == 0 && libc::syscall(libc::SYS_landlock_restrict_self, r.as_raw_fd(), 0) == 0);
        if ok { Ok(()) } else { Err(std::io::Error::last_os_error()) }
    }); }
    let mut status = crate::limits::wait_or_stop(&mut cmd.spawn().map_err(no)?, secs);
    /* LibreOffice starts itself again once a new profile is set up, and finds the socket of its first start, which it may
       not remove here: one nobody answers at goes, and it is started once more */
    if clear_sockets() && status.is_some_and(|s| !s.success()) { status = crate::limits::wait_or_stop(&mut cmd.spawn().map_err(no)?, secs); clear_sockets(); }
    let mut text = Vec::new();
    if let Ok(f) = std::fs::File::open(said_file) { let _ = std::io::Read::read_to_end(&mut std::io::Read::take(f, 64 * 1024), &mut text); }
    let said = String::from_utf8_lossy(&text).into_owned();
    match status { Some(s) => Ok(Ran { ok: s.success(), said }), None => Ok(Ran { ok: false, said: "the conversion took too long and was stopped".into() }) }
}
/// Takes away the sockets in /tmp of LibreOffices that have ended; whether there were any.
#[cfg(target_os = "linux")]
fn clear_sockets() -> bool {
    let mut any = false;
    for e in std::fs::read_dir("/tmp").into_iter().flatten().flatten().filter(|e| e.file_name().to_string_lossy().starts_with("OSL_PIPE_")) {
        if std::os::unix::net::UnixStream::connect(e.path()).is_err_and(|x| x.kind() == std::io::ErrorKind::ConnectionRefused) { any |= std::fs::remove_file(e.path()).is_ok(); }
    }
    any
}
/// Landlock's rules for one conversion: every way to change the disk is refused, but in `dir` (and writing to devices as
/// /dev/null, and a new socket in /tmp, without which LibreOffice does not start). None where the kernel has no Landlock.
#[cfg(target_os = "linux")]
fn kernel_rules(dir: &Path) -> Option<std::os::fd::OwnedFd> {
    use std::os::{fd::{AsRawFd, FromRawFd, OwnedFd}, unix::fs::OpenOptionsExt};
    #[repr(C, packed)]
    struct Beneath { allowed: u64, parent: i32 }
    const WRITE_FILE: u64 = 1 << 1;
    const MAKE_SOCKET: u64 = 1 << 9;
    /* removing and making folders, files, devices, sockets, pipes and links; from version 2 moving files, from 3 cutting them */
    const CHANGES: u64 = WRITE_FILE | 0x1ff0;
    let version = unsafe { libc::syscall(libc::SYS_landlock_create_ruleset, std::ptr::null::<u64>(), 0usize, 1u32) };
    if version < 1 { return None; }
    let all = CHANGES | if version >= 2 { 1 << 13 } else { 0 } | if version >= 3 { 1 << 14 } else { 0 };
    let fd = unsafe { libc::syscall(libc::SYS_landlock_create_ruleset, &all as *const u64, 8usize, 0u32) };
    if fd < 0 { return None; }
    let rules = unsafe { OwnedFd::from_raw_fd(fd as i32) };
    for (at, allowed) in [(dir, all), (Path::new("/dev"), WRITE_FILE), (Path::new("/tmp"), MAKE_SOCKET)] {
        let place = std::fs::OpenOptions::new().read(true).custom_flags(libc::O_PATH | libc::O_CLOEXEC).open(at).ok()?;
        let rule = Beneath { allowed, parent: place.as_raw_fd() };
        if unsafe { libc::syscall(libc::SYS_landlock_add_rule, rules.as_raw_fd(), 1, &rule as *const Beneath, 0u32) } != 0 { return None; }
    }
    Some(rules)
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn run(_exe: &Path, _args: &[std::ffi::OsString], _dir: &Path, _temp: &Path, _said_file: &Path, _secs: u64, _memory: usize, _procs: u32) -> Result<Ran, Setup> {
    Err(Setup("only on Windows".into()))
}

#[cfg(all(test, target_os = "linux"))]
#[test]
fn writes_only_in_its_folder() {
    let base = std::env::temp_dir().join(format!("pdfbrick-lowbox-{}", std::process::id()));
    let dir = base.join("in");
    std::fs::create_dir_all(&dir).unwrap();
    let script: Vec<std::ffi::OsString> = vec!["-c".into(), "echo x > ok.txt; echo x > ../out.txt; echo said >&2; rm ../kept.txt; cp ok.txt b.txt; mv b.txt ../moved.txt; cat ../kept.txt > read.txt; exit 0".into()];
    let mut ran = 0;
    /* (bubblewrap's /tmp is an empty one of its own: what goes there is gone with it) */
    for rules in [kernel_rules(&dir), None] {
        std::fs::write(base.join("kept.txt"), "kept").unwrap();
        let by = if rules.is_some() { "Landlock" } else { "bubblewrap" };
        let r = match run_by(rules, Path::new("/bin/sh"), &script, &dir, &dir.join("tmp"), &dir.join("said.txt"), 20, 1 << 30) { Ok(r) => r, Err(e) => { eprintln!("{by} is not here: {}", e.0); continue } };
        ran += 1;
        assert!(r.ok && r.said.contains("said") && dir.join("ok.txt").is_file(), "{by}: {}", r.said);
        assert!(!base.join("out.txt").exists() && !base.join("moved.txt").exists(), "{by} let it write outside");
        assert_eq!(std::fs::read_to_string(base.join("kept.txt")).unwrap(), "kept", "{by}");
        std::fs::remove_file(dir.join("ok.txt")).unwrap();
    }
    eprintln!("ways that work here: {ran}");
    let _ = std::fs::remove_dir_all(&base);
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
