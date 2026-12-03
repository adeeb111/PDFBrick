//! The audience's window for Present with presenter view: a second window, for the projector or second screen, that
//! shows only the slide. It is PDFBrick's own page in audience mode; the presenter's window sends it each slide over
//! a BroadcastChannel. It has no rights of its own (no capability names it): it can call nothing here.
use tauri::Manager;

const LABEL: &str = "audience";

/// Opens the audience window (or brings it forward), on another screen when there is one.
#[tauri::command]
pub fn open_audience(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.set_focus();
        return Ok(());
    }
    let url = tauri::WebviewUrl::App("index.html?audience=1".into());
    let mut b = tauri::WebviewWindowBuilder::new(&app, LABEL, url).title("PDFBrick").inner_size(960.0, 540.0);
    // a second screen when there is one: the window opens there, filling it
    let main = app.get_webview_window("main");
    let here = main.as_ref().and_then(|m| m.current_monitor().ok().flatten());
    let other = app.available_monitors().ok().unwrap_or_default().into_iter().find(|m| here.as_ref().is_none_or(|h| h.position() != m.position()));
    if let Some(m) = &other {
        let p = m.position().to_logical::<f64>(m.scale_factor());
        b = b.position(p.x + 40.0, p.y + 40.0).fullscreen(true);
    } else {
        b = b.center();
    }
    b.build().map(|_| ()).map_err(|e| e.to_string())
}

/// Closes the audience window, when it is open.
#[tauri::command]
pub fn close_audience(app: tauri::AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) { let _ = w.destroy(); }
}
