use std::cell::RefCell;

use super::*;

#[test]
fn accepts_a_modified_key_and_spells_it_one_way() {
    for (given, spelled) in [
        ("Control+Alt+Shift+Space", "Control+Alt+Shift+Space"),
        ("shift+alt+control+space", "Control+Alt+Shift+Space"),
        ("Super+KeyJ", "Super+KeyJ"),
        ("Alt+Digit4", "Alt+Digit4"),
        ("Control+F12", "Control+F12"),
        ("Control+ArrowUp", "Control+ArrowUp"),
        ("Super+Shift+Period", "Shift+Super+Period"),
    ] {
        assert_eq!(parse(given).as_deref(), Ok(spelled), "{given}");
    }
}

#[test]
fn needs_a_modifier_besides_shift() {
    for bare in ["Space", "KeyA", "F5", "Shift+KeyA", "Shift+F5"] {
        assert_eq!(parse(bare), Err(Refusal::NoModifier), "{bare}");
    }
}

#[test]
fn refuses_what_it_does_not_understand() {
    for bad in [
        "",
        "+",
        "Control+",
        "Control",
        "Control+Alt",
        "Control+KeyA+KeyB",
        "Control+Control+KeyA",
        "Hyper+KeyA",
        "Control+Escape",
        "Control+F25",
        "Control+Key",
        "Control+KeyAB",
        "Control+rm -rf",
    ] {
        assert_eq!(parse(bad), Err(Refusal::Unknown), "{bad:?}");
    }
}

#[test]
fn the_suggestion_is_itself_accepted() {
    assert_eq!(parse(SUGGESTED).as_deref(), Ok(SUGGESTED));
}

#[derive(Default)]
struct Fake {
    refuse: &'static str,
    held: RefCell<Vec<String>>,
}

impl Registrar for Fake {
    fn register(&self, shortcut: &str) -> Result<(), ()> {
        if shortcut == self.refuse {
            return Err(());
        }
        self.held.borrow_mut().push(shortcut.into());
        Ok(())
    }

    fn unregister(&self, shortcut: &str) {
        self.held.borrow_mut().retain(|held| held != shortcut);
    }
}

#[test]
fn a_refused_shortcut_leaves_the_old_one_registered() {
    let fake = Fake {
        refuse: "Control+KeyK",
        ..Fake::default()
    };
    fake.register("Control+KeyJ").unwrap();
    let result = replace(&fake, Some("Control+KeyJ"), Some("Control+KeyK"));
    assert_eq!(result, Err(Refusal::Taken));
    assert_eq!(*fake.held.borrow(), ["Control+KeyJ"]);
}

#[test]
fn a_new_shortcut_takes_the_place_of_the_old_one() {
    let fake = Fake::default();
    fake.register("Control+KeyJ").unwrap();
    let result = replace(&fake, Some("Control+KeyJ"), Some("alt+KeyK"));
    assert_eq!(result, Ok(Some("Alt+KeyK".into())));
    assert_eq!(*fake.held.borrow(), ["Alt+KeyK"]);
}

#[test]
fn turning_it_off_releases_it_and_the_same_one_again_is_left_alone() {
    let fake = Fake::default();
    fake.register("Control+KeyJ").unwrap();
    let same = replace(&fake, Some("Control+KeyJ"), Some("control+KeyJ"));
    assert_eq!(same, Ok(Some("Control+KeyJ".into())));
    assert_eq!(*fake.held.borrow(), ["Control+KeyJ"]);
    assert_eq!(replace(&fake, Some("Control+KeyJ"), None), Ok(None));
    assert!(fake.held.borrow().is_empty());
}

#[test]
fn a_bad_combination_touches_nothing() {
    let fake = Fake::default();
    fake.register("Control+KeyJ").unwrap();
    let result = replace(&fake, Some("Control+KeyJ"), Some("Shift+KeyK"));
    assert_eq!(result, Err(Refusal::NoModifier));
    assert_eq!(*fake.held.borrow(), ["Control+KeyJ"]);
}
