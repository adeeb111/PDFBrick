// Words the person never lets an AI see (Settings ▸ Intelligence): a list kept beside the AI switch, so the separate
// `pdfbrick mcp` process reads it too. Everything that goes to an AI has "[hidden 1]" in their place: the answers to an AI
// app (mcp.rs), what is sent to a model (ai.rs) and, while an AI app is chosen, what the command line prints (cli.rs). What
// comes back has the words put in again, so a change made round them is still the right one.
use serde_json::Value;
use std::path::PathBuf;

const MOST: usize = 500;
const LONGEST: usize = 200;
fn file() -> Option<PathBuf> { crate::aiswitch::file().map(|f| f.with_file_name("ai-hidden.json")) }

pub struct Hidden(Vec<String>);
impl Hidden {
    /// The list as it is now. An error when it is there and cannot be read: then nothing may go (never "nothing hidden").
    pub fn now() -> Result<Hidden, String> {
        let Some(f) = file() else { return Ok(Hidden(vec![])) };
        match std::fs::read_to_string(&f) {
            Ok(s) => serde_json::from_str(&s).map(Hidden).map_err(|_| UNREAD.to_string()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Hidden(vec![])),
            Err(_) => Err(UNREAD.into()),
        }
    }
    pub fn any(&self) -> bool { !self.0.is_empty() }
    /// The text with every hidden word, in any case and also inside a longer one, as its mark. Spaces and line breaks
    /// between two words of one entry count alike.
    pub fn hide(&self, s: &str) -> String {
        if self.0.is_empty() || s.is_empty() { return s.into(); }
        let c: Vec<char> = s.chars().collect(); let mut order: Vec<usize> = (0..self.0.len()).collect();
        order.sort_by_key(|i| std::cmp::Reverse(self.0[*i].chars().count()));
        let words: Vec<(usize, Vec<char>)> = order.into_iter().map(|i| (i, self.0[i].chars().map(low).collect())).collect();
        let (mut out, mut i) = (String::with_capacity(s.len()), 0);
        'at: while i < c.len() {
            for (n, w) in &words { if let Some(end) = fits(&c, i, w) { let was: String = c[i..end].iter().collect(); out.push_str(&mark(*n, &self.0[*n], &was)); i = end; continue 'at; } }
            out.push(c[i]); i += 1;
        }
        out
    }
    /// The marks as the words they stand for. An error for one that stands for nothing here.
    pub fn show(&self, s: &str) -> Result<String, String> {
        let (mut out, mut rest) = (String::new(), s);
        while let Some(a) = rest.find("[hidden ") {
            let Some(b) = rest[a..].find(']').map(|b| a + b) else { break };
            let inner: Vec<&str> = rest[a + 8..b].split(' ').collect();
            let Some(n) = inner[0].parse::<usize>().ok().filter(|_| inner.len() < 3) else { out.push_str(&rest[..=a]); rest = &rest[a + 1..]; continue };
            let w = n.checked_sub(1).and_then(|n| self.0.get(n)).ok_or_else(|| format!("{} stands for no hidden word", &rest[a..=b]))?;
            let word = match inner.get(1) { None => w.clone(), Some(&"lower") => w.to_lowercase(), Some(&"upper") => w.to_uppercase(), Some(&"title") => title(w),
                _ => return Err(format!("{} cannot be written back: change the words on either side of it, not the part it stands in", &rest[a..=b])) };
            out.push_str(&rest[..a]); out.push_str(&word); rest = &rest[b + 1..];
        }
        out.push_str(rest);
        Ok(out)
    }
    pub fn hide_all(&self, v: &mut Value) {
        match v { Value::String(s) => *s = self.hide(s), Value::Array(l) => l.iter_mut().for_each(|x| self.hide_all(x)),
            Value::Object(m) => { if m.keys().any(|k| self.hide(k) != *k) { *m = std::mem::take(m).into_iter().map(|(k, v)| (self.hide(&k), v)).collect(); } m.values_mut().for_each(|x| self.hide_all(x)); } _ => {} }
    }
    pub fn show_all(&self, v: &mut Value) -> Result<(), String> {
        match v { Value::String(s) => { *s = self.show(s)?; } Value::Array(l) => for x in l { self.show_all(x)?; },
            Value::Object(m) => { let mut out = serde_json::Map::new(); for (k, mut x) in std::mem::take(m) { self.show_all(&mut x)?; out.insert(self.show(&k)?, x); } *m = out; } _ => {} }
        Ok(())
    }
    /// A text that may be data (a line of JSON): hidden inside its values, so that it stays JSON.
    pub fn hide_text(&self, s: &str) -> String {
        if !self.any() { return s.into(); }
        if let Ok(mut v) = serde_json::from_str::<Value>(s) { if v.is_object() || v.is_array() { self.hide_all(&mut v); return v.to_string(); } }
        self.hide(s)
    }
    /// The same for what the command line prints, a line at a time.
    pub fn hide_lines(&self, s: &str) -> String { if !self.any() { return s.into(); } if s.lines().all(|l| !l.starts_with(['{', '['])) { return self.hide(s); } s.split_inclusive('\n').map(|l| { let t = l.trim_end_matches('\n'); format!("{}{}", self.hide_text(t), &l[t.len()..]) }).collect() }
}
const UNREAD: &str = "The list of words hidden from AI could not be read, so nothing was handed over. Open Settings, Intelligence in PDFBrick and save it again.";
fn low(c: char) -> char { let mut l = c.to_lowercase(); match (l.next(), l.next()) { (Some(x), None) => x, _ => c } }
/// Where the word ends when it starts at `i`.
fn fits(c: &[char], i: usize, w: &[char]) -> Option<usize> {
    let (mut a, mut b) = (i, 0);
    while b < w.len() {
        if w[b].is_whitespace() { let from = a; while a < c.len() && c[a].is_whitespace() { a += 1; } if a == from { return None; } while b < w.len() && w[b].is_whitespace() { b += 1; } continue; }
        /* (a soft hyphen or a joiner nobody sees does not make it another word) */
        while a > i && a < c.len() && matches!(c[a], '\u{ad}' | '\u{200b}'..='\u{200d}' | '\u{2060}' | '\u{feff}') { a += 1; }
        if a >= c.len() || low(c[a]) != w[b] { return None; }
        a += 1; b += 1;
    }
    Some(a)
}
fn title(w: &str) -> String { let mut c = w.chars(); c.next().map(|f| f.to_uppercase().collect::<String>() + &c.as_str().to_lowercase()).unwrap_or_default() }
fn mark(n: usize, w: &str, was: &str) -> String {
    let n = n + 1;
    if was == w { format!("[hidden {n}]") } else if was == w.to_lowercase() { format!("[hidden {n} lower]") } else if was == w.to_uppercase() { format!("[hidden {n} upper]") } else if was == title(w) { format!("[hidden {n} title]") } else { format!("[hidden {n} other]") }
}

fn clean(l: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for w in l { let w = w.split_whitespace().collect::<Vec<_>>().join(" "); if (2..=LONGEST).contains(&w.chars().count()) && !w.contains("[hidden") && !out.iter().any(|x| x.to_lowercase() == w.to_lowercase()) && out.len() < MOST { out.push(w); } }
    out
}
#[tauri::command]
pub fn ai_hidden_get() -> Result<Vec<String>, String> { Hidden::now().map(|h| h.0) }
/// Keeps the list and gives it back as it was kept (one letter alone, and an entry twice, are left out).
#[tauri::command]
pub fn ai_hidden_set(words: Vec<String>) -> Result<Vec<String>, String> {
    let (l, f) = (clean(words), file().ok_or("no settings folder")?);
    if let Some(d) = f.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    crate::files::write_atomic(&f, serde_json::to_string(&l).map_err(|e| e.to_string())?.as_bytes())?;
    Ok(l)
}
/// A list of changes given to the command line, its marks written as the words (cli-office.ts).
#[tauri::command]
pub fn ai_hidden_show(text: String) -> Result<String, String> { let h = Hidden::now()?; if !h.any() { return Ok(text); } match serde_json::from_str::<Value>(&text) { Ok(mut v) => { h.show_all(&mut v)?; Ok(v.to_string()) } Err(_) => Ok(text) } }

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn h(l: &[&str]) -> Hidden { Hidden(clean(l.iter().map(|s| s.to_string()).collect())) }
    #[test]
    fn a_word_is_hidden_in_any_case_and_comes_back_as_it_was() {
        let h = h(&["Acme Ltd", "Jo", "x", "acme ltd", "Acme"]);
        assert_eq!(h.0, ["Acme Ltd", "Jo", "Acme"]);
        for s in ["Acme Ltd pays Jo.", "ACME LTD and acme ltd", "Acme\u{a0}Ltd", "SuperAcme2", "no such word", "é\u{1F600} Acme ltd"] {
            let a = h.hide(s); assert!(!a.to_lowercase().contains("acme") && !a.contains("Jo"), "{a}");
            if !a.contains("other") { assert_eq!(h.show(&a).unwrap().replace('\u{a0}', " "), s.replace('\u{a0}', " ")); }
        }
        assert_eq!(h.hide("Acme  Ltd"), "[hidden 1 other]"); assert!(h.show("[hidden 1 other]").is_err() && h.show("[hidden 9]").is_err());
        assert_eq!(h.hide("Ac\u{ad}me"), "[hidden 3 other]");
        assert_eq!(h.show("[hidden files] [hidden ").unwrap(), "[hidden files] [hidden ");
    }
    #[test]
    fn data_stays_data() {
        let h = h(&["say \"hi\"", "Acme"]); let mut v = json!({ "Acme": ["say \"hi\" to acme", 3], "a": { "b": "Acme" } });
        let was = v.clone(); h.hide_all(&mut v); assert_eq!(v, json!({ "[hidden 2]": ["[hidden 1] to [hidden 2 lower]", 3], "a": { "b": "[hidden 2]" } }));
        assert_eq!(serde_json::from_str::<Value>(&h.hide_text(&was.to_string())).unwrap(), v);
        h.show_all(&mut v).unwrap(); assert_eq!(v, was);
        assert_eq!(h.hide_lines("{\"a\":\"Acme\"}\nAcme\n"), "{\"a\":\"[hidden 2]\"}\n[hidden 2]\n");
    }
}
