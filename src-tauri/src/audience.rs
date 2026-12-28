//! The audience's window for Present with presenter view: a second window, for the projector or second screen, that
//! shows only the slide. It is PDFBrick's own page in audience mode; the presenter's window sends it each slide over
//! a BroadcastChannel. It has no rights of its own: no capability names it, and the app's commands answer only the main
//! window (main.rs).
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
    // (it does not take the keyboard: the presenter's clicker keeps working in the presenter's window)
    let mut b = tauri::WebviewWindowBuilder::new(&app, LABEL, url).title("PDFBrick").inner_size(960.0, 540.0).focused(false);
    // a second screen when there is one: the window opens there, filling it
    let main = app.get_webview_window("main");
    let here = main.as_ref().and_then(|m| m.current_monitor().ok().flatten());
    let other = other_screen(here.as_ref(), app.available_monitors().ok().unwrap_or_default(), |m| { let p = m.position(); (p.x, p.y) });
    if let Some(m) = &other {
        let p = m.position().to_logical::<f64>(m.scale_factor());
        b = b.position(p.x + 40.0, p.y + 40.0);
        #[cfg(not(target_os = "linux"))]
        { b = b.fullscreen(true); }
    } else {
        b = b.center();
    }
    let w = b.build().map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    if let Some(m) = &other { let p = m.position(); fill(&w, (p.x, p.y), m.scale_factor()); }
    let _ = w;
    Ok(())
}

/// Linux: a Wayland desktop takes no word on where a window goes, and full screen filled the presenter's own screen, over
/// the notes. Only the screen itself can be named: the one that starts at `at`. (No such screen any more: it stays a window.)
#[cfg(target_os = "linux")]
fn fill(w: &tauri::WebviewWindow, at: (i32, i32), scale: f64) {
    let here = w.clone();
    let _ = w.run_on_main_thread(move || {
        use gtk::prelude::*;
        let Ok(win) = here.gtk_window() else { return };
        let (display, Some(screen)) = (win.display(), GtkWindowExt::screen(&win)) else { return };
        let starts = |i: i32| display.monitor(i).map(|m| { let g = m.geometry(); ((g.x() as f64 * scale) as i32, (g.y() as f64 * scale) as i32) });
        if let Some(i) = (0..display.n_monitors()).find(|i| starts(*i) == Some(at)) { win.fullscreen_on_monitor(&screen, i); }
    });
}

/// The screen for the audience: the first one that is not the presenter's (screens are told apart by where they
/// start). None when the presenter's own screen is not known: never full screen over it.
fn other_screen<M>(here: Option<&M>, all: Vec<M>, at: impl Fn(&M) -> (i32, i32)) -> Option<M> {
    let h = at(here?);
    all.into_iter().find(|m| at(m) != h)
}

/// Closes the audience window, when it is open.
#[tauri::command]
pub fn close_audience(app: tauri::AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) { let _ = w.destroy(); }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_audience_goes_on_another_screen_only_when_the_presenters_is_known() {
        let at = |m: &(i32, i32)| *m;
        assert_eq!(other_screen(Some(&(0, 0)), vec![(0, 0), (1920, 0), (3840, 0)], at), Some((1920, 0)));
        /* one screen, or the presenter's not known: no other screen (the window opens in the middle, not full screen) */
        assert_eq!(other_screen(Some(&(0, 0)), vec![(0, 0)], at), None);
        assert_eq!(other_screen(None, vec![(0, 0), (1920, 0)], at), None);
        assert_eq!(other_screen(Some(&(0, 0)), vec![], at), None);
        assert_eq!(LABEL, "audience");
    }
}
