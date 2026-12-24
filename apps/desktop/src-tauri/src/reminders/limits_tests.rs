use std::fs;

use super::tests::{rig, wish};
use super::*;
use crate::reminders::item::Repeat;

fn refused(result: Result<Item, Refused>) -> String {
    result.expect_err("accepted").0
}

fn timer(seconds: u32) -> Wish {
    Wish {
        in_seconds: Some(seconds),
        ..Wish::default()
    }
}

#[test]
fn what_cannot_be_set_is_refused_with_a_sentence() {
    let mut r = rig("2027-03-01T09:00:00");
    let mut add = |w: Wish| refused(r.book.add(w, Origin::default()));
    for bad in [timer(4), timer(86_401)] {
        assert!(add(bad).contains("5 seconds"));
    }
    assert!(add(Wish::default()).contains("time"));
    assert!(
        add(Wish {
            at: Some("2027-03-02T09:00".into()),
            ..timer(60)
        })
        .contains("time")
    );
    assert!(
        add(Wish {
            repeat: Some(Repeat::Daily),
            ..timer(60)
        })
        .contains("repeat")
    );
    assert!(add(wish("2027-03-01T08:59", None)).contains("past"));
    assert!(add(wish("2027-03-01T09:00", None)).contains("past"));
    for bad in [
        "tomorrow",
        "2027-02-30T09:00",
        "2027-03-02T09:00Z",
        "2027-03-02 09:00",
        "",
    ] {
        assert!(add(wish(bad, None)).contains("date"), "{bad}");
    }
    assert!(
        add(Wish {
            text: "  \u{7} ".into(),
            ..wish("2027-03-02T09:00", None)
        })
        .contains("say")
    );
    assert!(
        add(Wish {
            text: "a".repeat(201),
            ..timer(60)
        })
        .contains("200")
    );
    assert!(r.book.items().is_empty());
}

#[test]
fn text_is_plain() {
    let mut r = rig("2027-03-01T09:00:00");
    let w = Wish {
        text: "a\n\u{1b}[31mb\u{202e}".into(),
        ..timer(60)
    };
    assert_eq!(r.book.add(w, Origin::default()).unwrap().text, "a [31mb");
}

#[test]
fn one_chats_model_has_twenty_and_everyone_a_hundred() {
    let mut r = rig("2027-03-01T09:00:00");
    let model = |chat: &str| Origin {
        chat: Some(chat.into()),
        by_model: true,
    };
    for _ in 0..20 {
        r.book.add(timer(60), model("a")).unwrap();
    }
    assert!(refused(r.book.add(timer(60), model("a"))).contains("20"));
    // The user's own, in the same chat, do not count against the model's.
    r.book
        .add(
            timer(60),
            Origin {
                chat: Some("a".into()),
                by_model: false,
            },
        )
        .unwrap();
    for n in 0..79 {
        r.book
            .add(timer(60), model(&format!("b{}", n / 20)))
            .unwrap();
    }
    assert!(refused(r.book.add(timer(60), Origin::default())).contains("100"));
}

#[test]
fn ids_are_not_used_again() {
    let mut r = rig("2027-03-01T09:00:00");
    let first = r.timer(60);
    r.book.cancel(&first).unwrap();
    r.restart();
    assert_ne!(r.timer(60), first);
}

#[test]
fn a_full_disk_refuses_a_new_one_and_still_shows_a_due_one_once() {
    let mut r = rig("2027-03-01T09:00:00");
    r.timer(60);
    // Nothing can be written where the temporary file goes.
    let blocker = r.dir.path().join("reminders.json.tmp");
    fs::create_dir(&blocker).unwrap();
    assert!(refused(r.book.add(timer(60), Origin::default())).contains("saved"));
    assert_eq!(r.book.items().len(), 1);
    r.clock.pass_s(60);
    assert_eq!(r.fired().len(), 1);
    assert!(r.fired().is_empty());
    assert!(r.book.unsaved());
    // Room again: the next look writes what happened.
    fs::remove_dir(&blocker).unwrap();
    r.fired();
    assert!(!r.book.unsaved());
    r.restart();
    assert!(r.fired().is_empty());
}

#[test]
fn a_damaged_file_is_kept_aside_and_said() {
    let mut r = rig("2027-03-01T09:00:00");
    let path = r.dir.path().join("reminders.json");
    fs::write(&path, "{ not json").unwrap();
    r.restart();
    assert!(r.book.damaged());
    assert!(r.book.items().is_empty());
    let kept = r.dir.path().join("reminders.damaged.json");
    assert_eq!(fs::read_to_string(&kept).unwrap(), "{ not json");
    // A second one does not overwrite the first.
    fs::write(&path, "[]").unwrap();
    r.restart();
    assert_eq!(fs::read_to_string(&kept).unwrap(), "{ not json");
    assert_eq!(
        fs::read_to_string(r.dir.path().join("reminders.damaged-2.json")).unwrap(),
        "[]"
    );
}

#[test]
fn one_bad_entry_does_not_lose_the_others() {
    let mut r = rig("2027-03-01T09:00:00");
    r.timer(60);
    let path = r.dir.path().join("reminders.json");
    let text = fs::read_to_string(&path).unwrap();
    fs::write(
        &path,
        text.replacen("\"items\":[", "\"items\":[{\"id\":7},", 1),
    )
    .unwrap();
    r.restart();
    assert_eq!(r.book.items().len(), 1);
    assert!(r.book.damaged());
}

#[test]
fn a_file_that_cannot_be_read_is_not_written_over() {
    let mut r = rig("2027-03-01T09:00:00");
    let path = r.dir.path().join("reminders.json");
    fs::create_dir(&path).unwrap();
    r.restart();
    assert!(refused(r.book.add(timer(60), Origin::default())).contains("read"));
    assert!(path.is_dir());
}

#[test]
fn the_wait_ends_at_the_next_one_and_never_passes_fifteen_seconds() {
    let mut r = rig("2027-03-01T09:00:00");
    assert_eq!(r.book.wait().as_secs(), 15);
    r.remind("2027-03-02T09:00", None);
    assert_eq!(r.book.wait().as_secs(), 15);
    r.timer(5);
    r.clock.pass_ms(1500);
    assert_eq!(r.book.wait().as_millis(), 3500);
}

#[test]
fn a_second_copy_of_the_app_neither_fires_nor_writes() {
    let mut r = rig("2027-03-01T09:00:00");
    r.timer(60);
    let mut second = Book::open(r.dir.path().join("reminders.json"), r.clock.clone());
    assert!(second.elsewhere());
    assert!(second.items().is_empty());
    assert!(refused(second.add(timer(60), Origin::default())).contains("Another"));
    r.clock.pass_s(60);
    assert!(second.tick().is_empty());
    assert_eq!(r.fired().len(), 1);
    assert!(!r.book.elsewhere());
    // The first one quits: the second takes the list over at its next look.
    drop(std::mem::replace(
        &mut r.book,
        Book::open(r.dir.path().join("unused.json"), r.clock.clone()),
    ));
    second.tick();
    assert!(!second.elsewhere());
    assert_eq!(second.items().len(), 1);
}

#[test]
fn a_chats_model_sees_and_stops_only_that_chats() {
    let mut r = rig("2027-03-01T09:00:00");
    let of = |chat: Option<&str>| Origin {
        chat: chat.map(String::from),
        by_model: chat.is_some(),
    };
    let mine = r.book.add(timer(60), of(Some("a"))).unwrap().id;
    let theirs = r.book.add(timer(60), of(Some("b"))).unwrap().id;
    // Set by hand, outside any chat.
    let by_hand = r.book.add(timer(60), of(None)).unwrap().id;
    let seen = |book: &Book, chat: &str| -> Vec<String> {
        book.of_chat(chat).map(|i| i.id.clone()).collect()
    };
    assert_eq!(seen(&r.book, "a"), std::slice::from_ref(&mine));
    // A forked or imported chat has its own id, so it is another chat.
    assert!(seen(&r.book, "a-forked").is_empty());
    for other in [theirs.as_str(), by_hand.as_str(), "r999"] {
        assert!(!r.book.cancel_in("a", other).unwrap());
    }
    assert_eq!(r.book.items().len(), 3);
    assert!(r.book.cancel_in("a", &mine).unwrap());
    assert_eq!(r.book.items().len(), 2);
}
