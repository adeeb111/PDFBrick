//! A real agent's side (the helper program, its input and output) against a real door, on Linux and on Windows.
/* (the core's own yes card waits for a person: with it on, every yes here would be a no) */
#[cfg(all(windows, feature = "core-consent"))]
compile_error!("AppDoor's tests answer the yes card themselves: cargo test --no-default-features --features app-consent");
use appdoor::{Ask, Call, Door, Said};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{atomic::{AtomicUsize, Ordering::SeqCst}, mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

fn manifest(app: &str) -> Value { let mut m: Value = serde_json::from_str(include_str!("../../pilots/adeebometer/abilities.json")).unwrap(); m["app_id"] = json!(app); m }
/* On Windows a helper trusts only the very program it is itself (pipe.rs), as YourApp.exe --mcp is: so the helper is this test program, started again. */
fn helper(app: &str) -> Command { let mut c = Command::new(std::env::current_exe().unwrap()); c.args(["--exact", "the_helper_an_agent_starts", "--nocapture", "--test-threads=2"]).env("APPDOOR_HELPER", app); c }
#[test]
fn the_helper_an_agent_starts() { if let Ok(app) = std::env::var("APPDOOR_HELPER") { println!(); std::process::exit(appdoor::helper(&app, "Demo")); } }
struct Agent { child: Child, input: Option<ChildStdin>, lines: mpsc::Receiver<Value>, n: u64 }
impl Agent {
    fn new(app: &str) -> Agent {
        let mut child = helper(app).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        let (tx, lines) = mpsc::channel();
        let out = child.stdout.take().unwrap();
        std::thread::spawn(move || for l in BufReader::new(out).lines().map_while(Result::ok) { if let Ok(v) = serde_json::from_str(&l) { if tx.send(v).is_err() { break } } });
        let input = child.stdin.take();
        let mut a = Agent { child, input, lines, n: 0 };
        let r = a.ask("initialize", json!({ "protocolVersion": "2025-06-18", "clientInfo": { "name": "Test agent" } }));
        assert_eq!(r["result"]["protocolVersion"].as_str().map(|s| s.starts_with("2025")), Some(true), "{r}");
        a
    }
    fn send(&mut self, v: Value) { let i = self.input.as_mut().unwrap(); writeln!(i, "{v}").unwrap(); i.flush().unwrap(); }
    fn start(&mut self, method: &str, params: Value) -> u64 { self.n += 1; let n = self.n; self.send(json!({ "jsonrpc": "2.0", "id": n, "method": method, "params": params })); n }
    fn wait(&mut self, n: u64) -> Value { let end = Instant::now() + Duration::from_secs(20); while let Ok(v) = self.lines.recv_timeout(end.saturating_duration_since(Instant::now())) { if v["id"] == json!(n) { return v; } } panic!("no answer to {n}") }
    fn ask(&mut self, method: &str, params: Value) -> Value { let n = self.start(method, params); self.wait(n) }
    fn call(&mut self, tool: &str, args: Value) -> Value { self.ask("tools/call", json!({ "name": tool, "arguments": args })) }
    fn tools(&mut self) -> Vec<String> { self.ask("tools/list", json!({}))["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap().into()).collect() }
}
impl Drop for Agent { fn drop(&mut self) { self.input.take(); let _ = self.child.kill(); let _ = self.child.wait(); } }
fn code(v: &Value) -> &str { v["error"]["data"]["appdoor_code"].as_str().unwrap_or("none") }
fn all() -> Value { json!({ "on": true, "max_level": "P3", "personal": true, "groups": { "*": true }, "tools": { "*": "featured" } }) }
fn plain(app: &str, said: Said) -> (Door, Arc<Mutex<Vec<String>>>, Arc<Mutex<Vec<Ask>>>) {
    /* (Windows Hello is a no here on every PC, with it or without) */
    appdoor::consent::without_hello();
    let (did, asked) = (Arc::new(Mutex::new(Vec::new())), Arc::new(Mutex::new(Vec::new())));
    let (a, b) = (did.clone(), asked.clone());
    let d = Door::open(&manifest(app).to_string(), None, move |c: Call| { a.lock().unwrap().push(format!("{} {}", c.tool, c.args)); Ok(json!({ "ok": c.tool })) }, move |q: Ask| { b.lock().unwrap().push(q); said }).unwrap();
    (d, did, asked)
}

#[test]
fn closed_until_the_user_opens_it_and_each_part_on_its_own() {
    let (d, did, _) = plain("t_closed", Said::Yes);
    let mut a = Agent::new("t_closed");
    assert!(a.tools().is_empty());
    assert_eq!(code(&a.call("status", json!({}))), "ACCESS_DISABLED");
    d.set(&json!({ "on": true })).unwrap();
    assert_eq!(code(&a.call("status", json!({}))), "CAPABILITY_UNAVAILABLE");
    d.set(&json!({ "groups": { "network_health": true }, "tools": { "status": "featured", "history_day": "searchable" } })).unwrap();
    assert_eq!(a.tools(), ["status", "appdoor_control"], "personal data is off, so the searchable one is too");
    d.set(&json!({ "personal": true })).unwrap();
    assert_eq!(a.tools(), ["status", "appdoor_search_tools", "appdoor_control"]);
    let f = a.call("appdoor_search_tools", json!({ "query": "what happened on a day, its disconnects" }));
    assert_eq!(f["result"]["structuredContent"]["matches"][0]["id"], "history_day");
    assert!(f["result"]["structuredContent"]["matches"][0]["inputs"]["properties"]["date"].is_object());
    assert_eq!(a.call("history_day", json!({ "date": "2026-12-01" }))["result"]["structuredContent"]["result"]["ok"], "history_day");
    /* the same words for a tool that is off and one that does not exist */
    assert_eq!(a.call("flush_dns", json!({}))["error"]["message"], a.call("no_such", json!({}))["error"]["message"]);
    d.set(&json!({ "on": false })).unwrap();
    assert_eq!(code(&a.call("status", json!({}))), "ACCESS_DISABLED");
    assert_eq!(did.lock().unwrap().len(), 1);
}
#[test]
fn a_picture_goes_to_the_agent_as_an_image_and_never_as_text() {
    let d = Door::open(&manifest("t_picture").to_string(), None, |c: Call| Ok(json!({ "w": 9, "picture": { "data": "QUJD", "mime": if c.tool == "status" { "image/png" } else { "text/html" } } })), |_| Said::No).unwrap();
    d.set(&all()).unwrap();
    let mut a = Agent::new("t_picture");
    let r = a.call("status", json!({}));
    assert_eq!(r["result"]["content"][1], json!({ "type": "image", "data": "QUJD", "mimeType": "image/png" }), "{r}");
    assert_eq!(r["result"]["structuredContent"]["result"], json!({ "w": 9 }));
    assert!(!r["result"]["content"][0]["text"].as_str().unwrap().contains("QUJD"));
    /* anything that is no picture is not passed on as one */
    let r = a.call("history_day", json!({ "date": "2026-12-01" }));
    assert_eq!(r["result"]["content"].as_array().unwrap().len(), 1, "{r}");
}
#[test]
fn a_change_is_asked_for_and_a_plain_yes_never_stands_in_for_hello() {
    let (d, did, asked) = plain("t_yes", Said::Yes);
    d.set(&all()).unwrap();
    let mut a = Agent::new("t_yes");
    assert_eq!(code(&a.call("flush_dns", json!({}))), "STRONG_AUTH_UNAVAILABLE");
    let r = a.call("create_isp_report", json!({ "date": "2026-12-01", "output_name": "r.json" }));
    assert_eq!(r["result"]["structuredContent"]["status"], "completed", "{r}");
    let q = asked.lock().unwrap().clone();
    assert!(q[0].strong && !q[1].strong && q[1].client == "Test agent" && q[1].args["output_name"] == "r.json");
    assert_eq!(did.lock().unwrap().len(), 1);
    drop(a); drop(d);
    /* (a yes the app's callback gives is never Windows Hello: the core asks Hello itself, and where Hello can't be had, it is a no) */
    let (d, did, asked) = plain("t_hello", Said::Yes);
    d.set(&all()).unwrap();
    let mut a = Agent::new("t_hello");
    for _ in 0..2 { assert_eq!(code(&a.call("flush_dns", json!({}))), "STRONG_AUTH_UNAVAILABLE"); }
    assert_eq!((did.lock().unwrap().len(), asked.lock().unwrap().len()), (0, 2), "asked each time, done never");
    let (n, _, _) = plain("t_no", Said::No);
    n.set(&all()).unwrap();
    assert_eq!(code(&Agent::new("t_no").call("flush_dns", json!({}))), "APPROVAL_DENIED");
}
#[test]
fn inputs_and_destinations_are_checked_before_the_app_sees_them() {
    let (d, did, _) = plain("t_in", Said::Yes);
    d.set(&all()).unwrap();
    let mut a = Agent::new("t_in");
    for (t, x) in [("history_day", json!({})), ("history_day", json!({ "date": 4 })), ("status", json!({ "extra": 1 })), ("status", json!([1]))] { assert_eq!(code(&a.call(t, x.clone())), "INVALID_INPUT", "{t} {x}"); }
    for t in ["evil.example", "https://github.com@evil.example/", "sub.github.com", "http://[::1]/", "github.com.evil.example"] { assert_eq!(code(&a.call("check_destination", json!({ "target": t }))), "DESTINATION_DENIED", "{t}"); }
    d.set(&json!({ "destinations": ["example.org", "*.bad.example"] })).unwrap();
    assert_eq!(a.call("check_destination", json!({ "target": "https://Example.org:443/x?y" }))["result"]["isError"], false);
    assert_eq!(code(&a.call("check_destination", json!({ "target": "a.bad.example" }))), "DESTINATION_DENIED");
    assert_eq!(did.lock().unwrap().len(), 1);
}
#[test]
fn turned_off_while_it_runs_the_answer_stays_inside() {
    let (go, gone) = (Arc::new(Mutex::new(None::<mpsc::Sender<()>>)), Arc::new(AtomicUsize::new(0)));
    let (tx, started) = mpsc::channel(); *go.lock().unwrap() = Some(tx);
    let g = gone.clone();
    let d = Door::open(&manifest("t_off").to_string(), None, move |c| { let _ = go.lock().unwrap().as_ref().unwrap().send(()); let t = Instant::now(); while t.elapsed() < Duration::from_millis(1500) { if c.cancelled.load(SeqCst) { g.fetch_add(1, SeqCst); break; } std::thread::sleep(Duration::from_millis(5)); } Ok(json!("private")) }, |_| Said::No).unwrap();
    d.set(&all()).unwrap();
    let mut a = Agent::new("t_off");
    let n = a.start("tools/call", json!({ "name": "status", "arguments": {} }));
    started.recv_timeout(Duration::from_secs(10)).unwrap();
    d.set(&json!({ "on": false })).unwrap();
    let r = a.wait(n);
    assert!(r["error"].is_object() && !r.to_string().contains("private"), "{r}");
    /* (the agent has its answer at once; the app hears it on its own thread, a moment later) */
    let t = Instant::now(); while gone.load(SeqCst) < 1 && t.elapsed() < Duration::from_secs(1) { std::thread::sleep(Duration::from_millis(5)); }
    assert_eq!(gone.load(SeqCst), 1);
    /* only that tool taken away: its answer is withheld too */
    d.set(&all()).unwrap();
    let n = a.start("tools/call", json!({ "name": "status", "arguments": {} }));
    started.recv_timeout(Duration::from_secs(10)).unwrap();
    d.set(&json!({ "tools": { "status": "off" } })).unwrap();
    assert_eq!(code(&a.wait(n)), "CAPABILITY_UNAVAILABLE");
    /* the agent gives up, then leaves: each time the app is told to stop */
    d.set(&all()).unwrap();
    let n = a.start("tools/call", json!({ "name": "status", "arguments": {} }));
    started.recv_timeout(Duration::from_secs(10)).unwrap();
    a.send(json!({ "jsonrpc": "2.0", "method": "notifications/cancelled", "params": { "requestId": n } }));
    assert_eq!(code(&a.wait(n)), "REVOKED");
    a.start("tools/call", json!({ "name": "status", "arguments": {} }));
    started.recv_timeout(Duration::from_secs(10)).unwrap();
    drop(a);
    let t = Instant::now(); while gone.load(SeqCst) < 3 && t.elapsed() < Duration::from_secs(5) { std::thread::sleep(Duration::from_millis(10)); }
    assert_eq!(gone.load(SeqCst), 3);
}
#[test]
fn the_app_failing_never_takes_the_door_down() {
    let d = Door::open(&manifest("t_bad").to_string(), None, |c| match c.tool.as_str() { "status" => panic!("inside"), "history_day" => Err("no such day".into()), _ => Ok(json!("x".repeat(2 << 20))) }, |_| Said::Yes).unwrap();
    d.set(&all()).unwrap();
    let mut a = Agent::new("t_bad");
    assert!(a.call("status", json!({}))["error"].is_object());
    let r = a.call("history_day", json!({ "date": "2026-12-01" })); assert_eq!((&r["result"]["isError"], &r["result"]["structuredContent"]["error"]), (&json!(true), &json!("no such day")));
    /* (a tool that needs only a yes: one that needs Windows Hello is never done here, consent.rs) */
    assert_eq!(code(&a.call("create_isp_report", json!({ "date": "2026-12-01", "output_name": "r.json" }))), "PAYLOAD_TOO_LARGE");
    for x in ["not json", "[]", "{}", "{\"id\":{}}", "\u{0}"] { writeln!(a.input.as_mut().unwrap(), "{x}").unwrap(); }
    assert_eq!(a.ask("ping", json!({}))["result"], json!({}));
    assert_eq!(a.ask("tools/eat", json!({}))["error"]["code"], -32601);
    /* a message past the limit ends that agent's connection, and no other's */
    let mut b = Agent::new("t_bad");
    let _ = a.input.as_mut().unwrap().write_all("x".repeat(3 << 20).as_bytes());
    assert_eq!(b.ask("ping", json!({}))["result"], json!({}));
}
#[test]
fn one_limit_for_all_agents_together_and_a_record_with_no_secrets() {
    let (d, _, _) = plain("t_rate", Said::Yes);
    d.set(&all()).unwrap();
    let (mut a, mut b) = (Agent::new("t_rate"), Agent::new("t_rate"));
    let mut ok = 0;
    for k in 0..40 { if (if k % 2 == 0 { &mut a } else { &mut b }).call("status", json!({}))["result"].is_object() { ok += 1; } }
    assert_eq!(ok, 30);
    assert_eq!(code(&a.call("status", json!({}))), "RATE_LIMITED");
    a.call("status", json!({ "token": "hunter2", "file": "C:\\Users\\me\\x.pdf" }));
    let h = d.history();
    let last = h.as_array().unwrap().last().unwrap();
    assert_eq!((&last["inputs"]["token"], &last["inputs"]["file"], &last["client"]), (&json!("[redacted]"), &json!("<file>"), &json!("Test agent")));
}
#[test]
fn the_app_sees_who_waits_for_a_yes_and_for_how_long() {
    appdoor::consent::without_hello();
    let d = Door::open(&manifest("t_wait").to_string(), None, |c: Call| Ok(json!({ "ok": c.tool })), |_: Ask| { std::thread::sleep(Duration::from_millis(400)); Said::Yes }).unwrap();
    d.set(&all()).unwrap();
    let mut a = Agent::new("t_wait");
    let n = a.start("tools/call", json!({ "name": "create_isp_report", "arguments": { "date": "2026-12-01", "output_name": "r.json" } }));
    let end = Instant::now() + Duration::from_secs(5);
    let one = |d: &Door| d.jobs().as_array().unwrap().iter().find(|j| j["tool"] == "create_isp_report").cloned();
    while !one(&d).is_some_and(|j| j["asking"] == true) { assert!(Instant::now() < end, "never shown as asking: {}", d.jobs()); std::thread::sleep(Duration::from_millis(20)); }
    assert!(one(&d).unwrap()["ran_ms"].is_null(), "not begun while it is asked");
    assert_eq!(a.wait(n)["result"]["structuredContent"]["status"], "completed");
    let j = one(&d).unwrap();
    assert_eq!((&j["asking"], &j["client"]), (&json!(false), &json!("Test agent")));
    assert!(j["waiting_for_yes_ms"].as_u64().unwrap() >= 350 && j["ran_ms"].is_u64(), "{j}");
}
#[test]
fn settings_are_kept_and_what_an_update_brings_starts_off() {
    let dir = std::env::temp_dir().join(format!("appdoor-test-{}", std::process::id())); let f = dir.join("agents.json");
    let open = |m: &Value| Door::open(&m.to_string(), Some(f.clone()), |_| Ok(json!(1)), |_| Said::No).unwrap();
    let mut old = manifest("t_keep"); old["capabilities"].as_array_mut().unwrap().truncate(2);
    { let d = open(&old); assert_eq!(d.settings()["on"], false); d.set(&all()).unwrap(); }
    let d = open(&manifest("t_keep"));
    let now: Vec<(String, String)> = d.settings()["tools"].as_array().unwrap().iter().map(|t| (t["id"].as_str().unwrap().into(), t["now"].as_str().unwrap().into())).collect();
    assert_eq!(now.iter().filter(|t| t.1 != "off").map(|t| t.0.as_str()).collect::<Vec<_>>(), ["status", "history_day"]);
    for bad in [json!([]), json!({ "on": 1 }), json!({ "max_level": "P4" }), json!({ "tools": { "status": "yes" } })] { assert!(d.set(&bad).is_err(), "{bad}"); }
    drop(d);
    std::fs::write(&f, "{ broken").unwrap();
    assert_eq!(open(&manifest("t_keep")).settings()["on"], false);
    let _ = std::fs::remove_dir_all(dir);
}
#[test]
fn what_may_never_be_offered_is_refused_when_the_app_starts() {
    let open = |m: &Value| Door::open(&m.to_string(), None, |_| Ok(json!(1)), |_| Said::No).err();
    for (k, v) in [("level", json!("P4")), ("data_class", json!("confidential")), ("reviewed_for_agents", json!(false)), ("timeout_ms", json!(1)), ("id", json!("appdoor_x")), ("id", json!("Bad Id"))] { let mut m = manifest("t_never"); m["capabilities"][0][k] = v.clone(); assert!(open(&m).is_some(), "{k} {v}"); }
    let mut m = manifest("t_never"); m["capabilities"][4]["execution"]["approval"] = json!("none"); assert!(open(&m).is_some());
    assert!(open(&manifest("t_never")).is_none());
}
#[test]
fn with_the_app_closed_the_helper_says_to_open_it_and_a_second_copy_is_refused() {
    let mut a = Agent::new("t_gone"); assert!(a.tools().is_empty());
    assert!(a.call("status", json!({}))["error"]["message"].as_str().unwrap().contains("isn't open"));
    let (_d, _, _) = plain("t_twice", Said::No);
    assert!(Door::open(&manifest("t_twice").to_string(), None, |_| Ok(json!(1)), |_| Said::No).is_err());
    /* closed and opened again at once: the name is free */
    for _ in 0..5 { let (d, _, _) = plain("t_again", Said::No); d.set(&all()).unwrap(); assert_eq!(Agent::new("t_again").tools().len(), 6); }
}
