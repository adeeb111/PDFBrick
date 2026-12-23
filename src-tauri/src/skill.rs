// The skill file that teaches an AI app on this PC to use PDFBrick (skills/pdfbrick/SKILL.md), put in place from Settings ▸
// Intelligence by a button and taken away by one. Two places cover the apps that read skills: Claude Code's own, and the
// one the others share (Codex, Cursor, Gemini CLI). Nothing is written unless the person presses; a file there that is not
// PDFBrick's is never touched. `pdfbrick skill` prints it.
use std::path::{Path, PathBuf};

const SKILL: &str = include_str!("../../skills/pdfbrick/SKILL.md");
/// What tells PDFBrick's own file from one somebody else wrote.
const OURS: &str = "\nname: pdfbrick\n";

pub fn text() -> String { SKILL.replace("\r\n", "\n").replace("{{EXE}}", &crate::store::exe_for_others()) }
fn place(home: &Path, app: &str) -> Option<PathBuf> {
    Some(home.join(match app { "claude" => ".claude", "agents" => ".agents", _ => return None }).join("skills").join("pdfbrick"))
}
/// "none", "here", "old" (another version's) or "other" (not PDFBrick's).
fn state(dir: &Path, now: &str) -> &'static str {
    let f = dir.join("SKILL.md");
    match std::fs::symlink_metadata(&f) {
        Err(_) => "none",
        Ok(m) if !m.is_file() || m.len() > 1 << 20 => "other",
        Ok(_) => match std::fs::read_to_string(&f) { Ok(s) if s == now => "here", Ok(s) if s.contains(OURS) => "old", _ => "other" },
    }
}
fn put(dir: &Path, now: &str) -> Result<(), String> {
    if state(dir, now) == "other" { return Err("There is a file there that isn't PDFBrick's, so it was left as it is.".into()); }
    std::fs::create_dir_all(dir).map_err(|e| format!("The folder could not be made: {e}"))?;
    /* (a folder that is a link leads somewhere the person did not choose here) */
    if std::fs::symlink_metadata(dir).map_or(true, |m| !m.is_dir()) { return Err("There is a link in its place, so nothing was written.".into()); }
    crate::files::write_atomic(&dir.join("SKILL.md"), now.as_bytes())
}
fn take(dir: &Path, now: &str) -> Result<(), String> {
    match state(dir, now) { "none" => return Ok(()), "other" => return Err("There is a file there that isn't PDFBrick's, so it was left as it is.".into()), _ => {} }
    std::fs::remove_file(dir.join("SKILL.md")).map_err(|e| format!("It could not be removed: {e}"))?;
    /* (only when nothing else is in it) */
    let _ = std::fs::remove_dir(dir);
    Ok(())
}
fn dir(app: &tauri::AppHandle, id: &str) -> Result<PathBuf, String> {
    use tauri::Manager;
    let home = app.path().home_dir().map_err(|_| "Your user folder was not found.".to_string())?;
    place(&home, id).ok_or_else(|| "No such app.".to_string())
}
/// Where the skill stands for one app: none, here, old or other.
#[tauri::command]
pub fn skill_state(app: tauri::AppHandle, id: String) -> Result<String, String> { Ok(state(&dir(&app, &id)?, &text()).into()) }
/// Puts it in place (`on`) or takes it away.
#[tauri::command]
pub fn skill_set(app: tauri::AppHandle, id: String, on: bool) -> Result<(), String> { let d = dir(&app, &id)?; if on { put(&d, &text()) } else { take(&d, &text()) } }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn it_is_put_in_place_renewed_and_taken_away_and_another_file_is_left_alone() {
        let home = std::env::temp_dir().join(format!("pdfbrick-skill-{}", std::process::id())); let _ = std::fs::remove_dir_all(&home);
        let d = place(&home, "claude").unwrap(); assert!(place(&home, "../x").is_none());
        std::fs::create_dir_all(&home).unwrap();
        assert_eq!(state(&d, SKILL), "none"); put(&d, SKILL).unwrap(); assert_eq!(state(&d, SKILL), "here");
        std::fs::write(d.join("SKILL.md"), "---\nname: pdfbrick\n---\nolder").unwrap(); assert_eq!(state(&d, SKILL), "old");
        put(&d, SKILL).unwrap(); take(&d, SKILL).unwrap(); assert!(!d.exists()); take(&d, SKILL).unwrap();
        std::fs::create_dir_all(&d).unwrap(); std::fs::write(d.join("SKILL.md"), "mine").unwrap();
        assert!(put(&d, SKILL).is_err() && take(&d, SKILL).is_err()); assert_eq!(std::fs::read_to_string(d.join("SKILL.md")).unwrap(), "mine");
        std::fs::remove_dir_all(&home).unwrap();
    }
    #[test]
    fn it_says_where_the_program_is() { let t = text(); assert!(t.contains(OURS) && !t.contains("{{") && t.starts_with("---\n")); }
}
