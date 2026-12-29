//! PDFBrick's side of a rights server (the pdfbrick-rights repository): asking it for a document's key, and keeping an
//! offline licence in the computer's own password store. Nothing here runs by itself: the page asks only after the person
//! chose the server. Addresses are https, or http on this computer only; a redirect is never followed, so a password or
//! a session goes to no other place than the one shown.
use serde_json::{json, Value};
use std::io::Read;
use std::time::Duration;

const SERVICE: &str = "PDFBrick Rights";
const MAX: u64 = 8 * 1024 * 1024;

/// The server's address in its plain form (scheme, host and port), or why it is not taken.
fn server_of(address: &str) -> Result<String, String> {
    const NOT: &str = "This is not the address of a rights server. It starts with https://.";
    let u = tauri::Url::parse(address.trim()).map_err(|_| NOT)?;
    if address.len() > 300 || !u.username().is_empty() || u.password().is_some() || !matches!(u.path(), "" | "/") || u.query().is_some() || u.fragment().is_some() { return Err(NOT.into()); }
    let host = u.host_str().unwrap_or_default();
    let here = matches!(host, "localhost" | "127.0.0.1" | "[::1]");
    match u.scheme() { "https" if !host.is_empty() => {} "http" if here => {} _ => return Err(NOT.into()) }
    Ok(u.origin().ascii_serialization())
}
/// Only the calls the app makes, so nothing else on a server is ever reached.
fn call_ok(path: &str) -> bool {
    let id = |s: &str| s.len() == 36 && s.chars().all(|c| c.is_ascii_hexdigit() || c == '-');
    match path.split('/').collect::<Vec<_>>()[..] {
        ["about" | "login" | "logout" | "me" | "docs" | "groups" | "still"] => true,
        ["sso", "app" | "wait"] => true,
        ["docs", d] => id(d),
        ["docs", d, "open" | "check" | "people" | "revoke" | "log"] => id(d),
        _ => false,
    }
}

/// Asks the server. The answer is its status and what it said; status 0 when it could not be reached.
#[tauri::command]
pub async fn rights_call(server: String, method: String, path: String, body: Option<Value>, token: Option<String>) -> Result<Value, String> {
    let server = server_of(&server)?;
    if !call_ok(&path) || !matches!(method.as_str(), "GET" | "POST" | "PATCH") { return Err("Unknown request.".into()); }
    if token.as_ref().is_some_and(|t| t.len() > 100 || !t.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')) { return Err("Unknown request.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let text = body.as_ref().map(|b| b.to_string());
        if text.as_ref().is_some_and(|t| t.len() > 256 * 1024) { return Err("Unknown request.".into()); }
        let agent = ureq::AgentBuilder::new().timeout_connect(Duration::from_secs(8)).timeout(Duration::from_secs(25)).redirects(0).build();
        let mut req = agent.request(&method, &format!("{server}/api/{path}"));
        if let Some(t) = &token { req = req.set("Authorization", &format!("Bearer {t}")); }
        let got = match &text { Some(b) => req.set("Content-Type", "application/json").send_string(b), None => req.call() };
        let (status, r) = match got {
            Ok(r) => (r.status(), r),
            Err(ureq::Error::Status(code, r)) => (code, r),
            Err(e) => return Ok(json!({ "status": 0, "body": { "code": "unreachable", "message": e.to_string() } })),
        };
        let mut b = Vec::new();
        /* (cut off half-way is as good as not reached) */
        if let Err(e) = r.into_reader().take(MAX + 1).read_to_end(&mut b) { return Ok(json!({ "status": 0, "body": { "code": "unreachable", "message": e.to_string() } })); }
        if b.len() as u64 > MAX { return Err("The server's answer is too large.".into()); }
        /* (a sign-in page of a network in between, or another kind of server, answers with something else than JSON) */
        match serde_json::from_slice::<Value>(&b) {
            Ok(v) if v.is_object() => Ok(json!({ "status": status, "body": v })),
            _ => Ok(json!({ "status": 0, "body": { "code": "unreachable", "message": "The answer is not from a rights server." } })),
        }
    }).await.map_err(|e| e.to_string())?
}

/// The names licences are kept under: a document's id, or the device's own number.
fn name_ok(name: &str) -> bool { !name.is_empty() && name.len() <= 64 && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') }

/// Keeps a licence (none: takes it away) in the system's password store. False when it could not be kept past this session.
#[tauri::command]
pub async fn rights_keep(name: String, value: Option<String>) -> Result<bool, String> {
    /* (Windows' store takes 2560 bytes, two for each letter) */
    if !name_ok(&name) || value.as_ref().is_some_and(|v| v.is_empty() || v.encode_utf16().count() > 1270) { return Err("This licence cannot be kept.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "linux")]
        {
            use crate::linux::keys::{forget, save, Kept};
            let name = format!("rights-{name}");
            return match value { Some(v) => Ok(save(&name, &v) != Kept::Session), None => forget(&name).map(|_| true) };
        }
        #[cfg(not(target_os = "linux"))]
        {
            let e = keyring::Entry::new(SERVICE, &name).map_err(|e| e.to_string())?;
            match value {
                Some(v) => e.set_password(&v).map(|()| true).map_err(|e| format!("The licence could not be kept: {e}")),
                None => match e.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(true), Err(e) => Err(e.to_string()) },
            }
        }
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn rights_kept(name: String) -> Option<String> {
    if !name_ok(&name) { return None; }
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "linux")]
        { crate::linux::keys::get(&format!("rights-{name}")) }
        #[cfg(not(target_os = "linux"))]
        { keyring::Entry::new(SERVICE, &name).and_then(|e| e.get_password()).ok() }
    }).await.ok().flatten()
}
/// What this computer is called, for the list of devices its person sees.
#[tauri::command]
pub fn rights_device() -> String {
    std::env::var("COMPUTERNAME").or_else(|_| std::fs::read_to_string("/etc/hostname")).map(|n| n.trim().chars().take(60).collect()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_a_safe_address_and_the_known_calls() {
        for (a, ok) in [("https://rights.example/", Some("https://rights.example")), ("https://rights.example:8443", Some("https://rights.example:8443")), ("http://127.0.0.1:8750", Some("http://127.0.0.1:8750")), ("http://[::1]:8750", Some("http://[::1]:8750")),
            ("http://rights.example", None), ("http://127.0.0.1.evil.example", None), ("https://a:b@rights.example", None), ("https://rights.example/path", None), ("https://rights.example/?x", None), ("ftp://rights.example", None), ("file:///c:/x", None), ("", None)] {
            assert_eq!(server_of(a).ok().as_deref(), ok, "{a}");
        }
        let id = "00000000-0000-0000-0000-000000000000";
        assert!(call_ok("login") && call_ok("sso/wait") && !call_ok("sso/answer") && call_ok(&format!("docs/{id}/open")));
        for p in ["", "users", "../x", "docs/x/open", "docs/00000000-0000-0000-0000-000000000000/../x", "login?x"] { assert!(!call_ok(p), "{p}"); }
        assert!(name_ok(id) && !name_ok("a/b") && !name_ok(""));
    }
}
