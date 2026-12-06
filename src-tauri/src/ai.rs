// The AI connection (Settings ▸ Intelligence): requests to a model the person chose, sent from here, not from the
// page. The page has no network (its content security policy allows none), so nothing it holds can leave by any other
// way. Keys are kept in the system's own keychain (Windows Credential Manager, macOS Keychain) and added here to each
// request: the page never reads one back. Only the providers named below, or a model on this PC or this network, can
// be reached.

const SERVICE: &str = "PDFBrick AI";
const MAX_BODY: usize = 4 * 1024 * 1024;
const MAX_REPLY: u64 = 8 * 1024 * 1024;

/// Where each provider may be reached, and how its key goes with a request.
fn provider(name: &str) -> Option<(&'static [&'static str], fn(ureq::Request, &str) -> ureq::Request)> {
    fn bearer(r: ureq::Request, k: &str) -> ureq::Request { r.set("Authorization", &format!("Bearer {k}")) }
    fn anthropic(r: ureq::Request, k: &str) -> ureq::Request { r.set("x-api-key", k).set("anthropic-version", "2023-06-01") }
    fn google(r: ureq::Request, k: &str) -> ureq::Request { r.set("x-goog-api-key", k) }
    match name {
        "openai" => Some((&["https://api.openai.com/"], bearer)),
        "anthropic" => Some((&["https://api.anthropic.com/"], anthropic)),
        "gemini" => Some((&["https://generativelanguage.googleapis.com/"], google)),
        /* a model on this PC or this network (Ollama, LM Studio…), or another service with an OpenAI-style API */
        "local" | "custom" => Some((&[], bearer)),
        _ => None,
    }
}

/// A local address: this PC, or a private network (10.x, 172.16–31.x, 192.168.x, fc00::/7). Read as the HTTP client
/// reads it, so a user name or password before the host (http://127.0.0.1@elsewhere/) cannot hide another host.
fn local(u: &url::Url) -> bool {
    use url::Host;
    if !matches!(u.scheme(), "http" | "https") || !u.username().is_empty() || u.password().is_some() { return false; }
    match u.host() {
        Some(Host::Domain(d)) => d.eq_ignore_ascii_case("localhost"),
        Some(Host::Ipv4(ip)) => ip.is_loopback() || ip.is_private(),
        Some(Host::Ipv6(ip)) => ip.is_loopback() || (ip.segments()[0] & 0xfe00) == 0xfc00,
        None => false,
    }
}

/// The address to send to, checked, or None when this provider may not be reached there.
fn allowed(name: &str, url: &str) -> Option<url::Url> {
    if self::provider(name).is_none() || url.len() > 2048 || url.chars().any(|c| c.is_control() || c == ' ' || c == '\\') { return None; }
    let u = url::Url::parse(url).ok()?;
    let plain = u.username().is_empty() && u.password().is_none();
    let host = |h: &str| u.scheme() == "https" && plain && u.host_str() == Some(h) && u.port().is_none();
    let ok = match name {
        "openai" => host("api.openai.com"),
        "anthropic" => host("api.anthropic.com"),
        "gemini" => host("generativelanguage.googleapis.com"),
        "local" => local(&u),
        "custom" => (u.scheme() == "https" && plain && u.host().is_some()) || local(&u),
        _ => false,
    };
    ok.then_some(u)
}

/// Whether this system has a keychain PDFBrick keeps keys in (Windows Credential Manager, macOS Keychain).
const KEYCHAIN: bool = cfg!(any(windows, target_os = "macos"));

#[tauri::command]
pub async fn ai_save_key(provider: String, key: String) -> Result<(), String> {
    if self::provider(&provider).is_none() { return Err("Unknown provider.".into()); }
    if !KEYCHAIN { return Err("This system has no keychain PDFBrick can keep a key in.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let entry = keyring::Entry::new(SERVICE, &provider).map_err(|e| e.to_string())?;
        let key = key.trim();
        if key.is_empty() { return match entry.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(()), Err(e) => Err(e.to_string()) }; }
        if key.len() > 512 || key.chars().any(|c| c.is_control() || c == ' ') { return Err("That does not look like a key.".into()); }
        entry.set_password(key).map_err(|e| format!("The key could not be kept in the system keychain: {e}"))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn ai_has_key(provider: String) -> bool {
    if self::provider(&provider).is_none() || !KEYCHAIN { return false; }
    tauri::async_runtime::spawn_blocking(move || keyring::Entry::new(SERVICE, &provider).and_then(|e| e.get_password()).map(|k| !k.is_empty()).unwrap_or(false)).await.unwrap_or(false)
}

/// One request to the chosen model: the page's JSON body, sent with the key from the keychain. The reply's text.
#[tauri::command]
pub async fn ai_request(provider: String, url: String, body: String, method: Option<String>) -> Result<String, String> {
    let Some(target) = allowed(&provider, &url) else { return Err(if provider == "local" { "Only a model on this PC or this network can be used in Local AI mode.".into() } else { "PDFBrick only sends to the provider you chose.".into() }) };
    if body.len() > MAX_BODY { return Err("The text is too long to send.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let (_, sign) = self::provider(&provider).unwrap();
        let key = keyring::Entry::new(SERVICE, &provider).and_then(|e| e.get_password()).ok();
        if key.is_none() && !matches!(provider.as_str(), "local" | "custom") { return Err("No key is saved for this provider. Add it in Settings ▸ Intelligence.".to_string()); }
        let agent = ureq::AgentBuilder::new().timeout_connect(std::time::Duration::from_secs(10)).timeout(std::time::Duration::from_secs(180)).redirects(0).build();
        let get = method.as_deref() == Some("GET");
        /* (the address as checked, parsed once: the host checked is the host reached) */
        let mut req = if get { agent.request_url("GET", &target) } else { agent.request_url("POST", &target).set("Content-Type", "application/json") };
        if let Some(k) = key.as_deref() { req = sign(req, k); }
        match if get { req.call() } else { req.send_string(&body) } {
            Ok(r) => {
                let mut b = Vec::new();
                std::io::Read::read_to_end(&mut std::io::Read::take(r.into_reader(), MAX_REPLY + 1), &mut b).map_err(|e| e.to_string())?;
                if b.len() as u64 > MAX_REPLY { return Err("The model's answer was too large.".to_string()); }
                String::from_utf8(b).map_err(|_| "The model's answer was not text.".to_string())
            }
            Err(ureq::Error::Status(code, r)) => {
                let text = r.into_string().unwrap_or_default();
                let short: String = text.chars().take(400).collect();
                Err(match code { 401 | 403 => "The key was refused. Check it in Settings ▸ Intelligence.".to_string(), 429 => "The provider says too many requests, or the account is out of credit. Try again later.".to_string(), _ => format!("The model answered {code}: {short}") })
            }
            Err(e) => Err(if provider == "local" { format!("The local model did not answer ({e}). Is it running?") } else { format!("Could not reach the provider: {e}") }),
        }
    }).await.map_err(|e| e.to_string())?
}

/// Where this PDFBrick is, for an AI app's MCP settings (pdfbrick mcp).
#[tauri::command]
pub fn ai_exe_path() -> String { std::env::current_exe().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default() }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_where_allowed() {
        let ok = |p: &str, u: &str| allowed(p, u).is_some();
        assert!(ok("openai", "https://api.openai.com/v1/chat/completions"));
        assert!(!ok("openai", "https://api.openai.com.evil.test/v1"));
        assert!(!ok("openai", "https://api.openai.com@evil.test/v1"));
        assert!(!ok("openai", "http://api.openai.com/v1"));
        assert!(!ok("anthropic", "https://api.openai.com/v1/messages"));
        assert!(ok("local", "http://localhost:11434/v1/chat/completions"));
        assert!(ok("local", "http://192.168.1.20:1234/v1/chat/completions"));
        assert!(ok("local", "http://[::1]:8080/v1"));
        assert!(!ok("local", "http://example.com/v1"));
        assert!(!ok("local", "http://localhost.evil.test/v1"));
        for u in ["http://127.0.0.1:80@evil.example/v1", "http://localhost:x@evil.example/", "http://192.168.1.1:@evil.example/", "http://[::1]@evil.example/", "http://[::1]:pw@evil.example/"] { assert!(!ok("local", u), "{u}"); }
        assert!(ok("custom", "https://my.server.test/v1/chat/completions"));
        assert!(!ok("custom", "http://my.server.test/v1"));
        assert!(!ok("custom", "https://user@my.server.test/v1"));
        assert!(!ok("nope", "https://api.openai.com/"));
    }
}
