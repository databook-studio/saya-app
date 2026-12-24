use super::*;

#[test]
fn an_idle_app_is_left_without_a_question() {
    for leaving in [Leaving::Quit, Leaving::Update] {
        assert!(may_leave(0, leaving, |_| panic!("asked")));
    }
}

#[test]
fn running_programs_are_counted_in_the_question_and_cancel_stays() {
    let mut asked = Vec::new();
    assert!(!may_leave(1, Leaving::Quit, |question| {
        asked.push(question);
        false
    }));
    assert!(may_leave(3, Leaving::Update, |question| {
        asked.push(question);
        true
    }));
    assert_eq!(asked[0].title, "Quit SAYA?");
    assert_eq!(
        asked[0].text,
        "1 terminal is still running a program. Quitting ends it, and work it has not saved \
         can be lost."
    );
    assert_eq!(asked[0].proceed, "Quit");
    assert_eq!(asked[1].title, "Update and restart SAYA?");
    assert_eq!(
        asked[1].text,
        "3 terminals are still running a program. Restarting ends them, and work they have not \
         saved can be lost."
    );
    assert_eq!(asked[1].proceed, "Update and restart");
}
