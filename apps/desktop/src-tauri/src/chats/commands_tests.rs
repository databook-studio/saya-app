use std::fs;

use super::*;

fn one_chat() -> (tempfile::TempDir, Chats, String) {
    let data = tempfile::tempdir().unwrap();
    let chats = Chats::default();
    chats.attach(data.path()).unwrap();
    let folder = chats.create().unwrap().to_string_lossy().into_owned();
    (data, chats, folder)
}

#[test]
fn an_empty_folder_goes_without_a_question() {
    let (_data, chats, folder) = one_chat();
    let outcome = delete_with(&chats, &folder, |_, _| panic!("must not ask"));
    assert_eq!(outcome.unwrap(), Outcome::Deleted);
    assert!(!std::path::Path::new(&folder).exists());
}

#[test]
fn a_folder_with_files_goes_only_on_delete() {
    for (answer, stays) in [
        (Outcome::Kept, true),
        (Outcome::Cancelled, true),
        (Outcome::Deleted, false),
    ] {
        let (_data, chats, folder) = one_chat();
        let file = std::path::Path::new(&folder).join("a.txt");
        fs::write(&file, "x").unwrap();
        let outcome = delete_with(&chats, &folder, |files, path| {
            assert_eq!((files, path), (1, folder.as_str()));
            answer
        });
        assert_eq!(outcome.unwrap(), answer);
        assert_eq!(file.exists(), stays, "{answer:?}");
    }
}

#[test]
fn the_question_names_the_number_and_the_place() {
    assert!(question(1, "/x").contains("holds 1 file."));
    let many = question(3, "/some/where");
    assert!(many.contains("holds 3 files.") && many.contains("/some/where"));
}

#[test]
fn only_the_named_buttons_do_anything() {
    let custom = |s: &str| MessageDialogResult::Custom(s.into());
    assert_eq!(answered(&custom(DELETE)), Outcome::Deleted);
    assert_eq!(answered(&custom(KEEP)), Outcome::Kept);
    for other in [
        custom("Cancel"),
        MessageDialogResult::Cancel,
        MessageDialogResult::Ok,
    ] {
        assert_eq!(answered(&other), Outcome::Cancelled, "{other:?}");
    }
}
