use super::*;
use crate::workspace::guard::Roots;

#[test]
fn roots_survive_a_restart_without_a_prompt() {
    let data = tempfile::tempdir().unwrap();
    let folder = tempfile::tempdir().unwrap();
    let file = data.path().join("nested/workspaces.json");
    let first = Roots::default();
    first.attach(file.clone());
    first.grant(folder.path()).unwrap();
    let second = Roots::default();
    second.attach(file);
    assert!(second.is_root(folder.path()));
    assert!(second.workspace(folder.path().to_str().unwrap()).is_ok());
}

#[test]
fn a_corrupt_file_or_vanished_folders_load_as_nothing() {
    let data = tempfile::tempdir().unwrap();
    let file = data.path().join("w.json");
    fs::write(&file, "not json").unwrap();
    assert!(load(&file).is_empty());
    fs::write(&file, r#"["/definitely/not/here","/"]"#).unwrap();
    assert!(load(&file).is_empty());
    assert!(load(&data.path().join("missing.json")).is_empty());
}

#[test]
fn the_list_is_capped_and_oldest_roots_drop_first() {
    let data = tempfile::tempdir().unwrap();
    let base = tempfile::tempdir().unwrap();
    let file = data.path().join("w.json");
    let roots = Roots::default();
    roots.attach(file.clone());
    let dirs: Vec<_> = (0..MAX_ROOTS + 3)
        .map(|i| {
            let d = base.path().join(format!("d{i}"));
            fs::create_dir(&d).unwrap();
            roots.grant(&d).unwrap();
            d
        })
        .collect();
    assert!(!roots.is_root(&dirs[0]));
    assert!(roots.is_root(&dirs[MAX_ROOTS + 2]));
    assert_eq!(load(&file).len(), MAX_ROOTS);
}

#[test]
fn saving_leaves_no_temp_file_behind() {
    let data = tempfile::tempdir().unwrap();
    let folder = tempfile::tempdir().unwrap();
    let file = data.path().join("w.json");
    save(&file, &[folder.path().canonicalize().unwrap()]);
    assert!(file.exists() && !data.path().join("w.json.tmp").exists());
}
