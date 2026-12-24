use super::{Fit, Rect, fit};

const fn rect(x: i32, y: i32, width: u32, height: u32) -> Rect {
    Rect {
        x,
        y,
        width,
        height,
    }
}

/// The app's 1100x760 window at `scale`, with a title bar and borders as Windows draws them.
fn window(x: i32, y: i32, scale: f64) -> (Rect, (u32, u32)) {
    let px = |logical: f64| (logical * scale).round() as u32;
    let inner = (px(1100.0), px(760.0));
    (rect(x, y, inner.0 + px(16.0), inner.1 + px(39.0)), inner)
}

fn at(x: i32, y: i32, scale: f64, area: Rect) -> Option<Fit> {
    let (outer, inner) = window(x, y, scale);
    fit(outer, inner, area, scale)
}

fn changed(inner: (u32, u32), position: (i32, i32)) -> Option<Fit> {
    Some(Fit {
        inner,
        position,
        min: None,
    })
}

#[test]
fn a_1024_by_768_screen_gets_a_window_that_fills_it() {
    let area = rect(0, 0, 1024, 720);
    assert_eq!(at(26, 26, 1.0, area), changed((1008, 681), (0, 0)));
}

#[test]
fn a_1366_by_768_screen_cuts_only_the_height_and_keeps_the_column() {
    let area = rect(0, 0, 1366, 720);
    assert_eq!(at(100, 50, 1.0, area), changed((1100, 681), (100, 0)));
}

#[test]
fn a_1080p_screen_at_150_percent_counts_in_physical_pixels() {
    // 1100x760 logical is 1650x1140; the frame is 24x59.
    let area = rect(0, 0, 1920, 1008);
    assert_eq!(at(130, 0, 1.5, area), changed((1650, 949), (130, 0)));
}

#[test]
fn a_4k_screen_leaves_the_window_alone() {
    assert_eq!(at(400, 200, 1.5, rect(0, 0, 3840, 2088)), None);
    assert_eq!(at(1400, 300, 2.0, rect(0, 0, 3840, 2064)), None);
}

#[test]
fn a_window_that_just_fits_is_not_touched() {
    let area = rect(0, 0, 1116, 799);
    assert_eq!(at(0, 0, 1.0, area), None);
}

#[test]
fn a_window_that_hangs_off_a_side_is_moved_and_not_resized() {
    // The taskbar on the left, top, right and bottom of a 1920x1080 screen.
    let same = (1100, 760);
    let left = rect(72, 0, 1848, 1080);
    assert_eq!(at(0, 100, 1.0, left), changed(same, (72, 100)));
    let top = rect(0, 48, 1920, 1032);
    assert_eq!(at(100, 0, 1.0, top), changed(same, (100, 48)));
    let right = rect(0, 0, 1848, 1080);
    assert_eq!(at(800, 100, 1.0, right), changed(same, (732, 100)));
    let bottom = rect(0, 0, 1920, 1032);
    assert_eq!(at(100, 400, 1.0, bottom), changed(same, (100, 233)));
}

#[test]
fn a_screen_left_of_the_first_has_negative_places() {
    let area = rect(-1920, 0, 1920, 1032);
    assert_eq!(
        at(-2000, 100, 1.0, area),
        changed((1100, 760), (-1920, 100))
    );
}

#[test]
fn a_screen_below_the_minimum_lowers_it_to_what_fits() {
    let fitted = Some(Fit {
        inner: (584, 361),
        position: (0, 0),
        min: Some((584, 361)),
    });
    assert_eq!(at(10, 10, 1.0, rect(0, 0, 600, 400)), fitted);
    // Only the height is short: the width keeps its usual minimum.
    let short = at(0, 0, 1.0, rect(0, 0, 1280, 440)).unwrap();
    assert_eq!(short.min, Some((640, 401)));
}
