// Word, Excel, PowerPoint and HTML to PDF, using what is already on the PC: Microsoft Office
// (through its own automation, no admin) or LibreOffice. PDFBrick ships neither.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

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
        if start.elapsed() > Duration::from_secs(secs) { let _ = child.kill(); return Err("the conversion took too long and was stopped".into()); }
        std::thread::sleep(Duration::from_millis(200));
    }
}

fn ps_quote(p: &Path) -> String { format!("'{}'", p.to_string_lossy().replace('\'', "''")) }

fn ms_office(input: &Path, output: &Path, ext: &str) -> Result<(), String> {
    let (i, o) = (ps_quote(input), ps_quote(output));
    // AutomationSecurity 3 = msoAutomationSecurityForceDisable: macros in the file never run while it is converted
    let script = match ext {
        "ppt" | "pptx" | "pps" | "ppsx" | "odp" => format!("$a=New-Object -ComObject PowerPoint.Application; $a.AutomationSecurity=3; try {{ $p=$a.Presentations.Open({i}, -1, 0, 0); $p.SaveAs({o}, 32); $p.Close() }} finally {{ $a.Quit() }}"),
        "xls" | "xlsx" | "xlsm" | "ods" | "csv" => format!("$a=New-Object -ComObject Excel.Application; $a.DisplayAlerts=$false; $a.AutomationSecurity=3; $a.EnableEvents=$false; try {{ $w=$a.Workbooks.Open({i}, 0, $true); $w.ExportAsFixedFormat(0, {o}); $w.Close($false) }} finally {{ $a.Quit() }}"),
        _ => format!("$a=New-Object -ComObject Word.Application; $a.Visible=$false; $a.DisplayAlerts=0; $a.AutomationSecurity=3; try {{ $d=$a.Documents.Open({i}, $false, $true); $d.ExportAsFixedFormat({o}, 17); $d.Close(0) }} finally {{ $a.Quit() }}"),
    };
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &script]);
    run_with_timeout(cmd, 180)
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
    run_with_timeout(cmd, 180)
}

#[tauri::command]
pub async fn office_to_pdf(name: String, bytes: Vec<u8>) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ext = Path::new(&name).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        let ok = ["doc", "docx", "rtf", "odt", "txt", "html", "htm", "ppt", "pptx", "pps", "ppsx", "odp", "xls", "xlsx", "xlsm", "ods", "csv"];
        if !ok.contains(&ext.as_str()) { return Err(format!(".{ext} files can't be converted")); }
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("pdfbrick-{}-{stamp}", std::process::id()));
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let input = dir.join(format!("input.{ext}"));
        let output = dir.join("input.pdf");
        std::fs::write(&input, &bytes).map_err(|e| e.to_string())?;
        let mut why = String::new();
        if cfg!(windows) { if let Err(e) = ms_office(&input, &output, &ext) { why = e; } }
        if !output.exists() { if let Err(e) = libreoffice(&input, &dir) { if why.is_empty() { why = e } else { why = format!("{why}; {e}") } } }
        let res = std::fs::read(&output).map_err(|_| if why.is_empty() { "the converter made no PDF".to_string() } else { why });
        let _ = std::fs::remove_dir_all(&dir);
        res.map(tauri::ipc::Response::new)
    }).await.map_err(|e| e.to_string())?
}
