// The AI connection (Settings ▸ Intelligence): requests to a model the person chose, sent from here, not from the
// page. The page has no network (its content security policy allows none), so nothing it holds can leave by any other
// way. It gives a model, an instruction and a text; the request is written here, so it holds those and nothing else, and
// unless the model is on this PC the person sees them in a window of PDFBrick's own and presses Send there: the page
// cannot answer for them (that window's commands answer it alone, main.rs). Keys are kept in the system's own keychain
// (Windows Credential Manager, macOS Keychain) and added here: the page never reads one back. Only the providers named
// below, or a model on this PC or this network, can be reached.

use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub(crate) const SERVICE: &str = "PDFBrick AI";
const MAX_BODY: usize = 4 * 1024 * 1024;
const MAX_REPLY: u64 = 8 * 1024 * 1024;
/// The most an answer may be, in tokens, for every provider (a model that would go on is cut off and says so).
const MAX_OUT: u32 = 4096;
/// A whole file written at once (New, From a sentence).
const MAX_LONG: u32 = 16_384;
fn longer(body: &mut Value) {
    for k in ["max_tokens", "max_completion_tokens"] { if body.get(k).is_some() { body[k] = json!(MAX_LONG); } }
    if let Some(g) = body.get_mut("generationConfig") { g["maxOutputTokens"] = json!(MAX_LONG); }
}

/// local: a model on this PC or this network (Ollama, LM Studio…); custom: another service with an OpenAI-style API.
const PROVIDERS: [&str; 5] = ["openai", "anthropic", "gemini", "local", "custom"];
fn known(name: &str) -> bool { PROVIDERS.contains(&name) }

/// The key as each provider wants it.
fn sign(name: &str, r: ureq::Request, k: &str) -> ureq::Request {
    match name {
        "anthropic" => r.set("x-api-key", k).set("anthropic-version", "2023-06-01"),
        "gemini" => r.set("x-goog-api-key", k),
        _ => r.set("Authorization", &format!("Bearer {k}")),
    }
}

/// A local address: this PC, or a private network (10.x, 172.16–31.x, 192.168.x, fc00::/7). Read as the HTTP client
/// reads it, so a user name or password before the host (http://127.0.0.1@elsewhere/) cannot hide another host.
fn local(u: &url::Url) -> bool {
    use url::Host;
    if !matches!(u.scheme(), "http" | "https") { return false; }
    this_pc(u) || match u.host() {
        Some(Host::Ipv4(ip)) => ip.is_private(),
        Some(Host::Ipv6(ip)) => (ip.segments()[0] & 0xfe00) == 0xfc00,
        _ => false,
    }
}
/// A name on the network (ollama.local, mynas): taken for a Local or Custom model, looked up when the request is made
/// and used only if every address it has is on this PC or the network (`lan_addresses`). It leaves this PC, so what
/// goes there is shown first and a key never goes over http (round 3, H1-19).
fn lan_name(u: &url::Url) -> bool {
    matches!(u.scheme(), "http" | "https") && matches!(u.host(), Some(url::Host::Domain(d)) if !d.eq_ignore_ascii_case("localhost"))
}
/// Whether a request's name must lead only to this PC or the network: a Local model's, or a Custom one's over http.
fn lan_only(provider: &str, target: &url::Url) -> bool { typed(provider) && lan_name(target) && (provider == "local" || target.scheme() == "http") }
/// An address on this PC or the network: loopback, private (10.x, 172.16–31.x, 192.168.x, fc00::/7) or link-local.
fn private_ip(ip: std::net::IpAddr) -> bool {
    use std::net::IpAddr;
    match ip {
        IpAddr::V4(a) => a.is_private() || a.is_loopback() || a.is_link_local(),
        IpAddr::V6(a) => a.to_ipv4_mapped().is_some_and(|m| private_ip(IpAddr::V4(m))) || a.is_loopback() || (a.segments()[0] & 0xfe00) == 0xfc00 || (a.segments()[0] & 0xffc0) == 0xfe80,
    }
}
const OUTSIDE: &str = "that name leads outside this PC and your network";
/// A name's addresses, kept only when every one is on this PC or the network: one public address and none is used.
fn lan_addresses(found: Vec<std::net::SocketAddr>) -> std::io::Result<Vec<std::net::SocketAddr>> {
    if !found.is_empty() && found.iter().all(|a| private_ip(a.ip())) { return Ok(found); }
    Err(std::io::Error::other(OUTSIDE))
}
/// This PC itself, not another on its network: what goes there does not leave the computer.
fn this_pc(u: &url::Url) -> bool {
    use url::Host;
    match u.host() {
        Some(Host::Domain(d)) => d.eq_ignore_ascii_case("localhost"),
        Some(Host::Ipv4(ip)) => ip.is_loopback(),
        Some(Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
}

/// Where a provider's requests go: its own address, or for a local or custom model the one the person typed, checked.
/// It holds no name, password, question mark or anchor: a request's place is this and a name `question` adds.
fn base(name: &str, address: &str) -> Option<url::Url> {
    let s = match name {
        "openai" => "https://api.openai.com/v1",
        "anthropic" => "https://api.anthropic.com/v1",
        "gemini" => "https://generativelanguage.googleapis.com/v1beta",
        "local" | "custom" => address.trim_end_matches('/'),
        _ => return None,
    };
    if s.len() > 300 || s.chars().any(|c| c.is_control() || c == ' ' || c == '\\') { return None; }
    let u = url::Url::parse(s).ok()?;
    if u.query().is_some() || u.fragment().is_some() || !u.username().is_empty() || u.password().is_some() { return None; }
    (local(&u) || (typed(name) && lan_name(&u)) || (name != "local" && u.scheme() == "https" && u.host().is_some())).then_some(u)
}
/// A place under `base`, each part written so that it stays one part ("a/b" is not two).
fn under(base: &url::Url, parts: &[&str]) -> Option<url::Url> {
    let mut u = base.clone();
    u.path_segments_mut().ok()?.pop_if_empty().extend(parts);
    Some(u)
}

/// The whole request for one instruction and one text: where it goes and what it says.
fn question(name: &str, base: &url::Url, model: &str, system: &str, text: &str) -> Option<(url::Url, Value)> {
    Some(match name {
        "anthropic" => (under(base, &["messages"])?, json!({ "model": model, "max_tokens": MAX_OUT, "system": system, "messages": [{ "role": "user", "content": text }] })),
        "gemini" => (under(base, &["models", &format!("{model}:generateContent")])?, json!({ "systemInstruction": { "parts": [{ "text": system }] }, "contents": [{ "role": "user", "parts": [{ "text": text }] }], "generationConfig": { "maxOutputTokens": MAX_OUT } })),
        /* OpenAI names its limit max_completion_tokens (its newer models refuse max_tokens) */
        "openai" => (under(base, &["chat", "completions"])?, json!({ "model": model, "max_completion_tokens": MAX_OUT, "messages": [{ "role": "system", "content": system }, { "role": "user", "content": text }] })),
        /* a local model (Ollama, LM Studio, llama-server) and others with the same API: every answer has a limit */
        _ => (under(base, &["chat", "completions"])?, json!({ "model": model, "max_tokens": MAX_OUT, "messages": [{ "role": "system", "content": system }, { "role": "user", "content": text }] })),
    })
}

/// The answer held to a shape (a JSON schema), for a model with the OpenAI API (Ollama, llama-server, LM Studio and
/// OpenAI itself turn it into a grammar the model cannot step outside): the agent's flows can then only name real
/// bricks and settings. The others answer freely and the page checks the answer as before.
fn shaped(provider: &str, body: &mut Value, schema: Option<Value>) -> Result<(), String> {
    let Some(schema) = schema else { return Ok(()) };
    if schema.to_string().len() > 200_000 { return Err("The answer's shape is too large.".into()); }
    if !matches!(provider, "anthropic" | "gemini") {
        body["response_format"] = json!({ "type": "json_schema", "json_schema": { "name": "answer", "strict": false, "schema": schema } });
    }
    Ok(())
}

/// The key saved for a provider, in the system's keychain (Windows Credential Manager, macOS Keychain, and on Linux the
/// desktop's password store, linux.rs).
#[cfg(not(target_os = "linux"))]
fn saved_key(provider: &str) -> Option<String> { keyring::Entry::new(SERVICE, provider).and_then(|e| e.get_password()).ok() }
#[cfg(target_os = "linux")]
fn saved_key(provider: &str) -> Option<String> { crate::linux::keys::get(provider) }

#[cfg(not(target_os = "linux"))]
fn forget_key(provider: &str) -> Result<(), String> {
    let entry = keyring::Entry::new(SERVICE, provider).map_err(|e| e.to_string())?;
    match entry.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(()), Err(e) => Err(e.to_string()) }
}
#[cfg(target_os = "linux")]
use crate::linux::keys::forget as forget_key;

/// Saves a key (none: takes it away). False when it is (or was) kept only until PDFBrick closes (Linux with no password
/// store); "first" when the desktop made this account's first password store for it.
#[tauri::command]
pub async fn ai_save_key(provider: String, key: String) -> Result<Value, String> {
    if !known(&provider) { return Err("Unknown provider.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let key = key.trim();
        #[cfg(target_os = "linux")]
        if key.is_empty() { return forget_key(&provider).map(Value::from); }
        #[cfg(not(target_os = "linux"))]
        if key.is_empty() { return forget_key(&provider).map(|()| Value::from(true)); }
        if key.len() > 512 || key.chars().any(|c| c.is_control() || c == ' ') { return Err("That does not look like a key.".into()); }
        #[cfg(target_os = "linux")]
        { use crate::linux::keys::{save, Kept}; return Ok(match save(&provider, key) { Kept::Store => true.into(), Kept::FirstStore => "first".into(), Kept::Session => false.into() }); }
        #[cfg(not(target_os = "linux"))]
        keyring::Entry::new(SERVICE, &provider).map_err(|e| e.to_string())?.set_password(key).map(|()| Value::from(true)).map_err(|e| format!("The key could not be kept in the system keychain: {e}"))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn ai_has_key(provider: String) -> Result<bool, String> {
    if !known(&provider) { return Ok(false); }
    /* (a store that does not answer has not said that there is no key) */
    #[cfg(target_os = "linux")]
    let look = move || crate::linux::keys::look(&provider);
    #[cfg(not(target_os = "linux"))]
    let look = move || Some(saved_key(&provider).is_some_and(|k| !k.is_empty()));
    tauri::async_runtime::spawn_blocking(look).await.unwrap_or(Some(false)).ok_or_else(|| "The password store does not answer.".into())
}

/// The addresses the person allowed for Local and Custom AI, in the app's data folder, whole (another path on the same
/// host is another address: a path can carry words too).
fn approved_store(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join("ai-addresses.json"))
}
/// Held while the person is asked, so two requests at once ask once.
static ASKING: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Whether the person allowed this address. A Local or Custom address can be anything the page names, so the first
/// request to each one asks in a window of the system's own, which the page cannot answer: without it, a script in the
/// page could send the Custom key anywhere, or read pages on the local network. The text is agreed to apart (`agreed`).
/// What is allowed: an address for one provider and one key (or none). Allowing http://192.168.1.5 for Local AI with no
/// key does not let a Custom provider's key be sent there, and a new key asks again.
fn grant(provider: &str, address: &str, key: Option<&str>) -> String {
    /* (the whole SHA-256: two keys cannot be made to look alike, as 32 bits could, PB-A17) */
    let fp = key.filter(|k| !k.is_empty()).map(|k| { use sha2::Digest; let h = sha2::Sha256::digest(format!("PDFBrick AI key\0{provider}\0{k}")); format!("key {}", h.iter().map(|b| format!("{b:02x}")).collect::<String>()) }).unwrap_or_else(|| "no key".into());
    format!("{address} · {provider} · {fp}")
}
/// An address allowed with a key by an older PDFBrick, which told keys apart by 32 bits: it says nothing now, so it
/// leaves the list and that address asks again.
fn outdated(entry: &str) -> bool { entry.rsplit_once(" · key ").is_some_and(|(_, k)| k.len() != 64) }
/// Allowed in this session when the list could not be saved (asked again next time, never allowed silently for good).
static SESSION: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());
/// The list, written whole to a new file and then put in place: a crash mid-write never leaves half a list.
fn save_list(store: &std::path::Path, list: &[String]) -> Result<(), String> {
    let tmp = store.with_extension("json.part");
    std::fs::write(&tmp, serde_json::to_string(list).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, store).map_err(|e| { let _ = std::fs::remove_file(&tmp); e.to_string() })
}

fn approved(app: &tauri::AppHandle, provider: &str, u: &url::Url) -> bool {
    let address = u.as_str().trim_end_matches('/').to_string();
    let _g = ASKING.lock().unwrap_or_else(|e| e.into_inner());
    let store = approved_store(app);
    let mut list: Vec<String> = store.as_ref().and_then(|s| std::fs::read_to_string(s).ok()).and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    list.retain(|e| !outdated(e));
    let saved = saved_key(provider).filter(|k| !k.is_empty());
    let entry = grant(provider, &address, saved.as_deref());
    if list.contains(&entry) || SESSION.lock().map(|s| s.contains(&entry)).unwrap_or(false) { return true; }
    use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind};
    let plain = if u.scheme() == "http" && !this_pc(u) { "\n\nThis address is not encrypted (http): others on the network could read what is sent. A key is never sent to it." } else { "" };
    let key = if saved.is_some() && plain.is_empty() { " The key you saved for it goes there too." } else { "" };
    let yes = crate::files::question(app, format!("Let PDFBrick send text to {address} ({provider})?{key}{plain}\n\nSay yes only if this is the AI model you set up in Settings ▸ Intelligence."))
        .title("PDFBrick")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom("Allow".into(), "Don't allow".into()))
        .blocking_show();
    if yes {
        list.push(entry.clone());
        if list.len() > 50 { list.remove(0); }
        let kept = store.as_deref().ok_or_else(|| "no data folder".to_string()).and_then(|s| save_list(s, &list));
        /* not saved: allowed for this session only, and said where it can be seen (the app's log) */
        if let Err(e) = kept { eprintln!("PDFBrick: the allowed AI address could not be saved ({e}); it is allowed until PDFBrick closes."); if let Ok(mut s) = SESSION.lock() { s.push(entry); } }
    }
    yes
}

fn allowed_list(app: &tauri::AppHandle) -> Vec<String> { approved_store(app).and_then(|s| std::fs::read_to_string(s).ok()).and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }
/// The addresses the person allowed, for Settings.
#[tauri::command]
pub fn ai_addresses(app: tauri::AppHandle) -> Vec<String> { allowed_list(&app).into_iter().filter(|e| !outdated(e)).collect() }
/// Takes one back: the next request to it asks again. (Only ever fewer addresses: the page cannot add one.)
#[tauri::command]
pub async fn ai_forget_address(app: tauri::AppHandle, address: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _g = ASKING.lock().unwrap_or_else(|e| e.into_inner());
        let list: Vec<String> = allowed_list(&app).into_iter().filter(|a| *a != address).collect();
        if let Ok(mut s) = SESSION.lock() { s.retain(|a| *a != address); }
        let store = approved_store(&app).ok_or("PDFBrick's data folder could not be reached.")?;
        save_list(&store, &list)
    }).await.map_err(|e| e.to_string())?
}
/// Whether text from files is shown before it goes to a provider (Settings ▸ Intelligence). Kept in the app's data
/// folder, and on unless the file says "off" and nothing else.
fn ask_first_file(app: &tauri::AppHandle) -> Option<std::path::PathBuf> { approved_store(app).map(|s| s.with_file_name("ai-ask-first")) }
fn says_off(kept: Option<String>) -> bool { kept.is_some_and(|s| s.trim() == "off") }
fn ask_first(app: &tauri::AppHandle) -> bool { !says_off(ask_first_file(app).and_then(|f| std::fs::read_to_string(f).ok())) }
#[tauri::command]
pub fn ai_ask_first_get(app: tauri::AppHandle) -> bool { ask_first(&app) }
/// Turned on at once; turned off only after the person says so in a window of the system's own, which the page cannot
/// answer (as for an address, `approved`). Gives back how it stands.
#[tauri::command]
pub async fn ai_ask_first_set(app: tauri::AppHandle, on: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _g = ASKING.lock().unwrap_or_else(|e| e.into_inner());
        if on == ask_first(&app) { return Ok(on); }
        if !on {
            use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind};
            let yes = crate::files::question(&app, "Send to your AI without asking?\n\nYour questions, the lines from your files that fit them and the text you write with will go to the AI service you chose, without PDFBrick showing them first. You can turn asking back on at any time.")
                .title("PDFBrick")
                .kind(MessageDialogKind::Warning)
                .buttons(MessageDialogButtons::OkCancelCustom("Send without asking".into(), "Keep asking".into()))
                .blocking_show();
            if !yes { return Ok(true); }
        }
        let f = ask_first_file(&app).ok_or("PDFBrick's data folder could not be reached.")?;
        crate::files::write_atomic(&f, if on { b"on" } else { b"off" })?;
        Ok(on)
    }).await.map_err(|e| e.to_string())?
}
/// Whether this text is shown before it goes: always while asking is on, but for a message the person typed in Ask with
/// nothing from a file (`chat`), which they sent by pressing Enter. A long one is shown whatever it says of itself.
fn shown_first(asking: bool, chat: bool, text: &str) -> bool { asking && !(chat && text.len() <= MAX_CHAT) }
const MAX_CHAT: usize = 4_000;

/// Stop was pressed in the main window: a text still waiting for Send is not sent.
#[tauri::command]
pub fn ai_dont_send() { if let Some(w) = waiting().take() { let _ = w.answer.send(false); } }

/// The requests to a model still running, each by the number the page gave it, and the numbers the page stopped before
/// their request began (the two commands run side by side, so a stop can arrive first). Stop, a newer question in its
/// place or the page's wait running out sets a request's flag: it then stops reading and closes its connection, so a
/// model on this PC stops writing instead of running on to the end (round 3, H1-11b).
struct Running { now: Vec<(u64, Arc<AtomicBool>)>, early: Vec<u64> }
struct Requests(std::sync::Mutex<Running>);
/// The most numbers kept that were stopped before their request began (a stop after its request ended is kept too).
const MOST_EARLY: usize = 32;
impl Requests {
    const fn new() -> Self { Requests(std::sync::Mutex::new(Running { now: Vec::new(), early: Vec::new() })) }
    fn list(&self) -> std::sync::MutexGuard<'_, Running> { self.0.lock().unwrap_or_else(|e| e.into_inner()) }
    /// A request begins: its flag, already set when the page stopped it first. The ticket takes it off when it ends.
    fn start(&self, id: u64) -> Ticket<'_> {
        let mut l = self.list();
        let before = l.early.len();
        l.early.retain(|e| *e != id);
        let flag = Arc::new(AtomicBool::new(l.early.len() != before));
        l.now.retain(|(i, _)| *i != id);
        l.now.push((id, flag.clone()));
        drop(l);
        Ticket { on: self, id, flag }
    }
    /// Stops one request. One not begun yet is stopped as it begins; a number nothing has is harmless.
    fn cancel(&self, id: u64) {
        let mut l = self.list();
        if let Some((_, f)) = l.now.iter().find(|(i, _)| *i == id) {
            f.store(true, Ordering::SeqCst);
            return;
        }
        if !l.early.contains(&id) {
            l.early.push(id);
            if l.early.len() > MOST_EARLY { l.early.remove(0); }
        }
    }
    #[cfg(test)]
    fn running(&self) -> usize { self.list().now.len() }
}
/// One running request's place on the list, given back when the request ends however it ends.
struct Ticket<'a> { on: &'a Requests, id: u64, flag: Arc<AtomicBool> }
impl Drop for Ticket<'_> {
    fn drop(&mut self) {
        let (id, flag) = (self.id, &self.flag);
        self.on.list().now.retain(|(i, f)| !(*i == id && Arc::ptr_eq(f, flag)));
    }
}
static RUNNING: Requests = Requests::new();

/// Stops a request to a model: the page's wait ran out, the person pressed Stop or closed Ask, or a newer request took
/// its place. A Send window still open for it closes and nothing goes; one already sent stops reading the answer and
/// closes its connection.
#[tauri::command]
pub fn ai_cancel(id: u64) {
    RUNNING.cancel(id);
    let mut w = waiting();
    if w.as_ref().is_some_and(|x| x.id == Some(id)) {
        if let Some(x) = w.take() { let _ = x.answer.send(false); }
    }
}

/// The window that shows what is about to be sent.
pub const WINDOW: &str = "ai-send";
/// The commands that window has, and no other window.
pub const WINDOW_COMMANDS: [&str; 2] = ["ai_shown", "ai_answer"];
/// What the window shows, where its answer goes, and the page's number for the request it is for.
struct Waiting { shown: Value, answer: std::sync::mpsc::Sender<bool>, id: Option<u64> }
static WAITING: std::sync::Mutex<Option<Waiting>> = std::sync::Mutex::new(None);
fn waiting() -> std::sync::MutexGuard<'static, Option<Waiting>> { WAITING.lock().unwrap_or_else(|e| e.into_inner()) }

/// For the window: what it shows.
#[tauri::command]
pub fn ai_shown() -> Option<Value> { waiting().as_ref().map(|w| w.shown.clone()) }

/// From the window: Send or Cancel. Either closes it (`agreed` does, once it has the answer).
#[tauri::command]
pub fn ai_answer(send: bool) { if let Some(w) = waiting().take() { let _ = w.answer.send(send); } }

/// The window was closed (or the main one, which takes it along): not sent, unless Send was pressed first.
pub fn closed(app: &tauri::AppHandle, main: bool) {
    use tauri::Manager;
    if let Some(w) = waiting().take() { let _ = w.answer.send(false); }
    if main { if let Some(w) = app.get_webview_window(WINDOW) { let _ = w.destroy(); } }
}

/// Shows exactly what will be sent, in a window of its own, and waits for the person. True only when they press Send.
fn agreed(app: &tauri::AppHandle, shown: Value, id: Option<u64>) -> Result<bool, String> {
    use tauri::Manager;
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _g = match ONE.try_lock() { Ok(g) => g, Err(std::sync::TryLockError::Poisoned(e)) => e.into_inner(), Err(_) => return Err("Another text is waiting for you to press Send.".into()) };
    let (tx, rx) = std::sync::mpsc::channel();
    *waiting() = Some(Waiting { shown, answer: tx, id });
    let made = (|| {
        let mut b = tauri::WebviewWindowBuilder::new(app, WINDOW, tauri::WebviewUrl::App("index.html?aisend=1".into()))
            .title("PDFBrick").inner_size(640.0, 600.0).min_inner_size(420.0, 360.0).center();
        if let Some(m) = app.get_webview_window("main") { b = b.parent(&m)?; }
        b.build()
    })();
    let w = match made { Ok(w) => w, Err(e) => { waiting().take(); return Err(e.to_string()); } };
    /* (a window nobody answers is closed after half an hour, and nothing is sent) */
    let yes = rx.recv_timeout(std::time::Duration::from_secs(1800)).unwrap_or(false);
    waiting().take();
    let _ = w.destroy();
    Ok(yes)
}

/// "localhost" is this PC, by its IPv4 address first: local models listen there, and Windows takes two seconds to give
/// up on the IPv6 one, before every request.
fn find(host: &str) -> std::io::Result<Vec<std::net::SocketAddr>> {
    use std::net::{Ipv4Addr, Ipv6Addr, ToSocketAddrs};
    match host.rsplit_once(':') {
        Some((h, port)) if h.eq_ignore_ascii_case("localhost") => {
            let p: u16 = port.parse().map_err(std::io::Error::other)?;
            Ok(vec![(Ipv4Addr::LOCALHOST, p).into(), (Ipv6Addr::LOCALHOST, p).into()])
        }
        /* (looking a name up has no time limit of its own, and the system's lookup cannot be stopped: one that runs past
           ten seconds is left to finish, but no more than a few are ever left running at once) */
        _ => {
            let Some(slot) = Lookup::take() else { return Err(std::io::Error::other("too many address lookups are still waiting; try again in a moment")) };
            let (tx, rx) = std::sync::mpsc::channel();
            let h = host.to_string();
            std::thread::spawn(move || { let _slot = slot; let _ = tx.send(h.to_socket_addrs().map(|a| a.collect())); });
            rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap_or_else(|_| Err(std::io::Error::new(std::io::ErrorKind::TimedOut, "its name could not be looked up in time")))
        }
    }
}

/// A place among the few address lookups that may run at once; given back when the lookup ends.
struct Lookup;
static LOOKUPS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
const MOST_LOOKUPS: usize = 4;
impl Lookup {
    fn take() -> Option<Lookup> {
        use std::sync::atomic::Ordering;
        LOOKUPS.try_update(Ordering::AcqRel, Ordering::Acquire, |n| (n < MOST_LOOKUPS).then_some(n + 1)).ok().map(|_| Lookup)
    }
}
impl Drop for Lookup { fn drop(&mut self) { LOOKUPS.fetch_sub(1, std::sync::atomic::Ordering::AcqRel); } }

/// A key goes only over an encrypted connection, or to this PC itself.
fn key_may_go(target: &url::Url) -> bool { target.scheme() == "https" || this_pc(target) }

/// The key that goes with a request. A model the person typed in (local, custom) at an unencrypted address on the
/// network gets the text without the key, as the approval said; a provider's own address is always https.
fn key_for(provider: &str, target: &url::Url, key: Option<String>) -> Result<Option<String>, String> {
    if key.is_none() || key_may_go(target) { return Ok(key); }
    if typed(provider) { return Ok(None); }
    Err("Not sent: a key is never sent over an unencrypted (http) connection. Use an https:// address, or remove the key.".to_string())
}

/// One request, with the key from the keychain; the reply's text. Without a body it is a GET. `stop` is looked at while
/// the answer is read: once it is set, reading stops and the connection is closed (the reader is dropped unfinished).
fn send(provider: &str, target: &url::Url, body: Option<&Value>, stop: &AtomicBool) -> Result<String, String> {
    let saved = saved_key(provider);
    #[cfg(target_os = "linux")]
    if saved.is_none() && crate::linux::keys::look(provider) == Some(true) { return Err("Your password store stayed locked, so the key could not be read. Nothing was sent.".into()); }
    if saved.is_none() && !matches!(provider, "local" | "custom") { return Err("No key is saved for this provider. Add it in Settings ▸ Intelligence.".to_string()); }
    let left_out = saved.is_some() && !key_may_go(target);
    let key = key_for(provider, target, saved)?;
    let only_lan = lan_only(provider, target);
    /* (180 s without a word, not for the whole answer: a slow model on this PC was cut off while it still wrote) */
    let resolve = move |h: &str| { let found = find(h)?; if only_lan { lan_addresses(found) } else { Ok(found) } };
    let agent = ureq::AgentBuilder::new().resolver(resolve).timeout_connect(std::time::Duration::from_secs(10)).timeout_read(std::time::Duration::from_secs(180)).timeout_write(std::time::Duration::from_secs(180)).redirects(0).build();
    /* (the address as checked, parsed once: the host checked is the host reached) */
    let mut req = agent.request_url(if body.is_some() { "POST" } else { "GET" }, target);
    if let Some(k) = key.as_deref() { req = sign(provider, req, k); }
    let got = match body { Some(b) => req.set("Content-Type", "application/json").send_string(&b.to_string()), None => req.call() };
    match got {
        Ok(r) => {
            let streamed = r.content_type().eq_ignore_ascii_case("text/event-stream");
            let reader = r.into_reader();
            if streamed { return read_stream(provider, reader, stop); }
            /* (a server that answers whole instead, as before streaming: read as it was) */
            let b = read_all(reader, stop)?;
            let text = String::from_utf8(b).map_err(|_| NOT_TEXT.to_string())?;
            if provider == "gemini" { return gemini_list(text); }
            Ok(text)
        }
        Err(ureq::Error::Status(code, r)) => {
            /* (an error's text is shown cut short, so only its start is read) */
            let mut b = Vec::new();
            let _ = std::io::Read::read_to_end(&mut std::io::Read::take(r.into_reader(), 4096), &mut b);
            let text = String::from_utf8_lossy(&b).into_owned();
            let short: String = text.chars().take(400).collect();
            Err(match code { 401 | 403 if left_out => "The model wants its key, and a key is never sent over an unencrypted (http) connection. Use an https:// address.".to_string(), 401 | 403 => KEY_REFUSED.to_string(), 429 => TOO_MANY.to_string(), _ => format!("The model answered {code}: {short}") })
        }
        Err(e) if e.to_string().contains(OUTSIDE) => Err(format!("Not sent: {OUTSIDE}. Use a model on this PC or your network.")),
        Err(e) => Err(if provider == "local" { format!("The local model did not answer ({e}). Is it running?") } else { format!("Could not reach the provider: {e}") }),
    }
}

const STOPPED: &str = "Stopped.";
const TOO_LARGE: &str = "The model's answer was too large.";
/// A whole answer, read a piece at a time so that `stop` is looked at between pieces.
fn read_all<R: std::io::Read>(mut r: R, stop: &AtomicBool) -> Result<Vec<u8>, String> {
    let (mut out, mut buf) = (Vec::new(), vec![0u8; 16 * 1024]);
    loop {
        if stop.load(Ordering::SeqCst) { return Err(STOPPED.to_string()); }
        let n = match r.read(&mut buf) {
            Ok(n) => n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e.to_string()),
        };
        if n == 0 { return Ok(out); }
        if (out.len() + n) as u64 > MAX_REPLY { return Err(TOO_LARGE.to_string()); }
        out.extend_from_slice(&buf[..n]);
    }
}
const NOT_TEXT: &str = "The model's answer was not text.";
const CUT_OFF: &str = "The model's answer stopped part way.";
const KEY_REFUSED: &str = "The key was refused. Check it in Settings ▸ Intelligence.";
const TOO_MANY: &str = "The provider says too many requests, or the account is out of credit. Try again later.";

/// Each `data:` line of a streamed answer (server-sent events), given in turn to `each`, until `each` says the answer is
/// whole (true) or the stream ends; whether it said so. `stop` is looked at before each line, so a stopped request reads
/// no further and its connection closes (the reader is dropped unfinished) while the model is still writing.
fn sse<R: std::io::Read>(r: R, stop: &AtomicBool, mut each: impl FnMut(&str) -> Result<bool, String>) -> Result<bool, String> {
    use std::io::BufRead;
    let mut lines = std::io::BufReader::new(std::io::Read::take(r, MAX_REPLY + 1));
    let (mut line, mut total) = (String::new(), 0u64);
    loop {
        if stop.load(Ordering::SeqCst) { return Err(STOPPED.to_string()); }
        line.clear();
        /* (a connection that breaks or times out mid-answer is an answer cut off) */
        let n = lines.read_line(&mut line).map_err(|e| if e.kind() == std::io::ErrorKind::InvalidData { NOT_TEXT.to_string() } else { CUT_OFF.to_string() })?;
        if n == 0 { return Ok(false); }
        total += n as u64;
        if total > MAX_REPLY { return Err(TOO_LARGE.to_string()); }
        let Some(data) = line.trim_end().strip_prefix("data:") else { continue };
        if each(data.trim_start())? { return Ok(true); }
    }
}

/// An error sent inside a streamed answer, said as the same error sent before the answer began is said (`send`).
fn stream_error(e: &Value) -> String {
    let is = |names: &[&str]| ["type", "code", "status"].iter().any(|k| e[*k].as_str().is_some_and(|v| names.contains(&v)));
    let code = e["code"].as_u64();
    if code == Some(429) || is(&["rate_limit_error", "rate_limit_exceeded", "insufficient_quota", "RESOURCE_EXHAUSTED"]) { return TOO_MANY.to_string(); }
    if matches!(code, Some(401 | 403)) || is(&["authentication_error", "permission_error", "invalid_api_key", "UNAUTHENTICATED", "PERMISSION_DENIED"]) { return KEY_REFUSED.to_string(); }
    let said: String = e["message"].as_str().or(e.as_str()).unwrap_or("an error").chars().take(400).collect();
    format!("The model answered: {said}")
}

/// A streamed answer, put back together as the one answer the page reads for that provider (client.ts `complete`):
/// the same JSON the provider sends when it answers whole.
fn read_stream<R: std::io::Read>(provider: &str, r: R, stop: &AtomicBool) -> Result<String, String> {
    match provider {
        "anthropic" => read_anthropic(r, stop),
        "gemini" => read_gemini(r, stop),
        _ => read_openai(r, stop),
    }
}

/// The OpenAI API with "stream": true (OpenAI, and local models and others with its API): chunks of
/// {choices: [{delta: {content}, finish_reason}]} and `data: [DONE]`, as {choices: [{finish_reason, message: {content}}]}.
fn read_openai<R: std::io::Read>(r: R, stop: &AtomicBool) -> Result<String, String> {
    let (mut text, mut refusal, mut finish, mut usage) = (String::new(), String::new(), Value::Null, Value::Null);
    let done = sse(r, stop, |data| {
        if data == "[DONE]" { return Ok(true); }
        let Ok(v) = serde_json::from_str::<Value>(data) else { return Ok(false) };
        if let Some(e) = v.get("error").filter(|e| !e.is_null()) { return Err(stream_error(e)); }
        let c = &v["choices"][0];
        if let Some(s) = c["delta"]["content"].as_str() { text.push_str(s); }
        if let Some(s) = c["delta"]["refusal"].as_str() { refusal.push_str(s); }
        if !c["finish_reason"].is_null() { finish = c["finish_reason"].clone(); }
        if !v["usage"].is_null() { usage = v["usage"].clone(); }
        Ok(false)
    })?;
    /* (a stream cut off before its end is not taken for a whole answer) */
    if !done && finish.is_null() { return Err(CUT_OFF.to_string()); }
    let mut message = json!({ "role": "assistant", "content": text });
    if !refusal.is_empty() { message["refusal"] = json!(refusal); }
    let mut out = json!({ "choices": [{ "finish_reason": finish, "message": message }] });
    if !usage.is_null() { out["usage"] = usage; }
    Ok(out.to_string())
}

/// The most content blocks one Anthropic answer is taken to have (a block numbered past it is left out).
const MOST_BLOCKS: usize = 64;
/// Anthropic's Messages API with "stream": true: message_start, content_block_start / content_block_delta (text_delta) /
/// content_block_stop, message_delta (stop_reason, usage), message_stop, and error, as the message it sends whole:
/// {type: "message", content: [{type: "text", text}], stop_reason, usage}.
fn read_anthropic<R: std::io::Read>(r: R, stop: &AtomicBool) -> Result<String, String> {
    let mut message = json!({ "type": "message", "role": "assistant", "content": [], "stop_reason": null });
    /* each block as it began, and the text added to it since */
    let mut blocks: Vec<(Value, String)> = Vec::new();
    let done = sse(r, stop, |data| {
        let Ok(v) = serde_json::from_str::<Value>(data) else { return Ok(false) };
        let at = v["index"].as_u64().map_or(0, |i| i as usize);
        match v["type"].as_str().unwrap_or("") {
            "message_start" if v["message"].is_object() => message = v["message"].clone(),
            "content_block_start" | "content_block_delta" if at < MOST_BLOCKS => {
                if blocks.len() <= at { blocks.resize(at + 1, (Value::Null, String::new())); }
                let b = &mut blocks[at];
                if v["type"] == "content_block_start" { b.0 = v["content_block"].clone(); }
                else if let Some(s) = v["delta"]["text"].as_str().filter(|_| v["delta"]["type"] == "text_delta") {
                    if b.0.is_null() { b.0 = json!({ "type": "text", "text": "" }); }
                    b.1.push_str(s);
                }
            }
            "message_delta" => {
                for (k, x) in v["delta"].as_object().into_iter().flatten() { message[k.as_str()] = x.clone(); }
                if let Some(u) = v["usage"].as_object() {
                    if !message["usage"].is_object() { message["usage"] = json!({}); }
                    for (k, x) in u { message["usage"][k.as_str()] = x.clone(); }
                }
            }
            "message_stop" => return Ok(true),
            "error" => return Err(stream_error(&v["error"])),
            _ => {}
        }
        Ok(false)
    })?;
    if !done { return Err(CUT_OFF.to_string()); }
    let content: Vec<Value> = blocks.into_iter().filter(|b| !b.0.is_null()).map(|(mut b, added)| {
        if b["type"] == "text" { let t = format!("{}{added}", b["text"].as_str().unwrap_or("")); b["text"] = json!(t); }
        b
    }).collect();
    message["content"] = Value::Array(content);
    Ok(message.to_string())
}

/// Gemini's answer in pieces, each a whole GenerateContentResponse (streamed, or sent as one list), as the one it sends
/// whole: {candidates: [{content: {parts: [{text}]}, finishReason}], promptFeedback, usageMetadata}. A question Gemini
/// held back has promptFeedback.blockReason and no candidates, as before.
#[derive(Default)]
struct Gemini { text: String, finish: Value, feedback: Value, usage: Value, candidate: bool }
impl Gemini {
    fn add(&mut self, v: &Value) -> Result<(), String> {
        if let Some(e) = v.get("error").filter(|e| !e.is_null()) { return Err(stream_error(e)); }
        if !v["promptFeedback"].is_null() { self.feedback = v["promptFeedback"].clone(); }
        if !v["usageMetadata"].is_null() { self.usage = v["usageMetadata"].clone(); }
        let c = &v["candidates"][0];
        if c.is_null() { return Ok(()); }
        self.candidate = true;
        for p in c["content"]["parts"].as_array().into_iter().flatten() { if let Some(s) = p["text"].as_str() { self.text.push_str(s); } }
        if !c["finishReason"].is_null() { self.finish = c["finishReason"].clone(); }
        Ok(())
    }
    /// Whether the answer came to its end: a reason it ended, or the question held back.
    fn whole(&self) -> bool { !self.finish.is_null() || !self.feedback["blockReason"].is_null() }
    fn answer(self) -> String {
        let mut out = json!({});
        if self.candidate {
            let mut c = json!({ "content": { "role": "model", "parts": [{ "text": self.text }] } });
            if !self.finish.is_null() { c["finishReason"] = self.finish; }
            out["candidates"] = json!([c]);
        }
        if !self.feedback.is_null() { out["promptFeedback"] = self.feedback; }
        if !self.usage.is_null() { out["usageMetadata"] = self.usage; }
        out.to_string()
    }
}
/// Gemini's :streamGenerateContent with alt=sse: one GenerateContentResponse in each event, and no end marker.
fn read_gemini<R: std::io::Read>(r: R, stop: &AtomicBool) -> Result<String, String> {
    let mut g = Gemini::default();
    sse(r, stop, |data| {
        let Ok(v) = serde_json::from_str::<Value>(data) else { return Ok(false) };
        g.add(&v).map(|_| false)
    })?;
    if !g.whole() { return Err(CUT_OFF.to_string()); }
    Ok(g.answer())
}
/// Gemini's streamed answer sent whole, as a list of its pieces: put together the same way. Anything else as it came.
fn gemini_list(text: String) -> Result<String, String> {
    let Ok(Value::Array(list)) = serde_json::from_str::<Value>(&text) else { return Ok(text) };
    let mut g = Gemini::default();
    for v in &list { g.add(v)?; }
    if !g.whole() { return Err(CUT_OFF.to_string()); }
    Ok(g.answer())
}

/// The same question, asked to come back as it is written (server-sent events): a stopped request then closes its
/// connection while the model is still writing, and the model stops. Gemini has its own address for it.
fn streaming(provider: &str, target: &url::Url, body: &Value) -> (url::Url, Value) {
    let (mut u, mut b) = (target.clone(), body.clone());
    if provider == "gemini" {
        let path = u.path().strip_suffix(":generateContent").map(|p| format!("{p}:streamGenerateContent"));
        if let Some(p) = path {
            u.set_path(&p);
            u.query_pairs_mut().append_pair("alt", "sse");
        }
    } else {
        b["stream"] = json!(true);
    }
    (u, b)
}
/// A server that says it cannot stream this (OpenAI streams some models only for organisations it has verified).
fn cannot_stream(e: &str) -> bool { e.starts_with("The model answered 400") && e.to_ascii_lowercase().contains("stream") }
/// One question, streamed; asked again whole when the server says it cannot stream it.
fn ask_model(provider: &str, target: &url::Url, body: &Value, stop: &AtomicBool) -> Result<String, String> {
    let (u, b) = streaming(provider, target, body);
    match send(provider, &u, Some(&b), stop) {
        Err(e) if !stop.load(Ordering::SeqCst) && cannot_stream(&e) => send(provider, target, Some(body), stop),
        r => r,
    }
}

/// Runs `work` on a thread of its own and waits for it, looking at `stop` every tenth of a second, so a stopped request
/// is given up on at once (None), even while it still waits for the model's first word: a blocking read cannot be cut
/// short. The thread is left to end by itself (within the request's time limit): when its read returns it sees `stop`,
/// drops the answer unread and the connection closes. `work` holds only its own copies of what it needs.
fn wait_for<T: Send + 'static>(stop: &AtomicBool, work: impl FnOnce() -> T + Send + 'static) -> Result<Option<T>, String> {
    use std::sync::mpsc::RecvTimeoutError;
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::Builder::new().name("pdfbrick-ai".into()).spawn(move || { let _ = tx.send(work()); }).map_err(|e| e.to_string())?;
    loop {
        if stop.load(Ordering::SeqCst) { return Ok(None); }
        match rx.recv_timeout(std::time::Duration::from_millis(100)) {
            Ok(v) => return Ok(Some(v)),
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => return Err("The request to the model ended unexpectedly.".to_string()),
        }
    }
}

fn no_address(provider: &str) -> String { if provider == "local" { "Only a model on this PC or this network can be used in Local AI mode.".into() } else { "PDFBrick only sends to the provider you chose.".into() } }
const NOT_ALLOWED: &str = "Not sent: that address was not allowed.";
fn typed(provider: &str) -> bool { matches!(provider, "local" | "custom") }

/// The hidden words put back in a model's reply (its texts, inside the reply's JSON). A mark that stands for nothing stays.
fn put_back(h: &crate::hidden::Hidden, reply: String) -> String {
    /* (an answer that is data itself stays data: the word may hold a quote) */
    fn text(h: &crate::hidden::Hidden, s: &str) -> String { match serde_json::from_str::<Value>(s) { Ok(mut v) if v.is_object() || v.is_array() => { if !s.contains("[hidden ") { return s.into(); } all(h, &mut v); v.to_string() } _ => h.show_most(s) } }
    fn all(h: &crate::hidden::Hidden, v: &mut Value) { match v { Value::String(s) => *s = text(h, s), Value::Array(l) => l.iter_mut().for_each(|x| all(h, x)), Value::Object(m) => m.values_mut().for_each(|x| all(h, x)), _ => {} } }
    text(h, &reply)
}

/// One instruction and one text to the chosen model; its whole reply, or None when the person chose not to send it.
#[tauri::command]
/// `id`: the page's number for this request, which `ai_cancel` stops it by.
pub async fn ai_ask(app: tauri::AppHandle, provider: String, address: String, model: String, system: String, text: String, schema: Option<Value>, id: Option<u64>, long: Option<bool>, chat: Option<bool>) -> Result<Option<String>, String> {
    /* (the AI switch, aiswitch.rs: nothing is sent to any model unless it is on Ask) */
    if crate::aiswitch::mode() != "ask" { return Err("AI is switched off in Settings, Intelligence.".into()); }
    let Some(base) = base(&provider, &address) else { return Err(no_address(&provider)) };
    /* (words the person hides from AI go as marks, also to a model on this PC, and are put back in the answer: hidden.rs) */
    let hidden = crate::hidden::Hidden::now()?;
    let (system, text) = (hidden.hide(&system), hidden.hide(&text));
    if system.len() + text.len() > MAX_BODY { return Err("The text is too long to send.".into()); }
    if model.is_empty() || model.len() > 200 || model.chars().any(char::is_control) { return Err("That is not a model's name.".into()); }
    let (target, mut body) = question(&provider, &base, &model, &system, &text).ok_or_else(|| no_address(&provider))?;
    shaped(&provider, &mut body, schema)?;
    if long == Some(true) { longer(&mut body); }
    let ticket = id.map(|i| RUNNING.start(i));
    tauri::async_runtime::spawn_blocking(move || {
        let stop = ticket.as_ref().map(|t| t.flag.clone()).unwrap_or_default();
        if typed(&provider) && !approved(&app, &provider, &base) { return Err(NOT_ALLOWED.to_string()); }
        /* a model on this PC: the text stays on it. Everything else is seen first, unless the person turned that off, or
           it is only what they typed in Ask (`shown_first`) */
        let stays = provider == "local" && this_pc(&base);
        let shown = json!({ "provider": provider, "address": if typed(&provider) { base.as_str() } else { "" }, "model": model, "system": system, "text": text });
        let first = shown_first(ask_first(&app), chat == Some(true), shown["text"].as_str().unwrap_or_default());
        if !stays && first && !agreed(&app, shown, id)? { return Ok(None); }
        /* stopped before it went (while the Send window was open, or before): nothing goes */
        if stop.load(Ordering::SeqCst) { return Ok(None); }
        /* every model is asked to answer as it writes (`ask_model`), on a thread of its own, so a stop ends the wait at
           once, even before the first word, and the connection closes (round 3, H1-11c) */
        let flag = stop.clone();
        match wait_for(&stop, move || ask_model(&provider, &target, &body, &flag))? {
            None => Ok(None),
            Some(Err(_)) if stop.load(Ordering::SeqCst) => Ok(None),
            Some(r) => r.map(|t| Some(if hidden.any() { put_back(&hidden, t) } else { t })),
        }
    }).await.map_err(|e| e.to_string())?
}

/// The names of the models the chosen provider offers. Nothing of the person's goes with it but the key.
#[tauri::command]
pub async fn ai_models(app: tauri::AppHandle, provider: String, address: String) -> Result<Vec<String>, String> {
    /* (Off means off for this too: it goes to the provider with the key, PB-A15) */
    if crate::aiswitch::mode() != "ask" { return Err("AI is switched off in Settings, Intelligence.".into()); }
    let Some(base) = base(&provider, &address) else { return Err(no_address(&provider)) };
    tauri::async_runtime::spawn_blocking(move || {
        if typed(&provider) && !approved(&app, &provider, &base) { return Err(NOT_ALLOWED.to_string()); }
        /* ten pages of three minutes each could take half an hour: the whole list is given 4 minutes (the answer is
           let finish on its own thread and dropped) */
        crate::limits::wait_within(240, move || list_models(&provider, &base)).unwrap_or_else(|| Err("The list of models took too long to come. Try again.".into()))
    }).await.map_err(|e| e.to_string())?
}
fn list_models(provider: &str, base: &url::Url) -> Result<Vec<String>, String> {
    let (provider, base) = (provider.to_string(), base.clone());
    {
        let (mut out, mut next) = (vec![], None::<String>);
        for _ in 0..10 {
            let mut u = under(&base, &["models"]).ok_or_else(|| no_address(&provider))?;
            if let Some(n) = &next { u.query_pairs_mut().append_pair("pageToken", n); }
            // Anthropic lists 20 at a time unless asked for more
            if provider == "anthropic" { u.query_pairs_mut().append_pair("limit", "1000"); }
            let r: Value = serde_json::from_str(&send(&provider, &u, None, &AtomicBool::new(false))?).map_err(|_| "The model sent back something PDFBrick could not read.".to_string())?;
            out.extend(names(&r));
            next = r["nextPageToken"].as_str().filter(|n| !n.is_empty()).map(String::from);
            if next.is_none() { break; }
        }
        Ok(out)
    }
}
/// The models in one reply: {data: [{id}]}, or Google's {models: [{name}]}, those that write text.
fn names(r: &Value) -> Vec<String> {
    if let Some(d) = r["data"].as_array() { return d.iter().filter_map(|m| m["id"].as_str().map(String::from)).collect(); }
    r["models"].as_array().into_iter().flatten()
        .filter(|m| m["supportedGenerationMethods"].as_array().is_none_or(|l| l.iter().any(|x| x == "generateContent")))
        .filter_map(|m| m["name"].as_str().map(|n| n.trim_start_matches("models/").to_string())).collect()
}

/// The folder an AI app is kept to in the settings shown for it: the person's Documents (PB-A13).
#[tauri::command]
pub fn ai_mcp_folder(app: tauri::AppHandle) -> Option<String> {
    use tauri::Manager;
    app.path().document_dir().ok().filter(|d| d.is_dir()).map(|d| d.to_string_lossy().into_owned())
}

/// Where this PDFBrick is, for an AI app's MCP settings (pdfbrick mcp).
#[tauri::command]
pub fn ai_exe_path() -> String { crate::store::exe_for_others() }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hidden_words_come_back_in_an_answer_that_is_data_or_holds_a_mark_of_no_word() {
        let h: crate::hidden::Hidden = crate::hidden::Hidden::of(&["say \"hi\"", "Acme"]);
        let r = json!({ "content": "{\"a\":\"[hidden 1]\"}", "more": "[hidden 2] and [hidden 9]" }).to_string();
        let v: Value = serde_json::from_str(&put_back(&h, r)).unwrap();
        assert_eq!(v["more"], "Acme and [hidden 9]");
        assert_eq!(serde_json::from_str::<Value>(v["content"].as_str().unwrap()).unwrap(), json!({ "a": "say \"hi\"" }));
    }
    #[test]
    fn a_saved_key_is_left_out_over_http_not_the_text() {
        let lan = url::Url::parse("http://192.168.1.5:11434/v1/chat/completions").unwrap();
        let k = || Some("sk-1".to_string());
        /* a model typed in on the network: the text goes, the key does not (as the approval says) */
        assert_eq!(key_for("local", &lan, k()), Ok(None));
        assert_eq!(key_for("custom", &lan, k()), Ok(None));
        /* over https, or to this PC, the key goes */
        assert_eq!(key_for("custom", &url::Url::parse("https://192.168.1.5/v1").unwrap(), k()), Ok(k()));
        assert_eq!(key_for("local", &url::Url::parse("http://127.0.0.1:11434/v1").unwrap(), k()), Ok(k()));
        assert_eq!(key_for("local", &lan, None), Ok(None));
        /* a provider's own key is never sent over http */
        assert!(key_for("openai", &url::Url::parse("http://api.openai.com/v1").unwrap(), k()).is_err());
    }
    #[test]
    fn text_from_files_is_shown_first_until_that_is_turned_off() {
        assert!(shown_first(true, false, "Passages from the person's files"));
        assert!(!shown_first(true, true, "Question: hello"));
        assert!(shown_first(true, true, &"x".repeat(MAX_CHAT + 1)));
        assert!(!shown_first(false, false, "Passages from the person's files"));
        /* asking stays on when it was never set, or the file says anything else */
        assert!(!says_off(None) && !says_off(Some(String::new())) && !says_off(Some("on".into())) && !says_off(Some("offx".into())));
        assert!(says_off(Some("off\n".into())));
    }
    #[test]
    fn only_where_allowed() {
        let ok = |p: &str, u: &str| base(p, u).is_some();
        /* a provider's own address, whatever the page says */
        for p in ["openai", "anthropic", "gemini"] { assert!(!base(p, "https://evil.test/v1").unwrap().as_str().contains("evil")); }
        assert!(ok("local", "http://localhost:11434/v1"));
        assert!(ok("local", "http://192.168.1.20:1234/v1/"));
        assert!(ok("local", "http://[::1]:8080/v1"));
        /* a name on the network is taken, and looked up when sent: only private addresses are used (H1-19) */
        for u in ["http://ollama.local:11434/v1", "http://mynas:11434/v1", "http://localhost.evil.test/v1"] { assert!(ok("local", u) && lan_only("local", &base("local", u).unwrap()), "{u}"); }
        assert!(!this_pc(&base("local", "http://mynas:11434/v1").unwrap()));
        for u in ["http://127.0.0.1:80@evil.example/v1", "http://localhost:x@evil.example/", "http://192.168.1.1:@evil.example/", "http://[::1]@evil.example/", "http://[::1]:pw@evil.example/"] { assert!(!ok("local", u) && !ok("custom", u), "{u}"); }
        assert!(ok("custom", "https://my.server.test/v1"));
        assert!(ok("custom", "http://my.server.test/v1") && lan_only("custom", &base("custom", "http://my.server.test/v1").unwrap()));
        assert!(!lan_only("custom", &base("custom", "https://my.server.test/v1").unwrap()));
        assert!(!ok("custom", "https://user@my.server.test/v1"));
        assert!(!ok("custom", "https://my.server.test/v1?x=1") && !ok("custom", "https://my.server.test/v1#x"));
        assert!(!ok("nope", "https://api.openai.com/"));
    }
    #[test]
    fn a_name_is_used_only_where_every_address_is_private() {
        let at = |l: &[&str]| lan_addresses(l.iter().map(|a| a.parse().unwrap()).collect());
        assert!(at(&["192.168.1.20:11434", "[fe80::1]:11434", "[fd00::5]:11434"]).is_ok());
        assert!(at(&["10.0.0.2:80", "127.0.0.1:80", "169.254.3.4:80", "[::ffff:192.168.1.2]:80"]).is_ok());
        assert!(at(&["192.168.1.20:11434", "93.184.216.34:11434"]).is_err());
        assert!(at(&["[2606:4700::1111]:443"]).is_err() && at(&["[::ffff:8.8.8.8]:80"]).is_err() && at(&[]).is_err());
    }
    #[test]
    fn each_provider_gets_its_own_request() {
        let ask = |p: &str, typed: &str, m: &str| { let (u, b) = question(p, &base(p, typed).unwrap(), m, "sys", "hello").unwrap(); (u.to_string(), b) };
        let (u, b) = ask("anthropic", "", "claude-sonnet-5-5");
        assert_eq!(u, "https://api.anthropic.com/v1/messages");
        assert_eq!(b, json!({ "model": "claude-sonnet-5-5", "max_tokens": MAX_OUT, "system": "sys", "messages": [{ "role": "user", "content": "hello" }] }));
        let (u, b) = ask("gemini", "", "gemini-x");
        assert_eq!(u, "https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent");
        assert_eq!(b["contents"][0]["parts"][0]["text"], "hello");
        /* (a model's name never leads elsewhere) */
        assert!(ask("gemini", "", "../../x?y=").0.starts_with("https://generativelanguage.googleapis.com/v1beta/models/..%2F..%2Fx%3Fy="));
        assert_eq!(ask("openai", "", "m").0, "https://api.openai.com/v1/chat/completions");
        let (u, b) = ask("local", "http://localhost:11434/v1/", "llama3.1:8b");
        assert_eq!(u, "http://localhost:11434/v1/chat/completions");
        assert_eq!(b["messages"][1]["content"], "hello");
        let mut shaped_body = b.clone();
        shaped("local", &mut shaped_body, Some(json!({ "type": "object" }))).unwrap();
        assert_eq!(shaped_body["response_format"]["json_schema"]["schema"], json!({ "type": "object" }));
        let mut free = json!({});
        shaped("anthropic", &mut free, Some(json!({ "type": "object" }))).unwrap();
        assert!(free.get("response_format").is_none());
    }
    #[test]
    fn what_stays_on_this_pc() {
        let here = |u: &str| this_pc(&url::Url::parse(u).unwrap());
        assert!(here("http://localhost:11434/v1") && here("http://127.0.0.1/v1") && here("http://[::1]/v1"));
        assert!(!here("http://192.168.1.20/v1") && !here("https://my.server.test/v1"));
        assert_eq!(find("localhost:80").unwrap()[0].to_string(), "127.0.0.1:80");
    }
    #[test]
    fn models_are_read_from_each_shape() {
        assert_eq!(names(&json!({ "data": [{ "id": "b" }, { "id": "a" }] })), ["b", "a"]);
        assert_eq!(names(&json!({ "models": [{ "name": "models/g", "supportedGenerationMethods": ["generateContent"] }, { "name": "models/e", "supportedGenerationMethods": ["embedContent"] }] })), ["g"]);
    }
    #[test]
    fn the_uninstaller_removes_every_key() {
        let hooks = include_str!("../windows/hooks.nsh");
        for p in PROVIDERS { assert!(hooks.contains(&format!("CredDeleteW(w \"{p}.{SERVICE}\", i 1, i 0)")), "{p}"); }
    }

    #[test]
    fn approvals_are_for_one_provider_and_one_key() {
        let a = grant("local", "http://192.168.1.5:11434/v1", None);
        assert_ne!(a, grant("custom", "http://192.168.1.5:11434/v1", None));
        assert_ne!(a, grant("local", "http://192.168.1.5:11434/v1", Some("sk-1")));
        assert_ne!(grant("custom", "https://x.example/v1", Some("sk-1")), grant("custom", "https://x.example/v1", Some("sk-2")));
        assert!(!grant("custom", "https://x.example/v1", Some("sk-secret")).contains("sk-secret"));
        assert!(!outdated(&grant("custom", "https://x.example/v1", Some("sk-1"))) && !outdated(&a) && outdated("https://x.example/v1 · custom · key 0a1b2c3d"));
        /* every command that reaches a model asks the AI switch first (PB-A15) */
        let src = include_str!("ai.rs");
        for f in ["pub async fn ai_ask(", "pub async fn ai_models("] { let at = src.find(f).unwrap(); assert!(src[at..at + 700].contains("aiswitch::mode() != \"ask\""), "{f}"); }
    }
    #[test]
    fn keys_never_go_unencrypted() {
        assert!(key_may_go(&url::Url::parse("https://api.example/v1").unwrap()));
        assert!(key_may_go(&url::Url::parse("http://localhost:11434/v1").unwrap()));
        assert!(key_may_go(&url::Url::parse("http://127.0.0.1:1234/v1").unwrap()));
        assert!(!key_may_go(&url::Url::parse("http://192.168.1.5:1234/v1").unwrap()));
    }
    #[test]
    fn every_answer_has_a_limit() {
        let b = url::Url::parse("https://api.openai.com/v1").unwrap();
        assert_eq!(question("openai", &b, "m", "s", "t").unwrap().1["max_completion_tokens"], json!(MAX_OUT));
        for (p, at) in [("openai", "/max_completion_tokens"), ("anthropic", "/max_tokens"), ("gemini", "/generationConfig/maxOutputTokens")] { let mut q = question(p, &b, "m", "s", "t").unwrap().1; longer(&mut q); assert_eq!(q.pointer(at), Some(&json!(MAX_LONG))); }
        assert_eq!(question("local", &url::Url::parse("http://localhost:11434/v1").unwrap(), "m", "s", "t").unwrap().1["max_tokens"], json!(MAX_OUT));
        assert_eq!(question("gemini", &url::Url::parse("https://generativelanguage.googleapis.com/v1beta").unwrap(), "m", "s", "t").unwrap().1["generationConfig"]["maxOutputTokens"], json!(MAX_OUT));
    }
    #[test]
    fn a_request_is_on_the_list_until_it_ends() {
        let reqs = Requests::new();
        let t = reqs.start(7);
        assert_eq!(reqs.running(), 1);
        assert!(!t.flag.load(Ordering::SeqCst));
        drop(t);
        assert_eq!(reqs.running(), 0);
    }
    #[test]
    fn cancel_stops_that_request_only() {
        let reqs = Requests::new();
        let (a, b) = (reqs.start(1), reqs.start(2));
        reqs.cancel(2);
        assert!(!a.flag.load(Ordering::SeqCst));
        assert!(b.flag.load(Ordering::SeqCst));
        drop(b);
        assert_eq!(reqs.running(), 1);
        drop(a);
        assert_eq!(reqs.running(), 0);
    }
    #[test]
    fn a_number_nothing_has_is_harmless() {
        let reqs = Requests::new();
        reqs.cancel(99);
        assert_eq!(reqs.running(), 0);
        let t = reqs.start(5);
        assert!(!t.flag.load(Ordering::SeqCst));
        /* many stray numbers: only the last few are kept */
        for i in 1000..1100 { reqs.cancel(i); }
        assert!(reqs.list().early.len() <= MOST_EARLY);
        drop(t);
        reqs.cancel(5);
        assert_eq!(reqs.running(), 0);
    }
    #[test]
    fn a_stop_that_arrives_first_stops_the_request_as_it_begins() {
        let reqs = Requests::new();
        reqs.cancel(3);
        let t = reqs.start(3);
        assert!(t.flag.load(Ordering::SeqCst));
        drop(t);
        /* (used once: the same number again begins unstopped) */
        assert!(!reqs.start(3).flag.load(Ordering::SeqCst));
    }
    #[test]
    fn an_older_request_ending_does_not_take_a_newer_one_off() {
        let reqs = Requests::new();
        let old = reqs.start(4);
        let new = reqs.start(4);
        drop(old);
        assert_eq!(reqs.running(), 1);
        reqs.cancel(4);
        assert!(new.flag.load(Ordering::SeqCst));
    }
    #[test]
    fn a_streamed_answer_is_put_back_together() {
        let s = "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\"}}]}\n\n: keep-alive\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"lo\"},\"finish_reason\":\"length\"}]}\n\ndata: [DONE]\n\n";
        let v: Value = serde_json::from_str(&read_stream("openai", s.as_bytes(), &AtomicBool::new(false)).unwrap()).unwrap();
        assert_eq!(v["choices"][0]["message"]["content"], json!("Hello"));
        assert_eq!(v["choices"][0]["finish_reason"], json!("length"));
        /* an error in the stream, and a stream cut off part way */
        assert!(read_stream("openai", "data: {\"error\":{\"message\":\"context length exceeded\"}}\n\n".as_bytes(), &AtomicBool::new(false)).unwrap_err().contains("context length"));
        assert!(read_stream("openai", "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\n".as_bytes(), &AtomicBool::new(false)).is_err());
    }
    #[test]
    fn a_stopped_request_reads_no_further() {
        /* a reader that counts how much was asked of it */
        struct Counted<'a>(&'a [u8], &'a std::cell::Cell<usize>);
        impl std::io::Read for Counted<'_> {
            fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
                self.1.set(self.1.get() + 1);
                std::io::Read::read(&mut self.0, buf)
            }
        }
        let reads = std::cell::Cell::new(0);
        let stop = AtomicBool::new(true);
        assert_eq!(read_stream("openai", Counted(b"data: [DONE]\n", &reads), &stop), Err(STOPPED.to_string()));
        assert_eq!(read_all(Counted(b"{}", &reads), &stop), Err(STOPPED.to_string()));
        assert_eq!(reads.get(), 0);
        assert_eq!(read_all(&b"{\"a\":1}"[..], &AtomicBool::new(false)), Ok(b"{\"a\":1}".to_vec()));
    }
    /// A streamed answer read with a stop flag that is never set.
    fn whole(provider: &str, s: &str) -> Result<Value, String> {
        read_stream(provider, s.as_bytes(), &AtomicBool::new(false)).map(|t| serde_json::from_str(&t).unwrap())
    }
    #[test]
    fn an_openai_stream_keeps_what_the_page_reads() {
        let v = whole("openai", "data: {\"choices\":[{\"delta\":{\"content\":\"{\\\"a\\\":\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"1}\"},\"finish_reason\":\"stop\"}]}\n\ndata: {\"choices\":[],\"usage\":{\"total_tokens\":9}}\n\ndata: [DONE]\n\n").unwrap();
        assert_eq!(v["choices"][0]["message"]["content"], json!("{\"a\":1}"));
        assert_eq!(v["choices"][0]["finish_reason"], json!("stop"));
        assert_eq!(v["usage"]["total_tokens"], json!(9));
        /* errors said as before the stream began */
        assert_eq!(whole("openai", "data: {\"error\":{\"message\":\"slow down\",\"type\":\"tokens\",\"code\":\"rate_limit_exceeded\"}}\n\n"), Err(TOO_MANY.to_string()));
        assert_eq!(whole("openai", "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\n"), Err(CUT_OFF.to_string()));
    }
    #[test]
    fn an_anthropic_stream_is_put_back_together() {
        let s = "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_1\",\"type\":\"message\",\"role\":\"assistant\",\"content\":[],\"model\":\"claude-x\",\"stop_reason\":null,\"usage\":{\"input_tokens\":12,\"output_tokens\":1}}}\n\n\
event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n\
event: ping\ndata: {\"type\": \"ping\"}\n\n\
event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"Hel\"}}\n\n\
event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"lo\"}}\n\n\
event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n\
event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"max_tokens\",\"stop_sequence\":null},\"usage\":{\"output_tokens\":4096}}\n\n\
event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n";
        let v = whole("anthropic", s).unwrap();
        assert_eq!(v["content"], json!([{ "type": "text", "text": "Hello" }]));
        assert_eq!(v["stop_reason"], json!("max_tokens"));
        assert_eq!(v["usage"], json!({ "input_tokens": 12, "output_tokens": 4096 }));
        assert_eq!(v["id"], json!("msg_1"));
        /* an error event, as the same error before the stream began; a stream cut off before message_stop */
        assert_eq!(whole("anthropic", "event: error\ndata: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"Overloaded\"}}\n\n"), Err("The model answered: Overloaded".to_string()));
        assert_eq!(whole("anthropic", "event: error\ndata: {\"type\":\"error\",\"error\":{\"type\":\"rate_limit_error\",\"message\":\"x\"}}\n\n"), Err(TOO_MANY.to_string()));
        assert_eq!(whole("anthropic", &s[..s.find("event: message_delta").unwrap()]), Err(CUT_OFF.to_string()));
        /* a block numbered far out is left out, not made room for */
        let far = "data: {\"type\":\"content_block_delta\",\"index\":4000000000,\"delta\":{\"type\":\"text_delta\",\"text\":\"x\"}}\n\ndata: {\"type\":\"message_stop\"}\n\n";
        assert_eq!(whole("anthropic", far).unwrap()["content"], json!([]));
    }
    #[test]
    fn a_gemini_stream_is_put_back_together() {
        let s = "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"Hel\"}],\"role\":\"model\"}}],\"modelVersion\":\"g\"}\r\n\r\n\
data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"lo\"}],\"role\":\"model\"},\"finishReason\":\"MAX_TOKENS\"}],\"usageMetadata\":{\"totalTokenCount\":7}}\r\n\r\n";
        let v = whole("gemini", s).unwrap();
        assert_eq!(v["candidates"][0]["content"]["parts"], json!([{ "text": "Hello" }]));
        assert_eq!(v["candidates"][0]["finishReason"], json!("MAX_TOKENS"));
        assert_eq!(v["usageMetadata"]["totalTokenCount"], json!(7));
        /* a question held back: its reason, and no candidates, as when it answers whole */
        let held = whole("gemini", "data: {\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}\n\n").unwrap();
        assert_eq!(held, json!({ "promptFeedback": { "blockReason": "SAFETY" } }));
        assert_eq!(whole("gemini", "data: {\"candidates\":[{\"content\":{\"parts\":[]},\"finishReason\":\"SAFETY\"}]}\n\n").unwrap()["candidates"][0]["finishReason"], json!("SAFETY"));
        /* an error, and a stream cut off before a reason it ended */
        assert_eq!(whole("gemini", "data: {\"error\":{\"code\":429,\"message\":\"quota\",\"status\":\"RESOURCE_EXHAUSTED\"}}\n\n"), Err(TOO_MANY.to_string()));
        assert_eq!(whole("gemini", "data: {\"error\":{\"code\":500,\"message\":\"internal\",\"status\":\"INTERNAL\"}}\n\n"), Err("The model answered: internal".to_string()));
        assert_eq!(whole("gemini", &s[..s.find("\r\n\r\n").unwrap() + 4]), Err(CUT_OFF.to_string()));
        /* the same pieces sent whole as one list, by a server that would not stream */
        let list = gemini_list("[{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"Hel\"}]}}]},{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"lo\"}]},\"finishReason\":\"STOP\"}]}]".into()).unwrap();
        assert_eq!(serde_json::from_str::<Value>(&list).unwrap()["candidates"][0]["content"]["parts"][0]["text"], json!("Hello"));
        /* an answer sent whole is passed on as it came */
        assert_eq!(gemini_list("{\"candidates\":[]}".into()), Ok("{\"candidates\":[]}".to_string()));
    }
    #[test]
    fn every_stream_stops_reading_when_stopped() {
        let stop = AtomicBool::new(true);
        for p in ["openai", "anthropic", "gemini"] {
            let mut asked = 0;
            let r = read_stream(p, Counting(&b"data: {}\n\n"[..], &mut asked), &stop);
            assert_eq!(r, Err(STOPPED.to_string()), "{p}");
            assert_eq!(asked, 0, "{p}");
        }
    }
    /// A reader that counts the reads asked of it.
    struct Counting<'a, R>(R, &'a mut usize);
    impl<R: std::io::Read> std::io::Read for Counting<'_, R> {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> { *self.1 += 1; self.0.read(buf) }
    }
    #[test]
    fn every_provider_is_asked_to_stream() {
        let ask = |p: &str, typed: &str, m: &str| { let (u, b) = question(p, &base(p, typed).unwrap(), m, "sys", "hello").unwrap(); streaming(p, &u, &b) };
        let (u, b) = ask("gemini", "", "gemini-x");
        assert_eq!(u.as_str(), "https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?alt=sse");
        assert!(b.get("stream").is_none());
        /* (a model's name still never leads elsewhere) */
        assert!(ask("gemini", "", "../../x?y=").0.as_str().starts_with("https://generativelanguage.googleapis.com/v1beta/models/..%2F..%2Fx%3Fy=:streamGenerateContent?alt=sse"));
        for (p, typed) in [("openai", ""), ("anthropic", ""), ("local", "http://localhost:11434/v1"), ("custom", "https://my.server.test/v1")] {
            let (u, b) = ask(p, typed, "m");
            assert_eq!(b["stream"], json!(true), "{p}");
            assert!(u.query().is_none(), "{p}");
        }
        /* a server that cannot stream the model is asked again, whole */
        assert!(cannot_stream("The model answered 400: {\"error\":{\"message\":\"Your organization must be verified to stream this model.\",\"param\":\"stream\"}}"));
        assert!(!cannot_stream("The model answered 400: {\"error\":{\"message\":\"bad model\"}}") && !cannot_stream("The model answered 500: stream"));
    }
    #[test]
    fn a_stop_ends_the_wait_before_the_first_word() {
        let stop = Arc::new(AtomicBool::new(false));
        /* a request that waits for its first word until the test lets it go */
        let (go, wait) = std::sync::mpsc::channel::<()>();
        let (s, began) = (stop.clone(), std::time::Instant::now());
        std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_millis(150)); s.store(true, Ordering::SeqCst); });
        let got = wait_for(&stop, move || { let _ = wait.recv(); 1 });
        assert_eq!(got, Ok(None));
        assert!(began.elapsed() < std::time::Duration::from_secs(2));
        drop(go);
        /* one that is not stopped gives its answer; one whose thread ends without one is an error */
        assert_eq!(wait_for(&AtomicBool::new(false), || 2), Ok(Some(2)));
        assert!(wait_for(&AtomicBool::new(false), || -> i32 { panic!("gone") }).is_err());
    }
    #[test]
    fn a_request_given_up_on_closes_its_connection_when_its_first_word_comes() {
        /* the connection: its first read waits until the test lets it go, and it says when it is closed (dropped) */
        struct Slow { first: Option<std::sync::mpsc::Receiver<()>>, reads: Arc<std::sync::atomic::AtomicUsize>, closed: Arc<AtomicBool> }
        impl std::io::Read for Slow {
            fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
                if let Some(w) = self.first.take() { let _ = w.recv(); }
                self.reads.fetch_add(1, Ordering::SeqCst);
                let line = b"data: {\"type\":\"ping\"}\n\n";
                buf[..line.len()].copy_from_slice(line);
                Ok(line.len())
            }
        }
        impl Drop for Slow { fn drop(&mut self) { self.closed.store(true, Ordering::SeqCst); } }
        let (go, first) = std::sync::mpsc::channel();
        let (reads, closed) = (Arc::new(std::sync::atomic::AtomicUsize::new(0)), Arc::new(AtomicBool::new(false)));
        let conn = Slow { first: Some(first), reads: reads.clone(), closed: closed.clone() };
        let stop = Arc::new(AtomicBool::new(false));
        let (flag, (tx, rx)) = (stop.clone(), std::sync::mpsc::channel());
        let s = stop.clone();
        std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_millis(100)); s.store(true, Ordering::SeqCst); });
        assert_eq!(wait_for(&stop, move || { let r = read_stream("anthropic", conn, &flag); let _ = tx.send(r); }), Ok(None));
        assert!(!closed.load(Ordering::SeqCst));
        /* the first word comes: the thread sees the stop, reads no more and closes the connection */
        go.send(()).unwrap();
        assert_eq!(rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap(), Err(STOPPED.to_string()));
        assert!(closed.load(Ordering::SeqCst));
        assert_eq!(reads.load(Ordering::SeqCst), 1);
    }
    #[test]
    fn only_a_few_lookups_at_once() {
        let held: Vec<_> = (0..MOST_LOOKUPS).map(|_| Lookup::take().unwrap()).collect();
        assert!(Lookup::take().is_none());
        drop(held);
        assert!(Lookup::take().is_some());
    }
}
