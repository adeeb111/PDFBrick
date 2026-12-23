// A web page shown the way it looks when its own scripts draw it (Web Studio's "Show the page"). The app's own window
// lets no script but its own run, so the page is given from an address of its own, pbpage, into a frame with no rights:
// the frame is walled off from the app (sandboxed, another origin), and the rules sent with the page let nothing be
// loaded or sent: no internet, no files, no forms. It is kept in memory only, one page at a time, and shown only when
// the person presses the button.

use std::sync::Mutex;
use tauri::http::{header, Response, StatusCode};
use tauri::ipc::{InvokeBody, Request};

static PAGE: Mutex<Option<(u64, Vec<u8>)>> = Mutex::new(None);
const MOST: usize = 80 * 1024 * 1024;

/// What the page may do: draw itself, with what is in it. `sandbox` stands here too, so the page has no rights
/// even if it were opened outside the frame.
pub const RULES: &str = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' data: blob:; style-src 'unsafe-inline' data:; img-src data: blob:; media-src data: blob:; font-src data:; worker-src blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts";

/// The page to show next (the request's body); answers with its number. Empty: the one before is let go.
#[tauri::command]
pub fn show_page(request: Request<'_>) -> Result<u64, String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("No page was given.".into()) };
    if bytes.len() > MOST { return Err("This page is too large to show.".into()); }
    let mut page = PAGE.lock().unwrap_or_else(|e| e.into_inner());
    if bytes.is_empty() { *page = None; return Ok(0); }
    let id = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_micros() as u64).unwrap_or(1);
    *page = Some((id, bytes.clone()));
    Ok(id)
}

/// Opens a web page the person chose in the PC's own web browser.
#[tauri::command]
pub fn open_page(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let file = std::fs::canonicalize(&path).map_err(|_| "The file was not found. It may have been moved or deleted.".to_string())?;
    let page = matches!(file.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("html" | "htm"));
    if !page || !file.is_file() || !crate::files::chosen(&app, &file) { return Err("Only a web page you opened can be shown in the browser.".into()); }
    #[cfg(windows)]
    let opened = crate::files::open_shell(&crate::mcp::usual(&file));
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&file).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let opened = std::process::Command::new("xdg-open").arg(&file).spawn();
    opened.map(|_| ()).map_err(|e| format!("The page could not be opened: {e}"))
}

/// Answers pbpage addresses: the page kept under that number, and nothing else.
pub fn answer(path: &str) -> Response<Vec<u8>> {
    let page = PAGE.lock().unwrap_or_else(|e| e.into_inner());
    let found = page.as_ref().filter(|(id, _)| path.trim_matches('/') == id.to_string()).map(|(_, b)| b.clone());
    let (status, body) = match found { Some(b) => (StatusCode::OK, b), None => (StatusCode::NOT_FOUND, vec![]) };
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
        .header(header::CONTENT_SECURITY_POLICY, RULES)
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::REFERRER_POLICY, "no-referrer")
        .header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=()")
        .body(body)
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_page_given_is_answered_and_with_its_rules() {
        *PAGE.lock().unwrap() = Some((42, b"<p>hi".to_vec()));
        let ok = answer("/42");
        assert_eq!((ok.status(), ok.body().as_slice()), (StatusCode::OK, &b"<p>hi"[..]));
        let rules = ok.headers()[header::CONTENT_SECURITY_POLICY].to_str().unwrap();
        for r in ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "sandbox allow-scripts"] { assert!(rules.contains(r), "{r}"); }
        assert!(!rules.contains("allow-same-origin") && !rules.contains("http"));
        for bad in ["/41", "/", "/42/../x", "/index.html"] { assert_eq!(answer(bad).status(), StatusCode::NOT_FOUND, "{bad}"); }
    }
}
