use super::*;
use std::fs;

/// A drop nothing was claimed from: paths only.
fn plain(root: &Path, paths: &[String]) -> Dropped {
    classify(Some(root), paths, &HashSet::new(), None)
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
    let got = classify(Some(&root), &asked, &seen.claim(&asked), None);
    assert_eq!(
        got.files,
        [DroppedFile {
            name: "memo.txt".into(),
            size: 5,
            head: b"hello".to_vec(),
            data: None
        }]
    );
    assert_eq!(got.outside, 2);
    assert!(seen.claim(&asked).is_empty());
}

#[test]
fn a_chat_with_no_folder_yet_has_nothing_inside() {
    let dir = tempfile::tempdir().unwrap();
    let chats = crate::os::canonical(dir.path()).unwrap();
    let other = chats.join("2026-01-02-0a1b2c3d");
    fs::create_dir(&other).unwrap();
    let file = other.join("report.csv");
    fs::write(&file, "a,b").unwrap();
    let seen = Seen::default();
    seen.record(std::slice::from_ref(&file));
    let asked = [s(&file), s(&other)];
    // Another chat's file is sent with the message, like any file from elsewhere.
    let got = sort(&chats, Some(&chats), &asked, &seen.claim(&asked), None);
    assert!(got.inside.is_empty(), "{:?}", got.inside);
    assert_eq!(got.files[0].head, b"a,b");
    assert_eq!(got.outside, 1);
    // One the window did not see dropped is still not read.
    let got = sort(&chats, Some(&chats), &asked, &HashSet::new(), None);
    assert_eq!((got.files.len(), got.outside), (0, 2));
    // A chat that has its folder keeps mentioning what is in it.
    let got = sort(&other, Some(&chats), &[s(&file)], &HashSet::new(), None);
    assert_eq!(got.inside, ["report.csv"]);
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
    let got = classify(Some(&root), &asked, &seen.claim(&asked), None);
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
