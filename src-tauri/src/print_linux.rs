//! Printing on Linux, through CUPS.
//!
//! The PDF is handed over with `lp` and jobs are cancelled with `cancel`, CUPS' own programs, run by argument list and
//! for a limited time. What a printer can do and what waits in its queue is read from CUPS itself with a small IPP
//! request over its local socket: `lpstat` and `lpoptions` give neither a job's name nor a paper's size. A network
//! printer CUPS found but has no queue for yet is only in `lpstat -e`; it is listed as able to do everything.

use super::{Job, Paper, Printer, Settings};
use std::io::{Read, Write};
use std::process::Output;
use std::time::Duration;

/// How long CUPS may take to answer one question (seconds), and to take a whole job.
const ANSWER: u64 = 10;
const HAND_OVER: u64 = 600;
/// The page (src/print/native.ts) says these two in the person's language.
const MISSING: &str = "CUPS is not installed.";
const SILENT: &str = "CUPS is not answering.";

fn run(program: &str, args: &[&str], secs: u64) -> Result<Output, String> {
    let mut c = crate::linux::tool(program);
    c.args(args).env("LC_ALL", "C");
    crate::limits::output_within(c, secs)
}
fn said(program: &str, args: &[&str]) -> Result<String, String> {
    run(program, args, ANSWER).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).map_err(|_| SILENT.to_string())
}
fn installed() -> bool { std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| d.join("lpstat").is_file() && d.join("lp").is_file())) }

// ------------------------------------------------------------------------------------------------------------- IPP

/// One IPP value: its type and its bytes.
struct Value { tag: u8, data: Vec<u8> }
impl Value {
    fn text(&self) -> String {
        /* (a name with its language: both lengths come first) */
        let d = if matches!(self.tag, 0x35 | 0x36) {
            let l = self.data.get(..2).map_or(0, |b| u16::from_be_bytes([b[0], b[1]]) as usize);
            self.data.get(4 + l..).unwrap_or_default()
        } else { &self.data };
        String::from_utf8_lossy(d).into_owned()
    }
    /// A whole number, or a range's upper end.
    fn int(&self) -> Option<i32> { if !matches!(self.tag, 0x21 | 0x23 | 0x33) { return None; } self.data.last_chunk::<4>().map(|b| i32::from_be_bytes(*b)) }
}
/// A printer's or a job's attributes.
#[derive(Default)]
struct Group { tag: u8, attrs: Vec<(String, Vec<Value>)> }
impl Group {
    fn all(&self, name: &str) -> &[Value] { self.attrs.iter().find(|(n, _)| n == name).map_or(&[], |(_, v)| v) }
    fn texts(&self, name: &str) -> Vec<String> { self.all(name).iter().map(Value::text).collect() }
    fn text(&self, name: &str) -> String { self.all(name).first().map(Value::text).unwrap_or_default() }
    fn int(&self, name: &str) -> Option<i32> { self.all(name).first().and_then(Value::int) }
}

const CHARSET: u8 = 0x47;
const LANGUAGE: u8 = 0x48;
const KEYWORD: u8 = 0x44;
const URI: u8 = 0x45;
const NAME: u8 = 0x42;
const BOOLEAN: u8 = 0x22;

/// An IPP 2.0 request's bytes. An attribute's further values follow with an empty name.
fn ask_bytes(operation: u16, attrs: &[(u8, &str, &[&str])]) -> Vec<u8> {
    let mut b = vec![2, 0];
    b.extend(operation.to_be_bytes());
    b.extend([0, 0, 0, 1, 1]);
    let first: [(u8, &str, &[&str]); 2] = [(CHARSET, "attributes-charset", &["utf-8"]), (LANGUAGE, "attributes-natural-language", &["en"])];
    for (tag, name, values) in first.iter().chain(attrs) {
        for (i, v) in values.iter().enumerate() {
            let n = if i == 0 { name } else { "" };
            b.push(*tag);
            for part in [n, v] { b.extend((part.len() as u16).to_be_bytes()); b.extend(part.as_bytes()); }
        }
    }
    b.push(3);
    b
}

/// An IPP answer: its status, and its groups in order. None when it is not one or stops short.
fn answer(b: &[u8]) -> Option<(u16, Vec<Group>)> {
    let status = u16::from_be_bytes([*b.get(2)?, *b.get(3)?]);
    let (mut at, mut groups) = (8, Vec::<Group>::new());
    let take = |at: &mut usize| -> Option<Vec<u8>> {
        let n = u16::from_be_bytes([*b.get(*at)?, *b.get(*at + 1)?]) as usize;
        let v = b.get(*at + 2..*at + 2 + n)?.to_vec();
        *at += 2 + n;
        Some(v)
    };
    loop {
        let tag = *b.get(at)?;
        at += 1;
        if tag == 3 { return Some((status, groups)); }
        if tag < 0x10 { groups.push(Group { tag, attrs: vec![] }); continue; }
        let (name, data) = (take(&mut at)?, take(&mut at)?);
        let g = groups.last_mut()?;
        if name.is_empty() { g.attrs.last_mut()?.1.push(Value { tag, data }); } else { g.attrs.push((String::from_utf8_lossy(&name).into_owned(), vec![Value { tag, data }])); }
    }
}

/// The body of an HTTP answer that went well.
fn body(raw: &[u8]) -> Option<&[u8]> {
    let end = raw.windows(4).position(|w| w == b"\r\n\r\n")?;
    let head = String::from_utf8_lossy(&raw[..end]);
    if head.split(' ').nth(1)? != "200" { return None; }
    Some(&raw[end + 4..])
}

/// Asks CUPS one question: over its local socket, or the print server this computer was set up with.
fn ask(operation: u16, attrs: &[(u8, &str, &[&str])]) -> Result<Vec<Group>, String> {
    let ipp = ask_bytes(operation, attrs);
    /* (HTTP 1.0: the answer comes in one piece and the connection closes after it) */
    let mut message = format!("POST / HTTP/1.0\r\nHost: localhost\r\nContent-Type: application/ipp\r\nContent-Length: {}\r\n\r\n", ipp.len()).into_bytes();
    message.extend(&ipp);
    let limit = Some(Duration::from_secs(ANSWER));
    fn talk(mut s: impl Read + Write, message: &[u8]) -> std::io::Result<Vec<u8>> {
        s.write_all(message)?;
        let mut raw = Vec::new();
        s.take(16 << 20).read_to_end(&mut raw)?;
        Ok(raw)
    }
    let server = said("lpstat", &["-H"])?;
    let raw = if server.starts_with('/') {
        std::os::unix::net::UnixStream::connect(&server).and_then(|s| { s.set_read_timeout(limit)?; s.set_write_timeout(limit)?; talk(s, &message) })
    } else {
        use std::net::ToSocketAddrs;
        server.to_socket_addrs().and_then(|mut a| a.next().ok_or_else(|| std::io::Error::other("no address")))
            .and_then(|a| std::net::TcpStream::connect_timeout(&a, Duration::from_secs(ANSWER)))
            .and_then(|s| { s.set_read_timeout(limit)?; s.set_write_timeout(limit)?; talk(s, &message) })
    }.map_err(|_| SILENT.to_string())?;
    let (status, groups) = body(&raw).and_then(answer).ok_or(SILENT)?;
    /* (0x0406: nothing by that name: no printers yet, or a network printer without a queue) */
    if status == 0x0406 { return Ok(vec![]); }
    if status >= 0x0100 { return Err(format!("CUPS did not answer the question (0x{status:04x}).")); }
    Ok(groups)
}

// -------------------------------------------------------------------------------------------------------- printers

/// A paper's size in tenths of a millimetre, from its standard name ("iso_a4_210x297mm", "na_letter_8.5x11in"); None
/// for the ends of a range of custom sizes and for roll paper.
fn paper_size(keyword: &str) -> Option<(i32, i32)> {
    if keyword.starts_with("custom_min") || keyword.starts_with("custom_max") || keyword.starts_with("roll_") { return None; }
    let size = keyword.rsplit('_').next()?;
    let (size, unit) = size.strip_suffix("mm").map(|s| (s, 10.0)).or_else(|| size.strip_suffix("in").map(|s| (s, 254.0)))?;
    let (w, h) = size.split_once('x')?;
    let tenths = |s: &str| s.parse::<f64>().ok().map(|v| (v * unit).round() as i32).filter(|v| (1..1_000_000).contains(v));
    Some((tenths(w)?, tenths(h)?))
}
/// What a paper is called: "iso_a4_210x297mm" is A4, "na_index-4x6_4x6in" is Index 4x6.
fn paper_name(keyword: &str) -> String {
    let parts: Vec<&str> = keyword.split('_').collect();
    let words = if parts.len() < 3 { keyword } else { parts[1] }.replace('-', " ");
    let mut c = words.chars();
    c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
}
fn papers(keywords: &[String]) -> Vec<Paper> {
    let mut out: Vec<Paper> = vec![];
    for k in keywords {
        let Some((w, h)) = paper_size(k) else { continue };
        if !out.iter().any(|p| p.w == w && p.h == h) { out.push(Paper { name: paper_name(k), w, h }); }
    }
    out
}

/// The papers tried for a printer that does not say which it takes.
const USUAL: [&str; 6] = ["iso_a4_210x297mm", "na_letter_8.5x11in", "na_legal_8.5x14in", "iso_a3_297x420mm", "iso_a5_148x210mm", "na_ledger_11x17in"];
/// The printer's paper that is the size of the sheet (tenths of a millimetre, either way up), to 2 mm; the closest.
fn paper_for(sheet: (i32, i32), keywords: &[String]) -> Option<String> {
    let up = |(a, b): (i32, i32)| (a.min(b), a.max(b));
    let (w, h) = up(sheet);
    let usual: Vec<String> = if keywords.is_empty() { USUAL.iter().map(|s| s.to_string()).collect() } else { vec![] };
    keywords.iter().chain(&usual).filter_map(|k| {
        let (pw, ph) = up(paper_size(k)?);
        let off = (pw - w).abs().max((ph - h).abs());
        (off <= 20).then_some((off, k))
    }).min_by_key(|(off, _)| *off).map(|(_, k)| k.clone())
}

/// The printers' names: one a line, each only once. "name/instance" is somebody's saved options for a printer.
fn name_lines(out: &str) -> Vec<String> {
    let mut names: Vec<String> = vec![];
    for n in out.lines().map(str::trim).filter(|n| !n.is_empty() && !n.contains(['/', ' ', '\t'])) { if !names.iter().any(|x| x == n) { names.push(n.into()); } }
    names
}
/// The person's own default printer, or the computer's.
fn default_line(out: &str) -> String { out.lines().find_map(|l| l.split_once("default destination: ")).map(|(_, n)| n.split('/').next().unwrap_or("").trim().to_string()).unwrap_or_default() }

fn names() -> Result<Vec<String>, String> {
    if !installed() { return Err(MISSING.into()); }
    let names = name_lines(&said("lpstat", &["-e"])?);
    if names.is_empty() && said("lpstat", &["-r"])?.contains("not running") { return Err(SILENT.into()); }
    Ok(names)
}
/// A printer the page names, only when it is one of this computer's.
fn check(name: &str) -> Result<(), String> { if super::listed(name, &names()?) { Ok(()) } else { Err("That is not a printer on this computer.".into()) } }

fn printer_from(name: &str, default: &str, g: Option<&Group>) -> Printer {
    let none = Group::default();
    let g = g.unwrap_or(&none);
    /* (what the printer does not say, it is taken to do) */
    let says = |attr: &str, yes: &str| { let v = g.texts(attr); v.is_empty() || v.iter().any(|x| x.starts_with(yes)) };
    Printer {
        name: name.into(),
        is_default: name.eq_ignore_ascii_case(default),
        duplex: says("sides-supported", "two-sided"),
        colour: g.all("color-supported").first().is_none_or(|v| v.data.first() != Some(&0)),
        collate: says("multiple-document-handling-supported", "separate-documents-collated"),
        max_copies: g.int("copies-supported").unwrap_or(1).max(1),
        papers: papers(&g.texts("media-supported")),
        jobs: g.int("queued-job-count").unwrap_or(0).max(0) as u32,
    }
}

const ABOUT_PRINTER: [&str; 9] = ["printer-name", "printer-state", "printer-state-reasons", "sides-supported", "color-supported", "copies-supported", "multiple-document-handling-supported", "media-supported", "queued-job-count"];

pub fn printers() -> Result<Vec<Printer>, String> {
    let names = names()?;
    if names.is_empty() { return Ok(vec![]); }
    let default = default_line(&said("lpstat", &["-d"])?);
    /* CUPS-Get-Printers */
    let told = ask(0x4002, &[(KEYWORD, "requested-attributes", &ABOUT_PRINTER)])?;
    let mut out: Vec<Printer> = names.iter().map(|n| printer_from(n, &default, told.iter().find(|g| g.text("printer-name").eq_ignore_ascii_case(n)))).collect();
    out.sort_by(|a, b| b.is_default.cmp(&a.is_default).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

/// A printer's address in CUPS: any letter of its name that means something in an address is written as %XX.
fn address(printer: &str) -> String {
    let name: String = printer.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect();
    format!("ipp://localhost/printers/{name}")
}
fn about(printer: &str) -> Result<Group, String> {
    /* Get-Printer-Attributes */
    Ok(ask(0x000b, &[(URI, "printer-uri", &[&address(printer)]), (KEYWORD, "requested-attributes", &ABOUT_PRINTER)])?.into_iter().find(|g| g.tag == 4).unwrap_or_default())
}

// ------------------------------------------------------------------------------------------------------- the queue

/// What holds a printer up, in the words the Windows side uses (the print counter reads them too). CUPS adds how bad
/// it is to each: "-report" and "-warning" do not stop the printing.
fn trouble(stopped: bool, reasons: &[String]) -> Option<&'static str> {
    const WORDS: [(&str, &str); 9] = [("media-jam", "Paper jam"), ("media-empty", "Out of paper"), ("media-needed", "Out of paper"), ("cover-open", "Door open"), ("door-open", "Door open"), ("toner-empty", "Out of toner"), ("marker-supply-empty", "Out of toner"), ("offline", "Printer offline"), ("shutdown", "Printer offline")];
    WORDS.iter().find(|(r, _)| reasons.iter().any(|x| x.strip_suffix("-error").unwrap_or(x) == *r || (*r == "offline" && x.starts_with(r)))).map(|(_, w)| *w)
        .or(stopped.then_some("Blocked: the printer is stopped"))
}
/// A job's state in words: 3 waiting, 4 held, 5 printing, 6 stopped, 7 cancelled, 8 given up.
fn status_words(state: i32, trouble: Option<&str>) -> String {
    match (state, trouble) { (8, _) => "Error", (4, _) => "Paused", (7, _) => "Cancelling", (_, Some(t)) => t, (6, _) => "Error", (5, _) => "Printing", _ => "Waiting" }.into()
}
fn job_from(g: &Group, me: &str, trouble: Option<&str>) -> Option<Job> {
    let count = |n: &str| g.int(n).unwrap_or(0).max(0) as u32;
    Some(Job {
        id: g.int("job-id").filter(|i| *i > 0)? as u32,
        document: g.text("job-name"),
        status: status_words(g.int("job-state").unwrap_or(3), trouble),
        pages: count("job-impressions"),
        printed: count("job-impressions-completed"),
        /* (CUPS does not tell whose the others' jobs are) */
        mine: !me.is_empty() && g.text("job-originating-user-name").eq_ignore_ascii_case(me),
    })
}

/// How long a job CUPS gave up on stays in the list (seconds). It leaves CUPS' own queue at once, and the print counter
/// took that for printed.
const GIVEN_UP: i64 = 600;
fn lately_given_up(g: &Group, now: i64) -> bool { g.int("job-state") == Some(8) && g.int("time-at-completed").is_some_and(|t| now - (t as i64) < GIVEN_UP) }

pub fn jobs(printer: &str) -> Result<Vec<Job>, String> {
    check(printer)?;
    /* the name CUPS' programs send for this person */
    let me = said("id", &["-un"])?;
    let p = about(printer)?;
    let trouble = trouble(p.int("printer-state") == Some(5), &p.texts("printer-state-reasons"));
    let address = address(printer);
    /* Get-Jobs. (CUPS hides the names of other people's jobs, and tells this person's own by the name asked with) */
    let list = |which: &str, mine: u8| {
        let about = ["job-id", "job-name", "job-state", "job-originating-user-name", "job-impressions", "job-impressions-completed", "time-at-completed"];
        ask(0x000a, &[(URI, "printer-uri", &[&address]), (NAME, "requesting-user-name", &[&me]), (KEYWORD, "which-jobs", &[which]), (BOOLEAN, "my-jobs", &[if mine == 1 { "\u{1}" } else { "\0" }]), (KEYWORD, "requested-attributes", &about)])
    };
    let mut out: Vec<Job> = list("not-completed", 0)?.iter().filter_map(|g| job_from(g, &me, trouble)).collect();
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    out.extend(list("completed", 1)?.iter().filter(|g| lately_given_up(g, now)).filter_map(|g| job_from(g, &me, None)));
    Ok(out)
}

/// Cancels a job of the person's own; anyone else's is never asked for, even by someone who manages the printers.
pub fn cancel(printer: &str, id: u32) -> Result<(), String> {
    const NOT_YOURS: &str = "This job is someone else's. The person who manages the printer can cancel it.";
    /* a job that finished (or was cancelled elsewhere) while the list was open is not an error */
    let Some(job) = jobs(printer)?.into_iter().find(|j| j.id == id) else { return Ok(()) };
    if !job.mine { return Err(NOT_YOURS.into()); }
    /* (one CUPS gave up on is only taken off its list: -x) */
    let number = id.to_string();
    let args: &[&str] = &["-x", &number];
    let done = run("cancel", if job.status == "Error" { args } else { &args[1..] }, ANSWER)?;
    if done.status.success() || !jobs(printer)?.iter().any(|j| j.id == id) { return Ok(()); }
    Err(reason(&done, "cancel"))
}

// -------------------------------------------------------------------------------------------------------- printing

/// What a program of CUPS' says went wrong: its first line, without its own name in front.
fn reason(o: &Output, program: &str) -> String {
    let text = String::from_utf8_lossy(&o.stderr);
    let line = text.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("The printer did not take the job.");
    line.strip_prefix(program).and_then(|l| l.strip_prefix(':')).unwrap_or(line).trim().to_string()
}

/// A job's name as CUPS takes it: one line, at most 255 bytes.
fn title(name: &str) -> String {
    let one: String = name.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let mut out = String::new();
    for c in one.trim().chars() { if out.len() + c.len_utf8() > 255 { break; } out.push(c); }
    if out.is_empty() { "PDFBrick".into() } else { out }
}

/// What `lp` is told. Every value stands after its own option and the file after "--", so no printer's or job's name is
/// ever read as an option. The person's saved lp options do not change what the preview showed: sides, pages a sheet
/// and scaling are always said.
fn lp_args(s: &Settings, printer: &Group, file: &str) -> Vec<String> {
    let can = printer_from("", "", Some(printer));
    let mut a: Vec<String> = vec![];
    let mut add = |k: &str, v: String| { a.push(k.into()); a.push(v); };
    if !s.printer.is_empty() { add("-d", s.printer.clone()); }
    add("-n", super::copies(s.copies).to_string());
    add("-t", title(&s.name));
    let sides = match super::duplex_for(&s.duplex, can.duplex) { "long" => "two-sided-long-edge", "short" => "two-sided-short-edge", _ => "one-sided" };
    add("-o", format!("sides={sides}"));
    add("-o", format!("collate={}", s.collate));
    add("-o", format!("multiple-document-handling=separate-documents-{}-copies", if s.collate { "collated" } else { "uncollated" }));
    add("-o", format!("print-color-mode={}", if s.gray || !can.colour { "monochrome" } else { "color" }));
    add("-o", "number-up=1".into());
    /* (every page, as it is: a range or odd pages only saved in the person's lp options printed only that part) */
    for o in ["page-ranges=1-99999", "page-set=all", "mirror=false", "page-border=none"] { add("-o", o.into()); }
    /* the printer has paper of the sheets' size: at their real size on that. It has none, or the sheets differ (CUPS
       takes one paper a job): only what is larger than the paper is made smaller, so nothing is cut */
    let paper = s.sheet.and_then(|[w, h]| paper_for((w, h), &printer.texts("media-supported")));
    add("-o", format!("print-scaling={}", if paper.is_some() && !s.mixed { "none" } else { "auto-fit" }));
    if let Some(m) = paper { add("-o", format!("media={m}")); }
    a.push("--".into());
    a.push(file.into());
    a
}

pub async fn print(bytes: Vec<u8>, s: Settings) -> Result<String, String> { crate::files::off_thread(move || hand_over(&bytes, &s)).await }

/// Writes the PDF where only this person can read it and gives it to `lp`, which has sent it to CUPS when it ends.
fn hand_over(bytes: &[u8], s: &Settings) -> Result<String, String> {
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
    let printer = if s.printer.is_empty() { default_line(&said("lpstat", &["-d"])?) } else { check(&s.printer)?; s.printer.clone() };
    let about = if printer.is_empty() { Group::default() } else { about(&printer)? };
    let dir = dirs::cache_dir().ok_or("There is no folder for the print file.")?.join("PDFBrick-print");
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(&dir).map_err(|e| e.to_string())?;
    super::sweep(&dir);
    let file = dir.join(format!("{}.pdf", super::job_id(std::process::id())));
    let sent = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&file).and_then(|mut f| f.write_all(bytes)).map_err(|e| e.to_string())
        .and_then(|_| {
            let args = lp_args(s, &about, &file.to_string_lossy());
            run("lp", &args.iter().map(String::as_str).collect::<Vec<_>>(), HAND_OVER)
        });
    let _ = std::fs::remove_file(&file);
    let sent = sent?;
    if !sent.status.success() { return Err(reason(&sent, "lp")); }
    Ok(if about.int("printer-state") == Some(5) { "The printer is stopped: the job waits in its queue." } else { "Sent to the printer." }.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn group(attrs: &[(u8, &str, &[&[u8]])]) -> Group {
        Group { tag: 4, attrs: attrs.iter().map(|(t, n, v)| (n.to_string(), v.iter().map(|d| Value { tag: *t, data: d.to_vec() }).collect())).collect() }
    }
    fn settings(name: &str) -> Settings { Settings { printer: "-dash".into(), copies: 2, duplex: "long".into(), collate: true, gray: true, name: name.into(), sheet: Some([2100, 2970]), mixed: false } }

    #[test]
    fn a_question_is_read_back_and_a_broken_answer_is_refused() {
        let b = ask_bytes(0x4002, &[(KEYWORD, "requested-attributes", &["printer-name", "media-supported"])]);
        let (op, g) = answer(&b).unwrap();
        assert_eq!((op, g.len()), (0x4002, 1));
        assert_eq!(g[0].texts("requested-attributes"), ["printer-name", "media-supported"]);
        assert_eq!(g[0].text("attributes-charset"), "utf-8");
        for n in 0..b.len() { assert!(answer(&b[..n]).is_none(), "cut at {n}"); }
        assert!(answer(&[2, 0, 0, 0, 0, 0, 0, 1, 0x44, 0, 0, 0, 0]).is_none(), "a value outside a group");
        assert!(body(b"HTTP/1.0 403 Forbidden\r\n\r\nx").is_none());
        assert_eq!(body(b"HTTP/1.1 200 OK\r\nA: b\r\n\r\nxy"), Some(&b"xy"[..]));
    }
    #[test]
    fn papers_come_with_their_names_and_sizes() {
        assert_eq!(paper_size("iso_a4_210x297mm"), Some((2100, 2970)));
        assert_eq!(paper_size("na_letter_8.5x11in"), Some((2159, 2794)));
        for no in ["custom_min_76x127mm", "roll_max_610x3000mm", "a4", "", "iso_a4_0x297mm", "x_y_axbmm"] { assert_eq!(paper_size(no), None, "{no}"); }
        assert_eq!((paper_name("iso_a4_210x297mm").as_str(), paper_name("na_index-4x6_4x6in").as_str()), ("A4", "Index 4x6"));
        let list: Vec<String> = ["iso_a4_210x297mm", "iso_a4_210x297mm", "na_letter_8.5x11in"].map(String::from).to_vec();
        assert_eq!(papers(&list).len(), 2);
    }
    #[test]
    fn a_sheet_gets_the_printers_paper_of_its_size() {
        let list: Vec<String> = ["na_letter_8.5x11in", "om_a-4-fullbleed_209.9x297.04mm", "iso_a4_210x297mm"].map(String::from).to_vec();
        assert_eq!(paper_for((2100, 2970), &list).as_deref(), Some("iso_a4_210x297mm"));
        assert_eq!(paper_for((2794, 2159), &list).as_deref(), Some("na_letter_8.5x11in"), "lying down");
        assert_eq!(paper_for((2970, 4200), &list), None);
        assert_eq!(paper_for((2100, 2970), &[]).as_deref(), Some("iso_a4_210x297mm"), "a printer that does not say");
    }
    #[test]
    fn names_and_the_default_are_read() {
        assert_eq!(name_lines("-dash\nOffice\nOffice/draft\nOffice\n\n"), ["-dash", "Office"]);
        assert_eq!(default_line("system default destination: Office/draft\n"), "Office");
        assert_eq!(default_line("no system default destination"), "");
        assert_eq!(address("a/b c#é"), "ipp://localhost/printers/a%2Fb%20c%23%C3%A9");
    }
    #[test]
    fn what_a_printer_does_not_say_it_is_taken_to_do() {
        let p = printer_from("X", "x", None);
        assert!(p.is_default && p.duplex && p.colour && p.collate && p.max_copies == 1 && p.papers.is_empty());
        let p = printer_from("X", "", Some(&group(&[(0x44, "sides-supported", &[b"one-sided"]), (0x22, "color-supported", &[&[0]]), (0x33, "copies-supported", &[&[0, 0, 0, 1, 0, 0, 0, 99]])])));
        assert!(!p.is_default && !p.duplex && !p.colour && p.max_copies == 99);
    }
    #[test]
    fn a_job_says_what_holds_it_up() {
        let r = |s: &str| vec![s.to_string()];
        assert_eq!(trouble(false, &r("media-empty-error")), Some("Out of paper"));
        assert_eq!(trouble(false, &r("media-empty-warning")), None);
        assert_eq!(trouble(false, &r("offline-report")), Some("Printer offline"));
        assert_eq!(trouble(true, &r("paused")), Some("Blocked: the printer is stopped"));
        assert_eq!(trouble(false, &r("none")), None);
        assert_eq!((status_words(5, None), status_words(3, Some("Paper jam")), status_words(8, None)), ("Printing".into(), "Paper jam".into(), "Error".into()));
        let j = group(&[(0x21, "job-id", &[&[0, 0, 0, 7]]), (0x42, "job-name", &["চালান".as_bytes()]), (0x42, "job-originating-user-name", &[b"ann"]), (0x23, "job-state", &[&[0, 0, 0, 5]])]);
        let mine = job_from(&j, "ann", None).unwrap();
        assert!(mine.mine && mine.id == 7 && mine.document == "চালান" && !job_from(&j, "bob", None).unwrap().mine && !job_from(&j, "", None).unwrap().mine);
        let gone = group(&[(0x23, "job-state", &[&[0, 0, 0, 8]]), (0x21, "time-at-completed", &[&1000i32.to_be_bytes()])]);
        assert!(lately_given_up(&gone, 1100) && !lately_given_up(&gone, 5000));
    }
    #[test]
    fn no_name_becomes_an_option() {
        let a = lp_args(&settings("-o media=x\n\"it's\" বাংলা"), &Group::default(), "/tmp/job-1.pdf");
        let after = |k: &str| a[a.iter().position(|x| x == k).unwrap() + 1].clone();
        assert_eq!((after("-d").as_str(), after("-n").as_str(), after("-t").as_str()), ("-dash", "2", "-o media=x \"it's\" বাংলা"));
        assert_eq!(a[a.len() - 2..], ["--", "/tmp/job-1.pdf"]);
        for want in ["sides=two-sided-long-edge", "media=iso_a4_210x297mm", "print-scaling=none", "print-color-mode=monochrome", "page-ranges=1-99999"] { assert!(a.iter().any(|x| x == want), "{want}"); }
        let one = group(&[(0x44, "sides-supported", &[b"one-sided"])]);
        assert!(lp_args(&settings(""), &one, "f").iter().any(|x| x == "sides=one-sided"));
        assert_eq!(title("\n\t"), "PDFBrick");
        let long = title(&"চ".repeat(200));
        assert!(long.len() <= 255 && long.chars().all(|c| c == 'চ'));
    }

    /// Against the CUPS of this computer: PDFBRICK_PRINT="file.pdf|printer|copies|sides|collate|gray|w|h|name" prints
    /// it; then the printers and the queue are shown, and PDFBRICK_CANCEL=id cancels a job.
    #[test]
    #[ignore = "needs CUPS and a printer"]
    fn prints_for_real() {
        for p in printers().unwrap() { println!("{}", serde_json::to_string(&p).unwrap().chars().take(330).collect::<String>()); }
        let Ok(line) = std::env::var("PDFBRICK_PRINT") else { return };
        let v: Vec<&str> = line.splitn(9, '|').collect();
        if !v[0].is_empty() {
            let s = Settings { printer: v[1].into(), copies: v[2].parse().unwrap(), duplex: v[3].into(), collate: v[4] == "1", gray: v[5] == "1", sheet: Some([v[6].parse().unwrap(), v[7].parse().unwrap()]), mixed: v[8].starts_with("mixed"), name: v[8].into() };
            println!("print: {:?}", hand_over(&std::fs::read(v[0]).unwrap(), &s));
        }
        if let Some(id) = std::env::var("PDFBRICK_CANCEL").ok().and_then(|i| i.parse().ok()) { println!("cancel: {:?}", cancel(v[1], id)); }
        println!("jobs: {}", jobs(v[1]).map(|j| serde_json::to_string(&j).unwrap()).unwrap_or_else(|e| e));
    }
}
