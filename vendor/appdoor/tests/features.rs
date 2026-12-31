//! The ten things an agent and its user can count on, each against a real door with the real helper program.
/* (the core's own yes card waits for a person: with it on, every yes here would be a no) */
#[cfg(all(windows, feature = "core-consent"))]
compile_error!("AppDoor's tests answer the yes card themselves: cargo test --no-default-features --features app-consent");
use appdoor::{Ask, Call, Door, Said};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{atomic::{AtomicBool, Ordering::SeqCst}, mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

fn cap(id: &str, lv: &str, more: Value) -> Value {
    let access = match lv { "P0" => "read", "P1" => "observe", "P2" => "create", _ => "modify" };
    let approval = match lv { "P2" => "yes_card", "P3" => "strong_single", _ => "none" };
    let mut c = json!({ "id": id, "group": "g", "what": format!("Does {id}."), "level": lv, "data_class": "general", "reviewed_for_agents": true, "execution": { "access": access, "connectivity": "offline", "approval": approval, "recovery": "retry_safe" }, "cost": "light", "timeout_ms": 60000, "inputs": { "type": "object", "additionalProperties": false, "properties": {} } });
    for (k, v) in more.as_object().unwrap() { c[k] = v.clone(); }
    c
}
fn text(more: Value) -> Value { let mut p = json!({ "type": "string" }); for (k, v) in more.as_object().unwrap() { p[k] = v.clone(); } p }
fn manifest(app: &str) -> Value {
    let one = |k: &str, p: Value| json!({ "type": "object", "additionalProperties": false, "required": [k], "properties": { k: p } });
    json!({ "schema_version": "1.0.0", "app_id": app, "app_version": "1", "capabilities": [
        cap("read", "P0", json!({ "default_visibility": "featured" })), cap("slow", "P1", json!({})), cap("private", "P0", json!({ "data_class": "personal" })),
        cap("open", "P0", json!({ "inputs": one("file", text(json!({ "scope": "folder" }))) })),
        cap("project", "P0", json!({ "scopes": ["project"], "inputs": { "type": "object", "additionalProperties": false, "properties": { "name": text(json!({ "scope": "project" })) } } })),
        cap("make", "P2", json!({ "dry_run": true, "inputs": one("name", text(json!({}))) })), cap("make2", "P2", json!({ "inputs": one("name", text(json!({}))) })), cap("change", "P3", json!({})) ],
        "events": [ { "id": "link.down", "group": "g", "what": "The link went down.", "data_class": "general" }, { "id": "file.seen", "group": "g", "what": "A file was seen.", "data_class": "personal" } ] })
}
/* On Windows a helper trusts only the very program it is itself (pipe.rs), as YourApp.exe --mcp is: so the helper is this test program, started again. */
fn helper(app: &str) -> Command { let mut c = Command::new(std::env::current_exe().unwrap()); c.args(["--exact", "the_helper_an_agent_starts", "--nocapture", "--test-threads=2"]).env("APPDOOR_HELPER", app); c }
#[test]
fn the_helper_an_agent_starts() { if let Ok(app) = std::env::var("APPDOOR_HELPER") { println!(); std::process::exit(appdoor::helper(&app, "Demo")); } }
struct Agent { child: Child, input: Option<ChildStdin>, lines: mpsc::Receiver<Value>, n: u64, heard: Vec<Value> }
impl Agent {
    fn new(app: &str) -> Agent { Agent::named(app, "Test agent") }
    fn named(app: &str, name: &str) -> Agent {
        let mut child = helper(app).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        let (tx, lines) = mpsc::channel();
        let out = child.stdout.take().unwrap();
        std::thread::spawn(move || for l in BufReader::new(out).lines().map_while(Result::ok) { if let Ok(v) = serde_json::from_str(&l) { if tx.send(v).is_err() { break } } });
        let input = child.stdin.take();
        let mut a = Agent { child, input, lines, n: 0, heard: vec![] };
        a.ask("initialize", json!({ "protocolVersion": "2025-11-25", "clientInfo": { "name": name } }));
        a
    }
    fn start(&mut self, method: &str, params: Value) -> u64 { self.n += 1; let n = self.n; let i = self.input.as_mut().unwrap(); writeln!(i, "{}", json!({ "jsonrpc": "2.0", "id": n, "method": method, "params": params })).unwrap(); i.flush().unwrap(); n }
    fn wait(&mut self, n: u64) -> Value { let end = Instant::now() + Duration::from_secs(40); while let Ok(v) = self.lines.recv_timeout(end.saturating_duration_since(Instant::now())) { if v["id"] == json!(n) { return v; } self.heard.push(v); } panic!("no answer to {n}") }
    fn ask(&mut self, method: &str, params: Value) -> Value { let n = self.start(method, params); self.wait(n) }
    fn call(&mut self, tool: &str, args: Value) -> Value { let r = self.ask("tools/call", json!({ "name": tool, "arguments": args })); if r["error"].is_object() { r } else { r["result"]["structuredContent"].clone() } }
    fn control(&mut self, args: Value) -> Value { self.call("appdoor_control", args) }
    fn done(&mut self, id: &Value) -> Value { for _ in 0..4 { let r = self.control(json!({ "action": "job", "job_id": id, "wait_s": 5 })); if r["ended_at"].is_u64() { return r; } } panic!("the job did not end") }
}
impl Drop for Agent { fn drop(&mut self) { self.input.take(); let _ = self.child.kill(); let _ = self.child.wait(); } }
fn code(v: &Value) -> &str { v["error"]["data"]["appdoor_code"].as_str().unwrap_or("none") }
fn all() -> Value { json!({ "on": true, "max_level": "P3", "personal": true, "groups": { "*": true }, "tools": { "*": "featured" }, "events": { "*": true } }) }
struct App { door: Door, did: Arc<Mutex<Vec<String>>>, asked: Arc<Mutex<Vec<Ask>>>, hold: Arc<AtomicBool>, stopped: Arc<AtomicBool>, say: Arc<Mutex<Said>> }
/// `slow` and `make "slow"` go on until `hold` is let go, or they are told to stop.
fn app(name: &str, file: Option<&Path>) -> App {
    /* (Windows Hello is a no here on every PC, with it or without) */
    appdoor::consent::without_hello();
    let (did, asked, hold, stopped, say) = (Arc::new(Mutex::new(vec![])), Arc::new(Mutex::new(vec![])), Arc::new(AtomicBool::new(true)), Arc::new(AtomicBool::new(false)), Arc::new(Mutex::new(Said::Yes)));
    let (d, h, st, q, y) = (did.clone(), hold.clone(), stopped.clone(), asked.clone(), say.clone());
    let door = Door::open(&manifest(name).to_string(), file.map(Into::into), move |c: Call| {
        d.lock().unwrap().push(c.tool.clone());
        if c.tool == "make#preview" { assert!(!c.may_commit()); return Ok(json!({ "would_make": c.args["name"] })); }
        if c.tool == "slow" || c.args["name"] == "slow" { while h.load(SeqCst) { if !c.may_commit() { st.store(true, SeqCst); return Err("stopped before the write".into()); } std::thread::sleep(Duration::from_millis(5)); } }
        Ok(json!({ "did": c.tool, "args": c.args, "scopes": c.scopes }))
    }, move |a: Ask| { q.lock().unwrap().push(a); *y.lock().unwrap() }).unwrap();
    App { door, did, asked, hold, stopped, say }
}
fn folder(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("appdoor-f-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); let d = std::fs::canonicalize(d).unwrap(); d.to_str().and_then(|t| t.strip_prefix(r"\\?\")).map(PathBuf::from).unwrap_or(d) }
fn count(a: &App, t: &str) -> usize { a.did.lock().unwrap().iter().filter(|x| *x == t).count() }

#[test]
fn discovery_tells_what_may_be_used_and_nothing_else() {
    let a = app("f_about", None); let mut g = Agent::new("f_about");
    assert_eq!(code(&g.control(json!({ "action": "about" }))), "ACCESS_DISABLED");
    a.door.set(&json!({ "on": true, "profile": "look" })).unwrap();
    let r = g.control(json!({ "action": "about" }));
    let ids: Vec<&str> = r["groups"]["g"].as_array().unwrap().iter().map(|t| t["id"].as_str().unwrap()).collect();
    assert_eq!(ids, ["read", "open", "project"], "personal data is off, and so is what does more than read");
    assert!(!r.to_string().contains("private"));
    assert_eq!(code(&g.control(json!({ "action": "about", "tool": "make" }))), "CAPABILITY_UNAVAILABLE");
    a.door.set(&json!({ "profile": "help" })).unwrap();
    let m = g.control(json!({ "action": "about", "tool": "make" }));
    assert_eq!((&m["asks"], &m["dry_run"]), (&json!("yes"), &json!("by_the_app")));
    assert!(m["inputs"]["properties"]["_operation_id"].is_object());
}
#[test]
fn a_profile_sets_it_all_and_everything_is_only_for_a_time() {
    let dir = folder("profile"); let f = dir.join("agents.json");
    { let a = app("f_prof", Some(&f));
      a.door.set(&json!({ "on": true, "profile": "check" })).unwrap();
      assert_eq!(a.door.settings()["profile"]["name"], "check");
      assert!(a.door.set(&json!({ "profile": "everything" })).is_err());
      assert!(a.door.set(&json!({ "profile": "help", "minutes": 9999 })).is_err());
      a.door.set(&json!({ "personal": true, "save_profile": "mine" })).unwrap();
      a.door.set(&json!({ "profile": "everything", "minutes": 30 })).unwrap();
      let s = a.door.settings(); assert_eq!((&s["profile"]["name"], &s["max_level"]), (&json!("everything"), &json!("P3")));
      let mut g = Agent::new("f_prof");
      /* a change is still asked for, and Hello can't be had here */
      assert_eq!(code(&g.call("change", json!({}))), "STRONG_AUTH_UNAVAILABLE");
      /* a change by hand ends the window at once */
      a.door.set(&json!({ "tools": { "read": "off" } })).unwrap();
      assert_eq!(a.door.settings()["max_level"], "P1");
      assert_eq!(code(&g.call("read", json!({}))), "CAPABILITY_UNAVAILABLE");
      a.door.set(&json!({ "profile": "everything", "minutes": 30 })).unwrap(); }
    let a = app("f_prof", Some(&f));
    assert_eq!(a.door.settings()["max_level"], "P1", "a window does not outlive the app");
    a.door.set(&json!({ "profile": "mine" })).unwrap();
    assert_eq!((&a.door.settings()["profile"]["name"], &a.door.settings()["personal"]), (&json!("mine"), &json!(true)));
}
#[test]
fn only_the_folders_and_projects_the_user_chose() {
    let (yes, no) = (folder("in"), folder("out"));
    std::fs::write(yes.join("a.txt"), "").unwrap(); std::fs::write(no.join("b.txt"), "").unwrap();
    let evil = PathBuf::from(format!("{}-evil", yes.display())); let _ = std::fs::create_dir_all(&evil); std::fs::write(evil.join("c.txt"), "").unwrap();
    let a = app("f_scope", None); a.door.set(&all()).unwrap(); let mut g = Agent::new("f_scope");
    let mut open = |p: &Path| g.call("open", json!({ "file": p.to_str().unwrap() }));
    assert_eq!(code(&open(&yes.join("a.txt"))), "SCOPE_DENIED", "nothing chosen is nothing reached");
    a.door.set(&json!({ "scopes": { "folder": [yes.to_str().unwrap()], "project": ["A"] } })).unwrap();
    assert_eq!(open(&yes.join("a.txt"))["status"], "completed");
    assert_eq!(open(&yes.join("new.txt"))["status"], "completed");
    #[cfg(unix)] { std::os::unix::fs::symlink(no.join("b.txt"), yes.join("link.txt")).unwrap(); std::os::unix::fs::symlink(no.join("gone"), yes.join("dead.txt")).unwrap(); for l in ["link.txt", "dead.txt"] { assert_eq!(code(&open(&yes.join(l))), "SCOPE_DENIED", "{l}"); } }
    let there = open(&no.join("b.txt")); let not = open(&no.join("nothing.txt"));
    assert_eq!((code(&there), &there["error"]), ("SCOPE_DENIED", &not["error"]), "what exists outside is not told");
    for p in [yes.join("..").join(no.file_name().unwrap()).join("b.txt"), PathBuf::from("a.txt"), evil.join("c.txt")] { assert_eq!(code(&open(&p)), "SCOPE_DENIED", "{p:?}"); }
    #[cfg(windows)] {
        let t = yes.to_str().unwrap();
        assert_eq!(open(Path::new(&t.to_uppercase()).join("A.TXT").as_path())["status"], "completed", "the same file in other letters");
        for p in [format!(r"\\?\{t}\a.txt"), format!(r"{t}\a.txt:hidden"), r"\\server\share\a.txt".into(), format!(r"\\localhost\{}", t.replace(':', "$")), r"C:a.txt".into(), format!(r"{t}\new.")] { assert_eq!(code(&open(Path::new(&p))), "SCOPE_DENIED", "{p}"); }
    }
    assert_eq!(g.call("project", json!({}))["result"]["scopes"]["project"], json!(["A"]));
    assert_eq!(g.call("project", json!({ "name": "A" }))["status"], "completed");
    assert_eq!(code(&g.call("project", json!({ "name": "B" }))), "SCOPE_DENIED");
    assert!(a.door.set(&json!({ "scopes": { "folder": ["/"] } })).is_err());
    let _ = std::fs::remove_dir_all(evil);
}
#[test]
fn a_dry_run_changes_nothing_and_asks_nobody() {
    let a = app("f_dry", None); a.door.set(&all()).unwrap(); let mut g = Agent::new("f_dry");
    let r = g.call("make", json!({ "name": "x", "_dry_run": true }));
    assert_eq!((&r["status"], &r["changed"], &r["from_app"], &r["result"]["would_make"]), (&json!("previewed"), &json!(false), &json!(true), &json!("x")));
    let r = g.call("make2", json!({ "name": "x", "_dry_run": true }));
    assert_eq!((&r["status"], &r["from_app"], &r["would_ask"]), (&json!("previewed"), &json!(false), &json!("yes")));
    let r = g.call("change", json!({ "_dry_run": true })); assert_eq!(r["would_ask"], "windows_hello");
    assert_eq!(*a.did.lock().unwrap(), ["make#preview"]);
    assert!(a.asked.lock().unwrap().is_empty() && a.door.receipts()["receipts"].as_array().unwrap().is_empty());
    assert_eq!(code(&g.call("make", json!({ "name": "x", "_dry_run": "yes" }))), "INVALID_INPUT");
}
#[test]
fn one_yes_for_several_covers_only_those_and_a_no_is_respected() {
    let a = app("f_ask", None); a.door.set(&all()).unwrap(); let mut g = Agent::new("f_ask");
    let one = |n: &str| json!({ "tool": "make", "arguments": { "name": n } });
    assert_eq!(code(&g.control(json!({ "action": "ask", "calls": [one("1"), { "tool": "change", "arguments": {} }] }))), "ASK_ONE_BY_ONE");
    assert_eq!(g.control(json!({ "action": "ask", "calls": [one("1"), one("2"), one("3")] }))["approved"], 3);
    for n in ["1", "2"] { assert_eq!(g.call("make", json!({ "name": n }))["receipt"]["approved_by"], "yes_for_several"); }
    assert_eq!(a.asked.lock().unwrap().len(), 1);
    /* used up, another one, another agent: each is asked for */
    assert_eq!(g.call("make", json!({ "name": "1" }))["receipt"]["approved_by"], "yes");
    assert_eq!(Agent::new("f_ask").call("make", json!({ "name": "3" }))["receipt"]["approved_by"], "yes");
    /* settings changed: the rest of that yes is gone */
    a.door.set(&json!({ "personal": false })).unwrap();
    assert_eq!(g.call("make", json!({ "name": "3" }))["receipt"]["approved_by"], "yes");
    *a.say.lock().unwrap() = Said::No;
    for _ in 0..3 { assert_eq!(code(&g.call("make", json!({ "name": "no" }))), "APPROVAL_DENIED"); }
    let n = a.asked.lock().unwrap().len();
    assert_eq!(code(&g.call("make", json!({ "name": "no" }))), "ASKING_PAUSED");
    assert_eq!(a.asked.lock().unwrap().len(), n, "not asked a fourth time");
}
#[test]
fn an_operation_id_is_only_its_own_agents() {
    let dir = folder("mine"); let f = dir.join("agents.json");
    let x = json!({ "name": "report", "_operation_id": "report-1" });
    let a = app("f_mine", Some(&f)); a.door.set(&all()).unwrap();
    let mut g = Agent::new("f_mine");
    let first = g.call("make", x.clone());
    /* (another agent sending the same _operation_id gets its own run, never the first one's answer, nor word that it was used) */
    let mut other = Agent::named("f_mine", "Other agent");
    let theirs = other.call("make", json!({ "name": "other", "_operation_id": "report-1" }));
    assert!(theirs["replayed"] != json!(true) && theirs["receipt"] != first["receipt"] && code(&theirs) != "OPERATION_ID_REUSED", "{theirs}");
    assert_eq!(g.call("make", x)["replayed"], json!(true));
    assert_eq!(count(&a, "make"), 2);
}

#[test]
fn receipts_and_the_same_request_never_done_twice_over_a_restart_too() {
    let dir = folder("once"); let f = dir.join("agents.json");
    let x = json!({ "name": "report", "_operation_id": "report-2026-12" });
    let first = { let a = app("f_once", Some(&f)); a.door.set(&all()).unwrap(); let mut g = Agent::new("f_once");
        let r = g.call("make", x.clone());
        assert_eq!((&r["receipt"]["outcome"], &r["receipt"]["approved_by"], &r["receipt"]["operation_id"]), (&json!("completed"), &json!("yes"), &json!("report-2026-12")));
        let again = g.call("make", x.clone());
        assert_eq!((&again["replayed"], &again["result"], &again["receipt"]), (&json!(true), &r["result"], &r["receipt"]));
        assert_eq!(code(&g.call("make", json!({ "name": "other", "_operation_id": "report-2026-12" }))), "OPERATION_ID_REUSED");
        assert!(g.call("read", json!({})).get("receipt").is_none());
        assert_eq!((count(&a, "make"), a.asked.lock().unwrap().len()), (1, 1)); r };
    let a = app("f_once", Some(&f)); let mut g = Agent::new("f_once");
    let again = g.call("make", x);
    assert_eq!((&again["replayed"], &again["result"], &again["receipt"]), (&json!(true), &first["result"], &first["receipt"]));
    assert_eq!(count(&a, "make"), 0);
    g.call("make", json!({ "name": "second" }));
    let r = a.door.receipts();
    assert_eq!((&r["whole"], r["receipts"].as_array().unwrap().len()), (&json!(true), 2));
    assert_eq!(r["receipts"][1]["previous"], r["receipts"][0]["hash"]);
    /* a line changed in the file shows */
    drop(g); drop(a);
    let j = dir.join("agents.jobs"); let b = std::fs::read(&j).unwrap();
    /* (sealed on Windows, plain elsewhere: there, one letter of an outcome; here, any byte) */
    let mut b2 = b.clone();
    if cfg!(windows) { let k = b2.len() - 40; b2[k] ^= 1; } else { let k = b.windows(21).position(|w| w == b"\"outcome\":\"completed\"").unwrap() + 11; b2[k] = b'C'; }
    std::fs::write(&j, b2).unwrap();
    for _ in 0..2 { assert_eq!(app("f_once", Some(&f)).door.receipts()["whole"], false); }
    assert_eq!(std::fs::read_dir(&dir).unwrap().filter(|e| e.as_ref().unwrap().path().extension().is_some_and(|x| x == "damaged")).count(), 1);
}
#[test]
fn what_cannot_be_written_down_is_not_done() {
    let dir = folder("full"); let f = dir.join("agents.json");
    let a = app("f_full", Some(&f)); a.door.set(&all()).unwrap(); let mut g = Agent::new("f_full");
    /* (a folder where the record should be: no write can succeed) */
    std::fs::create_dir(dir.join("agents.jobs")).unwrap();
    assert_eq!(code(&g.call("make", json!({ "name": "x", "_operation_id": "never-begun" }))), "JOURNAL_UNAVAILABLE");
    assert_eq!((count(&a, "make"), a.door.receipts()["receipts"].as_array().unwrap().len()), (0, 0));
    std::fs::remove_dir(dir.join("agents.jobs")).unwrap();
    assert_eq!(g.call("make", json!({ "name": "x", "_operation_id": "never-begun" }))["status"], "completed", "nothing was done, so it may be tried again");
}
#[test]
fn a_job_goes_on_without_its_agent() {
    let a = app("f_job", None); a.door.set(&all()).unwrap();
    let mut g = Agent::new("f_job");
    let t = Instant::now();
    let r = g.call("make", json!({ "name": "slow", "_background": true }));
    assert!(t.elapsed() < Duration::from_secs(2) && r["job_id"].is_string(), "{r}");
    let end = Instant::now() + Duration::from_secs(5); while count(&a, "make") == 0 && Instant::now() < end { std::thread::sleep(Duration::from_millis(5)); }
    /* the same one again, by mistake, is the same job */
    assert_eq!(g.call("make", json!({ "name": "slow" }))["job_id"], r["job_id"]);
    drop(g);
    std::thread::sleep(Duration::from_millis(300));
    a.hold.store(false, SeqCst);
    let mut g = Agent::new("f_job");
    let d = g.done(&r["job_id"]);
    assert_eq!((&d["state"], &d["answer"]["result"]["did"], &d["receipt"]["outcome"]), (&json!("completed"), &json!("make"), &json!("completed")));
    assert_eq!(count(&a, "make"), 1);
    assert_eq!(code(&g.control(json!({ "action": "job", "job_id": "guess" }))), "JOB_NOT_FOUND");
    a.hold.store(true, SeqCst);
    let r = g.call("slow", json!({ "_background": true }));
    g.control(json!({ "action": "cancel", "job_id": r["job_id"] }));
    assert_eq!(g.done(&r["job_id"])["state"], "cancelled");
}
#[test]
fn what_takes_long_becomes_a_job_by_itself() {
    let a = app("f_long", None); a.door.set(&all()).unwrap(); let mut g = Agent::new("f_long");
    let r = g.call("slow", json!({}));
    assert_eq!(r["status"], "running", "{r}");
    a.hold.store(false, SeqCst);
    assert_eq!(g.done(&r["job_id"])["answer"]["result"]["did"], "slow");
}
/* the app that is killed in the test below */
#[test]
fn the_app_that_is_killed() {
    let Some(f) = std::env::var_os("APPDOOR_KILLED") else { return };
    let a = app("f_kill", Some(Path::new(&f))); a.door.set(&all()).unwrap();
    println!("\nopen"); std::io::stdout().flush().unwrap();
    std::thread::sleep(Duration::from_secs(60));
}
#[test]
fn the_app_killed_in_the_middle_is_told_as_not_known() {
    let dir = folder("kill"); let f = dir.join("agents.json");
    let mut p = Command::new(std::env::current_exe().unwrap()).args(["--exact", "the_app_that_is_killed", "--nocapture"]).env("APPDOOR_KILLED", &f).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().unwrap();
    assert!(BufReader::new(p.stdout.take().unwrap()).lines().map_while(Result::ok).any(|l| l == "open"));
    let x = json!({ "name": "slow", "_operation_id": "killed-op-1", "_background": true });
    let mut g = Agent::new("f_kill"); let r = g.call("make", x.clone());
    let end = Instant::now() + Duration::from_secs(5);
    while Instant::now() < end && g.control(json!({ "action": "job", "job_id": r["job_id"] }))["state"] != "running" { std::thread::sleep(Duration::from_millis(20)); }
    p.kill().unwrap(); p.wait().unwrap(); drop(g);
    let a = app("f_kill", Some(&f)); let mut g = Agent::new("f_kill");
    assert_eq!(code(&g.call("make", x)), "OUTCOME_UNKNOWN");
    assert_eq!(count(&a, "make"), 0);
    let r = a.door.receipts(); assert_eq!((&r["whole"], &r["receipts"][0]["outcome"]), (&json!(true), &json!("outcome_unknown")));
}
#[test]
fn events_reach_those_who_may_hear_them() {
    let a = app("f_event", None); let mut g = Agent::new("f_event");
    assert_eq!(a.door.emit("link.down", json!({ "early": 1 })), Ok(false));
    a.door.set(&all()).unwrap();
    let next = g.control(json!({ "action": "events" }))["next"].clone();
    g.ask("resources/subscribe", json!({ "uri": "appdoor://events" })); g.heard.clear();
    let n = g.start("tools/call", json!({ "name": "appdoor_control", "arguments": { "action": "events", "since": next, "wait_s": 10 } }));
    std::thread::sleep(Duration::from_millis(200));
    let t = Instant::now();
    assert_eq!(a.door.emit("link.down", json!({ "ms": 4 })), Ok(true));
    let r = g.wait(n)["result"]["structuredContent"].clone();
    assert!(t.elapsed() < Duration::from_secs(2));
    assert_eq!((&r["events"][0]["event"], &r["events"][0]["data"], r["events"].as_array().unwrap().len()), (&json!("link.down"), &json!({ "ms": 4 }), 1), "{r}");
    g.ask("ping", json!({}));
    assert!(g.heard.iter().any(|m| m["method"] == "notifications/resources/updated"));
    /* heard while allowed, then personal data turned off: not given any more */
    a.door.emit("file.seen", json!({ "file": "secret" })).unwrap();
    a.door.set(&json!({ "personal": false })).unwrap();
    let r = g.control(json!({ "action": "events", "since": r["next"] }));
    assert!(!r.to_string().contains("secret") && r.to_string().contains("access_changed"));
    for k in 0..600 { a.door.emit("link.down", json!(k)).unwrap(); }
    assert_eq!(g.control(json!({ "action": "events", "since": next }))["missed"], true);
    assert!(a.door.emit("no.such", json!({})).is_err());
}
#[test]
fn the_emergency_stop_ends_it_holds_and_lets_only_the_user_resume() {
    let dir = folder("stop"); let f = dir.join("agents.json");
    { let a = app("f_stop", Some(&f)); a.door.set(&all()).unwrap(); let mut g = Agent::new("f_stop");
      let (job, read) = (g.call("make", json!({ "name": "slow", "_background": true })), g.start("tools/call", json!({ "name": "slow", "arguments": {} })));
      let end = Instant::now() + Duration::from_secs(5); while a.did.lock().unwrap().len() < 2 && Instant::now() < end { std::thread::sleep(Duration::from_millis(5)); }
      /* only changes: the job ends, the reading goes on */
      a.door.set(&json!({ "stop": "changes" })).unwrap();
      let d = g.done(&job["job_id"]); assert_eq!((&d["state"], &d["receipt"]["outcome"]), (&json!("failed"), &json!("failed")), "it said that it stopped before the write");
      assert!(a.stopped.swap(false, SeqCst));
      assert_eq!(code(&g.call("make", json!({ "name": "x" }))), "STOPPED");
      assert_eq!(g.call("read", json!({}))["status"], "completed");
      let t = Instant::now(); a.door.set(&json!({ "stop": "all" })).unwrap(); assert!(t.elapsed() < Duration::from_millis(500));
      assert_eq!(code(&g.wait(read)), "REVOKED"); 
      for t in ["read", "make"] { assert_eq!(code(&g.call(t, json!({}))), "STOPPED"); }
      assert_eq!(code(&g.control(json!({ "action": "about" }))), "STOPPED"); }
    let a = app("f_stop", Some(&f)); let mut g = Agent::new("f_stop");
    assert_eq!(code(&g.call("read", json!({}))), "STOPPED", "opening the app again does not resume");
    a.door.set(&json!({ "stop": "none" })).unwrap();
    assert_eq!(g.call("read", json!({}))["status"], "completed");
}
#[test]
fn an_agent_that_does_not_read_never_holds_up_the_stop() {
    let a = app("f_deaf", None); a.door.set(&all()).unwrap();
    let mut c = helper("f_deaf").stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
    let mut i = c.stdin.take().unwrap();
    std::thread::spawn(move || { for n in 0..20000 { if writeln!(i, "{}", json!({ "jsonrpc": "2.0", "id": n, "method": "tools/list" })).is_err() { break; } } });
    std::thread::sleep(Duration::from_millis(700));
    let t = Instant::now(); for _ in 0..50 { a.door.emit("link.down", json!(1)).unwrap(); } a.door.set(&json!({ "stop": "all" })).unwrap();
    assert!(t.elapsed() < Duration::from_secs(1), "{:?}", t.elapsed());
    let _ = c.kill(); let _ = c.wait();
}
