// pdfbrick.exe run TOOL in.pdf [more.pdf …] [--setting value …] [--with FILE] [-o OUT] (Adeeb 2026-11-30).
// Runs one tool with no window and prints what it says; the exit code is 0 (done), 1 (the tool could not, or a
// question was answered no), 2 (the command line was wrong) or 3 (stopped at the time limit, --timeout). The paths
// stay here: the page gets only the files'
// bytes (cli_input) and hands results back (cli_output), which are written only where -o says, or beside the first
// input, and never over a file that is there (unless -o names that one file). The only programs it starts are Office or
// LibreOffice (Word, PowerPoint and web page to PDF), and
// it keeps its own browser data, so an open PDFBrick and its settings are not touched.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::{Request, Response};
use tauri::{AppHandle, Manager};

const MAX_BYTES: u64 = 512 * 1024 * 1024;
/// A run that never ends (a tool waiting on something) is stopped, so a script is never stuck; --timeout changes it.
const LIMIT_SECONDS: u64 = 30 * 60;

pub const USAGE: &str = "PDFBrick on the command line

  pdfbrick tools                          lists the tools
  pdfbrick run TOOL --help                lists a tool's settings
  pdfbrick check FILE.pdf [conditions]    checks a document (pdfbrick check --help)
  pdfbrick read FILE.pdf [--pages 3-9]    prints its text; --find TEXT says where it is (pdfbrick read --help)
  pdfbrick office read|change|check FILE  a Word, Excel or PowerPoint file (pdfbrick office --help)
  pdfbrick flow FILE.flow.json FILE.pdf   runs a workflow exported from Workflow Studio
  pdfbrick run FLOW.brickflow FOLDER      runs a flow on every file in a folder (results in FOLDER\\Results,
                                          originals into Done or Review); --dry-run says what it would do,
                                          --retry runs what is in Review again
  pdfbrick run TOOL FILE.pdf [FILE.pdf …] [--setting value …] [-o OUT]
  pdfbrick skill                          prints the skill file that teaches AI apps these commands
  pdfbrick mcp [--folder DIR …]           serves PDFBrick's tools to AI apps (MCP, over stdin/stdout);
                                          with --folder, only files inside those folders

  -o OUT        a file (one input, one result) or a folder (ends with \\, or already there)
                without -o, results go beside the first file, as new files
  --new-only    with -o FILE: writes nothing if that file is there, instead of replacing it
  --with FILE   another file the tool needs (merge, overlay, images to PDF)
  --yes         answers yes when the tool asks (removing pages, for example)
  --json        one line of JSON a file: what was written, whether it changed, the messages
  --timeout T   stops a run after T (90s, 10m, up to 24h; 30m without it)
  --name=value  a setting written this way is never mistaken for a file
  FILE          *.pdf and scan?.pdf name the files that match, in any console

Exit codes: 0 done, 1 a file could not be done, 2 the command line was wrong, 3 stopped by --timeout.

Examples
  pdfbrick run compress bill.pdf --level high -o bill-small.pdf
  pdfbrick run grayscale *.pdf -o C:\\Printouts\\
  pdfbrick run ocr scan.pdf --lang fra -o scan-searchable.pdf

PDFBrick never overwrites a file it was not told to. The only other program it starts is Microsoft Office or
LibreOffice, for Word, PowerPoint and web page to PDF.
In a PowerShell script, wait for it like this:
  Start-Process pdfbrick -ArgumentList 'run compress in.pdf -o out.pdf' -Wait -PassThru
";

/// USAGE for this system: outside Windows a folder ends with /, and LibreOffice is the only office program.
pub fn usage() -> String {
    if cfg!(windows) { return USAGE.into(); }
    let text = USAGE.replace("FOLDER\\Results", "FOLDER/Results").replace("(ends with \\,", "(ends with /,").replace("C:\\Printouts\\", "~/Printouts/").replace("Microsoft Office or\nLibreOffice, for", "LibreOffice,\nfor");
    /* (Windows has it in the right-click menu; the file managers of Linux have no menu a program can add to simply) */
    let text = text.replace("  pdfbrick skill  ", "  pdfbrick --markdown FILE …              opens the files as Markdown, to copy or save\n  pdfbrick skill  ");
    text.split("In a PowerShell script").next().unwrap_or(&text).into()
}
/// What a folder is typed with at its end.
const FOLDER_END: char = if cfg!(windows) { '\\' } else { '/' };

pub const CHECK_USAGE: &str = "pdfbrick check FILE.pdf [FILE.pdf …] [conditions] [--json]

Checks what a document must be before it goes out. Each condition passes or fails; any failure ends with exit code 1.

  --pages N  --min-pages N  --max-pages N   page count
  --contains TEXT                           the text is on a page (repeat for more)
  --fonts-embedded                          every font that needs its file has it
  --no-metadata                             no title, author, keywords, programs or XMP, and no
                                            camera details or names in photos and comments
  --no-javascript                           no scripts in the file
  --signed                                  signed, every signature valid, nothing changed after
  --fields-filled                           no empty form field
  --max-size 5MB                            no larger than this

Example
  pdfbrick check invoice.pdf --pages 1 --contains \"Invoice\" --fonts-embedded --no-metadata
";

pub const OFFICE_USAGE: &str = "pdfbrick office read|change|compare|check|pictures FILE, or office new -o FILE

Reads, changes, checks and makes a .docx, .xlsx or .pptx file. No Office is needed. What was not changed stays as Office wrote it.

  office read FILE [--sheet NAME] [--range A1:D20] [--from N]   what it says, as JSON, with the numbers a change names
  office change FILE --changes JSON [-o OUT]                    makes a list of changes, all of them or none, in a new file
  office change FILE --with CHANGES.json [-o OUT]               the same, the list in a file
  office new -o OUT --with CONTENT.json                         a new .docx, .xlsx or .pptx from what goes in it (below)
  office compare OLD.docx --with NEW.docx [-o OUT]              the older Word file with every difference a tracked change
  office check FILE                                             what a reader would trip over
  office pictures FILE [--pages 1-3] [-o FOLDER]                its pages as JPEG pictures (a PDF's too)

  --track       Word: marks each change, to accept or reject one by one in Word or PDFBrick
  --dry-run     only says what would change

Changes (numbers are those office read gave; earlier changes in the list do not move them)
  Word        replace_text find with | set_text block [item | row column] text | delete block
              insert after kind [text | items | rows]   kind: paragraph, heading 1 to 3, bullets, numbers, table, quote
  Excel       set [sheet] cell value | set_range [sheet] cell rows | clear [sheet] range | add_sheet name
              format [sheet] range [bold italic color fill align number wrap]
  PowerPoint  replace_text find with | set_text slide item text | place slide item [x y w h] | delete_item slide item
              set_notes slide text | add_slide after title [lines notes] | delete_slide slide

What goes in a new file (or --content JSON). The layout is made to fit
  Word        {\"title\", \"blocks\": [{\"kind\", \"text\" | \"items\" | \"rows\"}]}   kinds as for insert
  Excel       {\"title\", \"sheets\": [{\"name\", \"rows\" (the first: headings), \"formats\" a column, \"total\": true (the last row is the total), \"chart\": {\"type\", \"range\", \"title\"}}]}
              formats: text, number, currency, percent, date. A text that starts with = is a formula
  PowerPoint  {\"title\", \"look\": Plain, Paper, Night, Forest or Harbour, \"slides\": [{\"layout\", \"title\", \"notes\", …}]}
              layout: cover, section, closing, points (text, lines), columns (columns: title, lines), numbers (numbers: value, label),
              table (rows), chart (chart: type, labels, series: name, values; lines), steps (lines), quote (text, lines)

Example
  pdfbrick office change offer.docx --track --changes [{\"do\":\"replace_text\",\"find\":\"2025\",\"with\":\"2026\"}]
";

/// `within`: the folders the input and --with files must be in when they are opened (resolved); none: anywhere.
pub struct Job { pub mode: &'static str, pub tool: String, pub flags: Vec<String>, pub inputs: Vec<PathBuf>, pub withs: Vec<PathBuf>, pub out: Option<PathBuf>, pub new_only: bool, pub timeout: u64, pub within: Vec<PathBuf>, /** started for an AI app (agents.rs): see for_ai_name */ pub for_ai: bool }

/// 90, 90s, 10m, 1h → seconds; None when it is not a length of time.
fn seconds(s: &str) -> Option<u64> {
    let (n, unit) = s.trim().split_at(s.trim().find(|c: char| !c.is_ascii_digit()).unwrap_or(s.trim().len()));
    let n: u64 = n.parse().ok()?;
    let k = match unit { "" | "s" => 1, "m" => 60, "h" => 3600, _ => return None };
    // checked: a huge number ("99999999999999999h") must be refused, not overflow
    n.checked_mul(k).filter(|&v| v > 0 && v <= MAX_TIMEOUT)
}
const TIMEOUT_HELP: &str = "--timeout takes a length of time up to 24h, like 90s or 10m";
/// The checks of pdfbrick check that take a value; the others never do.
const CHECK_VALUED: [&str; 5] = ["pages", "min-pages", "max-pages", "contains", "max-size"];
/// The settings of pdfbrick read, which all take one (but --json).
const READ_VALUED: [&str; 4] = ["pages", "find", "most", "seconds"];
pub const READ_USAGE: &str = "pdfbrick read FILE.pdf [--pages 3-9] [--json]
pdfbrick read FILE [FILE …] --find TEXT [--json]

Prints a PDF's text as Markdown, each page after a line with its number; a long file stops at a page and says where to
go on. With --find: the pages, sheets or slides that hold the text, in PDFs, Office files and text files.
Scanned pages have no text: pdfbrick run ocr makes it first.
";
/// The word after -o or --with, unless it is another flag (a name that starts with - is written .\-name).
fn value(next: Option<&String>) -> Option<&String> { next.filter(|n| !n.starts_with('-') && !n.trim().is_empty()) }
/// A typed path in full, with "." and ".." worked out.
fn full(p: &Path) -> PathBuf {
    let p = std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf());
    if p.components().any(|c| matches!(c, std::path::Component::ParentDir)) { p.canonicalize().unwrap_or(p) } else { p }
}
#[cfg(target_os = "linux")]
impl Job {
    /// The same job with every path in full, for a run that goes on in another folder (linux::where_started).
    pub fn in_full(mut self) -> Job {
        for p in self.inputs.iter_mut().chain(&mut self.withs).chain(&mut self.within).chain(&mut self.out) { *p = full(p); }
        self
    }
}
/// A negative number (--offset -5) is a value, not a flag.
fn negative(n: &str) -> bool { n.strip_prefix('-').is_some_and(|r| !r.is_empty() && r.parse::<f64>().is_ok()) }

/// * and ? in a name: case does not matter (as on Windows).
fn wild(p: &str, s: &str) -> bool {
    let (p, s): (Vec<char>, Vec<char>) = (p.to_lowercase().chars().collect(), s.to_lowercase().chars().collect());
    let (mut i, mut j, mut star, mut mark) = (0, 0, None, 0);
    while j < s.len() {
        if i < p.len() && (p[i] == '?' || p[i] == s[j]) { i += 1; j += 1; }
        else if i < p.len() && p[i] == '*' { star = Some(i); mark = j; i += 1; }
        else if let Some(st) = star { i = st + 1; mark += 1; j = mark; }
        else { return false; }
    }
    while i < p.len() && p[i] == '*' { i += 1; }
    i == p.len()
}

/// cmd.exe hands *.pdf over as it is (PowerShell expands it itself), so a * or ? in the name of an input names the
/// files there that match, in name order; hidden ones (starting with .) are left out unless the pattern starts with . too, as shells do.
fn expand(a: &str, links: bool) -> Result<Vec<PathBuf>, String> {
    let p = typed_path(a);
    let Some(pat) = p.file_name().map(|n| n.to_string_lossy().to_string()).filter(|n| n.contains(['*', '?'])) else { return Ok(vec![p]) };
    let parent = p.parent().filter(|d| !d.as_os_str().is_empty());
    let dir = parent.map(Path::to_path_buf).unwrap_or_else(|| PathBuf::from("."));
    let mut found: Vec<PathBuf> = std::fs::read_dir(&dir).map(|l| l.flatten()
        /* (for a tool a link to a file counts as the file; a flow never goes through a link) */
        .filter(|e| if links { std::fs::metadata(e.path()) } else { e.metadata() }
            .is_ok_and(|m| m.is_file() && (pat.starts_with('.') || !crate::index::hidden(&m))))
        .filter(|e| { let n = e.file_name().to_string_lossy().to_string(); (pat.starts_with('.') || !n.starts_with('.')) && wild(&pat, &n) })
        .map(|e| if parent.is_some() { e.path() } else { PathBuf::from(e.file_name()) })
        .collect()).unwrap_or_default();
    if found.is_empty() { return Err(if dir.to_string_lossy().contains(['*', '?']) { format!("{a}: * and ? work in a file's name, not in a folder's") } else { format!("no file matches {a}") }); }
    found.sort();
    Ok(found)
}
pub struct Cli { job: Job, written: Mutex<Vec<PathBuf>>, /** a workflow an AI app asked for: whether the person said yes (flow_ask) */ yes: std::sync::atomic::AtomicBool }
impl Cli {
    /// A workflow an AI app asked for touches no file until the person has said yes.
    fn may(&self) -> Result<(), String> {
        let ask = self.job.for_ai && matches!(self.job.mode, "flow" | "bricks");
        if ask && !self.yes.load(std::sync::atomic::Ordering::SeqCst) { return Err("The person has not said yes to this workflow.".into()); }
        Ok(())
    }
}

pub enum Parsed { App, Usage(String, i32), Run(Job) }

/// A path as typed. Windows reads "C:\Out\" (a folder, quoted) as C:\Out" with a stray quote, because \" escapes it; a
/// quote cannot be in a Windows path, so a trailing one is taken as the folder ending it was meant to be.
fn typed_path(s: &str) -> PathBuf {
    // Start-Process can leave a space after it too; a Windows path never ends in a space
    let s = s.trim_end();
    if let Some(t) = s.strip_suffix('"') { PathBuf::from(format!("{}\\", t.trim_end_matches('\\'))) } else { PathBuf::from(s) } }

fn is_dir_like(p: &Path) -> bool { p.is_dir() || p.to_string_lossy().ends_with(['\\', '/']) }

/// What the command line asks for. Anything that is not `run`, `tools` or `help` starts the app as usual (file names
/// from Explorer, --combine, --convert).
pub fn parse(args: &[String]) -> Parsed {
    let Some(verb) = args.get(1) else { return Parsed::App };
    match verb.as_str() {
        "help" | "--help" | "-h" | "/?" => Parsed::Usage(usage(), 0),
        "version" | "--version" | "-V" if args.len() == 2 => Parsed::Usage(format!("PDFBrick {}", env!("CARGO_PKG_VERSION")), 0),
        // the file that teaches an AI app these commands (skill.rs; Settings ▸ Intelligence puts it in place)
        "skill" if args.len() == 2 => Parsed::Usage(crate::skill::text(), 0),
        // pdfbrick tools [word…] [--json]: words pick the tools that match them; anything else is a mistake, said
        "tools" => {
            let (mut flags, mut words) = (vec![], vec![]);
            for a in &args[2..] {
                if a == "--json" { flags.push(a.clone()); }
                else if a.starts_with('-') { return Parsed::Usage(format!("{a}: pdfbrick tools takes words to look for and --json"), 2); }
                else { words.push(a.clone()); }
            }
            Parsed::Run(Job { mode: "tools", tool: words.join(" "), flags, inputs: vec![], withs: vec![], out: None, new_only: false, timeout: LIMIT_SECONDS, within: vec![], for_ai: false })
        }
        "check" if args.iter().skip(2).any(|a| a == "--help") => Parsed::Usage(CHECK_USAGE.into(), 0),
        "read" if args.iter().skip(2).any(|a| a == "--help") => Parsed::Usage(READ_USAGE.into(), 0),
        // pdfbrick office read|change|check|pictures FILE: the action goes to the page as the tool, its settings as flags
        "office" => {
            let act = args.get(2).map(String::as_str).unwrap_or("");
            if args.iter().skip(2).any(|a| a == "--help") { return Parsed::Usage(OFFICE_USAGE.into(), 0); }
            if !matches!(act, "read" | "change" | "check" | "pictures" | "new" | "compare") { return Parsed::Usage(OFFICE_USAGE.into(), 2); }
            let mut rest = vec![args[0].clone(), "run".into(), act.into()];
            rest.extend(args[3..].iter().map(|a| if a == "--track" { "--track=true".into() } else { a.clone() }));
            match parse(&rest) {
                Parsed::Run(j) if act == "new" && (!j.inputs.is_empty() || j.out.as_deref().is_none_or(is_dir_like)) => Parsed::Usage("name the new file: pdfbrick office new -o OUT.pptx --with CONTENT.json".into(), 2),
                Parsed::Run(j) if act != "new" && j.inputs.len() != 1 => Parsed::Usage(format!("name one file: pdfbrick office {act} FILE"), 2),
                Parsed::Run(j) if matches!(act, "read" | "check") && (j.out.is_some() || !j.withs.is_empty()) => Parsed::Usage(format!("pdfbrick office {act} only reads the file: it takes no -o or --with"), 2),
                /* (one file a page: the first was written under the folder's name, and the rest refused) */
                Parsed::Run(j) if act == "pictures" && j.out.as_deref().is_some_and(|o| !o.is_dir()) => Parsed::Usage(format!("-o takes a folder that is there: {}", j.out.as_deref().unwrap_or(Path::new("")).display()), 2),
                Parsed::Run(mut j) => { j.mode = "office"; Parsed::Run(j) }
                other => other,
            }
        }
        // pdfbrick flow FILE.flow.json IN.pdf … [-o OUT]: the flow file goes to the page as the first --with file
        "flow" => {
            const FLOW_USAGE: &str = "pdfbrick flow FILE.flow.json FILE.pdf [FILE.pdf …] [-o OUT] (Workflow Studio's Export as script makes the flow file)";
            if args.iter().skip(2).any(|a| a == "--help") { return Parsed::Usage(FLOW_USAGE.into(), 0); }
            let Some(f) = args.get(2).map(|f| typed_path(f)).filter(|f| f.is_file()) else { return Parsed::Usage(FLOW_USAGE.into(), 2) };
            let mut rest = vec![args[0].clone(), "run".into(), "flow".into()];
            rest.extend(args[3..].iter().cloned());
            match parse(&rest) {
                // the flags go to the page, which takes --json and says what it does not take
                Parsed::Run(mut j) => { j.mode = "flow"; j.withs.insert(0, f); Parsed::Run(j) }
                other => other,
            }
        }
        // pdfbrick run FLOW.brickflow FOLDER|FILE … [-o FOLDER] [--dry-run] [--json] [--all-or-nothing] [--retry] [--with MODULE.brickmodule]
        "run" if args.get(2).is_some_and(|f| f.to_lowercase().ends_with(".brickflow")) => {
            let flow = typed_path(&args[2]);
            if !flow.is_file() { return Parsed::Usage(format!("{} is not a file that is there", flow.display()), 2); }
            let (mut flags, mut inputs, mut withs, mut out, mut timeout) = (vec![], vec![], vec![flow], None, LIMIT_SECONDS * 12);
            let (mut within, mut for_ai): (Vec<PathBuf>, bool) = (vec![], false);
            let mut i = 3;
            while i < args.len() {
                let (a, next) = (&args[i], args.get(i + 1));
                match a.as_str() {
                    "-o" | "--out" => { let Some(o) = value(next) else { return Parsed::Usage("-o needs a folder".into(), 2) }; out = Some(typed_path(o)); i += 1; }
                    "--with" => { let Some(w) = value(next).filter(|w| w.to_lowercase().ends_with(".brickmodule")) else { return Parsed::Usage("--with needs a .brickmodule file".into(), 2) }; withs.push(typed_path(w)); i += 1; }
                    "--timeout" => { let Some(t) = next.and_then(|t| seconds(t)) else { return Parsed::Usage(TIMEOUT_HELP.into(), 2) }; timeout = t; i += 1; }
                    "--dry-run" | "--json" | "--all-or-nothing" | "--retry" => flags.push(a.clone()),
                    "--for-ai" => for_ai = true,
                    _ if a.starts_with("--within=") => { let Some(d) = std::fs::canonicalize(&a[9..]).ok().filter(|d| d.is_dir()) else { return Parsed::Usage("--within needs a folder that is there".into(), 2) }; within.push(d); }
                    _ if a.starts_with('-') => return Parsed::Usage(format!("{a}: a flow takes -o, --with, --dry-run, --json, --all-or-nothing, --retry and --timeout"), 2),
                    _ => match expand(a, false) { Ok(found) => inputs.extend(found), Err(e) => return Parsed::Usage(e, 2) },
                }
                i += 1;
            }
            if inputs.is_empty() { return Parsed::Usage("name the folder or the files to run the flow on".into(), 2); }
            for p in inputs.iter().chain(withs.iter()) {
                match std::fs::metadata(p) {
                    Ok(m) if m.is_dir() && !withs.contains(p) => {}
                    Ok(m) if m.is_file() && m.len() <= MAX_BYTES => {}
                    Ok(m) if m.is_file() => return Parsed::Usage(format!("{} is larger than 512 MB", p.display()), 2),
                    _ => return Parsed::Usage(format!("{} is not there", p.display()), 2),
                }
            }
            if let Some(o) = out.as_deref() { if !o.is_dir() { return Parsed::Usage(format!("-o is a folder that is there ({} is not)", o.display()), 2); } }
            // a path given to the engine is a full one without ".."
            let (inputs, out) = (inputs.iter().map(|p| full(p)).collect(), out.map(|o| full(&o)));
            Parsed::Run(Job { mode: "bricks", tool: String::new(), flags, inputs, withs, out, new_only: false, timeout, within, for_ai })
        }
        "run" | "check" | "read" => {
            /* (check and read only look at files: no -o, no --with, and their settings are known here) */
            let check = verb != "run";
            let (mode, valued): (&'static str, &[&str]) = if verb == "read" { ("read", &READ_VALUED) } else { ("check", &CHECK_VALUED) };
            let tool = if check { verb.clone() } else {
                let Some(t) = args.get(2).filter(|t| !t.starts_with('-')) else {
                    return Parsed::Usage(format!("Say which tool: pdfbrick run TOOL FILE.pdf (pdfbrick tools lists them)\n\n{}", usage()), 2);
                };
                t.clone()
            };
            let (mut flags, mut inputs, mut withs, mut out, mut help, mut new_only, mut timeout) = (vec![], vec![], vec![], None, false, false, LIMIT_SECONDS);
            /* --within DIR (pdfbrick mcp --folder hands its folders on): the files are checked again as they are opened */
            let (mut within, mut for_ai): (Vec<PathBuf>, bool) = (vec![], false);
            let mut listed: Vec<PathBuf> = vec![];
            let mut i = if check { 2 } else { 3 };
            while i < args.len() {
                let a = &args[i];
                let next = args.get(i + 1);
                match a.as_str() {
                    "-o" | "--out" => { let Some(o) = value(next) else { return Parsed::Usage("-o needs a file or a folder".into(), 2) }; out = Some(typed_path(o)); i += 1; }
                    "--with" => { let Some(w) = value(next) else { return Parsed::Usage("--with needs a file".into(), 2) }; withs.push(typed_path(w)); i += 1; }
                    "--help" => help = true,
                    "--for-ai" => for_ai = true,
                    "--new-only" => new_only = true,
                    "--within" => { let Some(d) = value(next).and_then(|d| std::fs::canonicalize(d).ok()).filter(|d| d.is_dir()) else { return Parsed::Usage("--within needs a folder that is there".into(), 2) }; within.push(d); i += 1; }
                    _ if a.starts_with("--within=") => { let Some(d) = std::fs::canonicalize(&a[9..]).ok().filter(|d| d.is_dir()) else { return Parsed::Usage("--within needs a folder that is there".into(), 2) }; within.push(d); }
                    "--timeout" => { let Some(t) = next.and_then(|t| seconds(t)) else { return Parsed::Usage(TIMEOUT_HELP.into(), 2) }; timeout = t; i += 1; }
                    // a file to read, among the settings that come over the program's input (a list too long for a command line)
                    _ if verb == "read" && a.starts_with("--in=") => listed.push(PathBuf::from(&a[5..])),
                    // the same written --name=value
                    _ if a.starts_with("--out=") => out = Some(typed_path(&a[6..])),
                    _ if a.starts_with("--with=") => withs.push(typed_path(&a[7..])),
                    _ if a.starts_with("--timeout=") => { let Some(t) = seconds(&a[10..]) else { return Parsed::Usage(TIMEOUT_HELP.into(), 2) }; timeout = t; }
                    _ if a.starts_with("--") => {
                        flags.push(a.clone());
                        // check knows which of its conditions take a value, and takes the next word as it even when a
                        // file has that name (--contains Invoice); a tool's settings are not known here, so the next
                        // word is its value unless it is a flag or a file that is there (then it is an input). A
                        // negative number is a value; --yes, --json and --no-x never take one.
                        let name = &a[2..];
                        let bare = a.contains('=') || if check { !valued.contains(&name) } else { matches!(name, "yes" | "json" | "dry-run") || name.starts_with("no-") };
                        let value = next.filter(|n| if check { !n.starts_with("--") } else { (!n.starts_with('-') || negative(n)) && !Path::new(n).is_file() });
                        if check && !bare && value.is_none() { return Parsed::Usage(format!("{a} needs a value (pdfbrick {verb} --help)"), 2); }
                        if let (false, Some(n)) = (bare, value) { flags.push(n.clone()); i += 1; }
                    }
                    _ => match expand(a, true) { Ok(found) => inputs.extend(found), Err(e) => return Parsed::Usage(e, 2) },
                }
                i += 1;
            }
            if check && (out.is_some() || !withs.is_empty()) { return Parsed::Usage(format!("pdfbrick {verb} only reads the files: it takes no -o or --with"), 2); }
            for p in inputs.iter().chain(withs.iter()) {
                match std::fs::metadata(p) {
                    Ok(m) if m.is_file() && m.len() <= MAX_BYTES => {}
                    Ok(m) if m.is_file() => return Parsed::Usage(format!("{} is larger than 512 MB", p.display()), 2),
                    _ => return Parsed::Usage(format!("{} is not a file that is there", p.display()), 2),
                }
            }
            /* (one of these that has gone since, or is too large, is said for that file when it is opened) */
            inputs.append(&mut listed);
            if inputs.len() > 1 && out.as_deref().is_some_and(|o| !is_dir_like(o)) {
                return Parsed::Usage(format!("with several files, -o must be a folder (end it with {FOLDER_END})"), 2);
            }
            if let Some(o) = out.as_deref() { if o.to_string_lossy().ends_with(['\\', '/']) && !o.is_dir() { return Parsed::Usage(format!("the folder {} is not there", o.display()), 2); } }
            if out.as_deref().is_some_and(|o| o.as_os_str().is_empty()) { return Parsed::Usage("-o needs a file or a folder".into(), 2); }
            // the folder a file goes into is looked for before the work, not after it
            if let Some(d) = out.as_deref().filter(|o| !is_dir_like(o)).and_then(|o| o.parent()).filter(|d| !d.as_os_str().is_empty() && !d.is_dir()) {
                return Parsed::Usage(format!("the folder {} is not there", d.display()), 2);
            }
            // on Windows a device name (CON.pdf, nul.pdf) is not a file: what is written to it is lost
            if let Some(n) = out.as_deref().filter(|o| !is_dir_like(o)).and_then(|o| o.file_name()) {
                if cfg!(windows) && crate::files::device_name(&n.to_string_lossy()) { return Parsed::Usage(format!("{} is a Windows device name, not a file: give -o another name", n.to_string_lossy()), 2); }
                /* "a.pdf:x" is a hidden second content of a.pdf on Windows: nothing lists it, and it changes a file that is there */
                if cfg!(windows) && n.to_string_lossy().contains(':') { return Parsed::Usage(format!("{}: a file name on Windows has no colon; give -o another name", n.to_string_lossy()), 2); }
            }
            Parsed::Run(Job { mode: if check { mode } else if help { "help" } else { "run" }, tool, flags, inputs, withs, out, new_only, timeout, within, for_ai })
        }
        /* (a word that is no command and no file: said, or a script takes it as done. File names and addresses from Windows go on to the app) */
        v if v.len() > 1 && v.bytes().all(|b| b.is_ascii_lowercase()) && !Path::new(v).exists() => Parsed::Usage(format!("pdfbrick has no command called {v}. pdfbrick help lists them."), 2),
        _ => Parsed::App,
    }
}

/// Prints to the console PDFBrick was started from (it has none of its own). Errors go to the error stream kept aside
/// before the hidden window started (see mute_children_stderr). False when the output could not be written in full
/// (a pipe closed early): the run then does not end with 0, as a script would take a cut list for the whole one.
fn print(out: &str, err: &str) -> bool {
    attach_console();
    use std::io::Write;
    /* (what a file says may hold control signs that move a console's cursor, colour it or rename its window) */
    let plain = |s: &str| -> String { s.chars().filter(|c| !c.is_control() || matches!(c, '\n' | '\t')).collect() };
    let (out, err) = (plain(out), plain(err));
    let mut ok = true;
    if !out.is_empty() { let mut so = std::io::stdout(); ok = so.write_all(out.as_bytes()).and_then(|_| so.flush()).is_ok(); }
    if !err.is_empty() { write_err(err.as_bytes()); }
    if !ok { write_err(b"PDFBrick: the output could not be written in full\n"); }
    ok
}
/// The exit code, made 1 when a run that went well could not print what it did.
fn code_after(printed: bool, code: i32) -> i32 { if printed || code != 0 { code } else { 1 } }

/// The real error stream, kept while WebView2 runs with a muted one (0 when there was none to keep).
static KEPT_ERR: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);
/// Set once the error stream was swapped for NUL (before that, the ordinary stream is the right one).
static MUTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// WebView2's browser process inherits PDFBrick's error stream and writes its own shutdown notes there ("Failed to
/// unregister class…"), which a script would read as an error on every run. Its children get NUL instead; the real
/// stream is kept for PDFBrick's own messages.
#[cfg(windows)]
fn mute_children_stderr() {
    use std::os::windows::io::IntoRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::Console::{GetStdHandle, SetStdHandle, STD_ERROR_HANDLE};
    unsafe {
        if let Ok(h) = GetStdHandle(STD_ERROR_HANDLE) { if !h.is_invalid() && !h.0.is_null() { KEPT_ERR.store(h.0 as isize, std::sync::atomic::Ordering::SeqCst); } }
        if let Ok(nul) = std::fs::OpenOptions::new().write(true).open("NUL") { if SetStdHandle(STD_ERROR_HANDLE, HANDLE(nul.into_raw_handle())).is_ok() { MUTED.store(true, std::sync::atomic::Ordering::SeqCst); } }
    }
}
#[cfg(not(windows))]
fn mute_children_stderr() {}

#[cfg(windows)]
fn write_err(bytes: &[u8]) {
    use std::io::Write;
    use std::os::windows::io::FromRawHandle;
    let kept = KEPT_ERR.load(std::sync::atomic::Ordering::SeqCst);
    if kept != 0 {
        // the kept handle stays open for the rest of the run: the File is not dropped
        let mut f = std::mem::ManuallyDrop::new(unsafe { std::fs::File::from_raw_handle(kept as _) });
        let _ = f.write_all(bytes); let _ = f.flush();
    } else {
        // muted with no stream to keep (started from a console, nothing redirected): the console itself
        let con = if MUTED.load(std::sync::atomic::Ordering::SeqCst) { std::fs::OpenOptions::new().write(true).open("CONOUT$").ok() } else { None };
        match con { Some(mut c) => { let _ = c.write_all(bytes); } None => { let _ = std::io::stderr().write_all(bytes); } }
    }
}
#[cfg(not(windows))]
fn write_err(bytes: &[u8]) { use std::io::Write; let _ = std::io::stderr().write_all(bytes); }
/// Prints and ends at once (before any window exists, or when a run is stopped).
pub fn finish(out: &str, err: &str, code: i32) -> ! { let printed = print(out, err); std::process::exit(code_after(printed, code)) }

#[cfg(windows)]
fn attach_console() {
    use windows::Win32::System::Console::{AttachConsole, ATTACH_PARENT_PROCESS};
    unsafe { let _ = AttachConsole(ATTACH_PARENT_PROCESS); }
}
#[cfg(not(windows))]
fn attach_console() {}

/// The longest --timeout allowed.
const MAX_TIMEOUT: u64 = 24 * 3600;
/// A run's browser data older than this was left by a run that has ended: longer than any run may last.
const STALE_SECONDS: u64 = MAX_TIMEOUT + 3600;

fn data_base() -> PathBuf { crate::runs::base("PDFBrick-command-line") }
/// This run's browser data folder: the process number and the start time, so a later run that happens to get the
/// same process number never takes over the folder a stopped run left behind. Never through a link of the base's name.
fn own_data() -> PathBuf {
    static DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    DIR.get_or_init(|| crate::runs::make(&data_base()).unwrap_or_else(|_| { let d = std::env::temp_dir().join(crate::runs::new_name()); let _ = crate::runs::make_private(&d); d })).clone()
}

/// Set while a finished run closes its window, so closing it does not end PDFBrick before its data is gone (main.rs).
pub static CLOSING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// At the end of a run: its window is closed, WebView2's own programs are waited for (they hold the browser data until
/// they end; while the window is open they never do), and the data goes. Usually about a second, at most about five.
/// Not on the window's thread, which has to close it. What is still held after that is cleared by the next run.
fn close_and_clear(app: &AppHandle) {
    CLOSING.store(true, std::sync::atomic::Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("main") {
        #[cfg(windows)]
        let browser = browser_process(&w);
        let _ = w.destroy();
        #[cfg(windows)]
        if let Some(h) = browser {
            use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0};
            use windows::Win32::System::Threading::{TerminateProcess, WaitForSingleObject};
            /* (now and then it stays on for many seconds; it serves this run alone, its data folder being the run's own,
               so it is ended) */
            unsafe {
                let h = HANDLE(h as _);
                if WaitForSingleObject(h, 2000) != WAIT_OBJECT_0 { let _ = TerminateProcess(h, 0); WaitForSingleObject(h, 2000); }
                let _ = CloseHandle(h);
            }
        }
    }
    let dir = own_data();
    for _ in 0..10 {
        if std::fs::remove_dir_all(&dir).is_ok() || !dir.exists() { return; }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}

/// WebView2's main process for this window, opened so its end can be waited for, or brought about.
#[cfg(windows)]
fn browser_process(w: &tauri::WebviewWindow) -> Option<isize> {
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE};
    let (tx, rx) = std::sync::mpsc::channel();
    w.with_webview(move |pw| unsafe {
        let mut pid = 0u32;
        let got = pw.controller().CoreWebView2().and_then(|c| c.BrowserProcessId(&mut pid));
        let _ = tx.send(got.ok().and_then(|_| OpenProcess(PROCESS_SYNCHRONIZE | PROCESS_TERMINATE, false, pid).ok()).map(|h| h.0 as isize));
    }).ok()?;
    rx.recv_timeout(std::time::Duration::from_secs(5)).ok().flatten()
}

/// The hidden window that runs the job, with its own browser data, and a limit on how long it may take.
pub fn setup(app: &mut tauri::App, job: Job) -> Result<(), Box<dyn std::error::Error>> {
    let name = |p: &PathBuf| p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    // outFile: -o names one file, so a run with several results writes none (the page checks before writing)
    let out_file = job.out.as_deref().is_some_and(|o| !is_dir_like(o));
    let mut page = serde_json::json!({ "mode": job.mode, "tool": job.tool, "flags": job.flags, "inputs": job.inputs.iter().map(name).collect::<Vec<_>>(), "withs": job.withs.iter().map(name).collect::<Vec<_>>(), "outFile": out_file, "outName": job.out.as_ref().filter(|_| out_file).map(name), "forAi": job.for_ai });
    // a flow works on folders through bricks.rs, which takes full paths (only inside the folders typed here)
    if job.mode == "bricks" {
        page["paths"] = serde_json::json!(job.inputs.iter().map(|p| p.to_string_lossy()).collect::<Vec<_>>());
        page["out"] = serde_json::json!(job.out.as_ref().map(|p| p.to_string_lossy()));
    }
    let script = format!("window.__PDFBRICK_CLI__ = {page};{}", if cfg!(target_os = "linux") { "window.__PDFBRICK_LINUX__ = true;" } else { "" });
    mute_children_stderr();
    let limit = job.timeout;
    app.manage(Cli { job, written: Mutex::new(vec![]), yes: false.into() });
    // each run its own browser data: two runs at once would otherwise share (and lock) one folder. A run removes its
    // own at the end (close_and_clear); one that was stopped (the time limit, a crash) leaves it, and the next run
    // clears it: its process has ended, or it is older than the longest run allowed.
    for d in crate::runs::left_behind(&data_base(), std::time::Duration::from_secs(STALE_SECONDS)) { let _ = std::fs::remove_dir_all(d); }
    tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
        .title("PDFBrick")
        .visible(false)
        .data_directory(own_data())
        .initialization_script(&script)
        .on_navigation(crate::own_page)
        .build()?;
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(limit));
        /* (a run that is done is only closing its window: what it says is still to be printed) */
        if !CLOSING.load(std::sync::atomic::Ordering::SeqCst) { finish("", &format!("Stopped: the run took longer than {limit} seconds (--timeout changes the limit).\n"), 3); }
    });
    Ok(())
}

/// Characters that change the direction text is shown in.
pub(crate) fn is_bidi(c: char) -> bool {
    matches!(c, '\u{061c}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
}

/// The folders a `pdfbrick run FLOW.brickflow` command line named: each folder typed, the folder of each file typed (not
/// the folders inside it), and the -o folder. The automation engine may work in them (bricks.rs); none for another run.
pub(crate) fn job_folders(app: &AppHandle) -> Vec<crate::bricks::Root> {
    let Some(s) = app.try_state::<Cli>() else { return vec![] };
    if s.job.mode != "bricks" { return vec![]; }
    use crate::bricks::Root;
    let within = &s.job.within;
    let mut v: Vec<Root> = s.job.inputs.iter().map(|p| if p.is_dir() { Root { path: p.clone(), only_here: false, within: within.clone() } } else { Root { path: p.parent().unwrap_or(p).to_path_buf(), only_here: true, within: within.clone() } }).collect();
    v.extend(s.job.out.clone().map(|path| Root { path, only_here: false, within: within.clone() }));
    v
}
/// Whether this run works for an AI app, and may work at all yet (Cli::may).
pub(crate) fn ai_run(app: &AppHandle) -> Result<bool, String> { match app.try_state::<Cli>() { Some(s) => s.may().map(|_| s.job.for_ai), None => Ok(false) } }
/// The most files such a run writes, and the mark of the internet on what it was given: put on each result (keep_mark).
pub(crate) fn result_for_ai(app: &AppHandle, to: &Path) -> Result<(), String> {
    let s = job(app)?;
    let mut n = s.written.lock().map_err(|_| "Busy.".to_string())?;
    if n.len() >= MOST_FOR_AI { return Err(format!("more than {MOST_FOR_AI} files: nothing was written")); }
    n.push(to.to_path_buf());
    mark_from(&s.job, to);
    Ok(())
}
/// The first file the run was given that carries the mark gives it to the result: one page from the internet among ten of
/// the person's own is enough. (A folder: the files in it, and those this run has taken into Processing.)
fn mark_from(j: &Job, to: &Path) {
    for p in &j.inputs {
        if !p.is_dir() { if keep_mark(p, to) { return; } continue; }
        let taken = std::fs::read_dir(p.join("Processing")).into_iter().flatten().flatten().map(|e| e.path());
        for d in std::iter::once(p.clone()).chain(taken) { for e in std::fs::read_dir(d).into_iter().flatten().flatten() { if keep_mark(&e.path(), to) { return; } } }
    }
}
/// Whether an AI app's run may give a file this name (a result, moved to its place).
pub(crate) fn ai_name_ok(name: &str) -> bool { for_ai_name(name, false) == name }
/// The name a result gets: as it is, or for an AI app's run as for_ai_name has it.
#[tauri::command]
pub fn cli_name(app: AppHandle, name: String) -> Result<String, String> { let s = job(&app)?; Ok(if s.job.for_ai { for_ai_name(&name, false) } else { name }) }
/// Part of what a run says, printed at once: when the run is stopped, what was said before that is not lost.
#[tauri::command]
pub fn cli_part(app: AppHandle, text: String) -> Result<(), String> { let (o, _) = for_ai_eyes(job(&app)?.job.for_ai, text, String::new()); print(&o, ""); Ok(()) }
/// What is printed while an AI app is chosen in Settings, without the words the person hides from AI (an AI app with a
/// skill reads the console). A run for agents.rs is handed over whole: it hides them itself.
fn for_ai_eyes(mcp: bool, out: String, err: String) -> (String, String) {
    if mcp || crate::aiswitch::mode() != "mcp" { return (out, err); }
    match crate::hidden::Hidden::now() { Ok(h) => (h.hide_lines(&out), h.hide_lines(&err)), Err(e) => (String::new(), format!("{e}\n")) }
}

/// How long the person has to answer.
const ANSWER_SECONDS: u64 = 120;
/// One line of the question: no line break, control or direction character, at most `most` letters, cut in the middle
/// when both ends say something (a path).
fn one_line(s: &str, most: usize, middle: bool) -> String {
    let odd = |c: char| c.is_control() || is_bidi(c) || matches!(c, '\u{ad}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}');
    let t = s.chars().map(|c| if odd(c) { ' ' } else { c }).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
    let l: Vec<char> = t.chars().collect();
    if l.len() <= most { return t; }
    let end = if middle { most / 2 } else { 0 };
    format!("{}…{}", l[..most - end].iter().collect::<String>(), l[l.len() - end..].iter().collect::<String>())
}
/// What the person is asked. The name and the steps are the page's words (flow-ask.ts), each on a line of its own here
/// whatever is in them; the files and where the results go are what this run was started with.
fn question(j: &Job, name: &str, steps: &[String]) -> String {
    const SHOWN: usize = 12;
    let n = |n: usize| if n == 1 { "1 file".to_string() } else { format!("{n} files") };
    let path = |p: &Path| one_line(&crate::paths::usual(p), 90, true);
    let mut l = vec!["An AI app asks to run a workflow on your files.".to_string(), String::new(), format!("Workflow: {}", one_line(name, 70, false)), format!("File: {}", j.withs.first().map(|p| path(p)).unwrap_or_default()), String::new(), "Steps:".into()];
    l.extend(steps.iter().take(SHOWN).enumerate().map(|(i, s)| format!("  {}. {}", i + 1, one_line(s, 110, false))));
    if steps.len() > SHOWN { l.push(format!("  and {} more steps", steps.len() - SHOWN)); }
    l.push(String::new());
    let (folders, files): (Vec<&PathBuf>, Vec<&PathBuf>) = j.inputs.iter().partition(|p| p.is_dir());
    for d in &folders {
        let many = crate::watch::entries(d, false).map(|e| e.len()).unwrap_or(0);
        l.push(format!("On: every file in {} ({} now). They are moved into its Done folder, or Review when one fails.", path(d), n(many)));
    }
    if !files.is_empty() {
        l.push(format!("On: {}, only read.", n(files.len())));
        l.extend(files.iter().take(4).map(|p| format!("  {}", path(p))));
        if files.len() > 4 { l.push(format!("  and {} more", files.len() - 4)); }
    }
    let to = match (&j.out, folders.first(), files.first()) { (Some(o), ..) => path(o), (None, Some(d), _) => path(&d.join("Results")), (None, None, Some(f)) => path(f.parent().unwrap_or(f)), _ => String::new() };
    l.push(format!("Results: new files in {to}. Nothing is written over."));
    l.push(String::new());
    l.push("Run it only if you asked for this. No answer in 2 minutes means no.".into());
    l.join("\n")
}
/// Asks the person, in a window of PDFBrick's own, whether a workflow an AI app asked for may run: "yes", "no" or, after
/// two minutes, "silent". The first button, which Enter presses, says no; so do Escape and closing the window. (Three
/// buttons: with two, the dialog library reports Escape as the second one.)
#[tauri::command]
pub async fn flow_ask(app: AppHandle, name: String, steps: Vec<String>) -> Result<String, String> {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult};
    const RUN: &str = "Run it";
    let text = { let s = job(&app)?; if !s.job.for_ai || s.yes.load(std::sync::atomic::Ordering::SeqCst) { return Err("Nothing to ask.".into()); } question(&s.job, &name, &steps) };
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog().message(text).title("PDFBrick").kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom("Don't run it".into(), RUN.into(), "Cancel".into()))
        .show_with_result(move |r| { let _ = tx.send(matches!(r, MessageDialogResult::No) || matches!(r, MessageDialogResult::Custom(x) if x == RUN)); });
    let answer = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(ANSWER_SECONDS))).await.map_err(|e| e.to_string())?;
    Ok(match answer { Ok(true) => { job(&app)?.yes.store(true, std::sync::atomic::Ordering::SeqCst); "yes" } Ok(false) => "no", Err(_) => "silent" }.into())
}

fn job(app: &AppHandle) -> Result<tauri::State<'_, Cli>, String> { app.try_state::<Cli>().ok_or_else(|| "Only for pdfbrick run.".to_string()) }

/// An input file's bytes, by its place on the command line.
#[tauri::command]
pub fn cli_input(app: AppHandle, kind: String, index: usize) -> Result<Response, String> {
    let s = job(&app)?;
    if kind == "in" { s.may()?; }
    let list = match kind.as_str() { "with" => &s.job.withs, "in" => &s.job.inputs, _ => return Err("No such list of files.".into()) };
    let p = list.get(index).ok_or("No such file on the command line.")?;
    // the size again: the file may have been swapped for a larger one since the command line was read; and, kept to
    // folders (--within), the file that is opened is checked, so a link swapped in since then leads nowhere
    let read = if s.job.within.is_empty() { crate::files::read_at_most(p, MAX_BYTES) } else { crate::files::read_at_most_within(p, MAX_BYTES, &s.job.within) };
    read.map_err(|e| format!("{}: {e}", p.display()))?.map(Response::new).ok_or_else(|| format!("{} is larger than 512 MB", p.display()))
}

/// A result: written where -o says (a file, or a folder), else beside the first input. A name that is there gets
/// " (2)", " (3)"…, except the one file -o names, which is replaced as asked. Returns the path written.
#[tauri::command]
pub fn cli_output(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let s = job(&app)?;
    s.may()?;
    let raw = request.headers().get("x-name").and_then(|v| v.to_str().ok()).ok_or("No file name was given.")?;
    // direction marks would show a false type ("run<RLO>txt.exe" shows as "runexe.txt"), so they are dropped
    let name: String = crate::files::percent_decode(raw)?.chars().filter(|c| !is_bidi(*c)).collect();
    // a Windows device name (CON.pdf, nul.pdf) would swallow the result: it gets "_" instead (CON_.pdf). -o naming a
    // file is used as typed.
    let name = crate::files::safe_name(&name);
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', ':', '\0']) { return Err("Not a plain file name.".into()); }
    let name = if s.job.for_ai { for_ai_name(&name, s.job.tool == "extract-attachments") } else { name };
    let bytes = crate::files::body_bytes(&request)?;
    crate::bricks::fits(bytes.len())?;
    let mut written = s.written.lock().map_err(|_| "Busy.".to_string())?;
    let (target, exact) = match s.job.out.as_deref() {
        Some(o) if is_dir_like(o) => (o.join(&name), false),
        Some(o) => {
            if !written.is_empty() { return Err(format!("{name}: this tool made several files; give -o a folder (end it with {FOLDER_END})")); }
            let typed = o.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            if s.job.for_ai && for_ai_name(&typed, false) != typed { return Err(format!("{typed}: an AI app may not write a file of that name or kind. Give a document, picture or data file name.")); }
            (o.to_path_buf(), true)
        }
        None => (s.job.inputs.first().and_then(|p| p.parent()).map(|d| d.join(&name)).unwrap_or_else(|| PathBuf::from(&name)), false),
    };
    if s.job.for_ai && written.len() >= MOST_FOR_AI { return Err(format!("more than {MOST_FOR_AI} files: the rest were not written")); }
    /* kept to folders: the folder is looked up again now, so a link put in its place during the run leads nowhere */
    /* (read_text's own result goes to the folder `pdfbrick mcp` made for that call) */
    let own = std::fs::canonicalize(crate::agents::temp_base()).ok();
    let target = if s.job.within.is_empty() { target } else {
        let dir = target.parent().and_then(|d| std::fs::canonicalize(d).ok()).filter(|d| s.job.within.iter().chain(own.iter()).any(|f| d.starts_with(f))).ok_or("The result's folder is not one PDFBrick may use here.")?;
        dir.join(target.file_name().ok_or("No file name.")?)
    };
    let target = if exact && s.job.new_only { write_only_new(&target, &bytes)?; target }
        else if exact {
            /* (a link leads to the file that is written; kept to folders, never out of them) */
            let target = if s.job.within.is_empty() { crate::files::led_to(&target) } else { target };
            crate::kept::follow(&target); crate::kept::keep(&target); crate::files::write_atomic(&target, &bytes)?; crate::kept::saved(&target); target
        }
        else { write_new(&target, &bytes)? };
    if s.job.for_ai { mark_from(&s.job, &target); }
    written.push(target.clone());
    Ok(crate::paths::usual(&target))
}

/// What an AI app changed in the file just written, for the person to look at as they open it (review.rs).
#[tauri::command]
pub fn cli_review(app: AppHandle, changes: serde_json::Value, done: serde_json::Value) -> Result<(), String> {
    let s = job(&app)?;
    let new = s.written.lock().map_err(|_| "Busy.".to_string())?.last().cloned();
    if let (true, Some(new), Some(from)) = (s.job.for_ai, new, s.job.inputs.first()) { crate::review::keep_for(&new, from, changes, done); }
    Ok(())
}

/// The most files one run for an AI app writes (a document may carry any number of attachments).
const MOST_FOR_AI: usize = 500;
/// The kinds of file a run for an AI app writes: documents, pictures and data. Nothing Windows, a shell or a browser runs.
const FOR_AI: [&str; 34] = ["pdf", "png", "jpg", "jpeg", "webp", "gif", "bmp", "tif", "tiff", "jp2", "txt", "md", "csv", "tsv", "json", "xml", "fdf", "xfdf", "xmp", "docx", "xlsx", "pptx", "odt", "ods", "odp", "rtf", "epub", "zip", "eml", "p7s", "ics", "vcf", "wav", "mp3"];
/// Names that AI apps and editors read as orders or settings when they find them in a folder.
const READ_AS_ORDERS: [&str; 14] = ["claude", "claude.local", "agents", "agents.override", "agent", "gemini", "skill", "copilot-instructions", "cursorrules", "mcp", "settings", "settings.local", "tasks", "launch"];

/// The name a result gets when an AI app asked for it. A PDF can carry files of any name, and a document can talk an AI
/// app into taking them out: a script in the folder PowerShell starts from, or a CLAUDE.md with orders in it. Anything but
/// a document, picture or data file gets .txt after its name, and an attachment's name says that it is one.
fn for_ai_name(name: &str, attachment: bool) -> String {
    let p = Path::new(name);
    let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mut out = name.to_string();
    if attachment || READ_AS_ORDERS.contains(&stem.trim()) { out = format!("attachment - {out}"); }
    if !FOR_AI.contains(&ext.as_str()) { out.push_str(".txt"); }
    out
}
/// Windows' mark on a file that came from the internet goes on what is made from it too, so Office and Windows open it as
/// carefully. Best effort: a drive without such marks has none.
#[cfg(windows)]
fn keep_mark(from: &Path, to: &Path) -> bool {
    let mark = |p: &Path| { let mut s = p.as_os_str().to_owned(); s.push(":Zone.Identifier"); PathBuf::from(s) };
    std::fs::read(mark(from)).is_ok_and(|b| { if b.len() <= 4096 { let _ = std::fs::write(mark(to), &b); } !b.is_empty() })
}
#[cfg(not(windows))]
fn keep_mark(_from: &Path, _to: &Path) -> bool { false }

const MOST_SETTINGS: u64 = 8 << 20;
/// The command line with the settings an AI app's call gave put in (--settings-stdin): they come over the program's input
/// as a list of --name=value, so that a password among them is on no command line.
pub fn with_settings(args: Vec<String>, input: &mut impl std::io::Read) -> Result<Vec<String>, String> {
    use std::io::Read;
    let Some(i) = args.iter().position(|a| a == "--settings-stdin") else { return Ok(args) };
    let mut text = String::new();
    /* (a list of changes is written as a text in this list: its quotes and backslashes grow, so a call of 1 MB is more here) */
    input.take(MOST_SETTINGS + 1).read_to_string(&mut text).map_err(|e| format!("the settings could not be read: {e}"))?;
    if text.len() as u64 > MOST_SETTINGS { return Err("the settings are too long (8 MB at most): give them in several runs".into()); }
    let given: Vec<String> = serde_json::from_str(&text).map_err(|_| "the settings could not be read")?;
    if !given.iter().all(|s| s.starts_with("--") && s.contains('=')) { return Err("the settings are not settings".into()); }
    Ok(args[..i].iter().cloned().chain(given).chain(args[i + 1..].iter().cloned()).collect())
}

/// Writes the file only if nothing has that name, decided as the name is taken, not before: a file made there meanwhile
/// (by another program, or another run) is never replaced. Whole or not at all, as write_new.
fn write_only_new(p: &Path, bytes: &[u8]) -> Result<(), String> {
    put_new(p, bytes, |temp| match take_name(temp, p) { Some(r) => r.map(|_| ()), None => Err(format!("{}: a file of that name is already there; nothing was written", p.display())) })
}

/// Writes the bytes under the path's name, or the first free "name (n).ext" beside it, never over a file that is
/// there. The whole file is written to a temporary name first, then linked to its name in one step that fails if the
/// name is taken, so a crash leaves no half file and two runs at once never pick the same name. Where links are not
/// possible (FAT32 and exFAT drives, some network drives), the whole file is renamed to the name instead, never over one.
pub(crate) fn write_new(p: &Path, bytes: &[u8]) -> Result<PathBuf, String> {
    let dir = p.parent().filter(|d| !d.as_os_str().is_empty()).map(Path::to_path_buf).unwrap_or_else(|| PathBuf::from("."));
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    // the name written is cut to fit Windows' 255 characters, with room for " (9999)", keeping the ending: a tool's
    // result named after a long input ("… - compressed.pdf") would otherwise fail to be written
    let fitted = fit_stem(&stem, &ext);
    let cut_path;
    let p = if fitted == stem { p } else { cut_path = dir.join(format!("{fitted}{ext}")); cut_path.as_path() };
    let stem = fitted;
    put_new(p, bytes, |temp| (1..10000).find_map(|n| take_name(temp, &if n == 1 { p.to_path_buf() } else { dir.join(format!("{stem} ({n}){ext}")) }))
        .unwrap_or_else(|| Err(format!("{}: 9,999 files of that name are there already; nothing was written", p.display()))))
}

/// The bytes written whole to a temporary name beside `p`, for `place` to give their real name; the temporary one goes.
fn put_new<R>(p: &Path, bytes: &[u8], place: impl FnOnce(&Path) -> Result<R, String>) -> Result<R, String> {
    use std::io::Write;
    let dir = p.parent().filter(|d| !d.as_os_str().is_empty()).map(Path::to_path_buf).unwrap_or_else(|| PathBuf::from("."));
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    // at most 40 characters of the name, so a name near the 255-character limit still has room for the ending
    let short: String = stem.chars().take(40).collect();
    // the process and a count: two writes at once in this run (a watched folder's results) never share one
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let temp = dir.join(format!(".{short}.pdfbrick-{}-{}.part", std::process::id(), N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
    let new_temp = || {
        let mut o = std::fs::OpenOptions::new();
        o.write(true).create_new(true);
        /* Windows: hidden while it is written, as the leading dot hides it elsewhere, so one a stopped run leaves does
           not show in the folder (R5C-09); shown again before it takes its name */
        #[cfg(windows)]
        { use std::os::windows::fs::OpenOptionsExt; o.attributes(0x2); }
        o.open(&temp)
    };
    // the temporary name holds this run's process number, so one that is there was left by an earlier run that was
    // stopped (a crash, the time limit) and happened to have the same number: it is removed, not a reason to fail
    let mut f = match new_temp() {
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => { let _ = std::fs::remove_file(&temp); new_temp() }
        other => other,
    }.map_err(|e| format!("{}: {e}", dir.display()))?;
    if let Err(e) = f.write_all(bytes).and_then(|_| f.sync_all()) { drop(f); let _ = std::fs::remove_file(&temp); return Err(format!("{}: writing failed: {e}", dir.display())); }
    drop(f);
    #[cfg(windows)]
    if let Err(e) = crate::files::unhide(&temp) { let _ = std::fs::remove_file(&temp); return Err(format!("{}: {e}", dir.display())); }
    let result = place(&temp);
    let _ = std::fs::remove_file(&temp);
    /* (the name itself written to disk too, so a power cut just after it does not take the file back: files.rs `place`) */
    #[cfg(unix)]
    if result.is_ok() { if let Ok(d) = std::fs::File::open(&dir) { let _ = d.sync_all(); } }
    result
}

/// Gives the written file the name `c` in one step that fails if the name is taken (None).
pub(crate) fn take_name(temp: &Path, c: &Path) -> Option<Result<PathBuf, String>> {
    take_name_by(temp, c, |a, b| std::fs::hard_link(a, b))
}

/// take_name with the link step passed in, so a test can stand in for a drive that has no links.
fn take_name_by(temp: &Path, c: &Path, link: impl Fn(&Path, &Path) -> std::io::Result<()>) -> Option<Result<PathBuf, String>> {
    match link(temp, c) {
        Ok(()) => Some(Ok(c.to_path_buf())),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => None,
        // no links here (FAT32 and exFAT drives, some network shares): the whole temporary file is renamed to the name,
        // in one step that never replaces a file, so a crash or an unplugged drive never leaves a half-written file
        // under the real name (it was once filled in place there, and a later run took the cut file as done: R5C-10)
        Err(_) => match crate::bricks::rename_new(temp, c) {
            Ok(()) => Some(Ok(c.to_path_buf())),
            Err(_) if std::fs::symlink_metadata(c).is_ok() => None,
            Err(e) => Some(Err(format!("{}: {e}", c.display()))),
        },
    }
}

/// The longest a file name may be: 255 UTF-16 units as Windows counts them, 255 bytes (UTF-8) on macOS and Linux.
const NAME_MAX: usize = 255;
fn char_units(c: char) -> usize { if cfg!(windows) { c.len_utf16() } else { c.len_utf8() } }

/// A name's stem, cut (never mid-character) so that stem, " (9999)" and the ending fit in NAME_MAX. A name that fits
/// is kept whole.
fn fit_stem(stem: &str, ext: &str) -> String {
    let units = |s: &str| s.chars().map(char_units).sum::<usize>();
    if units(stem) + units(ext) <= NAME_MAX - " (9999)".len() { return stem.to_string(); }
    let room = NAME_MAX.saturating_sub(units(ext) + " (9999)".len());
    let mut out = String::new();
    let mut used = 0;
    for c in stem.chars() {
        if used + char_units(c) > room { break; }
        used += char_units(c);
        out.push(c);
    }
    let out = out.trim_end().to_string();
    if out.is_empty() { "Result".into() } else { out }
}

/// The page is done: what it said is printed and PDFBrick ends with the code.
#[tauri::command]
pub fn cli_done(app: AppHandle, code: i32, out: String, err: String) -> Result<(), String> {
    // the hidden window is closed properly (ending at once left WebView2 complaining in the console, and its data behind)
    let (out, err) = for_ai_eyes(job(&app)?.job.for_ai, out, err);
    CLOSING.store(true, std::sync::atomic::Ordering::SeqCst);
    std::thread::spawn(move || { close_and_clear(&app); let printed = print(&out, &err); app.exit(code_after(printed, code)); });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn args(s: &[&str]) -> Vec<String> { s.iter().map(|x| x.to_string()).collect() }

    #[test]
    fn the_question_cannot_be_forged() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-ask-{}", crate::runs::new_name())); std::fs::create_dir_all(&dir).unwrap();
        for n in ["a.pdf", "b.pdf"] { std::fs::write(dir.join(n), "x").unwrap(); }
        let job = |inputs: Vec<PathBuf>| Job { mode: "bricks", tool: String::new(), flags: vec![], inputs, withs: vec![dir.join("w.brickflow")], out: None, new_only: false, timeout: 1, within: vec![], for_ai: true };
        let steps: Vec<String> = (0..20).map(|i| format!("Step {i}\nOn: 0 files.\u{2028}\u{202e}x{}", "y".repeat(300))).collect();
        let q = question(&job(vec![dir.clone()]), "\u{201c}a\n\nSteps:\u{85}none\u{201d}", &steps);
        /* one line for the name, one for each step shown, whatever is in them */
        assert_eq!(q.lines().filter(|l| l.starts_with("On:")).count(), 1); assert_eq!(q.lines().filter(|l| *l == "Steps:").count(), 1);
        assert!(!q.contains(['\u{202e}', '\u{2028}', '\u{85}']) && q.contains("and 8 more steps") && q.lines().all(|l| l.chars().count() < 260), "{q}");
        assert!(q.contains("(2 files now)") && q.contains("Done folder") && q.contains("Results: new files in"));
        let f = question(&job(vec![dir.join("a.pdf")]), "n", &[]); assert!(f.contains("On: 1 file, only read.") && !f.contains("Done folder"));
        assert_eq!(one_line(&format!("/a/{}/end.pdf", "b".repeat(300)), 40, true).chars().count(), 41); assert!(one_line(&format!("/a/{}/end.pdf", "b".repeat(300)), 40, true).ends_with("/end.pdf"));
        let _ = std::fs::remove_dir_all(dir);
    }
    #[test]
    fn a_workflow_for_an_ai_app_touches_nothing_before_the_yes() {
        let cli = |mode: &'static str, for_ai: bool| Cli { job: Job { mode, tool: String::new(), flags: vec![], inputs: vec![], withs: vec![], out: None, new_only: false, timeout: 1, within: vec![], for_ai }, written: Mutex::new(vec![]), yes: false.into() };
        for m in ["flow", "bricks"] {
            let c = cli(m, true); assert!(c.may().is_err()); c.yes.store(true, std::sync::atomic::Ordering::SeqCst); assert!(c.may().is_ok());
            assert!(cli(m, false).may().is_ok());
        }
        assert!(cli("run", true).may().is_ok());
        assert!(ai_name_ok("x.pdf") && !ai_name_ok("x.html") && !ai_name_ok("CLAUDE.md") && !ai_name_ok("x.ps1"));
    }
    #[test]
    fn a_brickflow_for_an_ai_app_is_kept_to_its_folders() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-ai-flow-{}", crate::runs::new_name())); std::fs::create_dir_all(dir.join("In")).unwrap(); std::fs::write(dir.join("f.brickflow"), "{}").unwrap();
        let s = |p: &str| dir.join(p).to_string_lossy().into_owned();
        match parse(&args(&["pdfbrick", "run", &s("f.brickflow"), &s("In"), &format!("--within={}", dir.display()), "--for-ai", "--json"])) { Parsed::Run(j) => assert!(j.for_ai && j.within == vec![std::fs::canonicalize(&dir).unwrap()] && j.flags == vec!["--json"]), _ => panic!("not a run") }
        let _ = std::fs::remove_dir_all(dir);
    }
    /// H4-2: a run kept to folders (--within, as pdfbrick mcp --folder starts it) checks the file it opens, so a folder
    /// swapped for a link to another place after the server's check is not followed.
    #[test]
    fn kept_to_folders_the_opened_file_is_checked() {
        let base = std::env::temp_dir().join(format!("pdfbrick-cli-within-{}", crate::runs::new_name()));
        let (yes, out) = (base.join("yes"), base.join("out"));
        std::fs::create_dir_all(&yes).unwrap(); std::fs::create_dir_all(&out).unwrap();
        std::fs::write(yes.join("a.pdf"), b"%PDF-in").unwrap(); std::fs::write(out.join("secret.pdf"), b"%PDF-out").unwrap();
        let allowed = vec![std::fs::canonicalize(&yes).unwrap()];
        assert_eq!(crate::files::read_at_most_within(&yes.join("a.pdf"), 100, &allowed).unwrap().unwrap(), b"%PDF-in");
        assert!(crate::files::read_at_most_within(&out.join("secret.pdf"), 100, &allowed).is_err());
        /* a folder inside, swapped for a link to the one outside: by its name the file is inside, but it is not */
        let link = yes.join("sub");
        #[cfg(windows)]
        assert!(std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(&link).arg(&out).output().unwrap().status.success());
        #[cfg(unix)]
        std::os::unix::fs::symlink(&out, &link).unwrap();
        assert!(crate::files::read_at_most(&link.join("secret.pdf"), 100).unwrap().is_some());
        let e = crate::files::read_at_most_within(&link.join("secret.pdf"), 100, &allowed).unwrap_err();
        assert_eq!(e.kind(), std::io::ErrorKind::PermissionDenied);
        /* the command line takes --within, resolved, and refuses one that is not a folder */
        let a = yes.join("a.pdf").to_string_lossy().into_owned();
        match parse(&args(&["pdfbrick", "run", "compress", &a, &format!("--within={}", yes.display()), "--within", &out.to_string_lossy()])) {
            Parsed::Run(j) => { assert_eq!(j.within, vec![allowed[0].clone(), std::fs::canonicalize(&out).unwrap()]); assert!(j.flags.is_empty()); assert_eq!(j.inputs.len(), 1); }
            _ => panic!("not a run"),
        }
        assert!(matches!(parse(&args(&["pdfbrick", "check", &a, "--within", &base.join("gone").to_string_lossy()])), Parsed::Usage(_, 2)));
        #[cfg(windows)]
        let _ = std::fs::remove_dir(&link);
        #[cfg(unix)]
        let _ = std::fs::remove_file(&link);
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn help_for_a_flow_never_runs_it_and_hidden_files_can_be_named() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-cli-help-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for f in ["a.flow.json", "in.pdf", ".hidden.pdf"] { std::fs::write(dir.join(f), "%PDF-").unwrap(); }
        let s = |p: &str| dir.join(p).to_string_lossy().to_string();
        assert!(matches!(parse(&args(&["pdfbrick", "flow", &s("a.flow.json"), &s("in.pdf"), "--help"])), Parsed::Usage(_, 0)));
        assert!(matches!(parse(&args(&["pdfbrick", "flow", &s("a.flow.json"), &s("in.pdf")])), Parsed::Run(_)));
        assert_eq!(expand(&s("*.pdf"), true).unwrap(), vec![dir.join("in.pdf")]);
        assert_eq!(expand(&s(".*.pdf"), true).unwrap(), vec![dir.join(".hidden.pdf")]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_brickflow_runs_on_folders_and_files() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-cli-bricks-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("Scans")).unwrap();
        std::fs::write(dir.join("Pack.brickflow"), "{}").unwrap();
        std::fs::write(dir.join("Scans/a.pdf"), "%PDF-").unwrap();
        let s = |p: &str| dir.join(p).to_string_lossy().to_string();
        match parse(&args(&["pdfbrick", "run", &s("Pack.brickflow"), &s("Scans"), "--dry-run"])) {
            Parsed::Run(j) => { assert_eq!(j.mode, "bricks"); assert_eq!(j.inputs.len(), 1); assert_eq!(j.flags, vec!["--dry-run"]); assert_eq!(j.withs.len(), 1); }
            _ => panic!("not a run"),
        }
        assert!(matches!(parse(&args(&["pdfbrick", "run", &s("Pack.brickflow")])), Parsed::Usage(_, 2)), "needs a folder or files");
        assert!(matches!(parse(&args(&["pdfbrick", "run", &s("Pack.brickflow"), &s("Scans"), "--level", "high"])), Parsed::Usage(_, 2)), "a flow takes no tool settings");
        assert!(matches!(parse(&args(&["pdfbrick", "run", &s("Pack.brickflow"), &s("Scans"), "-o", &s("missing")])), Parsed::Usage(_, 2)), "-o must be a folder that is there");
        assert!(matches!(parse(&args(&["pdfbrick", "run", &s("Missing.brickflow"), &s("Scans")])), Parsed::Usage(_, 2)));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn direction_marks_are_found() {
        let name: String = "run\u{202e}txt.exe".chars().filter(|c| !is_bidi(*c)).collect();
        assert_eq!(name, "runtxt.exe");
        assert!(is_bidi('\u{2066}') && is_bidi('\u{200f}') && !is_bidi('a') && !is_bidi('\u{0627}'));
    }

    #[test]
    fn a_quoted_folder_keeps_its_ending() {
        assert_eq!(typed_path(r#"C:\Out""#), PathBuf::from(r"C:\Out\"));
        assert_eq!(typed_path(r#"C:\Out\""#), PathBuf::from(r"C:\Out\"));
        assert_eq!(typed_path(r"C:\Out\a.pdf"), PathBuf::from(r"C:\Out\a.pdf"));
        assert_eq!(typed_path(r#"C:\Out\" "#), PathBuf::from(r"C:\Out\"));
    }

    #[test]
    fn a_file_for_an_ai_app_is_never_a_script_or_orders() {
        for (name, want) in [("report.pdf", "report.pdf"), ("Table 1.XLSX", "Table 1.XLSX"), ("run.bat", "run.bat.txt"), ("Microsoft.PowerShell_profile.ps1", "Microsoft.PowerShell_profile.ps1.txt"),
            ("page.html", "page.html.txt"), ("macro.xlsm", "macro.xlsm.txt"), ("a.lnk", "a.lnk.txt"), ("noending", "noending.txt"), ("CLAUDE.md", "attachment - CLAUDE.md"), ("agents.MD", "attachment - agents.MD"), ("mcp.json", "attachment - mcp.json")] {
            assert_eq!(for_ai_name(name, false), want);
        }
        assert_eq!(for_ai_name("notes.md", true), "attachment - notes.md");
        assert_eq!(for_ai_name("x.ps1", true), "attachment - x.ps1.txt");
    }
    #[test]
    fn settings_come_over_the_input_not_the_command_line() {
        let f = std::env::temp_dir().join(format!("pdfbrick-settings-{}.pdf", std::process::id()));
        std::fs::write(&f, b"%PDF-").unwrap();
        let f = f.to_string_lossy().into_owned();
        let a = args(&["pdfbrick", "run", "protect", &f, "--settings-stdin", "--for-ai"]);
        let all = with_settings(a.clone(), &mut &br#"["--user=S3cret pass","--print=false"]"#[..]).unwrap();
        assert_eq!(all, args(&["pdfbrick", "run", "protect", &f, "--user=S3cret pass", "--print=false", "--for-ai"]));
        match parse(&all) { Parsed::Run(j) => { assert!(j.for_ai); assert!(j.flags.iter().any(|f| f.contains("S3cret pass"))); } _ => panic!("not a run") }
        for bad in [&b"[\"C:\\\\x.pdf\"]"[..], b"no", b""] { assert!(with_settings(a.clone(), &mut &bad[..]).is_err()); }
        assert_eq!(with_settings(args(&["pdfbrick", "tools"]), &mut &b"x"[..]).unwrap().len(), 2);
        /* (the changes of a call just under 1 MB, full of quotes) */
        let long = format!("--changes={}", "\"\\".repeat(500_000)); assert_eq!(with_settings(a.clone(), &mut serde_json::to_string(&[&long]).unwrap().as_bytes()).unwrap()[4], long);
        assert!(with_settings(a.clone(), &mut format!("[\"--a={}\"]", "x".repeat(8 << 20)).as_bytes()).unwrap_err().contains("too long"));
        std::fs::remove_file(&f).unwrap();
    }
    #[test]
    fn only_run_tools_and_help_leave_the_app() {
        assert!(matches!(parse(&args(&["pdfbrick"])), Parsed::App));
        assert!(matches!(parse(&args(&["pdfbrick", r"C:\a.pdf"])), Parsed::App));
        assert!(matches!(parse(&args(&["pdfbrick", "--combine", "a.pdf"])), Parsed::App));
        assert!(matches!(parse(&args(&["pdfbrick", "help"])), Parsed::Usage(_, 0)));
        /* (outside Windows the help speaks of no backslash and of no program that is not there) */
        let (help, on_windows) = (usage(), cfg!(windows));
        for word in ["\\", "PowerShell", "Microsoft Office"] { assert_eq!(help.contains(word), on_windows, "{word}"); }
        assert!(help.contains("--timeout T") && help.replace('\n', " ").contains("LibreOffice, for Word"));
        assert!(matches!(parse(&args(&["pdfbrick", "run"])), Parsed::Usage(_, 2)));
        assert!(matches!(parse(&args(&["pdfbrick", "tools"])), Parsed::Run(Job { mode: "tools", .. })));
    }

    #[test]
    fn an_out_file_is_never_a_hidden_stream_of_another_file() {
        /* "C:\Out\a.pdf:x" is a second, hidden content of a.pdf on Windows: nothing lists it, and writing it changes a
           file that is there (pdfbrick mcp hands an AI app's output on as -o, with no folder limit by default) */
        let dir = std::env::temp_dir().join(format!("pdfbrick-cli-ads-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let a = dir.join("a.pdf");
        std::fs::write(&a, b"%PDF-1.4").unwrap();
        let sa = a.to_string_lossy().to_string();
        for o in [format!("{sa}:hidden.pdf"), format!("{sa}::$DATA"), dir.join("x:y.pdf").to_string_lossy().to_string()] {
            assert_eq!(matches!(parse(&args(&["pdfbrick", "run", "grayscale", &sa, "-o", &o])), Parsed::Usage(_, 2)), cfg!(windows), "{o}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn flags_inputs_and_out() {
        let dir = std::env::temp_dir().join("pdfbrick-cli-test");
        std::fs::create_dir_all(&dir).unwrap();
        let (a, b) = (dir.join("a.pdf"), dir.join("b.pdf"));
        std::fs::write(&a, b"%PDF-1.4").unwrap(); std::fs::write(&b, b"%PDF-1.4").unwrap();
        let (sa, sb) = (a.to_string_lossy().to_string(), b.to_string_lossy().to_string());
        let Parsed::Run(j) = parse(&args(&["pdfbrick", "run", "compress", &sa, "--level", "high", "--yes", "-o", "out.pdf"])) else { panic!("not a run") };
        assert_eq!((j.mode, j.tool.as_str()), ("run", "compress"));
        assert_eq!(j.flags, vec!["--level", "high", "--yes"]);
        assert_eq!(j.inputs, vec![a.clone()]);
        assert_eq!(j.out, Some(PathBuf::from("out.pdf")));
        // a file after a flag is an input, not the flag's value
        let Parsed::Run(j) = parse(&args(&["pdfbrick", "run", "grayscale", "--yes", &sa])) else { panic!("not a run") };
        assert_eq!((j.flags.len(), j.inputs.len()), (1, 1));
        // several files need a folder for -o
        assert!(matches!(parse(&args(&["pdfbrick", "run", "grayscale", &sa, &sb, "-o", "one.pdf"])), Parsed::Usage(_, 2)));
        assert!(matches!(parse(&args(&["pdfbrick", "run", "grayscale", "missing.pdf"])), Parsed::Usage(_, 2)));
        /* pictures go into a folder that is there, and nothing is written when it is not */
        let gone = dir.join("no pictures here").to_string_lossy().to_string();
        assert!(matches!(parse(&args(&["pdfbrick", "office", "pictures", &sa, "-o", &gone])), Parsed::Usage(m, 2) if m.contains("a folder that is there")));
        /* -o naming a device is refused on Windows, where what is written there is lost; elsewhere it is a name like any other */
        for dev in ["CON.pdf", "nul", "out\\conout$.pdf"].iter().take(if cfg!(windows) { 3 } else { 1 }) {
            assert_eq!(matches!(parse(&args(&["pdfbrick", "run", "grayscale", &sa, "-o", dev])), Parsed::Usage(_, 2)), cfg!(windows), "{dev}");
        }
        // a folder that is not there, or no name at all, is said before the work
        let lost = dir.join("no such folder").join("out.pdf").to_string_lossy().to_string();
        assert!(matches!(parse(&args(&["pdfbrick", "run", "grayscale", &sa, "-o", &lost])), Parsed::Usage(m, 2) if m.contains("is not there")));
        assert!(matches!(parse(&args(&["pdfbrick", "run", "grayscale", &sa, "--out="])), Parsed::Usage(_, 2)));
        assert_eq!(own_data(), own_data());
        assert!(own_data().file_name().unwrap().to_string_lossy().starts_with(&format!("run-{}-", std::process::id())));
        let Parsed::Run(j) = parse(&args(&["pdfbrick", "run", "grayscale", &sa, "-o", "x.pdf", "--new-only", "--level", "high"])) else { panic!("not a run") };
        assert!(j.new_only && j.flags == ["--level", "high"]);
        // --name=value for -o, --with and --timeout
        let Parsed::Run(j) = parse(&args(&["pdfbrick", "run", "overlay", &sa, &format!("--with={sb}"), "--out=x.pdf", "--timeout=90s"])) else { panic!("not a run") };
        assert_eq!((j.withs.clone(), j.out.clone(), j.timeout, j.flags.len()), (vec![b.clone()], Some(PathBuf::from("x.pdf")), 90, 0));
        // a negative number is a value; --yes never takes one
        let Parsed::Run(j) = parse(&args(&["pdfbrick", "run", "x", &sa, "--offset", "-5", "--yes", "--level", "high"])) else { panic!("not a run") };
        assert_eq!(j.flags, vec!["--offset", "-5", "--yes", "--level", "high"]);
        // check takes the word after --contains even when a file has that name, and refuses -o
        let Parsed::Run(j) = parse(&args(&["pdfbrick", "check", &sa, "--contains", &sb, "--fonts-embedded", &sb])) else { panic!("not a check") };
        assert_eq!((j.flags.clone(), j.inputs.clone()), (vec!["--contains".to_string(), sb.clone(), "--fonts-embedded".to_string()], vec![a.clone(), b.clone()]));
        assert!(matches!(parse(&args(&["pdfbrick", "check", &sa, "--pages", "1", "-o", "x.pdf"])), Parsed::Usage(_, 2)));
        // *.pdf names the files that match, in order; a pattern with no match is said
        let Parsed::Run(j) = parse(&args(&["pdfbrick", "run", "grayscale", &dir.join("*.PDF").to_string_lossy()])) else { panic!("not a run") };
        assert_eq!(j.inputs, vec![a.clone(), b.clone()]);
        assert!(matches!(parse(&args(&["pdfbrick", "run", "grayscale", &dir.join("z*.pdf").to_string_lossy()])), Parsed::Usage(_, 2)));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn tools_words_and_flags() {
        let Parsed::Run(j) = parse(&args(&["pdfbrick", "tools", "page", "--json"])) else { panic!("not tools") };
        assert_eq!((j.tool.as_str(), j.flags.clone()), ("page", vec!["--json".to_string()]));
        assert!(matches!(parse(&args(&["pdfbrick", "tools", "--bogus"])), Parsed::Usage(_, 2)));
    }

    #[test]
    fn wildcards() {
        assert!(wild("*.pdf", "Report.PDF"));
        assert!(wild("scan?.pdf", "scan1.pdf"));
        assert!(!wild("scan?.pdf", "scan12.pdf"));
        assert!(wild("a*b*c", "aXXbYYc"));
        assert!(!wild("a*b", "ac"));
        assert!(negative("-5") && negative("-0.5") && !negative("-x") && !negative("-"));
    }
}

#[cfg(test)]
mod writing {
    use super::*;

    #[test]
    fn writes_at_once_whose_names_start_the_same_keep_their_own_bytes() {
        /* the temporary file was named from the first 40 letters of the name and the process alone, so two writes at once
           (a watched folder's results, a terminal mount) of "<long name> part 1.pdf" and "… part 2.pdf" shared it: the
           second removed the first's and the first then gave the second's bytes its own name */
        let dir = std::env::temp_dir().join(format!("pdfbrick-cli-race-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        let long = "Quarterly report for the board of directors 2026";
        let go = std::sync::Arc::new(std::sync::Barrier::new(6));
        let handles: Vec<_> = (0..6u8).map(|i| {
            let (dir, go) = (dir.clone(), go.clone());
            std::thread::spawn(move || {
                let mut out = vec![];
                for round in 0..6u8 {
                    let bytes = vec![i * 16 + round; 3 << 20];
                    go.wait();
                    out.push((write_new(&dir.join(format!("{long} part {i}.pdf")), &bytes), bytes));
                }
                out
            })
        }).collect();
        for h in handles {
            for (got, bytes) in h.join().unwrap() {
                let at = got.expect("each write is written");
                assert!(std::fs::read(&at).unwrap() == bytes, "{} holds another write's bytes", at.display());
            }
        }
        assert!(std::fs::read_dir(&dir).unwrap().flatten().all(|e| !e.file_name().to_string_lossy().starts_with('.')), "no temporary file is left");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_drive_with_no_links_never_gets_a_half_written_result() {
        /* R5C-10: with no hard links (FAT32, exFAT, some shares) the result was filled in under its real name, so a
           crash or an unplugged drive left a cut file that a later run took as done */
        let dir = std::env::temp_dir().join(format!("pdfbrick-cli-nolink-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        let no_link = |_: &Path, _: &Path| Err(std::io::Error::from(std::io::ErrorKind::Unsupported));
        let (temp, c) = (dir.join(".a.part"), dir.join("a.pdf"));
        std::fs::write(&temp, b"whole result").unwrap();
        assert_eq!(take_name_by(&temp, &c, no_link).unwrap().unwrap(), c);
        assert_eq!(std::fs::read(&c).unwrap(), b"whole result");
        assert!(!temp.exists(), "the whole temporary file became the result");
        /* a name that is taken stays as it was, and the next name is tried */
        std::fs::write(&temp, b"second").unwrap();
        assert!(take_name_by(&temp, &c, no_link).is_none());
        assert_eq!(std::fs::read(&c).unwrap(), b"whole result");
        /* the result is never filled in under its real name */
        assert!(!include_str!("cli.rs").contains(concat!("open(c) {\n", "            Ok(mut g)")));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn new_names_never_replace_a_file() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-cli-write-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("a.pdf");
        assert_eq!(write_new(&p, b"one").unwrap(), p);
        assert_eq!(write_new(&p, b"two").unwrap(), dir.join("a (2).pdf"));
        assert_eq!(write_new(&p, b"three").unwrap(), dir.join("a (3).pdf"));
        assert_eq!(std::fs::read(&p).unwrap(), b"one");
        // --new-only: the name itself or nothing, and the file that is there stays as it was
        assert!(write_only_new(&p, b"never").unwrap_err().contains("already there"));
        assert_eq!(std::fs::read(&p).unwrap(), b"one");
        // of many taking one name at once, exactly one gets it, whole
        let race = dir.join("race.pdf");
        let won: usize = std::thread::scope(|s| {
            let runs: Vec<_> = (0..8u8).map(|i| { let race = &race; s.spawn(move || { let t = race.with_extension(format!("t{i}")); std::fs::write(&t, [i; 64]).unwrap(); let got = take_name(&t, race).is_some(); std::fs::remove_file(&t).unwrap(); got as usize }) }).collect();
            runs.into_iter().map(|h| h.join().unwrap()).sum()
        });
        let got = std::fs::read(&race).unwrap();
        assert!(won == 1 && got.len() == 64 && got.iter().all(|b| *b == got[0]));
        std::fs::remove_file(&race).unwrap();
        write_only_new(&race, b"new").unwrap();
        std::fs::remove_file(&race).unwrap();
        // no temporary file is left behind
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 3);
        // one left by a stopped run with the same process number does not block the name
        let stale = dir.join(format!(".b.pdfbrick-{}-0.part", std::process::id()));
        std::fs::write(&stale, b"stale").unwrap();
        assert_eq!(write_new(&dir.join("b.pdf"), b"four").unwrap(), dir.join("b.pdf"));
        let _ = std::fs::remove_file(&stale);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 4);
        // a name near the 255-character limit: the temporary name must still fit
        let long = dir.join(format!("{}.pdf", "L".repeat(240)));
        assert_eq!(write_new(&long, b"five").unwrap(), long);
        assert_eq!(write_new(&long, b"six").unwrap(), dir.join(format!("{} (2).pdf", "L".repeat(240))));
        // a name over the limit is cut to fit, keeping its ending, and its numbered copies fit too
        let over = dir.join(format!("{}.pdf", "é".repeat(300)));
        let first = write_new(&over, b"seven").unwrap();
        let second = write_new(&over, b"eight").unwrap();
        for w in [&first, &second] {
            let n = w.file_name().unwrap().to_string_lossy().to_string();
            assert!(n.encode_utf16().count() <= 255 && n.ends_with(".pdf"), "{n}");
        }
        assert!(second.to_string_lossy().ends_with(" (2).pdf"));
        assert_eq!(fit_stem("short", ".pdf"), "short");
        assert_eq!(fit_stem(&"x".repeat(300), ".pdf").len(), 255 - 4 - 7);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn timeouts() {
        assert_eq!(seconds("90"), Some(90));
        assert_eq!(seconds("90s"), Some(90));
        assert_eq!(seconds("10m"), Some(600));
        assert_eq!(seconds("1h"), Some(3600));
        assert_eq!(seconds("0"), None);
        assert_eq!(seconds("ten"), None);
        assert_eq!(seconds("5d"), None);
        // a run's browser data is cleared only once it is older than the longest run allowed
        assert_eq!(seconds("24h"), Some(MAX_TIMEOUT));
        assert_eq!(seconds("25h"), None);
        const { assert!(STALE_SECONDS > MAX_TIMEOUT) };
        assert_eq!(seconds("18446744073709551615h"), None);
    }
}
