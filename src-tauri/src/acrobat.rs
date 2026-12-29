//! A PDF its publisher protected opens only in a reader that has the publisher's add-on. PDFBrick says so and hands the
//! file over to Acrobat (or Acrobat Reader) when it is on this PC. Only a file the person opened here goes there, and
//! only to the program Windows itself lists under those names.
use std::path::{Path, PathBuf};

/// The names Windows lists the program under: the full one and the older Reader.
#[cfg(any(windows, test))]
const NAMES: [&str; 2] = ["Acrobat.exe", "AcroRd32.exe"];

/// The program a listed value stands for: a full path to one of NAMES that is there. Windows may keep it in quotes.
#[cfg(any(windows, test))]
fn listed(value: &str) -> Option<PathBuf> {
    let p = PathBuf::from(value.trim().trim_matches('"'));
    let known = p.file_name().and_then(|n| n.to_str()).is_some_and(|n| NAMES.iter().any(|k| k.eq_ignore_ascii_case(n)));
    (p.is_absolute() && known && p.is_file()).then_some(p)
}

#[cfg(windows)]
fn program() -> Option<PathBuf> {
    use winreg::{enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE}, RegKey};
    NAMES.iter().find_map(|name| {
        [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER].into_iter().find_map(|root| {
            let key = RegKey::predef(root).open_subkey(format!(r"Software\Microsoft\Windows\CurrentVersion\App Paths\{name}")).ok()?;
            listed(&key.get_value::<String, _>("").ok()?)
        })
    })
}
#[cfg(not(windows))]
fn program() -> Option<PathBuf> { None }

/// Whether Acrobat is on this PC.
#[tauri::command]
pub async fn has_acrobat() -> bool {
    crate::limits::within(crate::limits::LOOK, false, || program().is_some()).await
}

/// Opens a PDF the person opened here in Acrobat.
#[tauri::command]
pub async fn open_in_acrobat(app: tauri::AppHandle, path: String) -> Result<(), String> {
    crate::limits::within(crate::limits::LOOK, Err("The folder is not answering.".into()), move || {
        if !may_go(&app, &path) { return Err("The file is no longer there.".into()); }
        let exe = program().ok_or("Acrobat was not found on this PC.")?;
        std::process::Command::new(exe).arg(crate::files::dialog_dir(&path)).spawn().map(|_| ()).map_err(|e| format!("Acrobat could not be started: {e}"))
    }).await
}

/// A PDF the person opened here, or one in a folder they added, that is still there.
fn may_go(app: &tauri::AppHandle, path: &str) -> bool {
    let p = Path::new(path);
    let pdf = p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("pdf"));
    p.is_absolute() && pdf && !path.chars().any(|c| c.is_control() || c == '"') && crate::files::chosen(app, p) && p.is_file()
}

/// Windows' own "Open with" window. (Its older way in, the "openas" verb, is not there for a kind of file that has a program already.)
#[cfg(windows)]
fn ask_which(path: &str) -> windows::core::Result<()> {
    use windows::{core::{HSTRING, PCWSTR}, Win32::{Foundation::ERROR_CANCELLED, UI::Shell::{SHOpenWithDialog, OAIF_EXEC, OAIF_HIDE_REGISTRATION, OPENASINFO}}};
    let file = HSTRING::from(crate::files::dialog_dir(path).as_os_str());
    let info = OPENASINFO { pcszFile: PCWSTR(file.as_ptr()), pcszClass: PCWSTR::null(), oaifInFlags: OAIF_EXEC | OAIF_HIDE_REGISTRATION };
    match unsafe { SHOpenWithDialog(None, &info) } {
        /* (closed without choosing) */
        Err(e) if e.code() == ERROR_CANCELLED.to_hresult() => Ok(()),
        r => r,
    }
}

/// Windows asks which program opens a PDF: the person chooses, PDFBrick starts none itself.
#[tauri::command]
pub async fn open_with(app: tauri::AppHandle, path: String) -> Result<(), String> {
    #[cfg(windows)]
    return crate::files::off_thread(move || {
        if !may_go(&app, &path) { return Err("The file is no longer there.".into()); }
        ask_which(&path).map_err(|e| format!("The list of programs could not be shown: {e}"))
    }).await;
    #[cfg(not(windows))]
    { let _ = (app, path); Err("The list of programs could not be shown.".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_the_named_program_that_is_there() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-acrobat-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (good, other) = (dir.join("Acrobat.exe"), dir.join("other.exe"));
        std::fs::write(&good, b"x").unwrap();
        std::fs::write(&other, b"x").unwrap();
        assert_eq!(listed(&format!("\"{}\"", good.display())), Some(good.clone()));
        assert_eq!(listed(&other.display().to_string()), None);
        assert_eq!(listed(&dir.join("AcroRd32.exe").display().to_string()), None);
        assert_eq!(listed("Acrobat.exe"), None);
        assert_eq!(listed(""), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
