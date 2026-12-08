// Lists the fonts installed on Windows (all users and the current user) and reads one font
// file for embedding into a PDF. Reading C:\Windows\Fonts needs no admin rights.
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone)]
pub struct FontFace {
    family: String,
    path: String,
    bold: bool,
    italic: bool,
    index: u32,
    /// The scripts PDFBrick carries no font for that this face can write, one bit each in SCRIPTS' order, so text in
    /// Chinese or Thai can be given an installed font that has its letters without reading every font file.
    scripts: u32,
}

/// One letter of each script, in the order of src/text/fonts.ts SCRIPT_RANGES: Han, kana, Hangul, Thai, Hebrew, Tamil,
/// Telugu, Kannada, Malayalam, Gujarati, Gurmukhi, Sinhala, Khmer, Lao, Myanmar, Ethiopic, Armenian, Georgian,
/// Tibetan, Mongolian, Cherokee, Yi, Canadian syllabics.
const SCRIPTS: [char; 23] = [
    '\u{4E00}', '\u{3042}', '\u{AC00}', '\u{0E01}', '\u{05D0}', '\u{0B85}', '\u{0C05}', '\u{0C85}', '\u{0D05}',
    '\u{0A85}', '\u{0A05}', '\u{0D85}', '\u{1780}', '\u{0E81}', '\u{1000}', '\u{1200}', '\u{0531}', '\u{10D0}',
    '\u{0F40}', '\u{1820}', '\u{13A0}', '\u{A000}', '\u{1401}',
];

fn scripts_of(face: &ttf_parser::Face) -> u32 {
    SCRIPTS.iter().enumerate().filter(|(_, c)| face.glyph_index(**c).is_some()).fold(0, |m, (i, _)| m | (1 << i))
}

fn font_dirs() -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Ok(w) = std::env::var("WINDIR") { v.push(Path::new(&w).join("Fonts")); }
    if let Ok(l) = std::env::var("LOCALAPPDATA") { v.push(Path::new(&l).join("Microsoft").join("Windows").join("Fonts")); }
    if cfg!(target_os = "macos") { v.push("/Library/Fonts".into()); v.push("/System/Library/Fonts".into()); }
    if cfg!(target_os = "linux") { v.push("/usr/share/fonts".into()); }
    v
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>, depth: u8) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() && depth < 3 { walk(&p, out, depth + 1); continue; }
        let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
        if ext == "ttf" || ext == "otf" || ext == "ttc" { out.push(p); }
    }
}

fn family_of(face: &ttf_parser::Face) -> Option<String> {
    let names = face.names();
    // typographic family (16) first, then family (1); prefer English
    for id in [16u16, 1] {
        let mut any = None;
        for n in names.into_iter().filter(|n| n.name_id == id) {
            if let Some(s) = n.to_string() {
                if n.language_id == 0x0409 { return Some(s); }
                any.get_or_insert(s);
            }
        }
        if any.is_some() { return any; }
    }
    None
}

/// async: it reads every installed font file, which on the window's thread froze the window for seconds.
#[tauri::command]
pub async fn list_system_fonts() -> Vec<FontFace> {
    crate::files::off_thread(|| Ok(system_fonts())).await.unwrap_or_default()
}

fn system_fonts() -> Vec<FontFace> {
    let mut files = Vec::new();
    for d in font_dirs() { walk(&d, &mut files, 0); }
    let mut out = Vec::new();
    for p in files {
        let Ok(data) = std::fs::read(&p) else { continue };
        let n = ttf_parser::fonts_in_collection(&data).unwrap_or(1);
        for i in 0..n {
            let Ok(face) = ttf_parser::Face::parse(&data, i) else { continue };
            let Some(family) = family_of(&face) else { continue };
            if family.starts_with('.') { continue; }
            out.push(FontFace { family, path: p.to_string_lossy().into(), bold: face.is_bold(), italic: face.is_italic(), index: i, scripts: scripts_of(&face) });
        }
    }
    out.sort_by_key(|f| f.family.to_lowercase());
    out
}

/// Reads one font file. Only files inside the system font folders can be read.
#[tauri::command]
pub async fn read_font(path: String) -> Result<tauri::ipc::Response, String> {
    crate::files::off_thread(move || {
        /* one answer whether the path is missing or outside the font folders, so this never tells the page which files exist */
        const NO: &str = "Only installed fonts can be read.";
        let p = std::fs::canonicalize(&path).map_err(|_| NO.to_string())?;
        let ok = font_dirs().iter().filter_map(|d| std::fs::canonicalize(d).ok()).any(|d| p.starts_with(d));
        if !ok { return Err(NO.into()); }
        let data = std::fs::read(&p).map_err(|_| NO.to_string())?;
        Ok(tauri::ipc::Response::new(data))
    }).await
}
