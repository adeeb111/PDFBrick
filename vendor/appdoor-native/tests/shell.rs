//! appdoor_shell: one line of the app's own commands, as the ability of that command, against a real door with the real helper program.
use appdoor::{Ask, Call, Door, Said};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

fn cap(id: &str, lv: &str, shell: Value, props: Value, required: Value) -> Value {
    let access = match lv { "P0" => "read", _ => "create" };
    let approval = match lv { "P2" => "yes_card", _ => "none" };
    json!({ "id": id, "group": "g", "what": format!("Does {id}."), "level": lv, "data_class": "general", "reviewed_for_agents": true, "execution": { "access": access, "connectivity": "offline", "approval": approval, "recovery": "retry_safe" }, "cost": "light", "timeout_ms": 60000, "shell": shell, "inputs": { "type": "object", "additionalProperties": false, "properties": props, "required": required } })
}
fn manifest(app: &str, shell: bool) -> Value {
    json!({ "schema_version": "1.0.0", "app_id": app, "app_version": "1", "shell": shell, "capabilities": [
        cap("info", "P0", json!({ "name": "info", "positional": ["file"] }), json!({ "file": { "type": "string" }, "pages": { "type": "boolean" } }), json!(["file"])),
        cap("merge", "P2", json!({ "name": "Merge", "positional": ["files"] }), json!({ "files": { "type": "array", "items": { "type": "string" } }, "out": { "type": "string" }, "level": { "type": "integer" } }), json!(["files"])),
        cap("protect", "P2", json!({ "name": "protect", "positional": ["file"] }), json!({ "file": { "type": "string" }, "user": { "type": "string", "writeOnly": true, "format": "password" }, "owner_password": { "type": "string" } }), json!(["file"])),
        cap("am", "P0", json!({ "name": "am", "positional": ["question"] }), json!({ "question": { "type": "string" } }), json!([])),
        cap("am-events_since", "P0", json!({ "name": "am events_since", "positional": [] }), json!({ "after": { "type": "number" } }), json!([])) ] })
}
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
        a.ask("initialize", json!({ "protocolVersion": "2025-11-25", "clientInfo": { "name": "Test agent" } }));
        a
    }
    fn ask(&mut self, method: &str, params: Value) -> Value {
        self.n += 1; let n = self.n;
        let i = self.input.as_mut().unwrap(); writeln!(i, "{}", json!({ "jsonrpc": "2.0", "id": n, "method": method, "params": params })).unwrap(); i.flush().unwrap();
        let end = Instant::now() + Duration::from_secs(40);
        while let Ok(v) = self.lines.recv_timeout(end.saturating_duration_since(Instant::now())) { if v["id"] == json!(n) { return v; } }
        panic!("no answer to {n}")
    }
    fn line(&mut self, l: &str) -> Value { self.ask("tools/call", json!({ "name": "appdoor_shell", "arguments": { "line": l } })) }
    fn tools(&mut self) -> Vec<String> { self.ask("tools/list", json!({}))["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap().into()).collect() }
}
impl Drop for Agent { fn drop(&mut self) { self.input.take(); let _ = self.child.kill(); let _ = self.child.wait(); } }
fn code(v: &Value) -> &str { v["error"]["data"]["appdoor_code"].as_str().unwrap_or("none") }
type Seen = Arc<Mutex<Vec<(String, Value)>>>;
fn open(app: &str, shell: bool, said: Said) -> (Door, Seen, Arc<Mutex<Vec<Ask>>>) {
    appdoor::consent::without_hello();
    let (did, asked): (Seen, _) = (Arc::new(Mutex::new(vec![])), Arc::new(Mutex::new(vec![])));
    let (d, q) = (did.clone(), asked.clone());
    let said = Arc::new(Mutex::new(said));
    let door = Door::open(&manifest(app, shell).to_string(), None, move |c: Call| { d.lock().unwrap().push((c.tool.clone(), c.args.clone())); Ok(json!({ "done": c.tool })) }, move |a: Ask| { q.lock().unwrap().push(a); *said.lock().unwrap() }).unwrap();
    (door, did, asked)
}

#[test]
fn a_line_is_the_ability_of_its_command_with_its_one_yes() {
    let app = format!("shell-a-{}", std::process::id());
    let (door, did, asked) = open(&app, true, Said::Yes);
    door.set(&json!({ "on": true, "max_level": "P2", "groups": { "*": true }, "tools": { "*": "featured" } })).unwrap();
    let mut a = Agent::new(&app);
    assert!(a.tools().contains(&"appdoor_shell".to_string()));

    /* a look: its words become the command's inputs, no yes */
    let r = a.line(r#"info "C:\Scans\a b.pdf" --pages"#);
    assert_eq!(r["result"]["isError"], json!(false), "{r}");
    assert_eq!(did.lock().unwrap().last().unwrap(), &("info".to_string(), json!({ "file": "C:\\Scans\\a b.pdf", "pages": true })));
    assert!(asked.lock().unwrap().is_empty());

    /* an act: the same one yes as calling merge itself, asked once */
    let r = a.line("merge one.pdf two.pdf --out both.pdf --level 3");
    assert_eq!(r["result"]["isError"], json!(false), "{r}");
    assert_eq!(did.lock().unwrap().last().unwrap(), &("merge".to_string(), json!({ "files": ["one.pdf", "two.pdf"], "out": "both.pdf", "level": 3 })));
    assert_eq!(asked.lock().unwrap().len(), 1);

    /* one command a line; a command nobody offers; an input it has not */
    for bad in ["info a.pdf | merge b.pdf", "info a.pdf; merge b.pdf", "info a.pdf > out.txt"] { assert_eq!(code(&a.line(bad)), "INVALID_INPUT", "{bad}"); }
    assert_eq!(code(&a.line("format C:")), "CAPABILITY_UNAVAILABLE");
    assert_eq!(code(&a.line("info a.pdf --secret x")), "INVALID_INPUT");
    assert_eq!(code(&a.line("info")), "INVALID_INPUT");
    assert_eq!(did.lock().unwrap().len(), 2);
}

#[test]
fn the_shell_never_does_what_its_command_may_not() {
    let app = format!("shell-b-{}", std::process::id());
    let (door, did, _) = open(&app, true, Said::No);
    /* looks only: merge is off, and through the shell too */
    door.set(&json!({ "on": true, "max_level": "P0", "groups": { "*": true }, "tools": { "*": "featured" } })).unwrap();
    let mut a = Agent::new(&app);
    assert_eq!(code(&a.line("merge one.pdf two.pdf")), "CAPABILITY_UNAVAILABLE");
    /* acting allowed, the person says no: nothing done */
    door.set(&json!({ "max_level": "P2" })).unwrap();
    let r = a.line("merge one.pdf two.pdf");
    assert!(r["error"].is_object() || r["result"]["isError"] == json!(true), "{r}");
    assert!(did.lock().unwrap().is_empty());
}

#[test]
fn no_shell_unless_the_app_offers_it() {
    let app = format!("shell-c-{}", std::process::id());
    let (door, did, _) = open(&app, false, Said::Yes);
    door.set(&json!({ "on": true, "max_level": "P2", "groups": { "*": true }, "tools": { "*": "featured" } })).unwrap();
    let mut a = Agent::new(&app);
    assert!(!a.tools().contains(&"appdoor_shell".to_string()));
    assert_eq!(code(&a.line("info a.pdf")), "CAPABILITY_UNAVAILABLE");
    assert!(did.lock().unwrap().is_empty());
}

#[test]
fn the_yes_card_never_shows_a_password() {
    let app = format!("shell-d-{}", std::process::id());
    let (door, did, asked) = open(&app, true, Said::Yes);
    door.set(&json!({ "on": true, "max_level": "P2", "groups": { "*": true }, "tools": { "*": "featured" } })).unwrap();
    let mut a = Agent::new(&app);
    /* one marked as a password by its schema, one by its name: both dots on the card, both given to the app as typed */
    let r = a.line("protect a.pdf --user Zq7-word --owner_password Kx9-word");
    assert_eq!(r["result"]["isError"], json!(false), "{r}");
    let shown = asked.lock().unwrap()[0].shown.clone();
    assert!(!shown.contains("Zq7-word") && !shown.contains("Kx9-word") && shown.contains("hidden") && shown.contains("a.pdf"), "{shown}");
    assert_eq!(did.lock().unwrap().last().unwrap().1, json!({ "file": "a.pdf", "user": "Zq7-word", "owner_password": "Kx9-word" }));
}

#[test]
fn a_command_of_several_words_and_appdoors_own_switches() {
    let app = format!("shell-e-{}", std::process::id());
    let (door, did, asked) = open(&app, true, Said::Yes);
    door.set(&json!({ "on": true, "max_level": "P2", "groups": { "*": true }, "tools": { "*": "featured" } })).unwrap();
    let mut a = Agent::new(&app);
    /* the longest name the line starts with: "am events_since", not "am" with a bare word */
    let r = a.line("am events_since --after 3");
    assert_eq!(r["result"]["isError"], json!(false), "{r}");
    assert_eq!(did.lock().unwrap().last().unwrap(), &("am-events_since".to_string(), json!({ "after": 3.0 })));
    a.line("am incidents");
    assert_eq!(did.lock().unwrap().last().unwrap(), &("am".to_string(), json!({ "question": "incidents" })));
    /* a dry run asks nobody and does nothing (merge has no dry run of its own); background hands back a job */
    let n = did.lock().unwrap().len();
    let r = a.ask("tools/call", json!({ "name": "appdoor_shell", "arguments": { "line": "merge a.pdf b.pdf", "dry_run": true } }));
    assert!(r["error"].is_null(), "{r}");
    assert_eq!(did.lock().unwrap().len(), n);
    assert!(asked.lock().unwrap().is_empty());
    let r = a.ask("tools/call", json!({ "name": "appdoor_shell", "arguments": { "line": "info a.pdf", "background": true } }));
    assert!(r.to_string().contains("job_id"), "{r}");
}

#[test]
fn recovery_is_one_list_with_the_schema_and_the_javascript_core() {
    let schema: Value = serde_json::from_str(include_str!("../../schemas/abilities.schema.json")).unwrap();
    let mut found = None;
    fn find(v: &Value, out: &mut Option<Value>) { if let Some(o) = v.as_object() { if let Some(r) = o.get("recovery").and_then(|r| r.get("enum")) { *out = Some(r.clone()); } for x in o.values() { find(x, out); } } else if let Some(a) = v.as_array() { for x in a { find(x, out); } } }
    find(&schema, &mut found);
    assert_eq!(found.unwrap(), json!(appdoor::manifest::RECOVERY));
    let js = include_str!("../../core/schema-validator.mjs");
    assert!(js.contains(&format!("VALID_RECOVERY = new Set([{}])", appdoor::manifest::RECOVERY.iter().map(|r| format!("'{r}'")).collect::<Vec<_>>().join(", "))));
    /* a value outside it is refused when the door opens */
    let mut m = manifest("shell-r", true); m["capabilities"][0]["execution"]["recovery"] = json!("check_before_retry");
    assert!(appdoor::manifest::check(&m).is_err());
}
