use std::fs;

use crate::reminders::book::Origin;
use crate::reminders::book::tests::{Rig, rig};
use crate::reminders::item::Wish;

fn timer() -> Wish {
    Wish {
        in_seconds: Some(60),
        ..Wish::default()
    }
}

fn by_model() -> Origin {
    Origin {
        chat: Some("s1".into()),
        by_model: true,
    }
}

fn off(rig: &mut Rig) {
    rig.book.allow_model(false).unwrap();
}

#[test]
fn a_model_may_until_it_is_turned_off_and_stays_off_after_a_restart() {
    let mut rig = rig("2026-03-02T09:00:00");
    assert!(rig.book.model_may());
    let id = rig.book.add_from(timer(), by_model()).unwrap().id;
    off(&mut rig);
    rig.restart();
    assert!(!rig.book.model_may());
    assert!(rig.book.add_from(timer(), by_model()).is_err());
    assert!(rig.book.cancel_in("s1", &id).is_err());
    assert_eq!(rig.book.of_chat("s1").count(), 0);
    // The person still sets and sees their own.
    assert!(rig.book.add_from(timer(), Origin::default()).is_ok());
    assert_eq!(rig.book.items().len(), 2);
    rig.book.allow_model(true).unwrap();
    assert!(rig.book.model_may());
}

#[test]
fn a_list_that_cannot_be_read_leaves_the_model_off() {
    for bytes in ["not json", r#"{"version":99,"items":[]}"#] {
        let mut rig = rig("2026-03-02T09:00:00");
        fs::write(rig.dir.path().join("reminders.json"), bytes).unwrap();
        rig.restart();
        assert!(!rig.book.model_may(), "{bytes}");
    }
}
