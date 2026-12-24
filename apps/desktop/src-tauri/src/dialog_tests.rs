use std::fs;
use std::path::Path;

/// Every file of the app's own source that builds a dialog for itself.
fn builders(dir: &Path, found: &mut Vec<String>) {
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            builders(&path, found);
            continue;
        }
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        let code = fs::read_to_string(&path).unwrap();
        if !name.starts_with("dialog") && code.contains(".dialog()") {
            found.push(name);
        }
    }
}

/// An unowned dialog can end up behind the window, which then looks dead.
#[test]
fn every_native_dialog_is_built_here_where_it_gets_its_owner() {
    let mut found = Vec::new();
    builders(
        &Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
        &mut found,
    );
    assert_eq!(found, Vec::<String>::new());
}
