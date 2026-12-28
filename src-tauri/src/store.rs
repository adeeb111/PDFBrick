// The Microsoft Store copy of PDFBrick: the same program, installed from an MSIX package (msix/). Inside a package
// Windows keeps the app's own registry writes to the app, so what the installed copy writes for itself (the right-click
// menu, Open with, Start with Windows) is declared in the package's manifest instead (msix/AppxManifest.xml), and the
// Store brings updates.

/// The startup task the manifest declares (Start with Windows; it starts PDFBrick with --tray).
#[cfg_attr(not(windows), allow(dead_code))]
const STARTUP_TASK: &str = "PDFBrickTray";

/// The package family name when this PDFBrick runs from its Store package (as Windows gives it), else None.
pub fn family() -> Option<&'static str> {
    static FAMILY: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    FAMILY.get_or_init(read_family).as_deref()
}

/// True when this PDFBrick runs from its Store package.
pub fn packaged() -> bool { family().is_some() }

#[cfg(windows)]
fn read_family() -> Option<String> {
    use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFamilyName;
    let mut len = 0u32;
    /* not packaged: APPMODEL_ERROR_NO_PACKAGE; packaged: the length it needs (ERROR_INSUFFICIENT_BUFFER) */
    let _ = unsafe { GetCurrentPackageFamilyName(&mut len, None) };
    if len == 0 || len > 1024 { return None; }
    let mut buf = vec![0u16; len as usize];
    let r = unsafe { GetCurrentPackageFamilyName(&mut len, Some(windows::core::PWSTR(buf.as_mut_ptr()))) };
    if r.is_err() { return None; }
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let name = String::from_utf16_lossy(&buf[..end]);
    (!name.is_empty()).then_some(name)
}
#[cfg(not(windows))]
fn read_family() -> Option<String> { None }

/// The path other programs start PDFBrick by (an AI app's settings, a script): a packaged program's own folder cannot be
/// run from outside, so the Store copy gives its alias (the manifest's AppExecutionAlias), which Windows puts on PATH.
pub fn exe_for_others() -> String {
    if packaged() {
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            return std::path::Path::new(&local).join("Microsoft").join("WindowsApps").join("pdfbrick.exe").to_string_lossy().into_owned();
        }
    }
    #[cfg(target_os = "linux")]
    return crate::linux::program().to_string_lossy().into_owned();
    #[cfg(not(target_os = "linux"))]
    std::env::current_exe().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Windows' Default apps page, at PDFBrick: the Store copy by its app id, the installed copy by its registered name.
pub fn default_apps_page() -> String {
    match family() {
        Some(f) => format!("ms-settings:defaultapps?registeredAUMID={f}!PDFBrick"),
        None => "ms-settings:defaultapps?registeredAppUser=PDFBrick".into(),
    }
}

/// Start with Windows for the Store copy: its startup task, switched on or off. Windows may have it switched off by
/// the person (Settings > Apps > Startup) or by their organisation: then it says so, and nothing is kept.
#[cfg(windows)]
pub fn startup(on: bool) -> Result<(), String> {
    use windows::ApplicationModel::{StartupTask, StartupTaskState};
    let e = |e: windows::core::Error| format!("Windows could not change Start with Windows: {}", e.message());
    let task = StartupTask::GetAsync(&windows::core::HSTRING::from(STARTUP_TASK)).map_err(e)?.join().map_err(e)?;
    if !on { return task.Disable().map_err(e); }
    match task.RequestEnableAsync().map_err(e)?.join().map_err(e)? {
        StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy => Ok(()),
        StartupTaskState::DisabledByUser => Err("PDFBrick is switched off in Windows Settings > Apps > Startup. Switch it on there.".into()),
        StartupTaskState::DisabledByPolicy => Err("Your organisation does not let apps start with Windows on this PC.".into()),
        _ => Err("Windows did not switch on Start with Windows.".into()),
    }
}
