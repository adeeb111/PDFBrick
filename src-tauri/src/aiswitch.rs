// The AI switch (the top of Ask, and Settings ▸ Intelligence): Off, Ask (PDFBrick's own offline helper and Writing
// Assistant), or the person's agent (MCP: Claude Desktop, VS Code and others using PDFBrick's tools). Off stops all of it.
// With the agent chosen Ask stays and answers offline: no text goes to a model (ai.rs). Any other choice stops the agent. Kept in a small file in PDFBrick's settings
// folder, which command-line runs read too; the door for AI apps (agents.rs) opens and closes with it.

use std::path::PathBuf;

/// Where the switch is kept: the same folder the app keeps its settings in (Tauri's app config folder).
pub fn file() -> Option<PathBuf> {
    let base = if cfg!(windows) { std::env::var_os("APPDATA").map(PathBuf::from) }
        else if cfg!(target_os = "macos") { std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library").join("Application Support")) }
        else { std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|p| p.is_absolute()).or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config"))) };
    /* the build's own identifier (build.rs): a test build keeps its own switch */
    base.map(|b| b.join(env!("PDFBRICK_IDENT")).join("ai-switch"))
}

/// "off", "ask" or "mcp"; "off" when it was never set or cannot be read, as the page shows it while Ask is muted
/// (src/ai/switch.ts): nothing is sent to a model until the switch is moved.
pub fn mode() -> String {
    let m = file().and_then(|f| std::fs::read_to_string(f).ok()).map(|s| s.trim().to_string()).unwrap_or_default();
    if matches!(m.as_str(), "off" | "ask" | "mcp") { m } else { "off".into() }
}

#[tauri::command]
pub fn ai_switch_get() -> String { mode() }

#[tauri::command(async)]
pub fn ai_switch_set(app: tauri::AppHandle, mode: String) -> Result<(), String> {
    let was = self::mode();
    keep(&mode)?;
    /* (the door that could not be opened is said, and the switch goes back: it never shows an agent let in that is not) */
    crate::agents::follow_switch(&app).inspect_err(|_| { let _ = keep(&was); })
}
fn keep(mode: &str) -> Result<(), String> {
    if !matches!(mode, "off" | "ask" | "mcp") { return Err("not a switch position".into()); }
    let f = file().ok_or("no settings folder")?;
    if let Some(d) = f.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    /* whole or not at all: a crash mid-write must not turn a choice back into the default */
    crate::files::write_atomic(&f, mode.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn kept_in_a_file_command_line_runs_read() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-aiswitch-{}", std::process::id()));
        for v in ["APPDATA", "HOME", "XDG_CONFIG_HOME"] { std::env::set_var(v, &dir); }
        assert_eq!(mode(), "off");
        keep("ask").unwrap();
        assert_eq!(mode(), "ask");
        keep("off").unwrap();
        assert_eq!(mode(), "off");
        keep("mcp").unwrap();
        assert_eq!(ai_switch_get(), "mcp");
        assert!(keep("everything").is_err());
        std::fs::write(file().unwrap(), "nonsense").unwrap();
        assert_eq!(mode(), "off");
        let _ = std::fs::remove_dir_all(dir);
    }
    #[test]
    fn kept_under_the_builds_own_identifier() {
        /* a plain build is the installed app's; a test build (tauri --config with another identifier) keeps its own */
        if std::env::var("TAURI_CONFIG").is_err() { assert_eq!(env!("PDFBRICK_IDENT"), "io.github.adeeb111.pdfbrick"); }
        let f = file().unwrap();
        assert!(f.parent().unwrap().ends_with(env!("PDFBRICK_IDENT")), "{f:?}");
    }
}
