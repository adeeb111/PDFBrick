//! The app's own shell for agents, local and remote: one tool, `appdoor_shell`, that takes one line of the app's commands. It is offered only when the
//! manifest says `"shell": true`, and each line is the ability of its command and nothing more: the command is found among the capabilities (its
//! `shell.name`, else its id), its words become that capability's inputs, and the call then goes the way of any other call to it (on or off, its
//! level, the remote settings, the one yes card, Windows Hello, the record). So a line never does what its command's ability may not.
//!
//! One command a line: a pipe, a second command, a redirection or a substitution is refused, and so is a command no capability has. This is not
//! the operating system's shell (P4 still can't be offered): only the app's own commands are in it.
use crate::manifest::s;
use crate::policy::{no, No, Policy};
use crate::remote::Far;
use serde_json::{json, Map, Value};

pub const SHELL: &str = "appdoor_shell";
const MAX: usize = 4096;

/// The tool as agents see it.
pub fn tool() -> Value {
    json!({ "name": SHELL, "description": "Runs one line of this app's own commands (`name --input value`, positional inputs bare), as the ability of that command: the same switches, limits and yes as calling it. One command a line. appdoor_search_tools lists the commands and their inputs.", "inputSchema": { "type": "object", "additionalProperties": false, "required": ["line"], "properties": { "line": { "type": "string", "minLength": 1, "maxLength": MAX } } }, "annotations": { "readOnlyHint": false } })
}

/// Whether the shell is offered: the manifest asks for it and some command is open to this agent.
pub fn offered(p: &Policy, far: Option<&Far>) -> bool { p.manifest["shell"] == true && p.caps().any(|c| p.visibility(c, far) != "off") }

/// The words of a line, with "double quotes" kept together; None when it holds more than one command.
fn words(line: &str) -> Option<Vec<String>> {
    let (mut out, mut cur, mut quoted, mut any, mut chars) = (Vec::new(), String::new(), false, false, line.chars().peekable());
    while let Some(c) = chars.next() {
        match c {
            '"' => { quoted = !quoted; any = true; }
            '\\' if quoted && chars.peek() == Some(&'"') => { cur.push('"'); chars.next(); }
            c if quoted => cur.push(c),
            '|' | ';' | '&' | '>' | '<' | '`' | '\n' | '\r' => return None,
            '$' if chars.peek() == Some(&'(') => return None,
            c if c.is_whitespace() => { if any || !cur.is_empty() { out.push(std::mem::take(&mut cur)); any = false; } }
            c => cur.push(c),
        }
    }
    if quoted { return None; }
    if any || !cur.is_empty() { out.push(cur); }
    Some(out)
}

/// One value as the input's schema takes it.
fn typed(v: &str, p: &Value) -> Value {
    match s(p, "type") {
        "number" | "integer" => v.parse::<f64>().ok().map(|n| if s(p, "type") == "integer" && n.fract() == 0.0 { json!(n as i64) } else { json!(n) }).unwrap_or_else(|| json!(v)),
        "boolean" => json!(!matches!(v.to_ascii_lowercase().as_str(), "false" | "no" | "off" | "0")),
        _ => json!(v),
    }
}

/// The capability a line runs and its inputs, or why not.
pub fn read(p: &Policy, args: &Value, far: Option<&Far>) -> Result<(String, Value), No> {
    if p.manifest["shell"] != true { return no("CAPABILITY_UNAVAILABLE", "Requested capability is unavailable."); }
    let line = s(args, "line");
    if line.trim().is_empty() || line.len() > MAX { return no("INVALID_INPUT", "line is needed: one command of this app, with its inputs."); }
    let Some(w) = words(line) else { return no("INVALID_INPUT", "One command a line: no pipe, second command, redirection or substitution.") };
    let Some((name, rest)) = w.split_first() else { return no("INVALID_INPUT", "line is needed.") };
    let name = name.to_lowercase();
    /* (the same words for a command that is off and one that does not exist: what is off is not told) */
    let Some(cap) = p.caps().find(|c| (s(&c["shell"], "name").to_lowercase() == name || s(c, "id") == name) && p.visibility(c, far) != "off") else { return no("CAPABILITY_UNAVAILABLE", "Requested capability is unavailable.") };
    let props = cap["inputs"]["properties"].as_object().cloned().unwrap_or_default();
    let positional: Vec<String> = cap["shell"]["positional"].as_array().into_iter().flatten().filter_map(Value::as_str).map(String::from).collect();
    let mut out = Map::new();
    let put = |out: &mut Map<String, Value>, k: &str, v: &str| -> Result<(), No> {
        let Some(sch) = props.get(k) else { return no("INVALID_INPUT", format!("{name} has no input \"{k}\".")) };
        if s(sch, "type") == "array" { match out.entry(k.to_string()).or_insert_with(|| json!([])) { Value::Array(a) => a.push(typed(v, &sch["items"])), _ => {} } }
        else if out.contains_key(k) { return no("INVALID_INPUT", format!("\"{k}\" is given twice.")); }
        else { out.insert(k.into(), typed(v, sch)); }
        Ok(())
    };
    let (mut i, mut next_pos) = (0, 0);
    while i < rest.len() {
        let t = &rest[i];
        if let Some(k) = t.strip_prefix("--").filter(|k| !k.is_empty()) {
            let (k, inline) = match k.split_once('=') { Some((a, b)) => (a, Some(b)), None => (k, None) };
            let sch = props.get(k).cloned().unwrap_or(Value::Null);
            if let Some(v) = inline { put(&mut out, k, v)?; }
            else if s(&sch, "type") == "boolean" { out.insert(k.into(), json!(true)); }
            else if s(&sch, "type") == "array" {
                let mut n = 0;
                while i + 1 < rest.len() && !rest[i + 1].starts_with("--") { i += 1; n += 1; put(&mut out, k, &rest[i])?; }
                if n == 0 { return no("INVALID_INPUT", format!("--{k} needs a value.")); }
            } else {
                if i + 1 >= rest.len() { return no("INVALID_INPUT", format!("--{k} needs a value.")); }
                i += 1; put(&mut out, k, &rest[i])?;
            }
        } else {
            /* (a bare word: the next positional input; one that takes a list takes the bare words that follow) */
            while next_pos < positional.len() && props.get(&positional[next_pos]).is_some_and(|x| s(x, "type") != "array") && out.contains_key(&positional[next_pos]) { next_pos += 1; }
            let Some(k) = positional.get(next_pos).cloned() else { return no("INVALID_INPUT", format!("{name} takes no more bare words: \"{t}\".")) };
            put(&mut out, &k, t)?;
        }
        i += 1;
    }
    Ok((s(cap, "id").to_string(), Value::Object(out)))
}

#[cfg(test)]
mod tests {
    use super::words;
    #[test]
    fn one_command_a_line() {
        assert_eq!(words(r#"merge "a b.pdf" c.pdf --out x"#).unwrap(), ["merge", "a b.pdf", "c.pdf", "--out", "x"]);
        assert_eq!(words(r#"say "" x"#).unwrap(), ["say", "", "x"]);
        for bad in ["a | b", "a; b", "a && b", "a > f", "a $(b)", "a `b`", "a \"open"] { assert!(words(bad).is_none(), "{bad}"); }
        assert_eq!(words(r#"find "a|b""#).unwrap(), ["find", "a|b"]);
    }
}
