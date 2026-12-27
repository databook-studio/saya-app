use std::fs;
use std::path::Path;

use super::*;

fn chats() -> (tempfile::TempDir, Chats) {
    let data = tempfile::tempdir().unwrap();
    let chats = Chats::default();
    chats.attach(data.path()).unwrap();
    (data, chats)
}

fn text(path: &Path) -> &str {
    path.to_str().unwrap()
}

#[test]
fn a_new_folder_is_empty_and_below_the_app_data() {
    let (data, chats) = chats();
    let folder = chats.create().unwrap();
    let root = crate::os::canonical(data.path()).unwrap().join("chats");
    assert_eq!(folder.parent(), Some(root.as_path()));
    assert_eq!(chats.root().unwrap(), root);
    assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
    assert_eq!(chats.own(text(&folder)).unwrap(), folder);
    assert_ne!(chats.create().unwrap(), folder);
}

#[test]
fn below_a_repository_the_folder_gets_the_placeholder() {
    let data = tempfile::tempdir().unwrap();
    fs::create_dir(data.path().join(".git")).unwrap();
    let chats = Chats::default();
    chats.attach(data.path()).unwrap();
    let folder = chats.create().unwrap();
    assert_eq!(
        fs::read_to_string(folder.join(".git")).unwrap(),
        PLACEHOLDER
    );
    assert_eq!(count(&folder), 0);
}

#[test]
fn a_repository_made_later_gets_the_placeholder_when_the_chat_is_opened() {
    let (data, chats) = chats();
    let folder = chats.create().unwrap();
    fs::create_dir(data.path().join(".git")).unwrap();
    assert!(!chats.open(text(&folder)).unwrap());
    assert_eq!(
        fs::read_to_string(folder.join(".git")).unwrap(),
        PLACEHOLDER
    );
}

#[test]
fn only_a_folder_made_here_is_accepted() {
    let (_data, chats) = chats();
    let root = chats.root().unwrap();
    let outside = tempfile::tempdir().unwrap();
    // Looks like ours, but was never made here.
    let stranger = root.join("2026-01-02-0a1b2c3d");
    fs::create_dir(&stranger).unwrap();
    let made = chats.create().unwrap();
    let nested = made.join("2026-01-02-0a1b2c3d");
    fs::create_dir(&nested).unwrap();
    for path in [&stranger, &nested, &root, &outside.path().to_path_buf()] {
        assert!(chats.own(text(path)).is_err(), "{path:?}");
        assert!(chats.open(text(path)).is_err(), "{path:?}");
        assert!(chats.remove(text(path)).is_err(), "{path:?}");
        assert!(path.exists(), "{path:?}");
    }
    let dotted = format!(
        "{}/../{}",
        text(&made),
        made.file_name().unwrap().to_str().unwrap()
    );
    assert!(chats.own(&dotted).is_err());
}

#[cfg(unix)]
#[test]
fn a_link_in_place_of_a_folder_is_refused_and_its_target_left_alone() {
    let (_data, chats) = chats();
    let folder = chats.create().unwrap();
    let outside = tempfile::tempdir().unwrap();
    fs::write(outside.path().join("precious"), "x").unwrap();
    fs::remove_dir(&folder).unwrap();
    std::os::unix::fs::symlink(outside.path(), &folder).unwrap();
    assert!(chats.own(text(&folder)).is_err());
    assert!(chats.open(text(&folder)).is_err());
    assert!(chats.remove(text(&folder)).is_err());
    assert!(outside.path().join("precious").exists());
}

#[cfg(unix)]
#[test]
fn a_link_in_place_of_the_chats_folder_is_refused() {
    let data = tempfile::tempdir().unwrap();
    let outside = tempfile::tempdir().unwrap();
    std::os::unix::fs::symlink(outside.path(), data.path().join("chats")).unwrap();
    let chats = Chats::default();
    assert!(chats.attach(data.path()).is_err());
    assert!(chats.create().is_err());
}

#[test]
fn a_folder_that_has_gone_is_put_back_empty_and_stays_marked() {
    let (data, chats) = chats();
    let folder = chats.create().unwrap();
    assert!(!chats.open(text(&folder)).unwrap());
    fs::remove_dir_all(&folder).unwrap();
    assert!(chats.open(text(&folder)).unwrap());
    assert!(folder.join(GONE).exists());
    assert_eq!(count(&folder), 0);
    // After a restart too, so that the engine can still list and read the chat.
    fs::remove_dir_all(&folder).unwrap();
    let again = Chats::default();
    again.attach(data.path()).unwrap();
    assert!(folder.join(GONE).exists());
    assert!(again.open(text(&folder)).unwrap());
}

#[test]
fn removing_takes_the_files_and_the_record() {
    let (data, chats) = chats();
    let folder = chats.create().unwrap();
    fs::write(folder.join("a.txt"), "x").unwrap();
    chats.remove(text(&folder)).unwrap();
    assert!(!folder.exists());
    let again = Chats::default();
    again.attach(data.path()).unwrap();
    assert!(!folder.exists(), "a removed folder is not put back");
}

#[test]
fn counting_leaves_out_what_the_app_put_there() {
    let (_data, chats) = chats();
    let folder = chats.create().unwrap();
    fs::write(folder.join(".git"), PLACEHOLDER).unwrap();
    fs::write(folder.join(".DS_Store"), "x").unwrap();
    assert_eq!(count(&folder), 0);
    fs::write(folder.join("a.txt"), "x").unwrap();
    fs::create_dir_all(folder.join("sub/deeper")).unwrap();
    fs::write(folder.join("sub/deeper/b.txt"), "x").unwrap();
    assert_eq!(count(&folder), 2);
}

#[test]
fn saving_copies_the_files_and_writes_over_nothing() {
    let (_data, chats) = chats();
    let folder = chats.create().unwrap();
    fs::write(folder.join("a.txt"), "new").unwrap();
    fs::write(folder.join(".git"), PLACEHOLDER).unwrap();
    fs::create_dir(folder.join("sub")).unwrap();
    fs::write(folder.join("sub/b.txt"), "bee").unwrap();
    let to = tempfile::tempdir().unwrap();
    fs::write(to.path().join("a.txt"), "old").unwrap();
    let saved = save(&folder, to.path(), &chats.root().unwrap()).unwrap();
    assert_eq!((saved.copied, saved.kept, saved.skipped), (1, 1, 0));
    assert_eq!(fs::read_to_string(to.path().join("a.txt")).unwrap(), "old");
    assert_eq!(
        fs::read_to_string(to.path().join("sub/b.txt")).unwrap(),
        "bee"
    );
    assert!(!to.path().join(".git").exists());
}

#[cfg(unix)]
#[test]
fn saving_follows_no_link_on_either_side() {
    let (_data, chats) = chats();
    let folder = chats.create().unwrap();
    let outside = tempfile::tempdir().unwrap();
    fs::write(outside.path().join("secret"), "s").unwrap();
    std::os::unix::fs::symlink(outside.path().join("secret"), folder.join("link")).unwrap();
    fs::create_dir(folder.join("sub")).unwrap();
    fs::write(folder.join("sub/b.txt"), "bee").unwrap();
    let to = tempfile::tempdir().unwrap();
    std::os::unix::fs::symlink(outside.path(), to.path().join("sub")).unwrap();
    let saved = save(&folder, to.path(), &chats.root().unwrap()).unwrap();
    assert_eq!((saved.copied, saved.kept, saved.skipped), (0, 0, 2));
    assert!(!to.path().join("link").exists());
    assert!(!outside.path().join("b.txt").exists());
}

#[test]
fn saving_into_the_chats_folder_is_refused() {
    let (_data, chats) = chats();
    let folder = chats.create().unwrap();
    let other = chats.create().unwrap();
    let root = chats.root().unwrap();
    for to in [&folder, &other, &root] {
        assert!(save(&folder, to, &root).is_err(), "{to:?}");
    }
}
