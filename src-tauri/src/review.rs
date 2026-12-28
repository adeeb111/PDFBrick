// What an AI app changed in an Office file, kept until the person has looked at it: the list of changes and which file they
// were made from (src/office/ai-review.ts shows it as the new file is opened). Words of the document are in the list, so it
// goes with the kept copies when those are cleared, after 30 days, and as soon as it was reviewed. The original itself is
// not copied: it is where it was, and is used only while it still is what the changes were made from.
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::ipc::{Request, Response};

#[derive(Serialize, Deserialize, Clone)]
struct Review { path: String, hash: u64, from: String, from_hash: u64, at: u64, changes: serde_json::Value, done: serde_json::Value }
const MOST: usize = 100;
const LARGEST: usize = 4 << 20;
const DAYS: u64 = 30;

fn dir() -> Option<PathBuf> { crate::kept::dir().map(|d| d.with_file_name("ai-reviews")) }
fn at(d: &Path, p: &Path) -> PathBuf { use std::hash::Hasher; let mut h = std::collections::hash_map::DefaultHasher::new(); let k = crate::files::lock_key(p); /* (Report.docx and report.docx are two files on Linux) */ h.write(if cfg!(target_os = "linux") { k } else { k.to_lowercase() }.as_bytes()); d.join(format!("{:016x}.json", h.finish())) }
/// The reviews in the folder; anything else a person or a program put there is not PDFBrick's to remove.
fn ours(d: &Path) -> impl Iterator<Item = std::fs::DirEntry> { std::fs::read_dir(d).into_iter().flatten().flatten().filter(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".json")).is_some_and(|n| n.len() == 16 && n.bytes().all(|b| b.is_ascii_hexdigit()))) }
fn now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }

fn keep(d: &Path, new: &Path, from: &Path, changes: serde_json::Value, done: serde_json::Value) -> Result<(), String> {
    let hash = |p: &Path| crate::files::hash_file(p).map_err(|e| e.to_string());
    let r = Review { path: new.to_string_lossy().into(), hash: hash(new)?, from: from.to_string_lossy().into(), from_hash: hash(from)?, at: now(), changes, done };
    let b = serde_json::to_vec(&r).map_err(|e| e.to_string())?;
    if b.len() > LARGEST { return Ok(()); }
    std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&at(d, new), &b)?;
    /* the oldest go, and those nobody looked at in a month */
    let mut l: Vec<(std::time::SystemTime, PathBuf)> = ours(d).filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
    l.sort_by(|a, b| b.0.cmp(&a.0));
    for (i, (t, p)) in l.iter().enumerate() { if i >= MOST || t.elapsed().is_ok_and(|x| x.as_secs() > DAYS * 86_400) { let _ = std::fs::remove_file(p); } }
    Ok(())
}
/// The review of a file, while the file is still what the AI app left.
fn of(d: &Path, p: &Path) -> Option<Review> {
    let r: Review = serde_json::from_slice(&std::fs::read(at(d, p)).ok()?).ok()?;
    (crate::files::hash_file(p).ok()? == r.hash).then_some(r)
}
fn original(r: &Review) -> Option<Vec<u8>> { let p = Path::new(&r.from); if crate::files::hash_file(p).ok()? != r.from_hash { return None; } std::fs::read(p).ok() }
/// Takes them away: one file's, or all.
pub fn forget(p: Option<&Path>) { if let Some(d) = dir() { match p { Some(p) => { let _ = std::fs::remove_file(at(&d, p)); } None => { for e in ours(&d) { let _ = std::fs::remove_file(e.path()); } let _ = std::fs::remove_dir(&d); } } } }

/// Kept for the file a run for an AI app has just written (cli-office.ts).
pub fn keep_for(new: &Path, from: &Path, changes: serde_json::Value, done: serde_json::Value) { if let Some(d) = dir() { let _ = keep(&d, new, from, changes, done); } }
/// What the page is told: the changes, and whether the original is still there as it was.
#[tauri::command]
pub async fn review_get(path: String) -> Option<serde_json::Value> {
    crate::files::off_thread(move || Ok(dir().and_then(|d| of(&d, Path::new(&path))).map(|r| serde_json::json!({ "from": r.from, "at": r.at, "changes": r.changes, "done": r.done, "can": original(&r).is_some() })))).await.ok().flatten()
}
#[tauri::command]
pub async fn review_original(path: String) -> Result<Response, String> {
    crate::files::off_thread(move || dir().and_then(|d| of(&d, Path::new(&path))).and_then(|r| original(&r)).map(Response::new).ok_or("The original has changed or is gone.".into())).await
}
/// Reviewed: with a body, the file as the person chose it takes the place of the AI app's (which is kept as its version
/// before, like after any save); without one it stays as it is.
#[tauri::command]
pub fn review_done(request: Request<'_>) -> Result<(), String> {
    let p = request.headers().get("x-path").and_then(|v| v.to_str().ok()).ok_or("No file.").and_then(|s| crate::files::percent_decode(s).map_err(|_| "No file."))?;
    let (p, bytes) = (PathBuf::from(p), crate::files::body_bytes(&request)?);
    if crate::files::may_save(&p).is_none() || !(bytes.is_empty() || bytes.starts_with(b"PK")) { return Err("That file was not opened in PDFBrick.".into()); }
    finish(&dir().ok_or("No folder.")?, &p, &bytes)
}
fn finish(d: &Path, p: &Path, bytes: &[u8]) -> Result<(), String> {
    if of(d, p).is_none() { return Err("The file was changed since, so it was left as it is.".into()); }
    if !bytes.is_empty() { crate::kept::follow(p); crate::kept::keep(p); crate::files::write_atomic(p, bytes)?; crate::kept::saved(p); }
    let _ = std::fs::remove_file(at(d, p));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_review_belongs_to_the_file_as_the_ai_app_left_it() {
        let t = std::env::temp_dir().join(format!("pdfbrick-review-{}", std::process::id())); let _ = std::fs::remove_dir_all(&t); std::fs::create_dir_all(&t).unwrap();
        let (d, a, b) = (t.join("r"), t.join("a.docx"), t.join("b.docx")); std::fs::write(&a, "old").unwrap(); std::fs::write(&b, "new").unwrap();
        let j = serde_json::json!([1]);
        keep(&d, &b, &a, j.clone(), j.clone()).unwrap();
        let r = of(&d, &b).unwrap(); assert_eq!((original(&r).unwrap(), r.changes.clone()), (b"old".to_vec(), j.clone())); assert!(of(&d, &a).is_none());
        std::fs::write(&a, "other").unwrap(); assert!(original(&r).is_none());
        std::fs::write(&b, "saved since").unwrap(); assert!(of(&d, &b).is_none() && finish(&d, &b, b"x").is_err()); assert_eq!(std::fs::read(&b).unwrap(), b"saved since");
        keep(&d, &b, &a, j.clone(), j).unwrap(); finish(&d, &b, b"").unwrap(); assert!(of(&d, &b).is_none()); assert_eq!(std::fs::read(&b).unwrap(), b"saved since");
        std::fs::remove_dir_all(&t).unwrap();
    }
    #[test]
    fn two_files_have_two_reviews_and_only_reviews_are_removed() {
        let t = std::env::temp_dir().join(format!("pdfbrick-review-two-{}", std::process::id())); let _ = std::fs::remove_dir_all(&t); let d = t.join("r"); std::fs::create_dir_all(&d).unwrap();
        let (a, b, from) = (t.join("Report.docx"), t.join("report.docx"), t.join("from.docx")); for (p, w) in [(&a, "A"), (&b, "b"), (&from, "f")] { std::fs::write(p, w).unwrap(); }
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(60 * 86_400);
        for n in ["notes.txt", "mine.json", "0123456789abcdef.json"] { std::fs::File::create(d.join(n)).unwrap().set_modified(old).unwrap(); }
        let j = serde_json::json!([1]); keep(&d, &a, &from, j.clone(), j.clone()).unwrap(); keep(&d, &b, &from, j.clone(), j).unwrap();
        assert!(of(&d, &b).is_some()); if cfg!(target_os = "linux") { assert!(of(&d, &a).is_some()); }
        assert!(d.join("notes.txt").exists() && d.join("mine.json").exists() && !d.join("0123456789abcdef.json").exists());
        std::fs::remove_dir_all(&t).unwrap();
    }
}
