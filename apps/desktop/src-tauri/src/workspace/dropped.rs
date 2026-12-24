//! Files dropped on the composer. The webview reports absolute paths it was told about; this
//! side canonicalises each and keeps those inside the chat's folder as folder-relative paths.
//! Nothing here grants access to a new folder: a drop never creates a workspace root. A file
//! from elsewhere is read (its first bytes, to go with a prompt) only when this process itself
//! saw it in the window's native drop event, and only once.

use std::collections::HashSet;
use std::io::Read as _;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use super::commands::{Ws, blocking};
use crate::error::AppError;
use serde::Serialize;

/// Most paths looked at in one drop, and the longest one.
pub const MAX_PATHS: usize = 64;
const MAX_PATH_BYTES: usize = 4096;
/// Most dropped files read at once, and how much of each.
const MAX_FILES: usize = 8;
pub const MAX_HEAD_BYTES: u64 = 64 * 1024;

/// The paths of the last native drop on the app's window.
#[derive(Default)]
pub struct Seen(Mutex<Vec<String>>);

impl Seen {
    pub fn record(&self, paths: &[PathBuf]) {
        let paths = paths.iter().take(MAX_PATHS);
        if let Ok(mut seen) = self.0.lock() {
            *seen = paths.map(|p| p.to_string_lossy().into_owned()).collect();
        }
    }

    /// Those of `paths` that were really dropped; each can be claimed once.
    pub fn claim(&self, paths: &[String]) -> HashSet<String> {
        let Ok(mut seen) = self.0.lock() else {
            return HashSet::new();
        };
        let claimed: HashSet<String> = paths.iter().filter(|p| seen.contains(p)).cloned().collect();
        seen.retain(|p| !claimed.contains(p));
        claimed
    }
}

/// A dropped file that cannot be mentioned: the page decides what its bytes are.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct DroppedFile {
    pub name: String,
    pub size: u64,
    pub head: Vec<u8>,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Dropped {
    /// Folder-relative paths with `/` separators, in drop order.
    pub inside: Vec<String>,
    /// How many were neither inside the folder nor read.
    pub outside: usize,
    /// Dropped files from outside the folder (or whose path cannot be mentioned).
    pub files: Vec<DroppedFile>,
}

/// Sorts dropped absolute paths into those inside `root` (canonical) and the rest, reading
/// the files among the rest that are in `granted`.
pub fn classify(root: &Path, paths: &[String], granted: &HashSet<String>) -> Dropped {
    let mut dropped = Dropped::default();
    for raw in paths.iter().take(MAX_PATHS) {
        match relative_inside(root, raw) {
            // The engine refuses a mention of a path with whitespace: send such a file's text.
            Inside::Yes(rel) if !rel.contains(char::is_whitespace) => dropped.inside.push(rel),
            Inside::Root => {}
            Inside::Yes(_) | Inside::No => {
                let room = dropped.files.len() < MAX_FILES;
                match (room && granted.contains(raw)).then(|| read_head(raw)) {
                    Some(Some(file)) => dropped.files.push(file),
                    _ => dropped.outside += 1,
                }
            }
        }
    }
    dropped
}

/// The first bytes of a regular file; nothing for folders, pipes, devices or failures.
fn read_head(raw: &str) -> Option<DroppedFile> {
    let path = Path::new(raw);
    // Checked before opening: opening a pipe would wait for its writer.
    if !path.metadata().ok()?.is_file() {
        return None;
    }
    let file = std::fs::File::open(path).ok()?;
    let size = file.metadata().ok()?.len();
    let mut head = Vec::new();
    file.take(MAX_HEAD_BYTES).read_to_end(&mut head).ok()?;
    let name = path.file_name()?.to_string_lossy().into_owned();
    Some(DroppedFile { name, size, head })
}

enum Inside {
    Yes(String),
    /// The workspace folder itself: nothing to mention.
    Root,
    No,
}

fn relative_inside(root: &Path, raw: &str) -> Inside {
    let path = Path::new(raw);
    if raw.is_empty() || raw.len() > MAX_PATH_BYTES || raw.contains('\0') || !path.is_absolute() {
        return Inside::No;
    }
    // Canonical: `..` and symlinks are followed to their real target before the check.
    let Ok(real) = crate::os::canonical(path) else {
        return Inside::No;
    };
    let Ok(rel) = real.strip_prefix(root) else {
        return Inside::No;
    };
    let parts: Option<Vec<&str>> = rel.components().map(|c| c.as_os_str().to_str()).collect();
    match parts {
        Some(parts) if parts.is_empty() => Inside::Root,
        Some(parts) => Inside::Yes(parts.join("/")),
        None => Inside::No,
    }
}

/// Which dropped paths lie inside `cwd`, an open workspace.
#[tauri::command]
pub async fn drop_resolve(
    cwd: String,
    paths: Vec<String>,
    ws: Ws<'_>,
) -> Result<Dropped, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    let granted = ws.drops.claim(&paths);
    blocking(move || Ok(classify(&root, &paths, &granted))).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// A drop nothing was claimed from: paths only.
    fn plain(root: &Path, paths: &[String]) -> Dropped {
        classify(root, paths, &HashSet::new())
    }

    #[test]
    fn reads_outside_files_only_when_the_window_saw_them_dropped_and_once() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("work");
        fs::create_dir(&root).unwrap();
        let root = crate::os::canonical(&root).unwrap();
        let memo = dir.path().join("memo.txt");
        let secret = dir.path().join("secret.txt");
        fs::write(&memo, "hello").unwrap();
        fs::write(&secret, "no").unwrap();
        let seen = Seen::default();
        seen.record(&[memo.clone(), dir.path().to_path_buf()]);
        // A page that names a path the user did not drop gets nothing of it.
        let asked = [s(&memo), s(&secret), s(dir.path())];
        let got = classify(&root, &asked, &seen.claim(&asked));
        assert_eq!(
            got.files,
            [DroppedFile {
                name: "memo.txt".into(),
                size: 5,
                head: b"hello".to_vec()
            }]
        );
        assert_eq!(got.outside, 2);
        assert!(seen.claim(&asked).is_empty());
    }

    #[test]
    fn a_dropped_file_with_spaces_is_read_and_only_its_start() {
        let dir = tempfile::tempdir().unwrap();
        let root = crate::os::canonical(dir.path()).unwrap();
        let file = root.join("my notes.txt");
        fs::write(&file, vec![b'x'; 100_000]).unwrap();
        let seen = Seen::default();
        seen.record(std::slice::from_ref(&file));
        let asked = [s(&file)];
        let got = classify(&root, &asked, &seen.claim(&asked));
        assert!(got.inside.is_empty());
        assert_eq!(got.files[0].size, 100_000);
        assert_eq!(got.files[0].head.len() as u64, MAX_HEAD_BYTES);
    }

    fn s(path: &Path) -> String {
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn keeps_files_and_folders_inside_the_folder_as_relative_paths() {
        let dir = tempfile::tempdir().unwrap();
        let root = crate::os::canonical(dir.path()).unwrap();
        fs::create_dir_all(root.join("docs/deep")).unwrap();
        fs::write(root.join("a.txt"), "x").unwrap();
        fs::write(root.join("docs/deep/b.md"), "x").unwrap();
        let got = plain(
            &root,
            &[
                s(&root.join("a.txt")),
                s(&root.join("docs")),
                s(&root.join("docs/deep/b.md")),
            ],
        );
        assert_eq!(got.inside, ["a.txt", "docs", "docs/deep/b.md"]);
        assert_eq!(got.outside, 0);
    }

    #[test]
    fn counts_outside_missing_and_dotdot_paths_as_outside() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("work");
        fs::create_dir(&root).unwrap();
        let root = crate::os::canonical(&root).unwrap();
        let other = dir.path().join("other.txt");
        fs::write(&other, "x").unwrap();
        fs::write(root.join("in.txt"), "x").unwrap();
        let sneaky = format!("{}/../other.txt", root.display());
        let got = plain(
            &root,
            &[
                s(&other),
                sneaky,
                s(&root.join("missing.txt")),
                "relative/path".into(),
                String::new(),
                s(&root.join("in.txt")),
            ],
        );
        assert_eq!(got.inside, ["in.txt"]);
        assert_eq!(got.outside, 5);
    }

    #[cfg(unix)]
    #[test]
    fn a_symlink_that_leaves_the_folder_is_outside() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("work");
        fs::create_dir(&root).unwrap();
        let root = crate::os::canonical(&root).unwrap();
        let outside = dir.path().join("secret");
        fs::write(&outside, "s").unwrap();
        std::os::unix::fs::symlink(&outside, root.join("link")).unwrap();
        let got = plain(&root, &[s(&root.join("link"))]);
        assert!(got.inside.is_empty());
        assert_eq!(got.outside, 1);
    }

    #[test]
    fn the_folder_itself_is_not_a_mention_and_the_list_is_bounded() {
        let dir = tempfile::tempdir().unwrap();
        let root = crate::os::canonical(dir.path()).unwrap();
        let got = plain(&root, &[s(&root)]);
        assert_eq!(got, Dropped::default());
        let many: Vec<String> = (0..MAX_PATHS + 10)
            .map(|i| s(&root.join(format!("f{i}"))))
            .collect();
        let got = plain(&root, &many);
        assert_eq!(got.outside + got.inside.len(), MAX_PATHS);
        let long = "x".repeat(MAX_PATH_BYTES + 1);
        assert_eq!(plain(&root, &[long]).outside, 1);
    }
}
