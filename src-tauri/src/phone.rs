// Phone link: a small web server on the local Wi-Fi, started only when the user asks and stopped
// after 10 idle minutes. It never sees content: phone and app encrypt with a key that travels in
// the QR code's #fragment, which browsers never send to the server. The server only relays.
use std::collections::VecDeque;
use std::io::Read;
use std::net::UdpSocket;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

const PAGE: &str = include_str!("../phone/phone.html");
const NACL: &str = include_str!("../phone/nacl.min.js");
const MAX_BODY: u64 = 40 * 1024 * 1024;
const IDLE: Duration = Duration::from_secs(600);

#[derive(Default)]
pub struct Phone(Mutex<Option<Session>>);

struct Session { server: Arc<tiny_http::Server>, sid: String, down: Arc<Mutex<VecDeque<String>>>, last: Arc<Mutex<Instant>> }

#[derive(serde::Serialize)]
pub struct Started { url: String, ip: String, port: u16, sid: String }

fn lan_ip() -> String {
    // asks the OS which interface it would use; no packet is sent
    UdpSocket::bind("0.0.0.0:0").and_then(|s| { s.connect("192.168.0.1:9")?; s.local_addr() })
        .map(|a| a.ip().to_string()).unwrap_or_else(|_| "127.0.0.1".into())
}

fn random_id() -> String {
    let mut b = [0u8; 12];
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let mut x = t ^ (std::process::id() as u128) << 64;
    for v in b.iter_mut() { x ^= x << 13; x ^= x >> 7; x ^= x << 17; *v = (x & 0xff) as u8; }
    b.iter().map(|v| format!("{v:02x}")).collect()
}

#[tauri::command]
pub fn phone_start(app: AppHandle, state: State<Phone>) -> Result<Started, String> {
    let mut g = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(s) = g.take() { s.server.unblock(); }
    let server = Arc::new(tiny_http::Server::http("0.0.0.0:0").map_err(|e| e.to_string())?);
    let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(0);
    let sid = random_id();
    let down = Arc::new(Mutex::new(VecDeque::<String>::new()));
    let last = Arc::new(Mutex::new(Instant::now()));
    let (srv, sid2, down2, last2) = (server.clone(), sid.clone(), down.clone(), last.clone());
    std::thread::spawn(move || {
        let prefix = format!("/s/{sid2}/");
        loop {
            let req = match srv.recv_timeout(Duration::from_secs(5)) {
                Ok(Some(r)) => r,
                Ok(None) => { if last2.lock().map(|l| l.elapsed() > IDLE).unwrap_or(true) { let _ = app.emit("phone-stopped", "idle"); break; } continue; }
                Err(_) => break,
            };
            let url = req.url().to_string();
            if !url.starts_with(&prefix) { let _ = req.respond(tiny_http::Response::empty(404)); continue; }
            if let Ok(mut l) = last2.lock() { *l = Instant::now(); }
            let path = &url[prefix.len()..];
            let html = |s: String, ct: &str| tiny_http::Response::from_string(s).with_header(tiny_http::Header::from_bytes(&b"Content-Type"[..], ct.as_bytes()).unwrap())
                .with_header(tiny_http::Header::from_bytes(&b"Cache-Control"[..], &b"no-store"[..]).unwrap())
                .with_header(tiny_http::Header::from_bytes(&b"Referrer-Policy"[..], &b"no-referrer"[..]).unwrap());
            match (req.method(), path.split('?').next().unwrap_or("")) {
                (tiny_http::Method::Get, "") => { let _ = req.respond(html(PAGE.replace("/*NACL*/", NACL), "text/html; charset=utf-8")); }
                (tiny_http::Method::Post, "up") => {
                    let mut req = req;
                    if req.body_length().unwrap_or(0) as u64 > MAX_BODY { let _ = req.respond(tiny_http::Response::empty(413)); continue; }
                    let mut body = String::new();
                    if req.as_reader().take(MAX_BODY).read_to_string(&mut body).is_ok() { let _ = app.emit("phone-up", body); let _ = req.respond(tiny_http::Response::empty(204)); }
                    else { let _ = req.respond(tiny_http::Response::empty(400)); }
                }
                (tiny_http::Method::Get, "down") => {
                    // waits up to 20 s for something to send back to the phone
                    let start = Instant::now();
                    let mut msg = None;
                    while start.elapsed() < Duration::from_secs(20) {
                        if let Ok(mut q) = down2.lock() { msg = q.pop_front(); }
                        if msg.is_some() { break; }
                        std::thread::sleep(Duration::from_millis(150));
                    }
                    let _ = req.respond(html(msg.unwrap_or_default(), "text/plain"));
                }
                _ => { let _ = req.respond(tiny_http::Response::empty(404)); }
            }
        }
    });
    let ip = lan_ip();
    let url = format!("http://{ip}:{port}/s/{sid}/");
    *g = Some(Session { server, sid: sid.clone(), down, last });
    Ok(Started { url, ip, port, sid })
}

#[tauri::command]
pub fn phone_send(msg: String, state: State<Phone>) -> Result<(), String> {
    let g = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(s) = g.as_ref() { if let Ok(mut q) = s.down.lock() { if q.len() > 50 { q.pop_front(); } q.push_back(msg); } }
    Ok(())
}

#[tauri::command]
pub fn phone_stop(state: State<Phone>) -> Result<(), String> {
    let mut g = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(s) = g.take() { s.server.unblock(); let _ = &s.sid; let _ = &s.last; }
    Ok(())
}
