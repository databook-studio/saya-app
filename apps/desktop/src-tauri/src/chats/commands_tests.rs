use std::fs;
use std::time::{Duration, Instant};

use super::super::APPROVAL;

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

#[test]
fn a_delete_answered_once_is_not_asked_again() {
    let (_data, chats, folder) = one_chat();
    let file = std::path::Path::new(&folder).join("a.txt");
    fs::write(&file, "x").unwrap();
    let answer = confirm_with(&chats, &folder, |_, _| Outcome::Deleted);
    assert_eq!(answer.unwrap(), Confirmed::Delete);
    assert!(file.exists(), "asking removes nothing");
    let outcome = delete_with(&chats, &folder, |_, _| panic!("already answered"));
    assert_eq!(outcome.unwrap(), Outcome::Deleted);
    assert!(!file.exists());
}

#[test]
fn only_a_delete_answer_stands_and_a_new_question_takes_it_back() {
    let (_data, chats, folder) = one_chat();
    fs::write(std::path::Path::new(&folder).join("a.txt"), "x").unwrap();
    confirm_with(&chats, &folder, |_, _| Outcome::Deleted).unwrap();
    for (answer, told) in [
        (Outcome::Kept, Confirmed::Keep),
        (Outcome::Cancelled, Confirmed::Cancel),
    ] {
        let said = confirm_with(&chats, &folder, |_, _| answer);
        assert_eq!(said.unwrap(), told);
        let mut asked = false;
        delete_with(&chats, &folder, |_, _| {
            asked = true;
            Outcome::Cancelled
        })
        .unwrap();
        assert!(asked, "{answer:?}");
    }
}

#[test]
fn an_answer_is_spent_by_one_removal_and_runs_out() {
    let (_data, chats, folder) = one_chat();
    fs::write(std::path::Path::new(&folder).join("a.txt"), "x").unwrap();
    chats.approve_at(&folder, Instant::now() - APPROVAL - Duration::from_secs(1));
    assert!(!chats.take_approval(&folder), "too old");
    chats.approve_at(&folder, Instant::now());
    assert!(chats.take_approval(&folder));
    assert!(!chats.take_approval(&folder), "spent");
}

#[test]
fn an_empty_folder_needs_no_question_to_confirm() {
    let (_data, chats, folder) = one_chat();
    let said = confirm_with(&chats, &folder, |_, _| panic!("must not ask"));
    assert_eq!(said.unwrap(), Confirmed::Empty);
    assert!(std::path::Path::new(&folder).exists());
}

#[test]
fn the_question_for_good_says_the_chat_goes() {
    let text = question_for_good("Fix the roof", 2, "/some/where", false);
    assert!(text.starts_with("\"Fix the roof\" and its history are deleted for good."));
    assert!(text.contains("holds 2 files.") && text.contains("/some/where"));
    assert!(!text.contains("Reminders"));
    let set = question_for_good("Fix the roof", 2, "/some/where", true);
    assert!(set.contains("Reminders it set stay."));
    // A title is the model's text: it stays on its line, and short.
    let text = question_for_good(&format!("a\nb{}", "x".repeat(500)), 1, "/p", false);
    assert!(!text.lines().next().unwrap().is_empty() && !text.contains("a\nb"));
    assert!(text.lines().next().unwrap().len() < 200);
    assert!(question_for_good("", 1, "/p", false).starts_with("The chat and its history"));
}
