// Words the person never lets an AI see (Settings ▸ Intelligence): a list kept beside the AI switch, so the separate
// `pdfbrick mcp` process reads it too. Everything that goes to an AI has "[hidden 1]" in their place: the answers to an AI
// app (agents.rs), what is sent to a model (ai.rs) and, while an AI app is chosen, what the command line prints (cli.rs). What
// comes back has the words put in again, so a change made round them is still the right one.
use serde_json::Value;
use std::path::PathBuf;

const MOST: usize = 500;
const LONGEST: usize = 200;
fn file() -> Option<PathBuf> { crate::aiswitch::file().map(|f| f.with_file_name("ai-hidden.json")) }

#[derive(Clone, Default)]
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
    #[cfg(test)]
    pub fn of(l: &[&str]) -> Hidden { Hidden(clean(l.iter().map(|s| s.to_string()).collect())) }
    pub fn any(&self) -> bool { !self.0.is_empty() }
    /// Whether the marks an AI was given while the list was `was` still stand for the same words.
    pub fn follows(&self, was: &Hidden) -> bool { self.0.starts_with(&was.0) }
    /// The text with every hidden word, in any case and also inside a longer one, as its mark. Spaces and line breaks
    /// between two words of one entry count alike, and so does each way of writing the same letters (see `folded`, `fits`).
    /// A mark that is there already stays as it is, so a text may come through here twice.
    pub fn hide(&self, s: &str) -> String {
        if self.0.is_empty() || s.is_empty() { return s.into(); }
        let c: Vec<char> = s.chars().collect(); let (mut out, mut from) = (String::with_capacity(s.len()), 0);
        for (at, end, n) in self.places(&c) { out.extend(&c[from..at]); out.push_str(&mark(n, &self.0[n], &c[at..end].iter().collect::<String>())); from = end; }
        out.extend(&c[from..]);
        out
    }
    /// Where the hidden words stand: from, to and which. (src/app/cli-hidden.ts does the same for the page side: the cases
    /// both are held to stand under SAME_CASES below.)
    fn places(&self, c: &[char]) -> Vec<(usize, usize, usize)> {
        let f = folded(c); let mut order: Vec<usize> = (0..self.0.len()).collect();
        order.sort_by_key(|i| std::cmp::Reverse(self.0[*i].chars().count()));
        let words: Vec<(usize, Vec<char>)> = order.into_iter().map(|i| (i, folded(&self.0[i].chars().collect::<Vec<_>>()).into_iter().map(|(c, _)| c).collect::<Vec<char>>())).filter(|(_, w)| !w.is_empty()).collect();
        let mut by: std::collections::HashMap<char, Vec<&(usize, Vec<char>)>> = std::collections::HashMap::new();
        for w in &words { by.entry(w.1[0]).or_default().push(w); }
        let (mut out, mut i) = (vec![], 0);
        let sums: Vec<(usize, Vec<String>)> = self.0.iter().enumerate().filter_map(|(i, w)| sum_of(w).map(|v| (i, v))).collect();
        while i < f.len() {
            let at = f[i].1;
            if let Some(n) = mark_at(c, at) { while i < f.len() && f[i].1 < at + n { i += 1; } continue; }
            /* ("&" stands in a web page as &amp;, "<" in Markdown as &lt;) */
            let key = entity(&f, i).map_or(f[i].0, |(c, _)| c[0]);
            let hit = by.get(&key).into_iter().flatten().find_map(|(n, w)| fits(&f, c, i, w).or_else(|| wide(&f, i, w)).map(|e| (*n, e))).or_else(|| if i > 0 && f[i - 1].0 == CUT { words.iter().find_map(|(n, w)| (1..w.len().saturating_sub(PART - 1)).find_map(|b| fits(&f, c, i, &w[b..])).map(|e| (*n, e))) } else { None });
            /* (an amount written another way, 1450 for $1,450.00, is that amount) */
            let hit = hit.or_else(|| if sums.is_empty() { None } else { number_at(&f, i).and_then(|(e, v)| sums.iter().find(|(_, s)| s.iter().any(|x| v.contains(x))).map(|(n, _)| (*n, e))) });
            let Some((n, mut e)) = hit else { i += 1; continue };
            /* (an accent written after its letter goes with it) */
            while e < f.len() && accent(f[e].0) { e += 1; }
            let end = f[e - 1].1 + 1; out.push((at, end, n)); i = e; while i < f.len() && f[i].1 < end { i += 1; }
        }
        out
    }
    /// A name that stands in two cells next to each other: its part in each of them. The rest of a cell is hidden as any text.
    fn hide_row(&self, l: &mut [Value]) {
        fn text(v: &mut Value) -> Option<&mut String> { match v { Value::String(s) => Some(s), Value::Object(m) if m.contains_key("cell") => match m.get_mut("value") { Some(Value::String(s)) => Some(s), _ => None }, _ => None } }
        if l.len() < 2 || !self.0.iter().any(|w| w.chars().any(gap)) { return; }
        /* (two edges, one after the other, are not taken for one: a cell that is no text parts its neighbours) */
        let (mut c, mut at): (Vec<char>, Vec<(usize, usize, usize)>) = (vec![], vec![]);
        for (k, v) in l.iter_mut().enumerate() { if k > 0 { c.push('|'); } match text(v) { Some(s) => { let a = c.len(); c.extend(s.chars()); at.push((k, a, c.len())); } None => c.push('|') } }
        for (a, b, n) in self.places(&c).into_iter().rev() {
            let on: Vec<_> = at.iter().filter(|(_, x, y)| *x < b && *y > a).collect(); if on.len() < 2 { continue; }
            for (k, x, y) in on { if let Some(s) = text(&mut l[*k]) { let was: Vec<char> = s.chars().collect(); *s = was[..a.max(*x) - x].iter().collect::<String>() + &format!("[hidden {} other]", n + 1) + &was[b.min(*y) - x..].iter().collect::<String>(); } }
        }
    }
    /// The marks of a model's answer as the words; one that stands for nothing, or cannot be written back, stays a mark.
    pub fn show_most(&self, s: &str) -> String {
        s.split_inclusive(']').map(|p| self.show(p).unwrap_or_else(|_| p.into())).collect()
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
        match v { Value::String(s) => *s = self.hide(s), Value::Array(l) => { self.hide_row(l); l.iter_mut().for_each(|x| self.hide_all(x)); }
            Value::Number(n) => { let (was, now) = (n.to_string(), self.hide(&n.to_string())); if was != now { *v = Value::String(now); } }
            Value::Object(m) => { if m.keys().any(|k| self.key(k) != *k) { *m = std::mem::take(m).into_iter().map(|(k, v)| (self.key(&k), v)).collect(); } /* (PDFBrick's own numbers, a page or a size, stay numbers) */
                for (k, x) in m.iter_mut() { if !(x.is_number() && OWN.contains(&k.as_str()) && !HOLDS.contains(&k.as_str())) { self.hide_all(x); } } } _ => {} }
    }
    /// (the names PDFBrick itself gives its data stay: with "Page" hidden, a mark in the place of page would break the
    /// answer and give the word away)
    fn key(&self, k: &str) -> String { if OWN.contains(&k) { k.into() } else { self.hide(k) } }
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
    /// The same for what the command line prints: data as a whole or a line at a time, and the lines between as one text (a
    /// word may go on on the next line).
    pub fn hide_lines(&self, s: &str) -> String {
        if !self.any() { return s.into(); }
        if let Ok(mut v) = serde_json::from_str::<Value>(s) { if v.is_object() || v.is_array() { let one = s.trim_end().lines().count() < 2; self.hide_all(&mut v); return format!("{}{}", if one { v.to_string() } else { serde_json::to_string_pretty(&v).unwrap_or_default() }, if s.ends_with('\n') { "\n" } else { "" }); } }
        let (mut out, mut plain) = (String::new(), String::new());
        for l in s.split_inclusive('\n') {
            let t = l.trim_end_matches('\n');
            if t.starts_with(['{', '[']) && serde_json::from_str::<Value>(t).is_ok() { out.push_str(&self.hide(&std::mem::take(&mut plain))); out.push_str(&self.hide_text(t)); out.push_str(&l[t.len()..]); } else { plain.push_str(l); }
        }
        out + &self.hide(&plain)
    }
}
/// The names in PDFBrick's own answers.
const OWN: [&str; 103] = ["next_row", "first_row", "of_rows", "ok", "files", "warnings", "results", "tools", "id", "name", "description", "tool", "settings", "fields", "note", "flag", "label", "kind", "choices", "value", "default", "min", "max", "required", "options", "matches", "file", "page", "pages", "where", "text", "looked_at", "no_text", "not_read", "partly_read", "more", "in_cloud", "part", "next", "passed", "total", "check", "detail", "error", "content", "sheets", "next_range", "then_range", "problems", "problem", "change", "changes", "do", "before", "after", "messages", "wrote", "changed", "trial", "block", "blocks", "items", "item", "rows", "columns", "row", "column", "slide", "slides", "title", "notes", "size", "x", "y", "w", "h", "fixed", "hidden", "protected", "tables", "tracked_changes", "comments", "cell", "formula", "sheet", "out", "taken", "review", "why", "untouched", "stopped", "processing", "of", "answer", "failed", "declined", "index", "read", "cut", "noText", "hits", "left", "marked"];
/// Those among them that hold what stands in a document: a number there is the document's, and hidden as any other.
const HOLDS: [&str; 12] = ["value", "text", "content", "title", "name", "label", "note", "notes", "answer", "formula", "before", "after"];
const UNREAD: &str = "The list of words hidden from AI could not be read, so nothing was handed over. Open Settings, Intelligence in PDFBrick and save it again.";
/// Where a text was cut off, and the fewest letters of a word that are told beside it.
const CUT: char = '\u{2026}';
const PART: usize = 3;
fn accent(c: char) -> bool { matches!(c, '\u{300}'..='\u{36f}') }
/// Signs nobody sees, or that only say where a line may break.
fn unseen(c: char) -> bool { matches!(c, '\u{ad}' | '\u{34f}' | '\u{61c}' | '\u{180e}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}' | '\u{fe00}'..='\u{fe0f}' | '\u{fffe}' | '\u{115f}' | '\u{1160}' | '\u{3164}' | '\u{ffa0}' | '\u{e0000}'..='\u{e007f}') || (c.is_control() && !c.is_whitespace()) }
/// The letters in one form for comparing, each with its place in the text: small ones, joined and wide letters and accents
/// taken apart, one kind of quote and of dash, and without what nobody sees (with the line break after a hyphen of that kind).
fn folded(c: &[char]) -> Vec<(char, usize)> {
    let nfkd = icu_normalizer::DecomposingNormalizerBorrowed::new_nfkd();
    let (mut out, mut i): (Vec<(char, usize)>, usize) = (Vec::with_capacity(c.len()), 0);
    while i < c.len() {
        let x = c[i];
        if x.is_ascii() && !x.is_control() { out.push((x.to_ascii_lowercase(), i)); i += 1; continue; }
        if unseen(x) { let hyphen = matches!(x, '\u{ad}' | '\u{fffe}' | '\u{2}'); i += 1; if hyphen { while i < c.len() && matches!(c[i], '\r' | '\n') { i += 1; } } continue; }
        match x {
            CUT => out.push((x, i)),
            '\u{2018}'..='\u{201b}' | '\u{2bc}' | '\u{2032}' | '\u{b4}' => out.push(('\'', i)),
            '\u{201c}'..='\u{201f}' | '\u{ab}' | '\u{bb}' | '\u{2033}' => out.push(('"', i)),
            '\u{2010}'..='\u{2015}' | '\u{2212}' => out.push(('-', i)),
            '\u{df}' | '\u{1e9e}' => { out.push(('s', i)); out.push(('s', i)); }
            '\u{3c2}' => out.push(('\u{3c3}', i)),
            x if x.is_whitespace() => out.push((x, i)),
            x => for y in nfkd.normalize_iter(x.to_lowercase()) { for z in y.to_lowercase() { out.push((z, i)); } },
        }
        i += 1;
    }
    /* (two accents on one letter, in either order) */
    let mut a = 0; while a < out.len() { let mut b = a; while b < out.len() && accent(out[b].0) { b += 1; } if b > a + 1 { let mut l: Vec<char> = out[a..b].iter().map(|x| x.0).collect(); l.sort_unstable(); for (x, c) in out[a..b].iter_mut().zip(l) { x.0 = c; } } a = b + 1; }
    out
}
/// The letter written at `a` as a web page or an address may write it (&amp;, &#65;, &#x41;, %41, %C3%AB), in the form for
/// comparing, and how long that is.
fn entity(c: &[(char, usize)], a: usize) -> Option<(Vec<char>, usize)> {
    if !matches!(c[a].0, '&' | '%') { return None; }
    let at = |i: usize| c.get(i).map_or('\0', |x| x.0);
    let letters = |x: char, n: usize| { let l: Vec<char> = folded(&[x]).into_iter().map(|(c, _)| c).collect(); (!l.is_empty()).then_some((l, n)) };
    if at(a) == '%' {
        let byte = |i: usize| if at(i) == '%' { at(i + 1).to_digit(16).zip(at(i + 2).to_digit(16)).map(|(h, l)| (h * 16 + l) as u8) } else { None };
        let n = match byte(a)? { 0x21..=0x7e => 1, 0xc2..=0xdf => 2, 0xe0..=0xef => 3, 0xf0..=0xf4 => 4, _ => return None };
        let l: Vec<u8> = (0..n).map_while(|k| byte(a + 3 * k)).collect();
        return letters(std::str::from_utf8(&l).ok()?.chars().next()?, 3 * n);
    }
    if at(a + 1) == '#' {
        let hex = at(a + 2) == 'x'; let from = a + if hex { 3 } else { 2 };
        let s: String = (from..from + 8).map(at).take_while(|x| x.is_digit(if hex { 16 } else { 10 })).collect(); let end = from + s.len();
        if at(end) != ';' { return None; }
        return letters(char::from_u32(u32::from_str_radix(&s, if hex { 16 } else { 10 }).ok()?)?, end + 1 - a);
    }
    [('&', "&amp;"), ('<', "&lt;"), ('>', "&gt;"), ('"', "&quot;")].into_iter().find(|(_, e)| e.chars().enumerate().all(|(i, x)| c.get(a + i).is_some_and(|y| y.0 == x))).map(|(x, e)| (vec![x], e.len()))
}
/// How long the space between two words is at `a`: spaces, line breaks, those written \n in JSON or %20 in an address, and
/// Markdown's stars.
fn space(c: &[(char, usize)], a: usize) -> usize {
    let (mut e, mut any) = (a, false); let at = |i: usize| c.get(i).map_or('\0', |x| x.0);
    loop {
        if at(e).is_whitespace() { e += 1; any = true; } else if at(e) == '*' { e += 1; }
        else if at(e) == '\\' && matches!(at(e + 1), 'n' | 'r' | 't') { e += 2; any = true; }
        else if at(e) == '%' && at(e + 1) == '2' && at(e + 2) == '0' { e += 3; any = true; }
        else { return if any { e - a } else { 0 }; }
    }
}
/// What parts the words of an entry: written there, each may stand as another of them, or not at all.
fn gap(c: char) -> bool { c.is_whitespace() || matches!(c, '-' | '_') }
/// How long what stands for a space is at `a`: the signs of a file name or an address (Tarn_Hollow, tarn-hollow), or the
/// edge between two cells of a table ("Tarn | Hollow", "Tarn","Hollow").
fn joint(c: &[(char, usize)], a: usize) -> usize {
    let at = |i: usize| c.get(i).map_or('\0', |x| x.0); let mut e = a;
    let sign = |x: char| matches!(x, '_' | '-' | '.' | '+'); while e < a + 6 && (sign(at(e)) || at(e) == '\\' && sign(at(e + 1))) { e += 1; }
    if e > a { return e - a; }
    let round = |mut e: usize| { while matches!(at(e), ' ' | '\t' | '*' | '"') { e += 1; } e };
    e = round(a); if matches!(at(e), '|' | ',' | ';') { round(e + 1) - a } else { 0 }
}
/// Whether letters found with something else than a space between the words, or nothing, are the name: they stand alone
/// ("Will" and "own" are not Will Ow), and with nothing between them each word starts with a capital, or they are many, or
/// they are part of an address or a file's name ("willow" is a tree, willow@ is a person).
fn is_name(c: &[(char, usize)], orig: &[char], i: usize, e: usize, cut: bool, bare: bool) -> bool {
    let is = |k: usize| c.get(k).is_some_and(|x| x.0.is_alphanumeric()); let edge = |k: usize| k == 0 || !is(k) || !is(k - 1) || new_word(c, orig, k);
    let alone = edge(i) && (cut || edge(e)); if !bare { return alone; }
    let long = e - i; if alone && long >= 10 { return true; } if long < if alone { 5 } else { 8 } { return false; }
    let out = |x: char| x.is_whitespace() || matches!(x, '"' | '\'' | '<' | '>' | '(' | ')' | '[' | ']' | '{' | '}' | ',' | ';' | '|');
    let (mut a, mut b) = (i, e); while a > 0 && i - a < 100 && !out(c[a - 1].0) { a -= 1; } while b < c.len() && b - e < 100 && !out(c[b].0) { b += 1; }
    let t = &c[a..b]; t.iter().any(|x| matches!(x.0, '@' | '_' | '#')) || t.windows(2).any(|w| w[0].0 == '.' && w[1].0.is_alphabetic()) || t.windows(3).any(|w| w[0].0 == ':' && w[1].0 == '/' && w[2].0 == '/')
}
/// Whether a new word starts at `k` with nothing before it: a capital after a small letter, a figure after a letter.
fn new_word(c: &[(char, usize)], orig: &[char], k: usize) -> bool {
    let (Some(p), Some(q)) = (c.get(k.wrapping_sub(1)).map(|x| orig[x.1]), c.get(k).map(|x| orig[x.1])) else { return false };
    (q.is_uppercase() && !p.is_uppercase()) || p.is_numeric() != q.is_numeric()
}
/// Where the word (folded) ends when it starts at `i`. Inside it a line may break after a hyphen, and Markdown's stars and
/// the backslash before a sign may stand. A word cut off by "…" ends there when enough of it is left to know it by.
fn fits(c: &[(char, usize)], orig: &[char], i: usize, w: &[char]) -> Option<usize> {
    /* (most words are another word from one of their first letters on: seen before anything else is looked at) */
    for (x, y) in c[i..].iter().zip(w) { if !x.0.is_alphanumeric() || !y.is_alphanumeric() { break; } if x.0 != *y { return None; } }
    /* (`other`: something else than what is written in the entry parts its words; `bare`: nothing does, and no capital says so) */
    let (mut a, mut b, mut other, mut bare) = (i, 0, false, false); let at = |i: usize| c.get(i).map_or('\0', |x| x.0);
    while b < w.len() {
        /* (cut: "Acm…", or "Acm" and then a line "[… the rest was left out]") */
        if b >= PART { let mut e = a; while at(e).is_whitespace() { e += 1; } if at(e) == '[' { e += 1; } if at(a) == CUT || (e > a && at(e - 1) == '[' && at(e) == CUT) { return (!other || is_name(c, orig, i, a, true, bare)).then_some(a); } }
        if w[b].is_whitespace() { let n = space(c, a); if n > 0 && joint(c, a) <= n { a += n; while b < w.len() && w[b].is_whitespace() { b += 1; } continue; } }
        if b > 0 && gap(w[b]) && (w[b].is_whitespace() || { let mut e = a; while matches!(at(e), '*' | '\\') { e += 1; } at(e) != w[b] }) {
            while b < w.len() && gap(w[b]) { b += 1; }
            let n = space(c, a).max(joint(c, a)); if b == w.len() || a + n >= c.len() { return None; }
            if n == 0 { if at(a) != w[b] || (at(a - 1).is_numeric() && at(a).is_numeric()) { return None; } bare |= !new_word(c, orig, a); }
            other = true; a += n; continue;
        }
        if a > i {
            if at(a - 1) == '-' && at(a) != w[b] { while matches!(at(a), '\r' | '\n') { a += 1; } }
            if at(a) == '-' && w[b] != '-' && matches!(at(a + 1), '\r' | '\n') { a += 1; while at(a).is_whitespace() { a += 1; } }
            while at(a) != w[b] && matches!(at(a), '*' | '\\') { a += 1; }
        }
        if a >= c.len() { return None; }
        match entity(c, a) { Some((x, n)) if w[b..].starts_with(&x) => { a += n; b += x.len() - 1; } _ if c[a].0 == w[b] => a += 1, _ => return None }
        b += 1;
    }
    (!other || is_name(c, orig, i, a, false, bare)).then_some(a)
}
/// Where a name set wide ends, "T a r n  H o l l o w": a space after each letter.
fn wide(c: &[(char, usize)], i: usize, w: &[char]) -> Option<usize> {
    let at = |i: usize| c.get(i).map_or('\0', |x| x.0); if !at(i + 1).is_whitespace() || (i > 0 && at(i - 1).is_alphanumeric()) || w.iter().filter(|x| !gap(**x)).count() < 4 { return None; }
    let (mut a, mut parted) = (i, false);
    for (k, x) in w.iter().enumerate() {
        if gap(*x) { parted = true; continue; } if !x.is_alphanumeric() { return None; }
        if k > 0 { let from = a; while at(a).is_whitespace() { a += 1; } if a == from || a - from > if parted { 4 } else { 1 } { return None; } }
        if at(a) != *x { return None; } a += 1; parted = false;
    }
    if at(a).is_alphanumeric() { None } else { Some(a) }
}
/// A number's value however it is written: 1450, 1,450.00, 1.450,00 and 1 450 are one. A sign with three figures after it
/// can be either kind (1.450), so both values are given. Empty: not a number (a date, a phone number, a version).
fn values(s: &str) -> Vec<String> {
    let is_sep = |c: char| matches!(c, '.' | ',' | '\'') || c.is_whitespace(); let mut out = vec![]; if s.is_empty() || !s.chars().all(|c| c.is_ascii_digit() || is_sep(c)) { return out; }
    let plain = |whole: &str, part: &str| { let (w, p) = (whole.trim_start_matches('0'), part.trim_end_matches('0')); format!("{}.{p}", if w.is_empty() { "0" } else { w }) };
    let grouped = |w: &str| -> Option<String> { let mut signs = w.chars().filter(|c| is_sep(*c)); let first = signs.next(); if signs.any(|c| Some(c) != first) { return None; }
        let g: Vec<&str> = w.split(is_sep).collect(); let ok = g.len() == 1 || ((1..=3).contains(&g[0].len()) && g[g.len() - 1].len() == 3 && g[1..].iter().all(|x| x.len() == 3 || x.len() == 2)); if ok && !g[0].is_empty() { Some(g.concat()) } else { None } };
    if let Some(w) = grouped(s) { out.push(plain(&w, "")); }
    if let Some(k) = s.rfind(['.', ',']) { let (w, p) = (&s[..k], &s[k + 1..]); if !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()) && !w.contains(s[k..].chars().next().unwrap_or('.')) { if let Some(w) = grouped(w) { out.push(plain(&w, p)); } } }
    out
}
/// The values of a hidden entry that is an amount, with or without its currency. Short ones (under three figures) are only
/// hidden as written: 12 stands in too many places.
fn sum_of(w: &str) -> Option<Vec<String>> {
    let c: Vec<char> = w.chars().collect(); let (a, b) = (c.iter().position(|x| x.is_ascii_digit())?, c.iter().rposition(|x| x.is_ascii_digit())?);
    let side = |s: &[char]| { let l: Vec<char> = s.iter().filter(|x| !x.is_whitespace()).copied().collect(); l.len() < 5 && l.iter().filter(|x| x.is_alphabetic()).count() < 4 && l.iter().all(|x| !x.is_ascii_digit() && !matches!(x, '%' | '/' | '#' | ':' | '_')) };
    let mid: String = c[a..=b].iter().collect(); if !side(&c[..a]) || !side(&c[b + 1..]) || mid.starts_with('0') && !mid.starts_with("0.") && !mid.starts_with("0,") || mid.chars().filter(|x| x.is_ascii_digit()).count() < 3 { return None; }
    let v = values(&mid); if v.is_empty() { None } else { Some(v) }
}
/// The number that starts at `i`, and where it ends. None in the middle of one, or in a longer word.
fn number_at(c: &[(char, usize)], i: usize) -> Option<(usize, Vec<String>)> {
    let at = |i: usize| c.get(i).map_or('\0', |x| x.0); if !at(i).is_ascii_digit() { return None; }
    if i > 0 { let p = at(i - 1); if p.is_ascii_digit() || (matches!(p, '.' | ',' | '\'') && i > 1 && at(i - 2).is_ascii_digit()) { return None; } }
    let mut e = i; let mut s = String::new();
    loop { let x = at(e); if x.is_ascii_digit() { s.push(x); e += 1; } else if (matches!(x, '.' | ',' | '\'') || matches!(x, ' ' | '\u{a0}' | '\u{202f}') && !at(e + 4).is_ascii_digit() && (1..4).all(|k| at(e + k).is_ascii_digit())) && at(e + 1).is_ascii_digit() { s.push(x); e += 1; } else { break; } }
    let v = values(&s); if !v.is_empty() { return Some((e, v)); }
    /* (a list of numbers, 7 450 120: the first alone) */
    let k = s.find(char::is_whitespace)?; let v = values(&s[..k]); if v.is_empty() { None } else { Some((i + s[..k].chars().count(), v)) }
}
/// How long a mark is that starts here (0 letters: None).
fn mark_at(c: &[char], i: usize) -> Option<usize> {
    if c[i] != '[' { return None; }
    let s: String = c[i..c.len().min(i + 24)].iter().collect(); let inner = s.strip_prefix("[hidden ")?; let inner = &inner[..inner.find(']')?];
    let (n, how) = inner.split_once(' ').unwrap_or((inner, "lower"));
    (!n.is_empty() && n.len() < 5 && n.bytes().all(|b| b.is_ascii_digit()) && matches!(how, "lower" | "upper" | "title" | "other")).then(|| inner.chars().count() + 9)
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
    fn h(l: &[&str]) -> Hidden { Hidden::of(l) }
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
    fn a_word_written_another_way_is_that_word() {
        let h = h(&["Zo\u{eb} O'Brien", "Griffin-Smith", "Gro\u{df}mann", "Smith & Co", "A_B Corp"]);
        for (s, want) in [
            ("pay Zoe\u{308}  O\u{2019}Brien.", "pay [hidden 1 other]."), ("ZO\u{cb}\nO\u{2018}BRIEN", "[hidden 1 other]"), ("Gri\u{fb03}n\u{2011}Smith", "[hidden 2 other]"), ("GROSSMANN", "[hidden 3 upper]"),
            ("Grif\u{fffe}\nfin-\nSmith", "[hidden 2 other]"), ("Grif-\n  fin-Smith x", "[hidden 2 other] x"), ("\u{ff27}riffin-Smith", "[hidden 2 other]"), ("\u{202e}Gr\u{200e}iffin-Smith", "\u{202e}[hidden 2 other]"),
            /* Markdown, a web page, JSON inside a text, an address */
            ("A\\_B **Corp**", "[hidden 5 other]**"), ("Smith *&amp;* Co", "[hidden 4 other]"), ("{\"a\":\"Smith &\\nCo", "{\"a\":\"[hidden 4 other]"), ("/A_B%20Corp.pdf", "/[hidden 5 other].pdf"),
            /* cut off */
            ("sold to Griffin-S\u{2026}", "sold to [hidden 2 other]\u{2026}"), ("\u{2026}ffin-Smith paid", "\u{2026}[hidden 2 other] paid"), ("Smith\n[\u{2026} the rest was left out]", "[hidden 4 other]\n[\u{2026} the rest was left out]"), ("Smith and Gr\u{2026}", "Smith and Gr\u{2026}"),
        ] { let a = h.hide(s); assert_eq!(a, want, "{s}"); assert_eq!(h.hide(&a), a); }
        /* (a mark that is there stays one, whatever is hidden) */
        let h = super::tests::h(&["hidden", "12", "lower"]); assert_eq!(h.hide("[hidden 12] hidden 12"), "[hidden 12] [hidden 1] [hidden 2]");
    }
    /// Text, and what stands in its place: read by tests/round4-agent.test.ts too, which holds cli-hidden.ts to the same.
    const SAME_CASES: &str = r#"[
        ["Tarn Hollow Ltd", "Will Ow", "Nora Quill", "Griffin-Smith", "$1,450.00", "613 555 0100", "Studio 54", "Zo\u00eb Quimby"],
        ["T&#97;rn &#x48;ollow Ltd", "[1]"], ["/%54arn%20Hollo%77%20Ltd/a", "/[1]/a"], ["Zo%C3%AB%20Quimby", "[8]"], ["Zo&#235; Quimby", "[8]"], ["Tarn\u3164 Ho\udb40\udc63llow Ltd", "[1]"], ["100%25 of R&#38;D", "100%25 of R&#38;D"],
        ["Tarn_Hollow_Ltd.pdf", "[1].pdf"], ["tarn-hollow-ltd.example", "[1].example"], ["TarnHollowLtd", "[1]"], ["http://tarnhollowltd.example/a", "http://[1].example/a"], ["TARNHOLLOWLTD", "[1]"],
        ["info@mytarnhollowltd.example", "info@my[1].example"], ["tarn.hollow.ltd@post.example", "[1]@post.example"], ["TarnHollowLtdInvoice2", "[1]Invoice2"], ["a tarn+hollow+ltd b", "a [1] b"],
        ["| Nora | Quill |", "| [3] |"], ["\"Nora\",\"Quill\",7", "\"[3]\",7"], ["Nora\tQuill", "[3]"], ["noraquill@post.example", "[3]@post.example"], ["Tarn Ho\u2026", "[1]\u2026"], ["Tarn_Ho\u2026", "[1]\u2026"],
        ["the willow tree", "the willow tree"], ["I will, own it", "I will, own it"], ["Will | Own", "Will | Own"], ["will-owned", "will-owned"], ["WillOw", "[2]"], ["willow@post.example", "[2]@post.example"], ["Will Ow", "[2]"],
        ["Griffin Smith", "[4]"], ["GriffinSmith", "[4]"], ["griffin_smith.docx", "[4].docx"], ["griffin smiths", "griffin smiths"], ["pay 1450 or 1.450,00", "pay [5] or [5]"], ["21450", "21450"],
        ["Tarn\\_Hollow\\_Ltd.pdf", "[1].pdf"], ["also T a r n  H o l l o w L t d.", "also [1]."], ["t a r n", "t a r n"], ["613-555-0100", "[6]"], ["6135550100", "6135550100"], ["Studio54", "[7]"], ["studio_54", "[7]"], ["studio 540", "[7]0"], ["Studio_540", "Studio_540"]
    ]"#;
    #[test]
    fn a_name_with_other_signs_or_none_between_its_words() {
        let l: Vec<Vec<String>> = serde_json::from_str(SAME_CASES).unwrap(); let h = Hidden(l[0].clone());
        for x in &l[1..] { let a = h.hide(&x[0]); let mut short = a.clone(); for n in 1..9 { for how in ["", " lower", " upper", " title", " other"] { short = short.replace(&format!("[hidden {n}{how}]"), &format!("[{n}]")); } } assert_eq!(short, x[1], "{}", x[0]); assert_eq!(h.hide(&a), a); }
        /* cells next to each other, each a text of its own */
        let mut v = json!({ "rows": [["Nora", "Quill", 7], ["Nora", 7, "Quill"], ["Will", "Own"]], "content": [{ "cell": "A1", "value": "to Nora" }, { "cell": "B1", "value": "Quill, Ottawa" }] }); h.hide_all(&mut v);
        assert_eq!(v, json!({ "rows": [["[hidden 3 other]", "[hidden 3 other]", 7], ["Nora", 7, "Quill"], ["Will", "Own"]], "content": [{ "cell": "A1", "value": "to [hidden 3 other]" }, { "cell": "B1", "value": "[hidden 3 other], Ottawa" }] }));
    }
    #[test]
    fn a_long_text_is_looked_through_quickly() {
        let words: Vec<String> = (0..100).map(|i| format!("Tarn{i} Hollow Ltd")).collect(); let h = Hidden(words); let s = "The tarnished hollow was told to stay, tarn tarn_hollow. ".repeat(3600);
        let t = std::time::Instant::now(); assert_eq!(h.hide(&s), s); assert!(t.elapsed().as_secs() < 5, "{:?}", t.elapsed());
    }
    #[test]
    fn an_amount_is_hidden_however_it_is_written() {
        let h = h(&["$1,450.00", "72.500,50 EUR", "Acme", "0042", "12", "2027-03-15", "613 555 0100"]);
        for s in ["1450", "1,450", "1450.0", "1.450,00", "1 450", "1\u{a0}450", "-1450", "Pay!B2: 1450 -> 1500", "{\"a\":1450.00}", "72500.5", "72,500.50"] { let a = h.hide(s); assert!(a.contains("[hidden "), "{s} -> {a}"); assert!(!a.contains("450") && !a.contains("500.5"), "{a}"); assert_eq!(h.hide(&a), a); }
        for s in ["21450", "14500", "1450.5", "1.4500", "B1451", "42", "2027-03-16", "6135550100", "145", "v1.450.0.1"] { assert_eq!(h.hide(s), s); }
        let mut v = json!({ "pay": 1450, "rows": [[1450.0, 7]], "page": 1450 }); h.hide_all(&mut v); assert_eq!(v, json!({ "pay": "[hidden 1 other]", "rows": [["[hidden 1 other]", 7]], "page": 1450 }));
        let mut v = json!({ "cell": "B2", "value": 1450, "before": 1450, "size": 1450 }); h.hide_all(&mut v); assert_eq!(v, json!({ "cell": "B2", "value": "[hidden 1 other]", "before": "[hidden 1 other]", "size": 1450 }));
        assert_eq!(super::tests::h(&["$1,450.00"]).hide("$1,450.00 or 1450"), "[hidden 1] or [hidden 1 other]");
    }
    #[test]
    fn what_a_model_wrote_keeps_only_the_marks_that_stand_for_nothing() {
        /* (a word added keeps the marks right; one taken away or moved does not) */
        assert!(h(&["Acme", "Jo"]).follows(&h(&["Acme"])) && !h(&["Jo"]).follows(&h(&["Acme", "Jo"])) && h(&["Jo"]).follows(&Hidden::default()));
         let h = h(&["Acme"]); assert_eq!(h.show_most("[hidden 1] [hidden 1 other] [hidden 7], [hidden 1 upper]"), "Acme [hidden 1 other] [hidden 7], ACME"); }
    #[test]
    fn data_stays_data() {
        let h = h(&["say \"hi\"", "Acme"]); let mut v = json!({ "Acme": ["say \"hi\" to acme", 3], "a": { "b": "Acme" } });
        let was = v.clone(); h.hide_all(&mut v); assert_eq!(v, json!({ "[hidden 2]": ["[hidden 1] to [hidden 2 lower]", 3], "a": { "b": "[hidden 2]" } }));
        assert_eq!(serde_json::from_str::<Value>(&h.hide_text(&was.to_string())).unwrap(), v);
        h.show_all(&mut v).unwrap(); assert_eq!(v, was);
        assert_eq!(h.hide_lines("{\"a\":\"Acme\"}\nAcme\n"), "{\"a\":\"[hidden 2]\"}\n[hidden 2]\n");
        /* a word over two lines, beside a line that starts as data would, and in data printed over several lines */
        let h = super::tests::h(&["Acme Ltd", "Page"]);
        assert_eq!(h.hide_lines("[a](b)\nAcme\nLtd\n"), "[a](b)\n[hidden 1 other]\n");
        assert_eq!(h.hide_lines("{\n \"page\": \"Acme\\nLtd\"\n}\n"), "{\n  \"page\": \"[hidden 1 other]\"\n}\n");
    }
}
