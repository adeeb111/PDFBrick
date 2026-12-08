//! Scanning from a scanner attached to this PC (the Windows app), without administrator rights and without anything
//! to install: Windows' own scan window (WIA, the Windows Image Acquisition service every scanner driver supports) is
//! opened through PowerShell; the person picks the scanner and its settings there, and the page comes back as a JPEG.
//! One page per call; Scan Studio asks for the next.

#[tauri::command]
pub async fn scan_page() -> Result<tauri::ipc::Response, String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(win::scan).await.map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    Err("Scanning from a scanner is in the Windows app. Here, add the scanned pictures instead.".into())
}

#[cfg(windows)]
mod win {
    use std::os::windows::process::CommandExt;

    /// The JPEG format's WIA identifier, the device type for scanners, and Windows' scan window with its own settings.
    const SCRIPT: &str = r#"$ErrorActionPreference = 'Stop'
try {
  $d = New-Object -ComObject WIA.CommonDialog
  $i = $d.ShowAcquireImage(1, 0, 0, '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}', $false, $true, $false)
  if ($null -eq $i) { exit 3 }
  $i.SaveFile($env:PDFBRICK_SCAN)
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 2
}"#;

    /// Scanned pages left in the temporary folder by an app that was closed in the middle of a scan.
    pub fn clear_old(dir: &std::path::Path, age: std::time::Duration) {
        for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let n = e.file_name().to_string_lossy().into_owned();
            if !(n.starts_with("PDFBrick-scan-") && n.ends_with(".jpg")) { continue; }
            let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|a| a >= age);
            if old { let _ = std::fs::remove_file(e.path()); }
        }
    }

    pub fn scan() -> Result<tauri::ipc::Response, String> {
        clear_old(&std::env::temp_dir(), std::time::Duration::from_secs(3600));
        // a name nobody can guess (the standard library's own random keys)
        let r = || { use std::hash::{BuildHasher, Hasher}; std::collections::hash_map::RandomState::new().build_hasher().finish() };
        let file = std::env::temp_dir().join(format!("PDFBrick-scan-{:016x}{:016x}.jpg", r(), r()));
        let out = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", SCRIPT])
            .env("PDFBRICK_SCAN", &file)
            .creation_flags(0x0800_0000) /* CREATE_NO_WINDOW */
            .output()
            .map_err(|e| format!("Windows' scan window could not be opened: {e}"))?;
        let result = match out.status.code() {
            Some(0) => std::fs::read(&file).map(tauri::ipc::Response::new).map_err(|e| format!("The scanned page could not be read: {e}")),
            Some(3) => Err("CANCELLED".into()),
            _ => {
                let why = String::from_utf8_lossy(&out.stderr).trim().to_string();
                // WIA's "no device" message is not plain; say it plainly
                Err(if why.contains("0x80210015") || why.to_lowercase().contains("no wia device") { "No scanner was found. Check it is switched on and connected, and that its driver is installed.".into() }
                    else if why.is_empty() { "The scan did not finish.".into() } else { format!("The scan did not finish: {why}") })
            }
        };
        let _ = std::fs::remove_file(&file);
        result
    }
}
