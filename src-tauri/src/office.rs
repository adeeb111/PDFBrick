// Word, Excel, PowerPoint and HTML to PDF, using what is already on the PC: Microsoft Office
// (through its own automation, no admin) or LibreOffice. PDFBrick ships neither.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU8, Ordering};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const LIMIT: u64 = 180;

/// Stops a converter that took too long, with every program it started (LibreOffice starts soffice.bin). Office's own
/// program is started by Windows, not by PowerShell, so it is stopped by `stop_office`.
fn kill_tree(child: &mut std::process::Child) { crate::limits::kill_tree(child) }

/// What went wrong, from what a converter said: its first line that says something. PowerShell puts the message first and
/// where in the script after it ("At line:1", "+ ..."); LibreOffice may warn about Java before it.
fn reason(said: &str) -> String {
    let line = said.lines().map(str::trim).find(|l| !l.is_empty() && !l.starts_with('+') && !l.starts_with("At line:") && !l.starts_with("javaldx") && !l.to_ascii_lowercase().starts_with("warn"));
    line.map_or_else(|| "the converter stopped with an error".to_string(), |l| l.chars().take(300).collect())
}

fn run_with_timeout(mut cmd: Command, secs: u64) -> Result<(), String> {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); /* CREATE_NO_WINDOW */
    let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    /* the converter works on a file from anywhere: Windows holds it to 2 GB a process and 16 processes, and ends it with
       all it started when the conversion is over (the job is dropped at the end of this function) */
    let job = crate::limits::Confined::new(2 << 30, 16);
    job.hold(&child);
    // what it says is read while it runs: a converter that says more than the pipe holds would wait for ever
    let (tx, rx) = std::sync::mpsc::channel();
    if let Some(mut s) = child.stderr.take() {
        std::thread::spawn(move || {
            use std::io::Read;
            let (mut kept, mut buf) = (Vec::new(), [0u8; 8192]);
            while let Ok(n) = s.read(&mut buf) {
                if n == 0 { break; }
                if kept.len() < 65_536 { kept.extend_from_slice(&buf[..n]); }
            }
            let _ = tx.send(String::from_utf8_lossy(&kept).into_owned());
        });
    }
    let start = Instant::now();
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            if status.success() { return Ok(()); }
            // (a program it started can keep the pipe open: not waited for)
            return Err(reason(&rx.recv_timeout(Duration::from_secs(2)).unwrap_or_default()));
        }
        if start.elapsed() > Duration::from_secs(secs) { kill_tree(&mut child); return Err("the conversion took too long and was stopped".into()); }
        std::thread::sleep(Duration::from_millis(200));
    }
}

/// A path as a PowerShell single-quoted string. PowerShell also takes the curly quotes ‘ ’ ‚ ‛ as single
/// quotes, so each is doubled too: a folder like C:\Users\O’Brien would otherwise end the string early.
fn ps_quote(p: &Path) -> String {
    let mut out = String::from("'");
    for c in p.to_string_lossy().chars() {
        if matches!(c, '\'' | '\u{2018}' | '\u{2019}' | '\u{201a}' | '\u{201b}') { out.push(c); }
        out.push(c);
    }
    out.push('\'');
    out
}

/// The Office program that converts a kind of file, as Windows names its process (without ".exe").
fn office_program(ext: &str) -> &'static str {
    match ext {
        "ppt" | "pptx" | "pps" | "ppsx" | "odp" => "POWERPNT",
        "xls" | "xlsx" | "xlsm" | "ods" | "csv" => "EXCEL",
        _ => "WINWORD",
    }
}

/// Stops the Office program a conversion that took too long started, so it does not keep running with the copy in
/// the temporary folder open. The conversion writes the process it started to `pids` (input.pid in its folder), so
/// only that one is stopped, never another conversion's (round 3, T33-3). Without that note (Office did not even
/// start), only one started for automation (-Embedding) since the conversion began: an Office program the person
/// opened is never touched.
#[cfg(windows)]
fn stop_office(ext: &str, since_secs: u64, pids: &Path) {
    let ours: Vec<u32> = std::fs::read_to_string(pids).unwrap_or_default().split(|c: char| c == ',' || c.is_whitespace()).filter_map(|s| s.parse().ok()).collect();
    if !ours.is_empty() {
        for pid in ours {
            let mut k = Command::new("taskkill");
            k.args(["/T", "/F", "/PID", &pid.to_string()]);
            let _ = crate::limits::status_within(k, crate::limits::STOP);
        }
        return;
    }
    let exe = format!("{}.EXE", office_program(ext));
    let script = format!("$t=(Get-Date).AddSeconds(-{since_secs}); Get-CimInstance Win32_Process -Filter \"Name='{exe}'\" | Where-Object {{ $_.CommandLine -match 'Embedding' -and $_.CreationDate -ge $t }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}");
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &script]);
    let _ = crate::limits::status_within(cmd, crate::limits::STOP);
}

/// PowerShell run before and after Office is started: notes in `pids` the process it started (the ones of that
/// program that were not there before), so a conversion that takes too long stops only its own.
fn note_started(ext: &str, pids: &Path) -> (String, String) {
    let (prog, file) = (office_program(ext), ps_quote(pids));
    (
        format!("$pre=@(Get-Process -Name {prog} -ErrorAction SilentlyContinue | ForEach-Object {{ $_.Id }}); "),
        format!("(@(Get-Process -Name {prog} -ErrorAction SilentlyContinue | Where-Object {{ $pre -notcontains $_.Id }} | ForEach-Object {{ $_.Id }}) -join ',') | Set-Content -LiteralPath {file} -Encoding ascii -ErrorAction SilentlyContinue; "),
    )
}

/// PowerShell run on the open presentation `$p`: deletes every linked picture (type 11) and linked object (type 10),
/// also inside a placeholder (14) or a group (6), from the masters, layouts, slides and notes pages.
const PPT_UNLINK: &str = "$L={param($ss) for($k=$ss.Count;$k -ge 1;$k--){$h=$ss.Item($k); $t=$h.Type; if($t -eq 14){$t=$h.PlaceholderFormat.ContainedType}; if($t -eq 10 -or $t -eq 11 -or ($h.Type -eq 6 -and @($h.GroupItems | Where-Object {$_.Type -eq 10 -or $_.Type -eq 11}).Count)){$h.Delete()}}}; foreach($d in $p.Designs){& $L $d.SlideMaster.Shapes; foreach($c in $d.SlideMaster.CustomLayouts){& $L $c.Shapes}}; foreach($x in $p.Slides){& $L $x.Shapes; if($x.HasNotesPage){& $L $x.NotesPage.Shapes}};";

/// PowerShell run at the end of a PowerPoint conversion. PowerPoint runs only once: with a presentation of the person's
/// open, `$a` is their own PowerPoint, and Quit closed it with their unsaved work. So only the converted one is closed,
/// their macro setting is put back, and PowerPoint is ended only when it was started here and nothing else is open in it.
const PPT_LEAVE: &str = "if($p){try{$p.Close()}catch{}}; $a.AutomationSecurity=$sec; if($pre.Count -eq 0 -and $a.Presentations.Count -eq 0){$a.Quit()}";

fn ms_office(input: &Path, output: &Path, ext: &str) -> Result<(), String> {
    let (i, o) = (ps_quote(input), ps_quote(output));
    let pids = output.with_file_name("input.pid");
    let (before, after) = note_started(ext, &pids);
    // AutomationSecurity 3 = msoAutomationSecurityForceDisable: macros in the file never run while it is converted.
    // Links to other files are not updated (Word when opening and printing, Excel's UpdateLinks 0), so nothing is
    // fetched from another computer while converting. Excel calculates nothing (Calculation -4135, manual, set while a
    // blank workbook is open, which the converted one then takes): a formula that fetches is never run, whatever the
    // clean-up before missed (round 3, T34-1). PowerPoint has no such switch, and reads a linked picture again
    // when it draws the slide (a .ppt cannot be cleaned before, as the newer files are): linked pictures and objects,
    // on their own, in a group, in a placeholder, or on a master, layout or notes page, are taken out before saving
    let script = match ext {
        "ppt" | "pptx" | "pps" | "ppsx" | "odp" => format!("{before}$a=New-Object -ComObject PowerPoint.Application; {after}$sec=$a.AutomationSecurity; $p=$null; $a.AutomationSecurity=3; try {{ $p=$a.Presentations.Open({i}, -1, 0, 0); {PPT_UNLINK} $p.SaveAs({o}, 32) }} finally {{ {PPT_LEAVE} }}"),
        "xls" | "xlsx" | "xlsm" | "ods" | "csv" => format!("{before}$a=New-Object -ComObject Excel.Application; {after}$a.DisplayAlerts=$false; $a.AskToUpdateLinks=$false; $a.AutomationSecurity=3; $a.EnableEvents=$false; try {{ $b=$a.Workbooks.Add(); $a.Calculation=-4135; $a.CalculateBeforeSave=$false; $w=$a.Workbooks.Open({i}, 0, $true); $w.ExportAsFixedFormat(0, {o}); $w.Close($false); $b.Close($false) }} finally {{ $a.Quit() }}"),
        _ => format!("{before}$a=New-Object -ComObject Word.Application; {after}$a.Visible=$false; $a.DisplayAlerts=0; $a.AutomationSecurity=3; $a.Options.UpdateLinksAtOpen=$false; $a.Options.UpdateLinksAtPrint=$false; $a.Options.UpdateFieldsAtPrint=$false; try {{ $d=$a.Documents.Open({i}, $false, $true, $false); $d.ExportAsFixedFormat({o}, 17); $d.Close(0) }} finally {{ $a.Quit() }}"),
    };
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &script]);
    let start = Instant::now();
    let res = run_with_timeout(cmd, LIMIT);
    #[cfg(windows)]
    if res.is_err() && start.elapsed() >= Duration::from_secs(LIMIT) { stop_office(ext, start.elapsed().as_secs() + 5, &pids); }
    #[cfg(not(windows))]
    let _ = (start, &pids);
    res
}

fn soffice() -> Option<PathBuf> {
    let mut c: Vec<PathBuf> = Vec::new();
    for v in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
        if let Ok(b) = std::env::var(v) {
            c.push(Path::new(&b).join("LibreOffice").join("program").join("soffice.exe"));
            c.push(Path::new(&b).join("Programs").join("LibreOffice").join("program").join("soffice.exe"));
        }
    }
    #[cfg(target_os = "linux")]
    c.extend(on_linux(Path::new("/")));
    #[cfg(not(target_os = "linux"))]
    c.push("/usr/bin/soffice".into());
    c.push("/Applications/LibreOffice.app/Contents/MacOS/soffice".into());
    c.into_iter().find(|p| p.exists())
}

/// Where a LibreOffice can be on Linux: the system's own first, then LibreOffice's packages in /opt (the newest first), then
/// one installed by hand. Not the person's own folders: a program there is not the system's.
#[cfg(target_os = "linux")]
fn on_linux(root: &Path) -> Vec<PathBuf> {
    let mut opt: Vec<(Vec<u32>, PathBuf)> = std::fs::read_dir(root.join("opt")).into_iter().flatten().flatten().filter(|e| e.file_name().to_string_lossy().starts_with("libreoffice"))
        .map(|e| (e.file_name().to_string_lossy().split(|c: char| !c.is_ascii_digit()).filter_map(|n| n.parse().ok()).collect(), e.path().join("program/soffice"))).collect();
    opt.sort_by(|a, b| b.cmp(a));
    ["usr/bin/soffice", "usr/bin/libreoffice"].map(|p| root.join(p)).into_iter().chain(opt.into_iter().map(|(_, p)| p)).chain(["usr/lib/libreoffice/program/soffice", "usr/lib64/libreoffice/program/soffice", "usr/local/bin/soffice", "usr/local/bin/libreoffice"].map(|p| root.join(p))).collect()
}
/// What is said when there is none. A LibreOffice from Flatpak or Snap is started by programs with rights of their own,
/// which the sandbox does not give, so it is not used, and that is said.
#[cfg(target_os = "linux")]
fn none_here() -> &'static str {
    let packed = dirs::data_dir().map(|d| d.join("flatpak")).into_iter().chain(["/var/lib/flatpak".into()]).any(|d| d.join("app/org.libreoffice.LibreOffice").exists()) || Path::new("/snap/bin/libreoffice").exists();
    if packed { "LibreOffice was not found on this computer as a system package. The one from Flatpak or Snap cannot be kept apart from your files, so PDFBrick does not use it: install LibreOffice from your system's packages." } else { "LibreOffice was not found on this computer" }
}
#[cfg(not(target_os = "linux"))]
fn none_here() -> &'static str { "neither Microsoft Office nor LibreOffice was found on this PC" }

/// The settings a conversion's own LibreOffice profile starts with. Best effort: a setting a LibreOffice version does
/// not know is ignored, and whether it took cannot be checked from here. Macros never run; links to other files are
/// never updated while loading (Writer's Link 2 and Calc's Link 1 both mean "never"), nor are fields; Calc never
/// recalculates a workbook when it opens it (OOXMLRecalcMode and ODFRecalcMode 1, "never", round 3 T34-1); embedded
/// active content (OLE, DDE) is off where the version has that switch; links from an untrusted document are not followed.
const PROFILE_SETTINGS: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableActiveContent" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Field" oor:op="fuse"><value>false</value></prop></item>
<item oor:path="/org.openoffice.Office.Calc/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>1</value></prop></item>
<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>1</value></prop></item>
<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="ODFRecalcMode" oor:op="fuse"><value>1</value></prop></item>
</oor:items>
"#;

/// How LibreOffice reads a CSV: commas, double quotes, the system's characters, from the first line, numbers and dates
/// recognised as before, and a cell starting with "=" read as text, not calculated (token 13 "evaluate formulas"
/// false; left out, it is true, round 3 T35-1).
const CSV_FILTER: &str = "--infilter=Text - txt - csv (StarCalc):44,34,SYSTEM,1,,,false,true,,,false,,false";

/// The throwaway LibreOffice profile's folder inside a conversion's folder.
const PROFILE: &str = "profile";

/// A folder as the file:/// address LibreOffice takes for -env:UserInstallation.
fn file_url(p: &Path) -> String {
    let s = p.to_string_lossy().replace('\\', "/");
    let s = s.strip_prefix("//?/").unwrap_or(&s);
    let mut out = String::from(if s.starts_with('/') { "file://" } else { "file:///" });
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"/:-._~".contains(&b) { out.push(b as char); } else { out.push_str(&format!("%{b:02X}")); }
    }
    out
}

/// LibreOffice converts with a throwaway profile in the conversion's folder (removed with it), set up by
/// PROFILE_SETTINGS, so a document cannot fetch linked or remote content or run macros while it is converted, and
/// neither the person's own LibreOffice settings nor a LibreOffice they have open is used.
fn libreoffice(input: &Path, dir: &Path) -> Result<(), String> {
    let exe = soffice().ok_or_else(none_here)?;
    let profile = dir.join(PROFILE);
    let user = profile.join("user");
    std::fs::create_dir_all(&user).map_err(|e| e.to_string())?;
    std::fs::write(user.join("registrymodifications.xcu"), PROFILE_SETTINGS).map_err(|e| e.to_string())?;
    let mut args: Vec<std::ffi::OsString> = vec![format!("-env:UserInstallation={}", file_url(&profile)).into(), "--headless".into(), "--norestore".into()];
    if input.extension().is_some_and(|e| e.eq_ignore_ascii_case("csv")) { args.push(CSV_FILTER.into()); }
    args.extend(["--convert-to".into(), "pdf".into(), "--outdir".into(), dir.as_os_str().to_owned(), input.as_os_str().to_owned()]);
    /* in the sandbox (lowbox.rs): it may read the file but write only in this conversion's folder. Run as before only
       where the sandbox cannot be made, or where LibreOffice cannot work in it: found out once a session, by the first
       conversion that fails in it and then works outside it; once one has worked in it, it is never left */
    let sandboxed = SANDBOX.load(Ordering::Acquire);
    if sandboxed != SANDBOX_NO {
        let said = dir.join("input.said.txt");
        match crate::lowbox::run(&exe, &args, dir, &profile.join("tmp"), &said, LIMIT, 2 << 30, 16) {
            Ok(r) if r.ok => { SANDBOX.store(SANDBOX_YES, Ordering::Release); return Ok(()); }
            /* (Linux: never outside it, whatever failed) */
            Ok(r) if cfg!(target_os = "linux") || sandboxed == SANDBOX_YES => return Err(reason(&r.said)),
            /* one document that fails in it is no proof that LibreOffice cannot work in it: a file could be made to fail
               there, to be opened outside. A file of PDFBrick's own is tried in it first */
            Ok(r) if works_in_sandbox(&exe, dir, &profile) => { SANDBOX.store(SANDBOX_YES, Ordering::Release); return Err(reason(&r.said)); }
            Ok(_) => {
                let plain = run_plain(&exe, &args);
                if plain.is_ok() { SANDBOX.store(SANDBOX_NO, Ordering::Release); }
                return plain;
            }
            Err(e) if cfg!(target_os = "linux") => return Err(format!("LibreOffice was not started, as the file could not be kept apart from your other files: {}", e.0)),
            Err(e) => { eprintln!("LibreOffice runs without its sandbox: {}", e.0); SANDBOX.store(SANDBOX_NO, Ordering::Release); }
        }
    }
    run_plain(&exe, &args)
}

/// Whether LibreOffice makes a PDF of a line of text in the sandbox.
fn works_in_sandbox(exe: &Path, dir: &Path, profile: &Path) -> bool {
    let probe = dir.join("input.probe.txt");
    if std::fs::write(&probe, "PDFBrick").is_err() { return false; }
    let args: Vec<std::ffi::OsString> = vec![format!("-env:UserInstallation={}", file_url(profile)).into(), "--headless".into(), "--norestore".into(), "--convert-to".into(), "pdf".into(), "--outdir".into(), dir.as_os_str().to_owned(), probe.as_os_str().to_owned()];
    crate::lowbox::run(exe, &args, dir, &profile.join("tmp"), &dir.join("input.probe.said.txt"), LIMIT, 2 << 30, 16).is_ok_and(|r| r.ok) && dir.join("input.probe.pdf").is_file()
}

/// LibreOffice as before the sandbox: limited by the job only.
fn run_plain(exe: &Path, args: &[std::ffi::OsString]) -> Result<(), String> {
    let mut cmd = Command::new(exe);
    cmd.args(args);
    run_with_timeout(cmd, LIMIT)
}

/// Whether LibreOffice works in the sandbox on this PC: not known yet, yes, or no (found out by the first conversion).
static SANDBOX: AtomicU8 = AtomicU8::new(SANDBOX_UNKNOWN);
const SANDBOX_UNKNOWN: u8 = 0;
const SANDBOX_YES: u8 = 1;
const SANDBOX_NO: u8 = 2;

/// A conversion's temporary folder (a copy of the person's file): removed when the conversion ends, however it ends.
/// A file still held by a converter that was just stopped is tried again for a few seconds.
struct TempDir(PathBuf);
impl Drop for TempDir {
    fn drop(&mut self) {
        for _ in 0..10 {
            if std::fs::remove_dir_all(&self.0).is_ok() || !self.0.exists() { return; }
            std::thread::sleep(Duration::from_millis(500));
        }
    }
}

/// A name a conversion leaves in its folder: the copy and the PDF (input.*), the lock files the converters keep beside
/// an open file (~$input.docx, .~lock.input.docx#), Word's own temporary files beside the file it works on
/// (~WRL0001.tmp, ~WRD0000.tmp), and LibreOffice's throwaway profile.
fn ours_inside(name: &str, is_dir: bool) -> bool {
    if is_dir { return name == PROFILE; }
    let word_temp = name.get(..3).is_some_and(|p| p.eq_ignore_ascii_case("~WR")) && name.to_ascii_lowercase().ends_with(".tmp");
    name.starts_with("input.") || name.starts_with("~$input.") || (name.starts_with(".~lock.input.") && name.ends_with('#')) || word_temp
}

/// A folder this code made for a conversion: pdfbrick-<process>-<time>, holding only what a conversion leaves.
fn is_ours(dir: &Path) -> bool {
    let Some(name) = dir.file_name().and_then(|n| n.to_str()) else { return false };
    let mut parts = name.splitn(3, '-');
    if parts.next() != Some("pdfbrick") { return false; }
    let (Some(a), Some(b)) = (parts.next(), parts.next()) else { return false };
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit());
    if !digits(a) || !digits(b) { return false; }
    std::fs::read_dir(dir).map(|it| it.flatten().all(|e| ours_inside(&e.file_name().to_string_lossy(), e.file_type().is_ok_and(|t| t.is_dir())))).unwrap_or(false)
}

/// Copies left by an earlier run that was stopped (the app closed, or the PC turned off, mid-conversion) are removed
/// before a new conversion. This run's folders, and any made in the last ten minutes (another PDFBrick may be
/// converting), are left alone.
/// On Linux one whose PDFBrick no longer runs goes at once.
fn sweep(tmp: &Path) {
    let Ok(entries) = std::fs::read_dir(tmp) else { return };
    let mine = format!("pdfbrick-{}-", std::process::id());
    for e in entries.flatten() {
        let p = e.path();
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d > Duration::from_secs(600));
        let old = old || cfg!(target_os = "linux") && e.file_name().to_string_lossy().split('-').nth(1).and_then(|p| p.parse::<u32>().ok()).is_some_and(|p| !Path::new(&format!("/proc/{p}")).exists());
        if old && !e.file_name().to_string_lossy().starts_with(&mine) && p.is_dir() && (cfg!(windows) || e.file_type().is_ok_and(|t| t.is_dir())) && is_ours(&p) { let _ = std::fs::remove_dir_all(&p); }
    }
}

/// The same as PDFBrick starts: a copy of a document is not left lying until the next conversion.
pub fn sweep_at_start() { std::thread::spawn(|| sweep(&std::env::temp_dir())); }

/// Whether a PDF was written to its end. (Office stopped while it writes leaves a part of one, which was given back as the
/// conversion, and LibreOffice was not asked.)
fn whole_pdf(p: &Path) -> bool { std::fs::read(p).is_ok_and(|b| whole(&b)) }
fn whole(b: &[u8]) -> bool { b.starts_with(b"%PDF-") && b[b.len().saturating_sub(1024)..].windows(5).any(|w| w == b"%%EOF") }

/// The PDF a conversion made, only when it was written to its end; otherwise what went wrong. (A LibreOffice that was stopped
/// or crashed while it wrote left a part of one, which was given back as the whole.)
fn made(output: &Path, why: String) -> Result<Vec<u8>, String> {
    if let Some(b) = std::fs::read(output).ok().filter(|b| whole(b)) { return Ok(b); }
    Err(if !why.is_empty() { why } else if output.exists() { "the converter stopped before the PDF was finished".into() } else { "the converter made no PDF".into() })
}

/// The file comes as a raw body with its name in the x-name header (percent-encoded), not as a list of numbers, which
/// was slow for a large file.
#[tauri::command]
pub async fn office_to_pdf(request: tauri::ipc::Request<'_>) -> Result<tauri::ipc::Response, String> {
    let raw = request.headers().get("x-name").and_then(|v| v.to_str().ok()).ok_or("No file name was given.")?;
    let name = crate::files::percent_decode(raw)?;
    let bytes = crate::files::body_bytes(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ext = Path::new(&name).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        let ok = ["doc", "docx", "rtf", "odt", "txt", "html", "htm", "ppt", "pptx", "pps", "ppsx", "odp", "xls", "xlsx", "xlsm", "ods", "csv"];
        if !ok.contains(&ext.as_str()) { return Err(format!(".{ext} files can't be converted")); }
        sweep(&std::env::temp_dir());
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
        /* (on Linux the temporary folder is everybody's: the name cannot be guessed, and only this person can open it) */
        #[cfg(target_os = "linux")]
        let stamp = format!("{stamp}{}", crate::runs::unguessable());
        let dir = std::env::temp_dir().join(format!("pdfbrick-{}-{stamp}", std::process::id()));
        crate::runs::make_private(&dir).map_err(|e| e.to_string())?;
        let dir = TempDir(dir);
        let input = dir.0.join(format!("input.{ext}"));
        let output = dir.0.join("input.pdf");
        std::fs::write(&input, &bytes).map_err(|e| e.to_string())?;
        /* (a large file is not held in memory for as long as it is converted) */
        drop(bytes);
        let mut why = String::new();
        if cfg!(windows) { if let Err(e) = ms_office(&input, &output, &ext) { why = e; if !whole_pdf(&output) { let _ = std::fs::remove_file(&output); } } }
        if !output.exists() { if let Err(e) = libreoffice(&input, &dir.0) { if why.is_empty() { why = e } else { why = format!("{why}; {e}") } } }
        let res = made(&output, why);
        drop(dir);
        res.map(tauri::ipc::Response::new)
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(target_os = "linux")]
    #[test]
    fn libreoffice_works_kept_apart() {
        if soffice().is_none() { eprintln!("LibreOffice is not here"); return; }
        /* real files, by both ways of keeping it apart; in the temporary folder and out of it, in a folder with odd letters */
        let files = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures");
        /* (beside this program: another test moves HOME meanwhile) */
        let home = std::env::current_exe().unwrap().parent().unwrap().to_path_buf();
        for (walled, base) in [(false, std::env::temp_dir()), (true, std::env::temp_dir()), (false, home.clone()), (true, home)] {
            crate::lowbox::WALLED.set(walled);
            for (name, says) in OFFICE_FILES {
                let dir = TempDir(base.join(format!(".pdfbrick lo ’é% {}", crate::runs::new_name())));
                crate::runs::make_private(&dir.0).unwrap();
                let input = dir.0.join(format!("input.{}", name.rsplit('.').next().unwrap()));
                match says { Some(text) => std::fs::write(&input, text).unwrap(), None => { std::fs::copy(files.join(name), &input).unwrap(); } }
                match libreoffice(&input, &dir.0) {
                    Err(e) if walled && e.contains("bubblewrap") => { eprintln!("bubblewrap is not here"); break; }
                    r => r.unwrap_or_else(|e| panic!("{name}, walled {walled}, in {}: {e}", base.display())),
                }
                assert!(whole_pdf(&dir.0.join("input.pdf")), "{name}, walled {walled}");
            }
        }
        crate::lowbox::WALLED.set(false);
    }
    #[cfg(target_os = "linux")]
    const OFFICE_FILES: [(&str, Option<&str>); 6] = [("a.txt", Some("PDFBrick")), ("office-corpus/tracked-changes.docx", None), ("office-corpus/print-xl-hf-hidden.xlsx", None), ("slides-python-pptx.pptx", None), ("binary-office/libreoffice.doc", None), ("odt/linked-picture.odt", None)];

    #[test]
    fn a_powerpoint_the_person_has_open_is_not_ended() {
        let src = include_str!("office.rs");
        let line = src.lines().find(|l| l.contains("-ComObject PowerPoint.Application")).unwrap();
        assert!(line.contains("{PPT_LEAVE}") && !line.contains("Quit()"));
        assert!(PPT_LEAVE.contains("if($pre.Count -eq 0 -and $a.Presentations.Count -eq 0){$a.Quit()}"));
    }
    #[test]
    fn a_pdf_cut_short_is_not_a_whole_one() {
        let p = std::env::temp_dir().join(format!("pdfbrick-whole-{}.pdf", std::process::id()));
        for (b, ok) in [(&b"%PDF-1.7\n1 0 obj\n%%EOF\n"[..], true), (b"%PDF-1.7\n1 0 obj\n<<", false), (b"", false)] { std::fs::write(&p, b).unwrap(); assert_eq!(whole_pdf(&p), ok); }
        /* (whatever the converter said, a part of a PDF is never the conversion) */
        std::fs::write(&p, b"%PDF-1.7\n1 0 obj\n<<").unwrap();
        assert_eq!(made(&p, "it took too long".into()).unwrap_err(), "it took too long");
        assert!(made(&p, String::new()).unwrap_err().contains("before the PDF was finished"));
        std::fs::write(&p, b"%PDF-1.7\n%%EOF").unwrap();
        assert!(made(&p, String::new()).is_ok());
        let _ = std::fs::remove_file(&p);
        assert!(!whole_pdf(&p) && made(&p, String::new()).unwrap_err().contains("no PDF"));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn libreoffice_is_found_where_it_can_be_installed() {
        let root = std::env::temp_dir().join(format!("pdfbrick-lo-{}", crate::runs::new_name()));
        let put = |p: &str| { let p = root.join(p); std::fs::create_dir_all(p.parent().unwrap()).unwrap(); std::fs::write(&p, "").unwrap(); p };
        let first = || on_linux(&root).into_iter().find(|p| p.exists());
        assert_eq!(first(), None);
        let hand = put("usr/local/bin/soffice");
        assert_eq!(first(), Some(hand));
        put("opt/libreoffice7.6/program/soffice");
        let newest = put("opt/libreoffice25.8/program/soffice");
        assert_eq!(first(), Some(newest));
        let own = put("usr/bin/soffice");
        assert_eq!(first(), Some(own));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn quotes_paths_for_powershell_including_curly_quotes() {
        assert_eq!(ps_quote(Path::new("C:\\A\\b.docx")), "'C:\\A\\b.docx'");
        assert_eq!(ps_quote(Path::new("C:\\O'Brien\\x")), "'C:\\O''Brien\\x'");
        assert_eq!(ps_quote(Path::new("C:\\O\u{2019}Brien\\x")), "'C:\\O\u{2019}\u{2019}Brien\\x'");
    }

    #[test]
    fn conversion_folders_go_and_only_they_are_swept() {
        let tmp = std::env::temp_dir().join(format!("pdfbrick-office-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let (ours, other, named) = (tmp.join("pdfbrick-1-2"), tmp.join("pdfbrick-1-3"), tmp.join("pdfbrick-save-1"));
        for d in [&ours, &other, &named] { std::fs::create_dir_all(d).unwrap(); }
        std::fs::write(ours.join("input.docx"), b"x").unwrap();
        std::fs::write(other.join("notes.txt"), b"x").unwrap();
        assert!(is_ours(&ours));
        assert!(!is_ours(&other), "a folder holding anything else is not ours");
        assert!(!is_ours(&named));
        // a folder left by a stopped conversion still holds the converters' lock files and LibreOffice's profile
        let (locked, profiled) = (tmp.join("pdfbrick-1-4"), tmp.join("pdfbrick-1-5"));
        for d in [&locked, &profiled] { std::fs::create_dir_all(d).unwrap(); }
        for f in ["input.docx", "~$input.docx", ".~lock.input.docx#"] { std::fs::write(locked.join(f), b"x").unwrap(); }
        std::fs::create_dir_all(profiled.join("profile").join("user")).unwrap();
        std::fs::write(profiled.join("input.xlsx"), b"x").unwrap();
        assert!(is_ours(&locked));
        assert!(is_ours(&profiled));
        std::fs::write(locked.join("~$other.docx"), b"x").unwrap();
        assert!(!is_ours(&locked), "a lock file of another document is not ours");
        std::fs::remove_file(locked.join("~$other.docx")).unwrap();
        /* Word leaves its own temporary files beside the copy when it is stopped mid-conversion */
        for f in ["~WRL0001.tmp", "~wrd0000.TMP"] { std::fs::write(locked.join(f), b"x").unwrap(); }
        assert!(is_ours(&locked), "Word's temporary files are a conversion's");
        assert!(!ours_inside("~WRL0001.docx", false) && !ours_inside("~W.tmp", false));
        assert!(!ours_inside("profile", false) && !ours_inside("input.docx", true));
        // a fresh one stays: another PDFBrick may be converting. On Linux one whose PDFBrick has ended goes at once
        let running = tmp.join("pdfbrick-1-2");
        let ended = tmp.join("pdfbrick-4194399-2");
        std::fs::create_dir_all(&ended).unwrap();
        std::fs::write(ended.join("input.docx"), b"x").unwrap();
        sweep(&tmp);
        assert!(running.exists() && ended.exists() != cfg!(target_os = "linux"));
        {
            let t = TempDir(tmp.join("pdfbrick-9-9"));
            std::fs::create_dir_all(&t.0).unwrap();
            std::fs::write(t.0.join("input.pptx"), b"x").unwrap();
        }
        assert!(!tmp.join("pdfbrick-9-9").exists(), "the conversion folder goes when the conversion ends");
        std::fs::remove_dir_all(&tmp).unwrap();
    }

    #[test]
    fn powerpoint_takes_out_linked_pictures_and_objects_everywhere_before_saving() {
        for part in ["$t -eq 10 -or $t -eq 11", "PlaceholderFormat.ContainedType", "GroupItems", "SlideMaster.Shapes", "CustomLayouts", "NotesPage.Shapes", "$h.Delete()"] {
            assert!(PPT_UNLINK.contains(part), "{part}");
        }
        assert_eq!(PPT_UNLINK.matches('{').count(), PPT_UNLINK.matches('}').count());
    }

    #[test]
    fn a_failed_conversion_says_why() {
        assert_eq!(reason("\r\nThe file is damaged.\r\nAt line:1 char:5\r\n+ $p=$a.Open\r\n    + FullyQualifiedErrorId : X\r\n"), "The file is damaged.");
        assert_eq!(reason("javaldx failed!\nWarning: no Java\nError: source file could not be loaded\n"), "Error: source file could not be loaded");
        assert_eq!(reason(" \n"), "the converter stopped with an error");
    }

    #[cfg(windows)]
    #[test]
    fn a_converter_that_says_a_lot_still_ends() {
        let mut c = Command::new("powershell");
        c.args(["-NoProfile", "-NonInteractive", "-Command", "[Console]::Error.WriteLine('first'); [Console]::Error.Write('x' * 300000); exit 3"]);
        assert_eq!(run_with_timeout(c, 60), Err("first".into()));
    }

    #[test]
    fn libreoffice_profile_address_and_settings() {
        assert_eq!(file_url(Path::new(r"C:\Users\A B\Temp\pdfbrick-1-2\profile")), "file:///C:/Users/A%20B/Temp/pdfbrick-1-2/profile");
        assert_eq!(file_url(Path::new(r"\\?\C:\T\p#1")), "file:///C:/T/p%231");
        assert_eq!(file_url(Path::new("/tmp/x")), "file:///tmp/x");
        assert!(PROFILE_SETTINGS.contains(r#"Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2<"#));
        assert!(PROFILE_SETTINGS.contains(r#"Office.Calc/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>1<"#));
        // round 3 (T34-1, T35-1): no recalculation on load, and a CSV's formulas read as text
        assert!(PROFILE_SETTINGS.contains(r#"Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>1<"#));
        assert!(PROFILE_SETTINGS.contains(r#"Office.Calc/Formula/Load"><prop oor:name="ODFRecalcMode" oor:op="fuse"><value>1<"#));
        assert_eq!(CSV_FILTER.rsplit(',').next(), Some("false"));
        assert_eq!(CSV_FILTER.split(':').nth(1).map(|t| t.split(',').count()), Some(13));
    }

    #[test]
    fn a_stopped_conversion_names_only_its_own_office_process() {
        let (before, after) = note_started("xlsx", Path::new("C:\\T\\pdfbrick-1-2\\input.pid"));
        assert!(before.contains("Get-Process -Name EXCEL"));
        assert!(after.contains("$pre -notcontains $_.Id") && after.contains("'C:\\T\\pdfbrick-1-2\\input.pid'"));
        assert_eq!(office_program("pps"), "POWERPNT");
        assert_eq!(office_program("rtf"), "WINWORD");
        assert!(ours_inside("input.pid", false), "the note is swept with the conversion's folder");
    }
}
