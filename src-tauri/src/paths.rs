// Paths as PDFBrick writes and judges them: said without Windows' long form, and told by their spelling alone whether they
// lead to another computer.

/// A resolved path as it is usually written (C:\a.pdf, not \\?\C:\a.pdf); a very long one keeps the form it needs.
pub(crate) fn usual(p: &std::path::Path) -> String {
    let s = p.to_string_lossy().into_owned();
    if !cfg!(windows) || s.len() >= 250 { return s; }
    if let Some(r) = s.strip_prefix(r"\\?\UNC\") { format!(r"\\{r}") } else { s.strip_prefix(r"\\?\").map(String::from).unwrap_or(s) }
}
/// A path to another computer or a device (\\server\share, \\?\UNC\…, \\.\…), told by its spelling alone.
pub(crate) fn network(p: &str) -> bool {
    let s = p.replace('/', "\\");
    let Some(rest) = s.strip_prefix("\\\\") else { return false };
    let drive = rest.strip_prefix("?\\").is_some_and(|r| { let b = r.as_bytes(); b.len() > 2 && b[0].is_ascii_alphabetic() && b[1] == b':' && b[2] == b'\\' });
    !drive
}
/// Whether a path is inside a folder as both are written (a folder on a network the person did choose): no "..".
pub(crate) fn spelled_in(p: &str, folder: &str) -> bool {
    let norm = |s: &str| { let s = s.replace('/', "\\").to_lowercase(); s.strip_prefix("\\\\?\\unc\\").map(|r| format!("\\\\{r}")).unwrap_or(s) };
    let (p, f) = (norm(p), norm(folder));
    !p.split('\\').any(|x| x == "..") && p.starts_with(&format!("{}\\", f.trim_end_matches('\\')))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_path_to_another_computer_is_refused_before_it_is_looked_up() {
        for p in [r"\\evil.example\x\a.pdf", "//evil.example/x/a.pdf", r"\/evil.example\x", r"\\evil@SSL\DavWWWRoot\a.pdf", r"\\?\UNC\evil\x\a.pdf", r"\\.\pipe\x", r"\\?\GLOBALROOT\Device\x", "//?/unc/evil/x"] { assert!(network(p), "{p}"); }
        for p in [r"C:\Docs\a.pdf", r"\\?\C:\Docs\a.pdf", "/home/x/a.pdf", r"C:\a\\b.pdf"] { assert!(!network(p), "{p}"); }
        /* a folder on a network the person chose still works, and nothing beside it */
        let f = r"\\nas\share\Docs";
        for p in [r"\\nas\share\Docs\a.pdf", r"//NAS/share/docs/b/a.pdf", r"\\?\UNC\nas\share\Docs\a.pdf"] { assert!(spelled_in(p, f), "{p}"); }
        for p in [r"\\nas\share\Docs2\a.pdf", r"\\nas\share\Docs\..\x.pdf", r"\\evil\share\Docs\a.pdf", r"\\nas\share\Docs"] { assert!(!spelled_in(p, f), "{p}"); }
    }
}
