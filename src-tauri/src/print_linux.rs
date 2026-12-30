//! Printing on Linux, through CUPS.
//!
//! The PDF is handed over with `lp` and jobs are cancelled with `cancel`, CUPS' own programs, run by argument list and
//! for a limited time. What a printer can do and what waits in its queue is read from CUPS itself with a small IPP
//! request, sent by CUPS' own library as its programs send theirs (the server, the encryption and the user this computer is
//! set up with): `lpstat` and `lpoptions` give neither a job's name nor a paper's size. A network printer CUPS found but
//! has no queue for yet is only in `lpstat -e`; it is listed as not known, and asked once it is chosen.

use super::{Job, Paper, Printer, Settings};
use std::io::Write;
use std::process::Output;

/// How long CUPS may take to answer one question (seconds), and to take a whole job.
const ANSWER: u64 = 10;
const HAND_OVER: u64 = 600;
/// The page (src/print/native.ts) says these two in the person's language.
const MISSING: &str = "CUPS is not installed.";
const SILENT: &str = "CUPS is not answering.";

fn run(program: &str, args: &[&str], secs: u64) -> Result<Output, String> {
    let mut c = crate::linux::tool(program);
    c.args(args);
    crate::limits::output_within(c, secs)
}
/// What `lpstat` says, in English, as it is read here.
fn said(args: &[&str]) -> Result<String, String> {
    let mut c = crate::linux::tool("lpstat");
    c.args(args).env("LC_ALL", "C");
    crate::limits::output_within(c, ANSWER).ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).ok_or_else(|| SILENT.to_string())
}
fn installed() -> bool { ["lpstat", "lp"].iter().all(|p| crate::linux::find(p).is_some()) }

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

/// CUPS' own library, which `lp` brings: the server, the encryption, the user and the way in are those its programs use.
mod cups {
    use std::ffi::{c_char, c_int, c_void, CStr};
    type Ipp = *mut c_void;
    type Moved = unsafe extern "C" fn(*mut c_void, *mut u8, usize) -> isize;
    type Word = Option<unsafe extern "C" fn(*const c_char, *mut c_void, *const c_char, *const c_char, *mut c_void) -> *const c_char>;
    struct Lib {
        new: unsafe extern "C" fn() -> Ipp,
        read: unsafe extern "C" fn(*mut c_void, Moved, c_int, Ipp, Ipp) -> c_int,
        write: unsafe extern "C" fn(*mut c_void, Moved, c_int, Ipp, Ipp) -> c_int,
        state: unsafe extern "C" fn(Ipp, c_int) -> c_int,
        delete: unsafe extern "C" fn(Ipp),
        ask: unsafe extern "C" fn(*mut c_void, Ipp, *const c_char) -> Ipp,
        user: unsafe extern "C" fn() -> *const c_char,
        password: unsafe extern "C" fn(Word, *mut c_void),
    }
    fn lib() -> Option<&'static Lib> {
        static LIB: std::sync::OnceLock<Option<Lib>> = std::sync::OnceLock::new();
        LIB.get_or_init(|| unsafe {
            let at = libc::dlopen(c"libcups.so.2".as_ptr(), libc::RTLD_LAZY);
            if at.is_null() { return None; }
            let f = |n: &CStr| Some(libc::dlsym(at, n.as_ptr())).filter(|p| !p.is_null());
            /* (each is what cups/ipp.h and cups/cups.h say it is) */
            Some(Lib {
                new: std::mem::transmute::<*mut c_void, unsafe extern "C" fn() -> Ipp>(f(c"ippNew")?),
                read: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(*mut c_void, Moved, c_int, Ipp, Ipp) -> c_int>(f(c"ippReadIO")?),
                write: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(*mut c_void, Moved, c_int, Ipp, Ipp) -> c_int>(f(c"ippWriteIO")?),
                state: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(Ipp, c_int) -> c_int>(f(c"ippSetState")?),
                delete: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(Ipp)>(f(c"ippDelete")?),
                ask: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(*mut c_void, Ipp, *const c_char) -> Ipp>(f(c"cupsDoRequest")?),
                user: std::mem::transmute::<*mut c_void, unsafe extern "C" fn() -> *const c_char>(f(c"cupsUser")?),
                password: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(Word, *mut c_void)>(f(c"cupsSetPasswordCB2")?),
            })
        }).as_ref()
    }
    /* (3: read or written to its end) */
    const WHOLE: c_int = 3;
    unsafe extern "C" fn give(from: *mut c_void, to: *mut u8, n: usize) -> isize {
        let from = unsafe { &mut *from.cast::<&[u8]>() };
        let n = n.min(from.len());
        unsafe { std::ptr::copy_nonoverlapping(from.as_ptr(), to, n); }
        *from = &from[n..];
        n as isize
    }
    unsafe extern "C" fn take(to: *mut c_void, from: *mut u8, n: usize) -> isize {
        unsafe { (*to.cast::<Vec<u8>>()).extend_from_slice(std::slice::from_raw_parts(from, n)); }
        n as isize
    }
    /* (left to itself it asks for a password in the terminal PDFBrick was started from) */
    unsafe extern "C" fn no_password(_: *const c_char, _: *mut c_void, _: *const c_char, _: *const c_char, _: *mut c_void) -> *const c_char { std::ptr::null() }

    /// The answer's bytes; None when there is none.
    pub fn ask(question: Vec<u8>) -> Option<Vec<u8>> {
        crate::limits::wait_within(super::ANSWER, move || {
            let l = lib()?;
            let (mut rest, mut out) = (&question[..], Vec::new());
            unsafe {
                (l.password)(Some(no_password), std::ptr::null_mut());
                let q = (l.new)();
                if (l.read)((&mut rest as *mut &[u8]).cast(), give, 1, std::ptr::null_mut(), q) != WHOLE { (l.delete)(q); return None; }
                /* (the question goes with it, answered or not) */
                let a = (l.ask)(std::ptr::null_mut(), q, c"/".as_ptr());
                if a.is_null() { return None; }
                (l.state)(a, 0);
                let whole = (l.write)((&mut out as *mut Vec<u8>).cast(), take, 1, std::ptr::null_mut(), a) == WHOLE;
                (l.delete)(a);
                whole.then_some(out)
            }
        }).flatten()
    }
    /// The name CUPS' programs send for this person.
    pub fn user() -> String {
        let Some(l) = lib() else { return String::new() };
        let u = unsafe { (l.user)() };
        if u.is_null() { String::new() } else { unsafe { CStr::from_ptr(u) }.to_string_lossy().into_owned() }
    }
}

/// CUPS-Get-Printers
const GET_PRINTERS: u16 = 0x4002;
/// Asks CUPS one question.
fn ask(operation: u16, attrs: &[(u8, &str, &[&str])]) -> Result<Vec<Group>, String> {
    let (status, groups) = cups::ask(ask_bytes(operation, attrs)).and_then(|b| answer(&b)).ok_or(SILENT)?;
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
/// The printer's paper that is the size of the sheet (tenths of a millimetre, either way up): up to 2 mm larger, and no more
/// than half a millimetre smaller, or the sheet's edges were cut; the closest.
fn paper_for(sheet: (i32, i32), keywords: &[String]) -> Option<String> {
    let up = |(a, b): (i32, i32)| (a.min(b), a.max(b));
    let (w, h) = up(sheet);
    let usual: Vec<String> = if keywords.is_empty() { USUAL.iter().map(|s| s.to_string()).collect() } else { vec![] };
    keywords.iter().chain(&usual).filter_map(|k| {
        let (pw, ph) = up(paper_size(k)?);
        let off = (pw - w).abs().max((ph - h).abs());
        (off <= 20 && w - pw <= 5 && h - ph <= 5).then_some((off, k))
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
    let names = name_lines(&said(&["-e"])?);
    /* (it says nothing, and that all went well, also when CUPS does not answer) */
    if names.is_empty() { ask(GET_PRINTERS, &[(KEYWORD, "requested-attributes", &["printer-name"])])?; }
    Ok(names)
}
/// A printer the page names, only when it is one of this computer's.
fn check(name: &str) -> Result<(), String> { if super::listed(name, &names()?) { Ok(()) } else { Err("That is not a printer on this computer.".into()) } }

fn printer_from(name: &str, default: &str, g: Option<&Group>) -> Printer {
    let none = Group::default();
    let unknown = g.is_none_or(|g| g.attrs.is_empty());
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
        papers: { let said = papers(&g.texts("media-supported")); if said.is_empty() && !unknown { papers(&USUAL.map(String::from)) } else { said } },
        jobs: g.int("queued-job-count").unwrap_or(0).max(0) as u32,
        unknown,
        usual: papers(&g.texts("media-default")).pop(),
        /* (hundredths of a millimetre; one that prints to the edge has 0 among them, and a wider one it uses mostly. A
           printer that does not say: a quarter of an inch) */
        margin: MARGINS.iter().flat_map(|m| g.all(m)).filter_map(Value::int).max().map_or(64, |m| (m + 9) / 10).clamp(0, 500),
    }
}

const MARGINS: [&str; 4] = ["media-left-margin-supported", "media-right-margin-supported", "media-top-margin-supported", "media-bottom-margin-supported"];
const ABOUT_PRINTER: [&str; 16] = ["printer-name", "printer-state", "printer-state-reasons", "sides-supported", "color-supported", "copies-supported", "multiple-document-handling-supported", "media-supported", "queued-job-count", "print-quality-supported", "media-default", "printer-up-time", MARGINS[0], MARGINS[1], MARGINS[2], MARGINS[3]];

pub fn printers() -> Result<Vec<Printer>, String> {
    let names = names()?;
    if names.is_empty() { return Ok(vec![]); }
    let default = default_line(&said(&["-d"])?);
    let told = ask(GET_PRINTERS, &[(KEYWORD, "requested-attributes", &ABOUT_PRINTER)])?;
    let mut out: Vec<Printer> = names.iter().map(|n| printer_from(n, &default, told.iter().find(|g| g.text("printer-name").eq_ignore_ascii_case(n)))).collect();
    out.sort_by(|a, b| b.is_default.cmp(&a.is_default).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

/// One printer, asked what it can do.
pub fn printer(name: &str) -> Result<Vec<Printer>, String> {
    check(name)?;
    Ok(vec![printer_from(name, &default_line(&said(&["-d"])?), Some(&about(name)?))])
}

/// A printer's address in CUPS: any letter of its name that means something in an address is written as %XX.
fn address(printer: &str) -> String {
    let name: String = printer.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect();
    format!("ipp://localhost/printers/{name}")
}
fn about(printer: &str) -> Result<Group, String> {
    /* Get-Printer-Attributes */
    let look = || Ok::<_, String>(ask(0x000b, &[(URI, "printer-uri", &[&address(printer)]), (KEYWORD, "requested-attributes", &ABOUT_PRINTER)])?.into_iter().find(|g| g.tag == 4));
    if let Some(g) = look()? { return Ok(g); }
    /* (one with no queue yet: asked for its options, CUPS makes the queue it prints by, and then it tells) */
    let _ = run("lpoptions", &["-p", printer, "-l"], 30);
    Ok(look()?.unwrap_or_default())
}

// ------------------------------------------------------------------------------------------------------- the queue

/// What holds a printer up, in the words the Windows side uses (the print counter reads them too). CUPS adds how bad
/// it is to each: "-report" and "-warning" do not stop the printing.
fn trouble(stopped: bool, reasons: &[String]) -> Option<&'static str> {
    const WORDS: [(&str, &str); 15] = [("media-jam", "Paper jam"), ("media-empty", "Out of paper"), ("media-needed", "Out of paper"), ("cover-open", "Door open"), ("door-open", "Door open"), ("toner-empty", "Out of toner"), ("marker-supply-empty", "Out of toner"), ("offline", "Printer offline"), ("shutdown", "Printer offline"), ("timed-out", "Printer offline"), ("input-tray-missing", "Paper tray missing"), ("output-tray-missing", "Paper tray missing"), ("output-area-full", "Remove the printed paper"), ("marker-waste-full", "Waste toner full"),
        /* (last: so it is for a moment with every job) */
        ("connecting-to-device", "Connecting to the printer")];
    WORDS.iter().find(|(r, _)| reasons.iter().any(|x| x.strip_suffix("-error").unwrap_or(x) == *r || (*r == "offline" && x.starts_with(r)))).map(|(_, w)| *w)
        .or(stopped.then_some("Blocked: the printer is stopped"))
}
/// A job's state in words: 3 waiting, 4 held, 5 printing, 6 stopped, 7 cancelled, 8 given up, 9 printed.
fn status_words(state: i32, trouble: Option<&str>) -> String {
    match (state, trouble) { (9, _) => "Printed", (8, _) => "Error", (4, _) => "Paused", (7, _) => "Cancelled", (_, Some(t)) => t, (6, _) => "Error", (5, _) => "Printing", _ => "Waiting" }.into()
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
        over: matches!(g.int("job-state"), Some(7..=9)),
        mine: !me.is_empty() && g.text("job-originating-user-name").eq_ignore_ascii_case(me),
    })
}

/// How long a job of this person's that is over stays in the list (seconds): printed, cancelled or given up. It leaves CUPS'
/// own queue at once, and the print counter took that for printed.
const OVER: i64 = 600;
/// The time by the clock a printer's jobs are marked with (printer-up-time: CUPS on another computer has its own), or this
/// computer's when it does not say.
fn its_time(printer: &Group) -> i64 { printer.int("printer-up-time").map(i64::from).unwrap_or_else(|| std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)) }
/// The two lists as one. A job that ended between the two questions is in both: it is over.
fn joined(mut going: Vec<Job>, over: Vec<Job>) -> Vec<Job> { going.retain(|j| !over.iter().any(|o| o.id == j.id)); going.extend(over); going }
fn lately_over(g: &Group, now: i64) -> bool { matches!(g.int("job-state"), Some(7..=9)) && g.int("time-at-completed").is_some_and(|t| now - (t as i64) < OVER) }

pub fn jobs(printer: &str) -> Result<Vec<Job>, String> {
    check(printer)?;
    /* the name CUPS' programs send for this person */
    let me = cups::user();
    let p = about(printer)?;
    let trouble = trouble(p.int("printer-state") == Some(5), &p.texts("printer-state-reasons"));
    let address = address(printer);
    /* Get-Jobs. (CUPS hides the names of other people's jobs, and tells this person's own by the name asked with) */
    let list = |which: &str, mine: u8| {
        let about = ["job-id", "job-name", "job-state", "job-originating-user-name", "job-impressions", "job-impressions-completed", "time-at-completed"];
        ask(0x000a, &[(URI, "printer-uri", &[&address]), (NAME, "requesting-user-name", &[&me]), (KEYWORD, "which-jobs", &[which]), (BOOLEAN, "my-jobs", &[if mine == 1 { "\u{1}" } else { "\0" }]), (KEYWORD, "requested-attributes", &about)])
    };
    let going: Vec<Job> = list("not-completed", 0)?.iter().filter_map(|g| job_from(g, &me, trouble)).collect();
    let now = its_time(&p);
    let over = list("completed", 1)?.iter().filter(|g| lately_over(g, now)).filter_map(|g| job_from(g, &me, None)).collect();
    Ok(joined(going, over))
}

/// Cancels a job of the person's own; anyone else's is never asked for, even by someone who manages the printers.
pub fn cancel(printer: &str, id: u32) -> Result<(), String> {
    const NOT_YOURS: &str = "This job is someone else's. The person who manages the printer can cancel it.";
    /* a job that finished (or was cancelled elsewhere) while the list was open is not an error */
    let Some(job) = jobs(printer)?.into_iter().find(|j| j.id == id && (!j.over || j.status == "Error")) else { return Ok(()) };
    if !job.mine { return Err(NOT_YOURS.into()); }
    /* (one CUPS gave up on is only taken off its list: -x) */
    let number = id.to_string();
    let args: &[&str] = &["-x", &number];
    let done = run("cancel", if job.status == "Error" { args } else { &args[1..] }, ANSWER)?;
    if done.status.success() || !jobs(printer)?.iter().any(|j| j.id == id && !j.over) { return Ok(()); }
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
/// ever read as an option. What the printer's queue is set to does not change what the preview showed: sides, pages a
/// sheet, stapling and size are always said (and hand_over leaves out what the person saved for `lp`).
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
    /* (3: none: not stapled, folded or punched) */
    add("-o", "finishings=3".into());
    if let Some(q) = match s.quality.as_str() { "draft" => Some(3), "normal" => Some(4), "high" => Some(5), _ => None }.filter(|q| printer.all("print-quality-supported").iter().any(|v| v.int() == Some(*q))) { add("-o", format!("print-quality={q}")); }
    /* never made larger or smaller here. The page chose a paper all its sheets fit on, and made smaller, and said so, what
       is larger than any the printer has: CUPS' own fitting takes the whole job, also the sheets that fit */
    add("-o", "print-scaling=none".into());
    if let Some(m) = s.sheet.and_then(|[w, h]| paper_for((w, h), &printer.texts("media-supported"))) { add("-o", format!("media={m}")); }
    a.push("--".into());
    a.push(file.into());
    a
}

pub async fn print(bytes: Vec<u8>, s: Settings) -> Result<String, String> { crate::files::off_thread(move || hand_over(&bytes, &s)).await }

/// Writes the PDF where only this person can read it and gives it to `lp`, which has sent it to CUPS when it ends.
fn hand_over(bytes: &[u8], s: &Settings) -> Result<String, String> {
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
    let printer = if s.printer.is_empty() { default_line(&said(&["-d"])?) } else { check(&s.printer)?; s.printer.clone() };
    let about = if printer.is_empty() { Group::default() } else { about(&printer)? };
    /* (nothing is guessed: what comes out would not be what the preview showed) */
    if !printer.is_empty() && about.attrs.is_empty() { return Err("The printer does not answer, so nothing was sent. Check that it is switched on.".into()); }
    if s.duplex != "off" && !printer_from("", "", Some(&about)).duplex { return Err("This printer prints on one side only, so nothing was sent. Turn two-sided off, or choose another printer.".into()); }
    let dir = dirs::cache_dir().ok_or("There is no folder for the print file.")?.join("PDFBrick-print");
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(&dir).map_err(|e| e.to_string())?;
    only_mine(&dir)?;
    super::sweep(&dir);
    let id = super::job_id(std::process::id());
    let file = dir.join(format!("{id}.pdf"));
    let home = dir.join(format!("{id}.home"));
    let sent = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&file).and_then(|mut f| f.write_all(bytes)).map_err(|e| e.to_string())
        .and_then(|_| {
            let args = lp_args(s, &about, &file.to_string_lossy());
            let mut c = crate::linux::tool("lp");
            c.args(args);
            /* what the person saved for `lp` (~/.cups/lpoptions: stapled, turned, in colour, by hand) is no part of the
               preview: `lp` gets a home with only their print server's settings in it */
            if let Some(real) = dirs::home_dir().map(|h| h.join(".cups")).filter(|d| d.join("lpoptions").exists()) {
                std::fs::create_dir_all(home.join(".cups")).map_err(|e| e.to_string())?;
                for n in ["client.conf", "ssl"] { if real.join(n).exists() { std::os::unix::fs::symlink(real.join(n), home.join(".cups").join(n)).map_err(|e| e.to_string())?; } }
                c.env("HOME", &home);
            }
            crate::limits::output_within(c, HAND_OVER)
        });
    let _ = std::fs::remove_file(&file);
    let _ = std::fs::remove_dir_all(&home);
    let sent = sent?;
    if !sent.status.success() { return Err(reason(&sent, "lp")); }
    Ok(if about.int("printer-state") == Some(5) { "The printer is stopped: the job waits in its queue." } else { "Sent to the printer." }.into())
}

/// The folder is a folder, this person's, and nobody else opens it: one that was open to others is closed.
fn only_mine(dir: &std::path::Path) -> Result<(), String> {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    let m = std::fs::symlink_metadata(dir).map_err(|e| e.to_string())?;
    if !m.is_dir() || m.uid() != unsafe { libc::getuid() } { return Err(format!("The folder for print files is not yours alone, so nothing was sent: {}", dir.display())); }
    if m.mode() & 0o077 != 0 { std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?; }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn group(attrs: &[(u8, &str, &[&[u8]])]) -> Group {
        Group { tag: 4, attrs: attrs.iter().map(|(t, n, v)| (n.to_string(), v.iter().map(|d| Value { tag: *t, data: d.to_vec() }).collect())).collect() }
    }
    fn settings(name: &str) -> Settings { Settings { printer: "-dash".into(), copies: 2, duplex: "long".into(), collate: true, gray: true, name: name.into(), sheet: Some([2100, 2970]), quality: "high".into() } }

    #[test]
    fn a_question_is_read_back_and_a_broken_answer_is_refused() {
        let b = ask_bytes(0x4002, &[(KEYWORD, "requested-attributes", &["printer-name", "media-supported"])]);
        let (op, g) = answer(&b).unwrap();
        assert_eq!((op, g.len()), (0x4002, 1));
        assert_eq!(g[0].texts("requested-attributes"), ["printer-name", "media-supported"]);
        assert_eq!(g[0].text("attributes-charset"), "utf-8");
        for n in 0..b.len() { assert!(answer(&b[..n]).is_none(), "cut at {n}"); }
        assert!(answer(&[2, 0, 0, 0, 0, 0, 0, 1, 0x44, 0, 0, 0, 0]).is_none(), "a value outside a group");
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
        assert_eq!(paper_for((2120, 2970), &list), None, "2 mm too wide for A4: its edges would be cut");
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
        assert!(p.is_default && p.duplex && p.colour && p.collate && p.max_copies == 1 && p.papers.is_empty() && p.unknown);
        let p = printer_from("X", "", Some(&group(&[(0x44, "sides-supported", &[b"one-sided"]), (0x22, "color-supported", &[&[0]]), (0x33, "copies-supported", &[&[0, 0, 0, 1, 0, 0, 0, 99]])])));
        assert!(!p.is_default && !p.duplex && !p.colour && p.max_copies == 99 && !p.unknown && p.margin == 64 && p.papers.len() == USUAL.len() && p.usual.is_none());
        let p = printer_from("X", "", Some(&group(&[(0x44, "media-default", &[b"iso_a4_210x297mm"]), (0x21, MARGINS[0], &[&0i32.to_be_bytes(), &423i32.to_be_bytes()])])));
        assert_eq!((p.margin, p.usual.map(|u| u.w)), (43, Some(2100)));
    }
    #[test]
    fn a_job_says_what_holds_it_up() {
        let r = |s: &str| vec![s.to_string()];
        assert_eq!(trouble(false, &r("media-empty-error")), Some("Out of paper"));
        assert_eq!(trouble(false, &r("media-empty-warning")), None);
        assert_eq!(trouble(false, &r("offline-report")), Some("Printer offline"));
        assert_eq!(trouble(true, &r("paused")), Some("Blocked: the printer is stopped"));
        assert_eq!(trouble(false, &r("none")), None);
        assert_eq!(trouble(false, &r("connecting-to-device")), Some("Connecting to the printer"));
        assert_eq!(trouble(false, &["connecting-to-device".into(), "media-jam-error".into()]), Some("Paper jam"));
        assert_eq!((status_words(5, None), status_words(3, Some("Paper jam")), status_words(8, None)), ("Printing".into(), "Paper jam".into(), "Error".into()));
        let j = group(&[(0x21, "job-id", &[&[0, 0, 0, 7]]), (0x42, "job-name", &["চালান".as_bytes()]), (0x42, "job-originating-user-name", &[b"ann"]), (0x23, "job-state", &[&[0, 0, 0, 5]])]);
        let mine = job_from(&j, "ann", None).unwrap();
        assert!(mine.mine && mine.id == 7 && mine.document == "চালান" && !job_from(&j, "bob", None).unwrap().mine && !job_from(&j, "", None).unwrap().mine);
        let gone = group(&[(0x23, "job-state", &[&[0, 0, 0, 8]]), (0x21, "time-at-completed", &[&1000i32.to_be_bytes()])]);
        assert!(lately_over(&gone, 1100) && !lately_over(&gone, 5000) && job_from(&j, "ann", None).is_some_and(|j| !j.over));
        /* its own clock says how long ago, and a job in both lists is over, once */
        assert_eq!(its_time(&group(&[(0x21, "printer-up-time", &[&5000i32.to_be_bytes()])])), 5000);
        assert!(its_time(&Group::default()) > 1_700_000_000);
        let done = group(&[(0x21, "job-id", &[&7i32.to_be_bytes()]), (0x23, "job-state", &[&9i32.to_be_bytes()])]);
        let both = joined(vec![job_from(&j, "ann", None).unwrap()], vec![job_from(&done, "ann", None).unwrap()]);
        assert!(both.len() == 1 && both[0].over);
        assert_eq!((status_words(9, None), status_words(7, None)), ("Printed".into(), "Cancelled".into()));
    }
    #[test]
    fn no_name_becomes_an_option() {
        let a = lp_args(&settings("-o media=x\n\"it's\" বাংলা"), &Group::default(), "/tmp/job-1.pdf");
        let after = |k: &str| a[a.iter().position(|x| x == k).unwrap() + 1].clone();
        assert_eq!((after("-d").as_str(), after("-n").as_str(), after("-t").as_str()), ("-dash", "2", "-o media=x \"it's\" বাংলা"));
        assert_eq!(a[a.len() - 2..], ["--", "/tmp/job-1.pdf"]);
        for want in ["sides=two-sided-long-edge", "media=iso_a4_210x297mm", "print-scaling=none", "print-color-mode=monochrome", "page-ranges=1-99999", "finishings=3"] { assert!(a.iter().any(|x| x == want), "{want}"); }
        let one = group(&[(0x44, "sides-supported", &[b"one-sided"])]);
        assert!(lp_args(&settings(""), &one, "f").iter().any(|x| x == "sides=one-sided"));
        /* never CUPS' own fitting, whatever paper there is; the quality only to a printer that has it */
        let a6 = group(&[(0x44, "media-supported", &[b"iso_a6_105x148mm"]), (0x23, "print-quality-supported", &[&4i32.to_be_bytes(), &5i32.to_be_bytes()])]);
        let a = lp_args(&settings(""), &a6, "f");
        assert!(a.iter().any(|x| x == "print-scaling=none") && !a.iter().any(|x| x.starts_with("media=")) && a.iter().any(|x| x == "print-quality=5"));
        assert!(!lp_args(&settings(""), &one, "f").iter().any(|x| x.starts_with("print-quality")));
        assert_eq!(title("\n\t"), "PDFBrick");
        let long = title(&"চ".repeat(200));
        assert!(long.len() <= 255 && long.chars().all(|c| c == 'চ'));
    }

    #[test]
    fn the_print_folder_is_this_persons_alone() {
        use std::os::unix::fs::PermissionsExt;
        let base = std::env::temp_dir().join(format!("pdfbrick-print-{}", crate::runs::new_name()));
        crate::runs::make_private(&base).unwrap();
        let (open, link) = (base.join("open"), base.join("link"));
        std::fs::create_dir(&open).unwrap();
        std::fs::set_permissions(&open, std::fs::Permissions::from_mode(0o777)).unwrap();
        std::os::unix::fs::symlink(&open, &link).unwrap();
        assert!(only_mine(&link).is_err() && only_mine(&open).is_ok());
        assert_eq!(std::fs::metadata(&open).unwrap().permissions().mode() & 0o777, 0o700);
        std::fs::remove_dir_all(&base).unwrap();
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
            let s = Settings { printer: v[1].into(), copies: v[2].parse().unwrap(), duplex: v[3].into(), collate: v[4] == "1", gray: v[5] == "1", sheet: Some([v[6].parse().unwrap(), v[7].parse().unwrap()]), quality: "normal".into(), name: v[8].into() };
            println!("print: {:?}", hand_over(&std::fs::read(v[0]).unwrap(), &s));
        }
        if let Some(id) = std::env::var("PDFBRICK_CANCEL").ok().and_then(|i| i.parse().ok()) { println!("cancel: {:?}", cancel(v[1], id)); }
        println!("jobs: {}", jobs(v[1]).map(|j| serde_json::to_string(&j).unwrap()).unwrap_or_else(|e| e));
    }
}
