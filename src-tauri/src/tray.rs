// The tray runner (off unless the person turns it on, from a watched folder): while it is on, closing the window hides
// it instead of quitting, so watched folders keep running, and a PDFBrick icon in the tray opens the window, pauses or
// resumes watching, or quits. "Start with Windows" adds PDFBrick --tray to the person's own Run key (no administrator
// rights): it starts with the window hidden and the tray icon showing. Nothing else runs in the background.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

pub static ON: AtomicBool = AtomicBool::new(false);
static PAUSED: AtomicBool = AtomicBool::new(false);
const ID: &str = "pdfbrick-tray";

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); }
}

fn build(app: &AppHandle) -> tauri::Result<()> {
    if app.tray_by_id(ID).is_some() { return Ok(()); }
    let open = MenuItem::with_id(app, "tray-open", "Open PDFBrick", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "tray-pause", if PAUSED.load(Ordering::SeqCst) { "Resume watching" } else { "Pause watching" }, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "tray-quit", "Quit PDFBrick", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &pause, &quit])?;
    let mut b = TrayIconBuilder::with_id(ID).tooltip("PDFBrick: watching folders").menu(&menu).show_menu_on_left_click(false)
        .on_menu_event(move |app, e| match e.id().as_ref() {
            "tray-open" => show_main(app),
            "tray-pause" => {
                let now = !PAUSED.load(Ordering::SeqCst);
                PAUSED.store(now, Ordering::SeqCst);
                let _ = pause.set_text(if now { "Resume watching" } else { "Pause watching" });
                if let Some(t) = app.tray_by_id(ID) { let _ = t.set_tooltip(Some(if now { "PDFBrick: watching paused" } else { "PDFBrick: watching folders" })); }
                let _ = app.emit_to("main", "tray-pause", now);
            }
            "tray-quit" => { ON.store(false, Ordering::SeqCst); app.exit(0); }
            _ => {}
        })
        .on_tray_icon_event(|t, e| { if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { show_main(t.app_handle()); } });
    if let Some(icon) = app.default_window_icon() { b = b.icon(icon.clone()); }
    b.build(app)?;
    Ok(())
}

/// Turns the tray runner on or off (the page asks once, from a watched folder, and keeps the answer).
#[tauri::command]
pub fn set_tray(app: AppHandle, on: bool) -> Result<(), String> {
    ON.store(on, Ordering::SeqCst);
    if on { build(&app).map_err(|e| e.to_string()) } else { let _ = app.remove_tray_by_id(ID); Ok(()) }
}

/// Start with Windows (the person's own Run key; nothing for all users, no administrator rights).
#[tauri::command]
pub fn set_autostart(on: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
        let mut c = std::process::Command::new("reg");
        if on { c.args(["add", key, "/v", "PDFBrick", "/t", "REG_SZ", "/d", &format!("\"{}\" --tray", exe.display()), "/f"]); }
        else { c.args(["delete", key, "/v", "PDFBrick", "/f"]); }
        use std::os::windows::process::CommandExt;
        let out = c.creation_flags(0x0800_0000).output().map_err(|e| e.to_string())?; /* no console window */
        if !out.status.success() && on { return Err(String::from_utf8_lossy(&out.stderr).trim().to_string()); }
        Ok(())
    }
    #[cfg(not(windows))]
    { let _ = on; Err("Starting with the computer is set up in the Windows app.".into()) }
}

/// Started as `PDFBrick --tray` (by Start with Windows): the window starts hidden, the tray icon shows.
pub fn started_in_tray(args: &[String]) -> bool { args.iter().any(|a| a == "--tray") }

pub fn start_hidden(app: &AppHandle) {
    ON.store(true, Ordering::SeqCst);
    let _ = build(app);
}
