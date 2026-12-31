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

/// Checks the spelling of what is written in this language ("fr"), with the system's dictionaries; whether there is one.
/// WebView2 does it by itself; WebKitGTK checks nothing until it is told to, and knows one language for the whole window.
#[tauri::command]
pub async fn spell_in(app: tauri::AppHandle, lang: String) -> Result<bool, String> {
    #[cfg(target_os = "linux")]
    {
        use tauri::Manager;
        if lang.is_empty() || lang.len() > 8 || !lang.bytes().all(|b| b.is_ascii_lowercase()) { return Err("Not a language.".into()); }
        let dictionary = dictionary(&lang, &["/usr/share/hunspell", "/usr/share/myspell", "/usr/share/myspell/dicts"], &std::env::var("LANG").unwrap_or_default()).unwrap_or(lang);
        let (tell, told) = std::sync::mpsc::channel();
        app.get_webview_window("main").ok_or("There is no window.")?.with_webview(move |w| {
            use webkit2gtk::{WebContextExt, WebViewExt};
            let known = w.inner().context().is_some_and(|c| {
                c.set_spell_checking_languages(&[&dictionary]);
                /* (those it found a dictionary for) */
                let known = !c.spell_checking_languages().is_empty();
                c.set_spell_checking_enabled(known);
                known
            });
            let _ = tell.send(known);
        }).map_err(|e| e.to_string())?;
        crate::limits::within(crate::limits::LOOK, Err("The window does not answer.".into()), move || told.recv().map_err(|e| e.to_string())).await
    }
    #[cfg(not(target_os = "linux"))]
    { let _ = (app, lang); Ok(true) }
}
/// The dictionary for a language among those installed ("fr" or "fr_CA"): the one of the person's own country, else the
/// language's usual one, else the first.
#[cfg(target_os = "linux")]
fn dictionary(lang: &str, places: &[&str], own: &str) -> Option<String> {
    let mut all: Vec<String> = places.iter().flat_map(|p| std::fs::read_dir(p).into_iter().flatten().flatten()).filter_map(|e| Some(e.file_name().to_str()?.strip_suffix(".dic")?.to_string())).filter(|n| n == lang || n.strip_prefix(lang).is_some_and(|r| r.len() == 3 && r.starts_with('_'))).collect();
    all.sort();
    let usual = match lang { "en" => "en_US".to_string(), "ar" => "ar".into(), "bn" => "bn_BD".into(), l => format!("{l}_{}", l.to_uppercase()) };
    [own.split(['.', '@']).next().unwrap_or("").to_string(), usual].into_iter().find(|n| all.contains(n)).or_else(|| all.into_iter().next())
}

/// Opens a web page the person chose in the PC's own web browser.
#[tauri::command]
pub fn open_page(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let file = std::fs::canonicalize(&path).map_err(|_| "The file was not found. It may have been moved or deleted.".to_string())?;
    let page = matches!(file.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("html" | "htm"));
    if !page || !file.is_file() || !crate::files::chosen(&app, &file) { return Err("Only a web page you opened can be shown in the browser.".into()); }
    #[cfg(windows)]
    let opened = crate::files::open_shell(&crate::paths::usual(&file));
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&file).spawn();
    #[cfg(target_os = "linux")]
    let opened = crate::linux::open(&file);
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
    #[cfg(target_os = "linux")]
    #[test]
    fn a_language_has_the_dictionary_of_the_persons_country_first() {
        let d = std::env::temp_dir().join(format!("pdfbrick-words-{}", crate::runs::new_name()));
        std::fs::create_dir_all(&d).unwrap();
        for n in ["fr_BE.dic", "fr_CA.dic", "fr_FR.dic", "fr_FR.aff", "en_AU.dic", "eng.dic"] { std::fs::write(d.join(n), "").unwrap(); }
        let is = |l: &str, own: &str| dictionary(l, &["/none", d.to_str().unwrap()], own);
        assert_eq!((is("fr", "fr_CA.UTF-8").as_deref(), is("fr", "en_US.UTF-8").as_deref(), is("en", "C").as_deref(), is("bn", "")), (Some("fr_CA"), Some("fr_FR"), Some("en_AU"), None));
        std::fs::remove_dir_all(&d).unwrap();
    }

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
