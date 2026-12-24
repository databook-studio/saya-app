//! Read-only views of a workspace folder: one directory level, one file, a fuzzy name search.
//! All walking honours `.gitignore` and skips `.git`, `node_modules` and `target`.

use std::fs::File;
use std::io::Read as _;
use std::path::Path;
use std::time::{Duration, Instant};

use ignore::WalkBuilder;
use serde::Serialize;

use crate::error::AppError;

pub const MAX_ENTRIES: usize = 500;
pub const MAX_FILE_BYTES: u64 = 1024 * 1024;
pub const MAX_WALKED: usize = 20_000;
pub const MAX_RESULTS: usize = 200;
pub const SEARCH_BUDGET: Duration = Duration::from_secs(2);

const SKIPPED: [&str; 3] = [".git", "node_modules", "target"];

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Entry {
    pub name: String,
    pub dir: bool,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Listing {
    pub entries: Vec<Entry>,
    pub truncated: bool,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Content {
    Text { text: String, size: u64 },
    Binary { size: u64 },
    TooLarge { size: u64 },
}

fn walker(dir: &Path) -> WalkBuilder {
    let mut builder = WalkBuilder::new(dir);
    builder
        .hidden(false)
        .require_git(false)
        .follow_links(false)
        .filter_entry(|e| !SKIPPED.iter().any(|s| e.file_name() == *s));
    builder
}

/// One directory level (dirs first, then by name), at most `MAX_ENTRIES`. Symlinks are
/// left out: they could point outside the workspace.
pub fn list_dir(dir: &Path) -> Listing {
    let mut entries = Vec::new();
    let mut truncated = false;
    for item in walker(dir).max_depth(Some(1)).build().flatten() {
        if item.depth() == 0 {
            continue;
        }
        let Some(kind) = item.file_type() else {
            continue;
        };
        if kind.is_symlink() || !(kind.is_dir() || kind.is_file()) {
            continue;
        }
        if entries.len() >= MAX_ENTRIES {
            truncated = true;
            break;
        }
        entries.push(Entry {
            name: item.file_name().to_string_lossy().into_owned(),
            dir: kind.is_dir(),
        });
    }
    entries.sort_by(|a, b| {
        b.dir
            .cmp(&a.dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Listing { entries, truncated }
}

/// A text file up to 1 MiB. Anything with a NUL byte or invalid UTF-8 is "binary".
pub fn read_file(path: &Path) -> Result<Content, AppError> {
    let io = |_| AppError::Workspace("could not read the file".into());
    let file = File::open(path).map_err(io)?;
    let meta = file.metadata().map_err(io)?;
    if !meta.is_file() {
        return Err(AppError::Workspace("not a file".into()));
    }
    let size = meta.len();
    if size > MAX_FILE_BYTES {
        return Ok(Content::TooLarge { size });
    }
    let mut bytes = Vec::with_capacity(size as usize);
    file.take(MAX_FILE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(io)?;
    if bytes.contains(&0) {
        return Ok(Content::Binary { size });
    }
    Ok(match String::from_utf8(bytes) {
        Ok(text) => Content::Text { text, size },
        Err(_) => Content::Binary { size },
    })
}

/// Fuzzy score: a subsequence match of `query` in `path` (case-insensitive). Higher is
/// better; None means no match. Basename hits, consecutive runs and short paths win.
pub fn score(path: &str, query: &str) -> Option<i64> {
    let hay: Vec<char> = path.to_lowercase().chars().collect();
    let base_start = path.rfind('/').map_or(0, |i| path[..=i].chars().count());
    let mut total = 0i64;
    let mut at = 0usize;
    let mut last: Option<usize> = None;
    for q in query.to_lowercase().chars().filter(|c| !c.is_whitespace()) {
        let found = hay[at..].iter().position(|c| *c == q)? + at;
        total += 10;
        if last.is_some_and(|l| l + 1 == found) {
            total += 15;
        }
        if found >= base_start {
            total += 8;
        }
        if found == 0 || matches!(hay[found - 1], '/' | '_' | '-' | '.' | ' ') {
            total += 12;
        }
        last = Some(found);
        at = found + 1;
    }
    Some(total * 4 - hay.len() as i64)
}

/// Workspace-relative file paths matching `query`, best first. Bounded by file count,
/// result count and time.
pub fn search(root: &Path, query: &str, limit: usize) -> Vec<String> {
    let limit = limit.clamp(1, MAX_RESULTS);
    let started = Instant::now();
    let mut hits: Vec<(i64, String)> = Vec::new();
    let mut walked = 0usize;
    for item in walker(root).build().flatten() {
        if item.file_type().is_none_or(|t| !t.is_file()) {
            continue;
        }
        walked += 1;
        if walked > MAX_WALKED || (walked.is_multiple_of(256) && started.elapsed() > SEARCH_BUDGET)
        {
            break;
        }
        let Ok(rel) = item.path().strip_prefix(root) else {
            continue;
        };
        let rel = rel.to_string_lossy().replace('\\', "/");
        let ranked = if query.trim().is_empty() {
            Some(-(rel.len() as i64))
        } else {
            score(&rel, query)
        };
        if let Some(s) = ranked {
            hits.push((s, rel));
        }
    }
    hits.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    hits.into_iter().take(limit).map(|(_, p)| p).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn tree() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        fs::create_dir_all(p.join("src/deep")).unwrap();
        fs::create_dir_all(p.join("node_modules/x")).unwrap();
        fs::create_dir_all(p.join("target")).unwrap();
        fs::create_dir_all(p.join(".git")).unwrap();
        fs::write(p.join(".gitignore"), "ignored.log\n").unwrap();
        fs::write(p.join("ignored.log"), "x").unwrap();
        fs::write(p.join("README.md"), "hi").unwrap();
        fs::write(p.join("src/main.rs"), "fn main() {}").unwrap();
        fs::write(p.join("src/deep/mod_file.rs"), "").unwrap();
        fs::write(p.join("node_modules/x/i.js"), "").unwrap();
        fs::write(p.join("target/o"), "").unwrap();
        d
    }

    #[test]
    fn lists_one_level_dirs_first_skipping_noise_and_ignored() {
        let d = tree();
        let names: Vec<_> = list_dir(d.path())
            .entries
            .into_iter()
            .map(|e| (e.name, e.dir))
            .collect();
        assert_eq!(
            names,
            vec![
                ("src".to_string(), true),
                (".gitignore".to_string(), false),
                ("README.md".to_string(), false)
            ]
        );
    }

    #[test]
    fn a_directory_listing_is_capped() {
        let d = tempfile::tempdir().unwrap();
        for i in 0..(MAX_ENTRIES + 20) {
            fs::write(d.path().join(format!("f{i}")), "").unwrap();
        }
        let listing = list_dir(d.path());
        assert_eq!(listing.entries.len(), MAX_ENTRIES);
        assert!(listing.truncated);
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_are_not_listed() {
        let d = tree();
        std::os::unix::fs::symlink("/etc", d.path().join("etc_link")).unwrap();
        assert!(
            list_dir(d.path())
                .entries
                .iter()
                .all(|e| e.name != "etc_link")
        );
    }

    #[test]
    fn reads_text_flags_binary_and_oversize() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        fs::write(p.join("t.txt"), "héllo\n").unwrap();
        fs::write(p.join("b.bin"), [1u8, 0, 2]).unwrap();
        fs::write(p.join("bad.txt"), [0xffu8, 0xfe, 0x41]).unwrap();
        fs::write(p.join("big.txt"), vec![b'a'; MAX_FILE_BYTES as usize + 1]).unwrap();
        fs::write(p.join("edge.txt"), vec![b'a'; MAX_FILE_BYTES as usize]).unwrap();
        assert_eq!(
            read_file(&p.join("t.txt")).unwrap(),
            Content::Text {
                text: "héllo\n".into(),
                size: 7
            }
        );
        assert_eq!(
            read_file(&p.join("b.bin")).unwrap(),
            Content::Binary { size: 3 }
        );
        assert_eq!(
            read_file(&p.join("bad.txt")).unwrap(),
            Content::Binary { size: 3 }
        );
        assert!(matches!(
            read_file(&p.join("big.txt")).unwrap(),
            Content::TooLarge { .. }
        ));
        assert!(matches!(
            read_file(&p.join("edge.txt")).unwrap(),
            Content::Text { .. }
        ));
        assert!(read_file(p).is_err());
    }

    #[test]
    fn search_is_fuzzy_bounded_and_respects_ignore_rules() {
        let d = tree();
        assert_eq!(search(d.path(), "mainrs", 10), vec!["src/main.rs"]);
        assert_eq!(search(d.path(), "MF", 10), vec!["src/deep/mod_file.rs"]);
        assert!(search(d.path(), "ignored", 10).is_empty());
        assert!(search(d.path(), "i.js", 10).is_empty());
        assert!(search(d.path(), "zzz", 10).is_empty());
        assert_eq!(search(d.path(), "", 2).len(), 2);
        assert_eq!(search(d.path(), "", 0).len(), 1);
    }

    #[test]
    fn search_prefers_basename_and_short_paths() {
        assert!(score("src/main.rs", "main") > score("domain/other.rs", "main"));
        assert!(score("a.rs", "a") > score("very/long/path/a.rs", "a"));
    }
}
