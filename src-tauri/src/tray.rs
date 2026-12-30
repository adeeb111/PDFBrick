// The tray runner (off unless the person turns it on, from a watched folder): while it is on, closing the window hides
// it instead of quitting, so watched folders keep running, and a PDFBrick icon in the tray opens the window, pauses or
// resumes watching, or quits. "Start with Windows" adds PDFBrick --tray to the person's own Run key (no administrator
// rights): it starts with the window hidden and the tray icon showing. Nothing else runs in the background.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

pub static ON: AtomicBool = AtomicBool::new(false);
/// Set by Quit in the tray menu: closing the window then ends PDFBrick.
pub static QUIT: AtomicBool = AtomicBool::new(false);
static PAUSED: AtomicBool = AtomicBool::new(false);
const ID: &str = "pdfbrick-tray";
/// The tray's words, in the person's language once the page has said them: Open, Pause, Resume, Quit, and "paused".
static WORDS: std::sync::Mutex<[String; 5]> = std::sync::Mutex::new([const { String::new() }; 5]);
fn word(i: usize) -> String {
    let w = WORDS.lock().unwrap_or_else(|e| e.into_inner());
    if w[i].is_empty() { ["Open PDFBrick", "Pause watching", "Resume watching", "Quit PDFBrick", "paused"][i].into() } else { w[i].clone() }
}
/// What the icon says when the mouse is on it.
fn tip() -> String { if PAUSED.load(Ordering::SeqCst) { format!("PDFBrick: {}", word(4)) } else { "PDFBrick".into() } }
static ITEMS: std::sync::Mutex<Option<[MenuItem<tauri::Wry>; 3]>> = std::sync::Mutex::new(None);
/// Linux: a tray there shows its menu on a click, also the left one, and no words when the mouse is on it: that watching is
/// paused is said beside the icon.
fn beside(_app: &AppHandle) {
    #[cfg(target_os = "linux")]
    if let Some(t) = _app.tray_by_id(ID) { let _ = t.set_title(PAUSED.load(Ordering::SeqCst).then(|| word(4))); }
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); }
}

fn build(app: &AppHandle) -> tauri::Result<()> {
    if app.tray_by_id(ID).is_some() { return Ok(()); }
    #[cfg(target_os = "linux")]
    if !crate::linux::has_tray() { return Err(tauri::Error::Anyhow(std::io::Error::other("This desktop shows no tray icons, so PDFBrick cannot stay in the tray.").into())); }
    let open = MenuItem::with_id(app, "tray-open", word(0), true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "tray-pause", word(if PAUSED.load(Ordering::SeqCst) { 2 } else { 1 }), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "tray-quit", word(3), true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &pause, &quit])?;
    *ITEMS.lock().unwrap_or_else(|e| e.into_inner()) = Some([open, pause.clone(), quit]);
    let mut b = TrayIconBuilder::with_id(ID).tooltip(tip()).menu(&menu).show_menu_on_left_click(false)
        .on_menu_event(move |app, e| match e.id().as_ref() {
            "tray-open" => show_main(app),
            "tray-pause" => {
                let now = !PAUSED.load(Ordering::SeqCst);
                PAUSED.store(now, Ordering::SeqCst);
                let _ = pause.set_text(word(if now { 2 } else { 1 }));
                beside(app);
                if let Some(t) = app.tray_by_id(ID) { let _ = t.set_tooltip(Some(tip())); }
                let _ = app.emit_to("main", "tray-pause", now);
            }
            // through the page, as closing the window does: it finishes or stops a run, and asks about unsaved files
            // (chosen a second time while the first is unanswered, the page does not answer: PDFBrick ends)
            "tray-quit" => { let again = QUIT.swap(true, Ordering::SeqCst); show_main(app); if again || app.emit_to("main", "tray-quit", ()).is_err() { app.exit(0); } }
            _ => {}
        })
        .on_tray_icon_event(|t, e| { if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { show_main(t.app_handle()); } });
    if let Some(icon) = app.default_window_icon() { b = b.icon(icon.clone()); }
    b.build(app)?;
    Ok(())
}

/// Turns the tray runner on or off (the page asks once, from a watched folder, and keeps the answer). `words`: its menu's.
#[tauri::command]
pub fn set_tray(app: AppHandle, on: bool, words: Option<[String; 5]>) -> Result<(), String> {
    if let Some(w) = words {
        *WORDS.lock().unwrap_or_else(|e| e.into_inner()) = w;
        if let Some([open, pause, quit]) = &*ITEMS.lock().unwrap_or_else(|e| e.into_inner()) {
            let _ = (open.set_text(word(0)), pause.set_text(word(if PAUSED.load(Ordering::SeqCst) { 2 } else { 1 })), quit.set_text(word(3)));
        }
        beside(&app);
        if let Some(t) = app.tray_by_id(ID) { let _ = t.set_tooltip(Some(tip())); }
    }
    // on only once the icon is there: a hidden window with no icon could not be brought back (so off shows a hidden one)
    if on { build(&app).map_err(|e| e.to_string())?; } else { let _ = app.remove_tray_by_id(ID); PAUSED.store(false, Ordering::SeqCst); if app.get_webview_window("main").is_some_and(|w| !w.is_visible().unwrap_or(true)) { show_main(&app); } }
    ON.store(on, Ordering::SeqCst);
    Ok(())
}

/// Whether closing the window only hides it.
#[tauri::command]
pub fn tray_hides() -> bool { ON.load(Ordering::SeqCst) && !QUIT.load(Ordering::SeqCst) }

/// Quit was answered with Cancel: PDFBrick goes on, and closing the window hides it again.
#[tauri::command]
pub fn tray_stay() { QUIT.store(false, Ordering::SeqCst); }

/// Start with Windows (the person's own Run key; nothing for all users, no administrator rights).
#[tauri::command]
pub fn set_autostart(on: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        if crate::store::packaged() { return crate::store::startup(on); }
        /* (switched off by the person in Windows itself: the Run key then does nothing, and theirs is the last word) */
        let approved = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run").and_then(|k| k.get_raw_value("PDFBrick"));
        if on && approved.is_ok_and(|v| switched_off(&v.bytes)) { return Err("PDFBrick is switched off in Windows Settings > Apps > Startup. Switch it on there.".into()); }
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let key = r"Software\Microsoft\Windows\CurrentVersion\Run";
        let (key, _) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).create_subkey(key).map_err(|e| e.to_string())?;
        if on { return key.set_value("PDFBrick", &run_value(&exe)).map_err(|e| e.to_string()); }
        match key.delete_value("PDFBrick") { Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()), _ => Ok(()) }
    }
    #[cfg(target_os = "linux")]
    { crate::linux::autostart(on) }
    #[cfg(not(any(windows, target_os = "linux")))]
    { let _ = on; Err("Starting with the computer is set up in the Windows app.".into()) }
}

/// How Windows keeps its own switch for a program that starts with it: an odd first byte is off, and no entry is on.
#[cfg_attr(not(windows), allow(dead_code))]
fn switched_off(kept: &[u8]) -> bool { kept.first().is_some_and(|b| b & 1 == 1) }

/// What the Run key holds: the program, quoted (a path with spaces), started with --tray.
fn run_value(exe: &std::path::Path) -> String { format!("\"{}\" --tray", exe.display()) }

/// The mark the installer looks for (windows/hooks.nsh, PDFBRICK_FIND_APP): held while the window runs, shown or hidden
/// in the tray, so a setup asks the person to close it. The windowless helpers (`pdfbrick mcp`, command-line runs)
/// make none, and a setup ends those itself instead of waiting for a window that is not there (R5C-04).
#[cfg_attr(not(windows), allow(dead_code))]
pub const WINDOW_MARK: &str = "Local\\PDFBrick.Window";
#[cfg(windows)]
pub fn hold_window_mark() {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::System::Threading::CreateMutexW;
    let name: Vec<u16> = std::ffi::OsStr::new(WINDOW_MARK).encode_wide().chain([0]).collect();
    /* (never closed: Windows lets it go when PDFBrick ends, however it ends) */
    let _ = unsafe { CreateMutexW(None, false, windows::core::PCWSTR(name.as_ptr())) };
}
#[cfg(not(windows))]
pub fn hold_window_mark() {}

/// Started as `PDFBrick --tray` (by Start with Windows): the window starts hidden, the tray icon shows.
pub fn started_in_tray(args: &[String]) -> bool { args.iter().any(|a| a == "--tray") }

/// Whether a second launch is only that, with no files: the window that is open then stays as it is, hidden or not.
pub fn only_signed_in(args: &[String], files: &[String]) -> bool { started_in_tray(args) && files.is_empty() }

pub fn start_hidden(app: &AppHandle) {
    if build(app).is_ok() { ON.store(true, Ordering::SeqCst); } else { show_main(app); }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_installer_looks_for_the_windows_own_mark() {
        /* R5C-04: setup counted `pdfbrick mcp` and command-line runs as "PDFBrick is open" */
        let hooks = include_str!("../windows/hooks.nsh");
        assert!(hooks.contains(&format!("w \"{WINDOW_MARK}\"")), "hooks.nsh opens the mark by this name");
        assert!(hooks.contains("WriteRegStr SHCTX \"${UNINSTKEY}\" \"WindowMark\" \"${VERSION}\""));
        assert!(include_str!("main.rs").contains("if !cli_run { tray::hold_window_mark(); }"));
    }
    #[test]
    fn the_menu_has_words_before_the_page_says_its_own() {
        assert_eq!([word(0), word(2)], ["Open PDFBrick", "Resume watching"]);
        *WORDS.lock().unwrap() = ["Ouvrir", "b", "c", "d", ""].map(String::from);
        assert_eq!([word(0), word(4)], ["Ouvrir", "paused"]);
        assert_eq!(tip(), "PDFBrick");
        *WORDS.lock().unwrap() = Default::default();
    }
    #[test]
    fn closing_hides_only_while_the_tray_is_on_and_quit_was_not_chosen() {
        ON.store(false, Ordering::SeqCst); QUIT.store(false, Ordering::SeqCst);
        assert!(!tray_hides());
        ON.store(true, Ordering::SeqCst);
        assert!(tray_hides());
        /* Quit chosen in the tray: closing ends PDFBrick; answered Cancel (tray_stay): it hides again */
        QUIT.store(true, Ordering::SeqCst);
        assert!(!tray_hides());
        tray_stay();
        assert!(tray_hides());
        ON.store(false, Ordering::SeqCst);
    }
    #[test]
    fn a_start_switched_off_in_windows_is_seen() {
        assert!(switched_off(&[3, 0, 0, 0]) && !switched_off(&[2, 0, 0, 0]) && !switched_off(&[]));
    }
    #[test]
    fn start_with_windows_starts_it_in_the_tray() {
        let a = |s: &[&str]| s.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        assert!(started_in_tray(&a(&["PDFBrick.exe", "--tray"])));
        assert!(!started_in_tray(&a(&["PDFBrick.exe", "--trayx", "tray"])));
        /* a second one leaves the open window alone, unless it brings a file */
        assert!(only_signed_in(&a(&["PDFBrick.exe", "--tray"]), &[]) && !only_signed_in(&a(&["PDFBrick.exe"]), &[]));
        assert!(!only_signed_in(&a(&["PDFBrick.exe", "--tray", "a.pdf"]), &a(&["a.pdf"])));
        assert_eq!(run_value(std::path::Path::new(r"C:\Program Files\PDFBrick\PDFBrick.exe")), r#""C:\Program Files\PDFBrick\PDFBrick.exe" --tray"#);
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    #[test]
    fn start_with_windows_is_refused_elsewhere() { assert!(set_autostart(true).is_err()); }
}
