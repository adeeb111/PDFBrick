//! What a fleet stands on: who asks from another PC, results that were looked at again, and events that wait. Against a real door and the real helper program.
/* (the core's own yes card waits for a person: with it on, every yes here would be a no) */
#[cfg(all(windows, feature = "core-consent"))]
compile_error!("AppDoor's tests answer the yes card themselves: cargo test --no-default-features --features app-consent");
use appdoor::{Ask, Call, Door, Said};
use ed25519_dalek::{Signer, SigningKey};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{atomic::{AtomicBool, Ordering::SeqCst}, mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

fn cap(id: &str, lv: &str, class: &str, verify: bool) -> Value {
    let n = ["P0", "P1", "P2", "P3"].iter().position(|l| *l == lv).unwrap();
    json!({ "id": id, "group": "g", "what": format!("Does {id}."), "level": lv, "data_class": class, "reviewed_for_agents": true, "verify": verify, "execution": { "access": (["read", "observe", "create", "modify"][n]), "connectivity": "offline", "approval": (if class == "sensitive" { "strong_single" } else { ["none", "none", "yes_card", "strong_single"][n] }), "recovery": "retry_safe" }, "cost": "light", "timeout_ms": 30000, "inputs": { "type": "object", "additionalProperties": false, "properties": { "how": { "type": "string" } } } })
}
fn manifest(app: &str) -> Value {
    json!({ "schema_version": "1.0.0", "app_id": app, "app_version": "7.1", "capabilities": [cap("read", "P0", "general", false), cap("private", "P0", "personal", false), cap("secret", "P0", "sensitive", false), cap("slow", "P1", "general", false), cap("make", "P2", "general", true), cap("plain", "P2", "general", false)],
        "events": [{ "id": "link.down", "group": "g", "what": "The link went down.", "data_class": "general" }, { "id": "file.seen", "group": "g", "what": "A file was seen.", "data_class": "personal" }] })
}
#[test]
fn the_helper_an_agent_starts() {
    let Ok(app) = std::env::var("APPDOOR_HELPER") else { return };
    println!();
    std::process::exit(if std::env::var_os("APPDOOR_FAR").is_some() { appdoor::helper_remote(&app, "Demo") } else { appdoor::helper(&app, "Demo") });
}
struct Agent { child: Child, input: Option<ChildStdin>, lines: mpsc::Receiver<Value>, n: u64 }
impl Agent {
    fn new(app: &str, far: bool) -> Agent {
        let mut c = Command::new(std::env::current_exe().unwrap());
        c.args(["--exact", "the_helper_an_agent_starts", "--nocapture", "--test-threads=2"]).env("APPDOOR_HELPER", app);
        if far { c.env("APPDOOR_FAR", "1"); }
        let mut child = c.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        let (tx, lines) = mpsc::channel();
        let out = child.stdout.take().unwrap();
        std::thread::spawn(move || for l in BufReader::new(out).lines().map_while(Result::ok) { if let Ok(v) = serde_json::from_str(&l) { if tx.send(v).is_err() { break } } });
        let input = child.stdin.take();
        let mut a = Agent { child, input, lines, n: 0 };
        a.ask("initialize", json!({ "clientInfo": { "name": "Test agent" } }));
        a
    }
    fn start(&mut self, method: &str, params: Value) -> u64 { self.n += 1; let n = self.n; let i = self.input.as_mut().unwrap(); writeln!(i, "{}", json!({ "jsonrpc": "2.0", "id": n, "method": method, "params": params })).unwrap(); i.flush().unwrap(); n }
    fn wait(&mut self, n: u64) -> Value { let end = Instant::now() + Duration::from_secs(30); while let Ok(v) = self.lines.recv_timeout(end.saturating_duration_since(Instant::now())) { if v["id"] == json!(n) { return v; } } panic!("no answer to {n}") }
    fn ask(&mut self, method: &str, params: Value) -> Value { let n = self.start(method, params); self.wait(n) }
    fn call(&mut self, tool: &str, args: Value) -> Value { let r = self.ask("tools/call", json!({ "name": tool, "arguments": args })); if r["error"].is_object() { r } else { r["result"]["structuredContent"].clone() } }
    fn control(&mut self, args: Value) -> Value { self.call("appdoor_control", args) }
    fn prove(&mut self, k: &SigningKey) -> Value { let q = self.ask("appdoor/remote", json!({ "key": public(k) })); if q["error"].is_object() { return q; } self.ask("appdoor/remote_proof", json!({ "signature": sign(k, q["result"]["sign"].as_str().unwrap()) })) }
}
impl Drop for Agent { fn drop(&mut self) { self.input.take(); let _ = self.child.kill(); let _ = self.child.wait(); } }
fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }
fn public(k: &SigningKey) -> String { hex(k.verifying_key().as_bytes()) }
fn sign(k: &SigningKey, t: &str) -> String { hex(&k.sign(t.as_bytes()).to_bytes()) }
fn code(v: &Value) -> &str { v["error"]["data"]["appdoor_code"].as_str().unwrap_or("none") }
fn all() -> Value { json!({ "on": true, "max_level": "P3", "personal": true, "sensitive": true, "groups": { "*": true }, "tools": { "*": "featured" }, "events": { "*": true } }) }
struct App { door: Door, did: Arc<Mutex<Vec<String>>>, asked: Arc<Mutex<Vec<Ask>>>, stopped: Arc<AtomicBool> }
fn app(name: &str, file: Option<PathBuf>) -> App {
    appdoor::consent::without_hello();
    let (did, asked, stopped) = (Arc::new(Mutex::new(vec![])), Arc::new(Mutex::new(vec![])), Arc::new(AtomicBool::new(false)));
    let (d, q, st) = (did.clone(), asked.clone(), stopped.clone());
    let door = Door::open(&manifest(name).to_string(), file, move |c: Call| {
        d.lock().unwrap().push(c.tool.clone());
        if c.tool == "slow" { let end = Instant::now() + Duration::from_secs(15); while Instant::now() < end { if !c.may_commit() { st.store(true, SeqCst); break; } std::thread::sleep(Duration::from_millis(5)); } }
        if c.tool == "make#verify" {
            assert!(c.checking && !c.may_commit() && c.args["result"]["pages"] == 12);
            return match c.args["args"]["how"].as_str() { Some("bad") => Ok(json!({ "verified": false, "reason": "3 pages are missing" })), Some("odd") => Ok(json!({ "verified": "true" })), Some("throws") => Err("the file is locked".into()), _ => Ok(json!({ "verified": true, "evidence": { "pages": 12 } })) };
        }
        Ok(json!({ "pages": 12 }))
    }, move |a: Ask| { q.lock().unwrap().push(a); Said::Yes }).unwrap();
    App { door, did, asked, stopped }
}
fn folder(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("appdoor-r-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); d }

#[test]
fn a_remote_controller_is_off_then_proven_then_only_what_the_user_gave_it() {
    let (k, other) = (SigningKey::from_bytes(&[7; 32]), SigningKey::from_bytes(&[8; 32]));
    let a = app("r_who", None); a.door.set(&all()).unwrap();
    let mut g = Agent::new("r_who", true);
    for m in ["tools/list", "resources/list"] { assert_eq!(code(&g.ask(m, json!({}))), "REMOTE_NOT_PROVEN"); }
    for t in ["read", "appdoor_control", "appdoor_search_tools"] { assert_eq!(code(&g.call(t, json!({}))), "REMOTE_NOT_PROVEN"); }
    assert_eq!(code(&g.prove(&k)), "REMOTE_DISABLED", "off until the user turns it on");
    a.door.set(&json!({ "remote": { "on": true, "add": { "name": "Office", "key": public(&k) } } })).unwrap();
    assert!(a.door.set(&json!({ "remote": { "add": { "name": "Bad", "key": "00".repeat(32) } } })).is_err(), "a key anyone could sign for");
    /* another key, a signature used twice, one made for another PC */
    assert_eq!(code(&g.prove(&other)), "REMOTE_NOT_PROVEN");
    let q = g.ask("appdoor/remote", json!({ "key": public(&k) }))["result"].clone();
    let t = q["sign"].as_str().unwrap();
    assert_eq!(t, format!("appdoor-remote-1\nr_who\n{}\n{}", q["device_id"].as_str().unwrap(), q["nonce"].as_str().unwrap()));
    assert_eq!(code(&g.ask("appdoor/remote_proof", json!({ "signature": sign(&k, &t.replace(q["device_id"].as_str().unwrap(), &"a".repeat(32))) }))), "REMOTE_NOT_PROVEN");
    assert_eq!(code(&g.ask("appdoor/remote_proof", json!({ "signature": sign(&k, t) }))), "REMOTE_NOT_PROVEN", "that text was used up");
    let mut g = Agent::new("r_who", true);
    assert_eq!(g.prove(&k)["result"]["controller"], "Office");
    /* only reading, nothing personal, and never what is sensitive */
    let names: Vec<String> = g.ask("tools/list", json!({}))["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap().into()).collect();
    assert_eq!(names, ["read", "appdoor_control"]);
    let me = g.control(json!({ "action": "about" })); assert_eq!((&me["you_are"], me["device_id"].as_str().map(str::len)), (&json!("remote"), Some(32)));
    for t in ["private", "secret", "slow", "make"] { assert_eq!(code(&g.call(t, json!({}))), "CAPABILITY_UNAVAILABLE", "{t}"); }
    a.door.set(&json!({ "remote": { "max_level": "P3", "personal": true } })).unwrap();
    assert_eq!(g.call("private", json!({}))["status"], "completed");
    assert_eq!(code(&g.call("secret", json!({}))), "CAPABILITY_UNAVAILABLE");
    /* never more than an agent on the PC */
    a.door.set(&json!({ "tools": { "private": "off" } })).unwrap();
    assert_eq!(code(&g.call("private", json!({}))), "CAPABILITY_UNAVAILABLE");
    /* a change is asked for at the PC, and says who it is */
    let r = g.call("make", json!({}));
    assert_eq!((&r["receipt"]["origin"], &r["receipt"]["controller"], &r["receipt"]["device"], &r["receipt"]["app_version"]), (&json!("remote"), &json!("Office"), &q["device_id"], &json!("7.1")));
    assert_eq!(a.asked.lock().unwrap()[0].remote.as_deref(), Some("Office"));
    /* the local agent is as it was */
    let mut l = Agent::new("r_who", false);
    let r = l.call("make", json!({})); assert_eq!((&r["receipt"]["origin"], &r["receipt"]["controller"]), (&json!("local"), &Value::Null));
    /* and a job is its own controller's */
    assert_eq!(code(&g.control(json!({ "action": "job", "job_id": r["receipt"]["job_id"] }))), "JOB_NOT_FOUND");
}
#[test]
fn removing_a_controller_ends_what_it_runs_and_it_stays_removed() {
    let k = SigningKey::from_bytes(&[9; 32]); let f = folder("gone").join("agents.json");
    { let a = app("r_gone", Some(f.clone())); a.door.set(&all()).unwrap();
      a.door.set(&json!({ "remote": { "on": true, "max_level": "P1", "add": { "name": "Fleet", "key": public(&k) } } })).unwrap(); }
    let a = app("r_gone", Some(f.clone()));
    let mut g = Agent::new("r_gone", true); assert!(g.prove(&k)["result"].is_object(), "kept over a restart");
    let n = g.start("tools/call", json!({ "name": "slow", "arguments": {} }));
    let end = Instant::now() + Duration::from_secs(5); while a.did.lock().unwrap().is_empty() && Instant::now() < end { std::thread::sleep(Duration::from_millis(5)); }
    let mut l = Agent::new("r_gone", false); let m = l.start("tools/call", json!({ "name": "slow", "arguments": { "how": "local" } }));
    std::thread::sleep(Duration::from_millis(200));
    a.door.set(&json!({ "remote": { "remove": "Fleet" } })).unwrap();
    assert_eq!(code(&g.wait(n)), "REVOKED");
    /* (the app's work sees the stop at its next look, a moment after the agent is told: waited for, not timed) */
    let end = Instant::now() + Duration::from_secs(5); while !a.stopped.load(SeqCst) && Instant::now() < end { std::thread::sleep(Duration::from_millis(5)); }
    assert!(a.stopped.swap(false, SeqCst));
    assert_eq!(code(&g.call("read", json!({}))), "REMOTE_DISABLED");
    assert_eq!(code(&g.control(json!({ "action": "events" }))), "REMOTE_DISABLED");
    assert!(!a.stopped.load(SeqCst), "the local agent's goes on");
    a.door.stop_all(); l.wait(m);
    drop(a); let _a = app("r_gone", Some(f));
    assert_eq!(code(&Agent::new("r_gone", true).prove(&k)), "REMOTE_NOT_PROVEN");
}
#[test]
fn done_is_not_the_same_as_checked() {
    let a = app("r_check", None); a.door.set(&all()).unwrap(); let mut g = Agent::new("r_check", false);
    let r = g.call("make", json!({}));
    assert_eq!((&r["verification"]["status"], &r["verification"]["evidence"], &r["receipt"]["verification"]), (&json!("verified"), &json!({ "pages": 12 }), &json!("verified")));
    let bad = g.ask("tools/call", json!({ "name": "make", "arguments": { "how": "bad" } }))["result"].clone();
    assert_eq!((&bad["isError"], &bad["structuredContent"]["status"], &bad["structuredContent"]["verification"]["status"], &bad["structuredContent"]["verification"]["reason"]), (&json!(true), &json!("completed"), &json!("failed"), &json!("3 pages are missing")));
    for h in ["odd", "throws"] { assert_eq!(g.call("make", json!({ "how": h }))["receipt"]["verification"], "unavailable", "{h}: only a plain true is a yes"); }
    assert_eq!(g.call("plain", json!({}))["receipt"]["verification"], "unverified");
    assert!(g.call("read", json!({})).get("verification").is_none());
    assert_eq!(a.door.receipts()["whole"], true);
}
#[test]
fn events_wait_for_who_was_away() {
    let k = SigningKey::from_bytes(&[6; 32]); let f = folder("ev").join("agents.json");
    let next = { let a = app("r_ev", Some(f.clone())); a.door.set(&all()).unwrap(); a.door.set(&json!({ "remote": { "on": true, "add": { "name": "Fleet", "key": public(&k) } } })).unwrap();
        let mut g = Agent::new("r_ev", true); g.prove(&k);
        let n = g.control(json!({ "action": "events" }))["next"].clone(); drop(g);
        a.door.emit("link.down", json!({ "k": 1 })).unwrap(); a.door.emit("file.seen", json!({ "name": "tax.pdf" })).unwrap(); n };
    let a = app("r_ev", Some(f.clone()));
    a.door.emit("link.down", json!({ "k": 2 })).unwrap();
    let mut g = Agent::new("r_ev", true); g.prove(&k);
    let r = g.control(json!({ "action": "events", "since": next }));
    let got: Vec<&Value> = r["events"].as_array().unwrap().iter().filter(|e| e["event"] == "link.down").map(|e| &e["data"]["k"]).collect();
    assert_eq!((got, &r["missed"]), (vec![&json!(1), &json!(2)], &json!(false)), "{r}");
    assert!(!r.to_string().contains("tax.pdf"), "personal: not for a remote one");
    assert!(Agent::new("r_ev", false).control(json!({ "action": "events", "since": next })).to_string().contains("tax.pdf"));
    /* more than is kept, over a restart: said, not hidden */
    for n in 0..1300 { a.door.emit("link.down", json!(n)).unwrap(); }
    drop(g); drop(a);
    let ev = f.with_extension("events"); assert!(std::fs::metadata(&ev).unwrap().len() < 1 << 20, "it does not grow without end");
    let a = app("r_ev", Some(f.clone())); let mut g = Agent::new("r_ev", false);
    assert_eq!(g.control(json!({ "action": "events", "since": next }))["missed"], true);
    drop(g); drop(a);
    std::fs::write(&ev, b"broken").unwrap();
    let _a = app("r_ev", Some(f)); let r = Agent::new("r_ev", false).control(json!({ "action": "events", "since": next }));
    assert_eq!((&r["missed"], r["events"].as_array().unwrap().len()), (&json!(true), 0));
}
