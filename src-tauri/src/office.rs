// Word, Excel, PowerPoint and HTML to PDF, using what is already on the PC: Microsoft Office
// (through its own automation, no admin) or LibreOffice. PDFBrick ships neither.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const LIMIT: u64 = 180;

/// Stops a converter that took too long, with every program it started (LibreOffice starts soffice.bin). Office's own
/// program is started by Windows, not by PowerShell, so it is stopped by `stop_office`.
fn kill_tree(child: &mut std::process::Child) {
    #[cfg(windows)]
    {
        let mut k = Command::new("taskkill");
        k.args(["/T", "/F", "/PID", &child.id().to_string()]).creation_flags(0x0800_0000).stdout(Stdio::null()).stderr(Stdio::null());
        let _ = k.status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn run_with_timeout(mut cmd: Command, secs: u64) -> Result<(), String> {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); /* CREATE_NO_WINDOW */
    let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    let start = Instant::now();
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            if status.success() { return Ok(()); }
            let mut err = String::new();
            if let Some(mut s) = child.stderr.take() { use std::io::Read; let _ = s.read_to_string(&mut err); }
            return Err(err.lines().last().unwrap_or("the converter stopped with an error").to_string());
        }
        if start.elapsed() > Duration::from_secs(secs) { kill_tree(&mut child); return Err("the conversion took too long and was stopped".into()); }
        std::thread::sleep(Duration::from_millis(200));
    }
}

fn ps_quote(p: &Path) -> String { format!("'{}'", p.to_string_lossy().replace('\'', "''")) }

/// Stops the Office program a conversion that took too long started, so it does not keep running with the copy in
/// the temporary folder open. Only one started for automation (-Embedding) since the conversion began: an Office
/// program the person opened is never touched.
#[cfg(windows)]
fn stop_office(ext: &str, since_secs: u64) {
    let exe = match ext {
        "ppt" | "pptx" | "pps" | "ppsx" | "odp" => "POWERPNT.EXE",
        "xls" | "xlsx" | "xlsm" | "ods" | "csv" => "EXCEL.EXE",
        _ => "WINWORD.EXE",
    };
    let script = format!("$t=(Get-Date).AddSeconds(-{since_secs}); Get-CimInstance Win32_Process -Filter \"Name='{exe}'\" | Where-Object {{ $_.CommandLine -match 'Embedding' -and $_.CreationDate -ge $t }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}");
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &script]).creation_flags(0x0800_0000).stdout(Stdio::null()).stderr(Stdio::null());
    let _ = cmd.status();
}

fn ms_office(input: &Path, output: &Path, ext: &str) -> Result<(), String> {
    let (i, o) = (ps_quote(input), ps_quote(output));
    // AutomationSecurity 3 = msoAutomationSecurityForceDisable: macros in the file never run while it is converted.
    // Links to other files are not updated (Word when opening and printing, Excel's UpdateLinks 0), so nothing is
    // fetched from another computer while converting
    let script = match ext {
        "ppt" | "pptx" | "pps" | "ppsx" | "odp" => format!("$a=New-Object -ComObject PowerPoint.Application; $a.AutomationSecurity=3; try {{ $p=$a.Presentations.Open({i}, -1, 0, 0); $p.SaveAs({o}, 32); $p.Close() }} finally {{ $a.Quit() }}"),
        "xls" | "xlsx" | "xlsm" | "ods" | "csv" => format!("$a=New-Object -ComObject Excel.Application; $a.DisplayAlerts=$false; $a.AskToUpdateLinks=$false; $a.AutomationSecurity=3; $a.EnableEvents=$false; try {{ $w=$a.Workbooks.Open({i}, 0, $true); $w.ExportAsFixedFormat(0, {o}); $w.Close($false) }} finally {{ $a.Quit() }}"),
        _ => format!("$a=New-Object -ComObject Word.Application; $a.Visible=$false; $a.DisplayAlerts=0; $a.AutomationSecurity=3; $a.Options.UpdateLinksAtOpen=$false; $a.Options.UpdateLinksAtPrint=$false; $a.Options.UpdateFieldsAtPrint=$false; try {{ $d=$a.Documents.Open({i}, $false, $true, $false); $d.ExportAsFixedFormat({o}, 17); $d.Close(0) }} finally {{ $a.Quit() }}"),
    };
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &script]);
    let start = Instant::now();
    let res = run_with_timeout(cmd, LIMIT);
    #[cfg(windows)]
    if res.is_err() && start.elapsed() >= Duration::from_secs(LIMIT) { stop_office(ext, start.elapsed().as_secs() + 5); }
    #[cfg(not(windows))]
    let _ = start;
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
    c.push("/usr/bin/soffice".into());
    c.push("/Applications/LibreOffice.app/Contents/MacOS/soffice".into());
    c.into_iter().find(|p| p.exists())
}

fn libreoffice(input: &Path, dir: &Path) -> Result<(), String> {
    let exe = soffice().ok_or("neither Microsoft Office nor LibreOffice was found on this PC")?;
    let mut cmd = Command::new(exe);
    cmd.arg("--headless").arg("--norestore").arg("--convert-to").arg("pdf").arg("--outdir").arg(dir).arg(input);
    run_with_timeout(cmd, LIMIT)
}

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

/// A folder this code made for a conversion: pdfbrick-<process>-<time>, holding only input.* files.
fn is_ours(dir: &Path) -> bool {
    let Some(name) = dir.file_name().and_then(|n| n.to_str()) else { return false };
    let mut parts = name.splitn(3, '-');
    if parts.next() != Some("pdfbrick") { return false; }
    let (Some(a), Some(b)) = (parts.next(), parts.next()) else { return false };
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit());
    if !digits(a) || !digits(b) { return false; }
    std::fs::read_dir(dir).map(|it| it.flatten().all(|e| e.file_name().to_string_lossy().starts_with("input."))).unwrap_or(false)
}

/// Copies left by an earlier run that was stopped (the app closed, or the PC turned off, mid-conversion) are removed
/// before a new conversion. This run's folders, and any made in the last ten minutes (another PDFBrick may be
/// converting), are left alone.
fn sweep(tmp: &Path) {
    let Ok(entries) = std::fs::read_dir(tmp) else { return };
    let mine = format!("pdfbrick-{}-", std::process::id());
    for e in entries.flatten() {
        let p = e.path();
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d > Duration::from_secs(600));
        if old && !e.file_name().to_string_lossy().starts_with(&mine) && p.is_dir() && is_ours(&p) { let _ = std::fs::remove_dir_all(&p); }
    }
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
        let dir = TempDir(std::env::temp_dir().join(format!("pdfbrick-{}-{stamp}", std::process::id())));
        std::fs::create_dir_all(&dir.0).map_err(|e| e.to_string())?;
        let input = dir.0.join(format!("input.{ext}"));
        let output = dir.0.join("input.pdf");
        std::fs::write(&input, &bytes).map_err(|e| e.to_string())?;
        let mut why = String::new();
        if cfg!(windows) { if let Err(e) = ms_office(&input, &output, &ext) { why = e; } }
        if !output.exists() { if let Err(e) = libreoffice(&input, &dir.0) { if why.is_empty() { why = e } else { why = format!("{why}; {e}") } } }
        let res = std::fs::read(&output).map_err(|_| if why.is_empty() { "the converter made no PDF".to_string() } else { why });
        drop(dir);
        res.map(tauri::ipc::Response::new)
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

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
        // a fresh one stays: another PDFBrick may be converting
        sweep(&tmp);
        assert!(ours.exists());
        {
            let t = TempDir(tmp.join("pdfbrick-9-9"));
            std::fs::create_dir_all(&t.0).unwrap();
            std::fs::write(t.0.join("input.pptx"), b"x").unwrap();
        }
        assert!(!tmp.join("pdfbrick-9-9").exists(), "the conversion folder goes when the conversion ends");
        std::fs::remove_dir_all(&tmp).unwrap();
    }
}
