// The door for AI agents (Settings ▸ Agentic AI). Agents such as Claude Desktop or VS Code ask PDFBrick through
// MindBot's own MCP server (mindbot/door, run in the page: src/ai/door.ts), which answers with Ask's MindBot and
// PDFBrick's tools. `pdfbrick mcp`, started by the agent, is only a relay: each line goes to the running PDFBrick over
// a local pipe and each answer comes back. PDFBrick is started in the tray when it is not running.
//
// The pipe's name is made from a secret kept in PDFBrick's settings folder (readable only by the person), and the
// relay sends the secret first: another program, or another person on this PC, can neither find the pipe nor use it.
// Off, Look or Act is kept in a file beside the AI switch, read on every line. PDFBrick's tools run in the page, as
// the Terminal's own commands (src/terminal/agent.ts); the files they read and write go through door_list, door_read
// and door_write here, which work only inside the folders chosen for agents.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::sync::mpsc;

/// The longest line taken from an agent (a question or a call names a few paths and settings).
const MAX_LINE: u64 = 1 << 20;
/// Agents connected at once.
const MAX_AGENTS: usize = 4;

fn dir() -> Option<PathBuf> { crate::aiswitch::file().and_then(|f| f.parent().map(PathBuf::from)) }
fn kept(name: &str) -> Option<String> { std::fs::read_to_string(dir()?.join(name)).ok().map(|s| s.trim().to_string()) }
fn keep(name: &str, text: &str) -> Result<(), String> {
    let d = dir().ok_or("no settings folder")?;
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&d.join(name), text.as_bytes())
}

/// "off", "look" or "act". Off when it was never set, and while the AI switch is off (it stops every kind of AI).
pub fn mode() -> String {
    if crate::aiswitch::mode() == "off" { return "off".into(); }
    match kept("agentic").as_deref() { Some(m @ ("look" | "act")) => m.into(), _ => "off".into() }
}

/// The folders PDFBrick's tools may use for an agent: those chosen in Settings that are still there, else Documents.
pub fn folders() -> Vec<PathBuf> {
    let chosen: Vec<PathBuf> = kept("agentic-folders").unwrap_or_default().lines().filter(|l| !l.trim().is_empty()).filter_map(|l| std::fs::canonicalize(l.trim()).ok()).filter(|p| p.is_dir()).collect();
    if !chosen.is_empty() { return chosen; }
    dirs::document_dir().and_then(|d| std::fs::canonicalize(d).ok()).into_iter().collect()
}

/// The AI switch was on "AI apps (MCP)" before Agentic AI: it becomes Ask, and agents may look, as they could.
pub fn carry_over() {
    if crate::aiswitch::mode() == "mcp" && crate::aiswitch::ai_switch_set("ask".into()).is_ok() && kept("agentic").is_none() { let _ = keep("agentic", "look"); }
}

#[tauri::command]
pub fn door_get() -> Value {
    let exe = crate::store::exe_for_others();
    json!({ "mode": mode(), "folders": folders().iter().map(|f| crate::files::usual(f)).collect::<Vec<_>>(), "exe": exe })
}
#[tauri::command]
pub fn door_set(mode: String) -> Result<(), String> {
    if !matches!(mode.as_str(), "off" | "look" | "act") { return Err("not a door position".into()); }
    keep("agentic", &mode)
}
/// Adds a folder agents may use, picked by the person in the system's folder picker (never a path the page names).
#[tauri::command]
pub async fn door_folder_add(app: AppHandle) -> Result<Vec<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder()).await.map_err(|e| e.to_string())?;
    let Some(picked) = picked else { return Ok(folders_now()) };
    let p = std::fs::canonicalize(picked.into_path().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let mut list: Vec<String> = kept("agentic-folders").unwrap_or_default().lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect();
    let s = crate::files::usual(&p);
    if !list.contains(&s) { list.push(s); }
    keep("agentic-folders", &list.join("\n"))?;
    Ok(folders_now())
}
/// Takes a folder off the list. With none left, agents are kept to Documents.
#[tauri::command]
pub fn door_folder_remove(folder: String) -> Result<Vec<String>, String> {
    let list: Vec<String> = kept("agentic-folders").unwrap_or_default().lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty() && *l != folder).collect();
    keep("agentic-folders", &list.join("\n"))?;
    Ok(folders_now())
}
fn folders_now() -> Vec<String> { folders().iter().map(|f| crate::files::usual(f)).collect() }

/// A folder chosen for agents, given as it was listed (door_get), resolved; else why not.
fn agents_folder(path: &str) -> Result<PathBuf, String> {
    let real = std::fs::canonicalize(path).map_err(|_| format!("{path} is not there"))?;
    if folders().iter().any(|f| *f == real) { Ok(real) } else { Err(format!("{path} is not a folder PDFBrick may use for agents")) }
}
/// The plain files directly in a folder chosen for agents, for their Terminal's /mnt (links left out).
#[tauri::command]
pub async fn door_list(path: String) -> Result<Vec<crate::watch::Entry>, String> {
    if mode() == "off" { return Err("PDFBrick is closed to AI agents.".into()); }
    crate::files::off_thread(move || Ok(crate::watch::entries(&agents_folder(&path)?, false)?.into_iter().filter(|e| crate::watch::plain(&e.name).is_ok() && !e.name.ends_with(".pdfbrick-saving") && !e.name.ends_with(".part")).collect())).await
}
/// A file's bytes for an agent's read: only while the door is open, only inside the folders chosen for agents,
/// checked on the file as opened (a link swapped in leads nowhere), at most 512 MB.
#[tauri::command]
pub fn door_read(path: String) -> Result<tauri::ipc::Response, String> {
    if mode() == "off" { return Err("PDFBrick is closed to AI agents.".into()); }
    let p = std::path::PathBuf::from(&path);
    if !p.is_absolute() { return Err(format!("{path} is not a full path")); }
    let allowed = folders();
    crate::files::read_at_most_within(&p, 512 * 1024 * 1024, &allowed).map_err(|e| format!("{path}: {e}"))?.map(tauri::ipc::Response::new).ok_or_else(|| format!("{path} is larger than 512 MB"))
}
/// A new file an agent's run made, written after the person's yes in the page: only in Act, only directly in a folder
/// chosen for agents, whole or not at all, never over a file (a name that is taken gets " (2)"). The name used.
#[tauri::command]
pub async fn door_write(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    if mode() != "act" { return Err("PDFBrick is not open to AI agents for writing (Settings, Agentic AI: Act).".into()); }
    let h = |k: &str| -> Result<String, String> { crate::files::percent_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let (dir, name) = (h("x-folder")?, h("x-name")?);
    let want = crate::files::safe_name(crate::watch::plain(&name)?);
    crate::watch::plain(&want)?;
    let bytes = crate::files::body_bytes(&request)?;
    crate::bricks::fits(bytes.len())?;
    crate::files::off_thread(move || {
        let at = crate::cli::write_new(&agents_folder(&dir)?.join(&want), &bytes)?;
        Ok(at.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or(want))
    }).await
}

/// The secret the pipe's name is made from: made once, kept in PDFBrick's settings folder.
fn secret() -> Option<String> {
    if let Some(s) = kept("door-secret").filter(|s| s.len() == 64) { return Some(s); }
    let mut b = [0u8; 32];
    getrandom::getrandom(&mut b).ok()?;
    let s: String = b.iter().map(|x| format!("{x:02x}")).collect();
    keep("door-secret", &s).ok()?;
    Some(s)
}
/// Where the relay finds the running PDFBrick.
fn place(secret: &str) -> String {
    use sha2::{Digest, Sha256};
    let h: String = Sha256::digest(format!("pdfbrick-door:{secret}").as_bytes()).iter().take(12).map(|x| format!("{x:02x}")).collect();
    if cfg!(windows) { format!(r"\\.\pipe\pdfbrick-door-{h}") } else { dir().map(|d| d.join(format!("door-{h}.sock")).to_string_lossy().into_owned()).unwrap_or_default() }
}

static NEXT: AtomicU64 = AtomicU64::new(1);
static AGENTS: Mutex<Option<HashMap<u64, mpsc::UnboundedSender<String>>>> = Mutex::new(None);
fn agents() -> std::sync::MutexGuard<'static, Option<HashMap<u64, mpsc::UnboundedSender<String>>>> { AGENTS.lock().unwrap_or_else(|e| e.into_inner()) }

/// The page's answer to one agent's line.
#[tauri::command]
pub fn door_out(agent: u64, line: String) {
    if let Some(tx) = agents().as_ref().and_then(|m| m.get(&agent)) { let _ = tx.send(line); }
}

/// One line, at most MAX_LINE long: Some(None) for a longer one (read to its end and dropped), None at the end.
async fn next_line<R: tokio::io::AsyncBufRead + Unpin>(r: &mut R) -> Option<Option<String>> {
    let mut buf = Vec::new();
    let n = r.take(MAX_LINE + 1).read_until(b'\n', &mut buf).await.ok()?;
    if n == 0 { return None; }
    if buf.len() as u64 > MAX_LINE && buf.last() != Some(&b'\n') {
        loop { let mut rest = Vec::new(); match r.take(1 << 16).read_until(b'\n', &mut rest).await { Ok(0) | Err(_) => return None, Ok(_) if rest.last() == Some(&b'\n') => break, _ => {} } }
        return Some(None);
    }
    if buf.len() as u64 > MAX_LINE { return Some(None); }
    Some(Some(String::from_utf8_lossy(&buf).trim_end().to_string()))
}

/// One agent through the relay: the secret first, then its lines to the page and the page's answers back.
async fn agent<S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin + Send + 'static>(app: AppHandle, stream: S, secret: String) {
    let (rd, mut wr) = tokio::io::split(stream);
    let mut rd = BufReader::new(rd);
    match next_line(&mut rd).await { Some(Some(s)) if s == secret => {}, _ => return }
    let id = NEXT.fetch_add(1, Ordering::SeqCst);
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    { let mut g = agents(); let m = g.get_or_insert_with(HashMap::new); if m.len() >= MAX_AGENTS { return; } m.insert(id, tx); }
    let writer = tokio::spawn(async move { while let Some(l) = rx.recv().await { if wr.write_all(format!("{l}\n").as_bytes()).await.is_err() || wr.flush().await.is_err() { break; } } });
    while let Some(line) = next_line(&mut rd).await {
        match line {
            Some(l) if !l.trim().is_empty() => { let _ = app.emit_to("main", "door:in", json!({ "agent": id, "line": l })); }
            Some(_) => {}
            None => { if let Some(tx) = agents().as_ref().and_then(|m| m.get(&id)) { let _ = tx.send(json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32600, "message": "message too large" } }).to_string()); } }
        }
    }
    agents().as_mut().map(|m| m.remove(&id));
    writer.abort();
    // (the page stops the agent's jobs and forgets its session)
    let _ = app.emit_to("main", "door:gone", json!({ "agent": id }));
}

/// Opens the door's pipe in the running app (main.rs setup): it waits for relays for as long as the app runs.
pub fn start(app: &AppHandle) {
    carry_over();
    let Some(secret) = secret() else { return };
    let (app, name) = (app.clone(), place(&secret));
    tauri::async_runtime::spawn(async move {
        #[cfg(windows)]
        {
            use tokio::net::windows::named_pipe::ServerOptions;
            let Ok(mut server) = ServerOptions::new().first_pipe_instance(true).reject_remote_clients(true).create(&name) else { return };
            loop {
                if server.connect().await.is_err() { continue; }
                let Ok(next) = ServerOptions::new().reject_remote_clients(true).create(&name) else { return };
                let conn = std::mem::replace(&mut server, next);
                tokio::spawn(agent(app.clone(), conn, secret.clone()));
            }
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::remove_file(&name);
            let Ok(l) = tokio::net::UnixListener::bind(&name) else { return };
            let _ = std::fs::set_permissions(&name, std::fs::Permissions::from_mode(0o600));
            while let Ok((s, _)) = l.accept().await { tokio::spawn(agent(app.clone(), s, secret.clone())); }
        }
    });
}

/// `pdfbrick mcp`: the relay an agent starts. Closed (Agentic AI off): each request is refused, saying where to open
/// it, and the relay ends. Else it finds the running PDFBrick (starting it in the tray), then passes lines both ways
/// until the agent closes its side.
pub fn relay(_args: &[String]) -> ! {
    let rt = match tokio::runtime::Builder::new_current_thread().enable_all().build() { Ok(r) => r, Err(e) => { eprintln!("PDFBrick: {e}"); std::process::exit(1) } };
    let code = rt.block_on(async {
        let mut out = tokio::io::stdout();
        let mut input = BufReader::new(tokio::io::stdin());
        let refuse = |id: Value, why: &str| json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32000, "message": why } }).to_string();
        if mode() == "off" {
            let why = "PDFBrick is closed to AI agents. Open it in PDFBrick: Settings, Agentic AI.";
            eprintln!("PDFBrick: {why}");
            while let Some(Some(l)) = next_line(&mut input).await {
                if let Some(id) = serde_json::from_str::<Value>(&l).ok().and_then(|m| m.get("id").cloned()) { let _ = out.write_all(format!("{}\n", refuse(id, why)).as_bytes()).await; let _ = out.flush().await; break; }
            }
            return 0;
        }
        let Some(secret) = secret() else { eprintln!("PDFBrick: its settings folder could not be used."); return 1 };
        let name = place(&secret);
        let mut started = false;
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(45);
        loop {
            #[cfg(windows)]
            let conn = tokio::net::windows::named_pipe::ClientOptions::new().open(&name);
            #[cfg(unix)]
            let conn = tokio::net::UnixStream::connect(&name).await;
            match conn {
                Ok(c) => return pass(c, secret, input, out).await,
                Err(_) if std::time::Instant::now() < deadline => {
                    if !started { started = true; if let Ok(exe) = std::env::current_exe() { let _ = std::process::Command::new(exe).arg("--tray").spawn(); } eprintln!("PDFBrick: starting PDFBrick in the tray for the AI agent."); }
                    tokio::time::sleep(std::time::Duration::from_millis(400)).await;
                }
                Err(e) => { eprintln!("PDFBrick could not be reached: {e}"); return 1; }
            }
        }
    });
    std::process::exit(code)
}

async fn pass<S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin>(conn: S, secret: String, mut input: BufReader<tokio::io::Stdin>, mut out: tokio::io::Stdout) -> i32 {
    let (rd, mut wr) = tokio::io::split(conn);
    if wr.write_all(format!("{secret}\n").as_bytes()).await.is_err() { return 1; }
    let mut rd = BufReader::new(rd);
    let up = async move { while let Some(l) = next_line(&mut input).await { if let Some(l) = l { if wr.write_all(format!("{l}\n").as_bytes()).await.is_err() { break; } let _ = wr.flush().await; } } };
    let down = async move { let mut l = String::new(); loop { l.clear(); match rd.read_line(&mut l).await { Ok(0) | Err(_) => break, Ok(_) => { if out.write_all(l.as_bytes()).await.is_err() { break; } let _ = out.flush().await; } } } };
    tokio::select! { _ = up => {}, _ = down => {} }
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn a_long_line_is_dropped_and_the_next_is_read() {
        let mut data = vec![b'x'; MAX_LINE as usize + 10];
        data.extend_from_slice(b"\n{\"a\":1}\n");
        let mut r = BufReader::new(std::io::Cursor::new(data));
        assert_eq!(next_line(&mut r).await, Some(None));
        assert_eq!(next_line(&mut r).await, Some(Some("{\"a\":1}".into())));
        assert_eq!(next_line(&mut r).await, None);
    }
    #[test]
    fn the_place_comes_from_the_secret() {
        assert_ne!(place("a"), place("b"));
        assert_eq!(place("a"), place("a"));
        if cfg!(windows) { assert!(place("a").starts_with(r"\\.\pipe\pdfbrick-door-")); }
    }
}
