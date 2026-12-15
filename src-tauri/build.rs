fn main() {
    // the app's identifier, with a --config override (a test build with its own settings) taken into account: files
    // kept outside Tauri's own folders (the AI switch, which the separate `pdfbrick mcp` process reads too) follow it,
    // so a test build never changes the installed app's settings
    println!("cargo:rerun-if-env-changed=TAURI_CONFIG");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    let from = |s: &str| -> Option<String> {
        let at = s.find("\"identifier\"")?;
        let rest = &s[at + 12..];
        let rest = &rest[rest.find('"')? + 1..];
        Some(rest[..rest.find('"')?].to_string())
    };
    let ident = std::env::var("TAURI_CONFIG").ok().and_then(|c| from(&c))
        .or_else(|| std::fs::read_to_string("tauri.conf.json").ok().and_then(|c| from(&c)))
        .filter(|i| !i.is_empty() && i.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-'))
        .unwrap_or_else(|| "io.github.adeeb111.pdfbrick".into());
    println!("cargo:rustc-env=PDFBRICK_IDENT={ident}");
    tauri_build::build()
}
