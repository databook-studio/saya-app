//! Which instruction files exist in a workspace, from a fixed list of names.

use std::path::Path;

const NAMES: [&str; 5] = [
    "AGENTS.md",
    "CLAUDE.md",
    "GEMINI.md",
    ".github/copilot-instructions.md",
    ".cursorrules",
];

/// Names from the fixed list that are regular files inside `root` (links are not followed
/// out of it).
pub fn instruction_files(root: &Path) -> Vec<String> {
    NAMES
        .iter()
        .filter(|name| {
            crate::os::canonical(root.join(name))
                .is_ok_and(|real| real.starts_with(root) && real.is_file())
        })
        .map(|name| name.to_string())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_only_the_known_files_that_exist() {
        let d = tempfile::tempdir().unwrap();
        let root = crate::os::canonical(d.path()).unwrap();
        std::fs::write(root.join("AGENTS.md"), "x").unwrap();
        std::fs::write(root.join("README.md"), "x").unwrap();
        std::fs::create_dir_all(root.join(".github")).unwrap();
        std::fs::write(root.join(".github/copilot-instructions.md"), "x").unwrap();
        assert_eq!(
            instruction_files(&root),
            ["AGENTS.md", ".github/copilot-instructions.md"]
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_link_out_of_the_folder_does_not_count() {
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(outside.path().join("a"), "x").unwrap();
        let d = tempfile::tempdir().unwrap();
        let root = crate::os::canonical(d.path()).unwrap();
        std::os::unix::fs::symlink(outside.path().join("a"), root.join("CLAUDE.md")).unwrap();
        assert!(instruction_files(&root).is_empty());
    }
}
