use super::*;

#[test]
fn ignored_files_that_are_not_rebuilt_are_named() {
    let f = fixture();
    let made = f.make("ignored");
    let path = PathBuf::from(&made.path);
    fs::write(
        path.join(".gitignore"),
        "*.env\nnode_modules/\nweb/target/\ndata/\n*.log\n",
    )
    .unwrap();
    git(&path, &["add", "."]);
    git(&path, &["commit", "-q", "-m", "ignore"]);
    for dir in ["node_modules/x", "web/target", "data"] {
        fs::create_dir_all(path.join(dir)).unwrap();
        fs::write(path.join(dir).join("f"), "x").unwrap();
    }
    for name in ["secrets.env", "a.log", "b.log", "c.log"] {
        fs::write(path.join(name), "x").unwrap();
    }
    let held = holds(&path, &f.records).unwrap();
    assert_eq!(held.changed_files, 0);
    assert_eq!(held.ignored, ["a.log", "b.log", "c.log"]);
    assert_eq!(
        held.ignored_more, 2,
        "data/ and secrets.env; nothing that is rebuilt"
    );
    assert_eq!(
        ignored_text(&held),
        "Removing the copy also deletes files Git ignores in it: a.log, b.log, c.log and 2 more."
    );
}
