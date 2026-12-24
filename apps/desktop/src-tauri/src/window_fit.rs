//! Keeps the window, at start, inside the work area of its monitor: the screen less the
//! taskbar, menu bar or Dock. Everything here is in physical pixels unless it says otherwise.

use tauri::{PhysicalPosition, PhysicalSize, Runtime, Window};

/// The smallest size the window is kept at, in logical pixels, as `tauri.conf.json` has it.
const MIN: (f64, f64) = (640.0, 480.0);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// What to change: the window's inner size, its outer position, and a lower minimum where the
/// monitor is smaller than the usual one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Fit {
    pub inner: (u32, u32),
    pub position: (i32, i32),
    pub min: Option<(u32, u32)>,
}

/// `None` when the window (`outer`, with `inner` inside its frame) already lies inside `area`.
pub fn fit(outer: Rect, inner: (u32, u32), area: Rect, scale: f64) -> Option<Fit> {
    let frame = (
        outer.width.saturating_sub(inner.0),
        outer.height.saturating_sub(inner.1),
    );
    let room = (
        area.width.saturating_sub(frame.0),
        area.height.saturating_sub(frame.1),
    );
    let size = (inner.0.min(room.0), inner.1.min(room.1));
    // Inside along one axis: no further than the far edge, and never before the near one.
    let place = |at: i32, length: u32, from: i32, within: u32| {
        let last = i64::from(from) + i64::from(within) - i64::from(length);
        let inside = i64::from(at).min(last).max(i64::from(from));
        i32::try_from(inside).unwrap_or(from)
    };
    let position = (
        place(outer.x, size.0 + frame.0, area.x, area.width),
        place(outer.y, size.1 + frame.1, area.y, area.height),
    );
    if size == inner && position == (outer.x, outer.y) {
        return None;
    }
    let usual = |logical: f64| (logical * scale).round() as u32;
    let usual = (usual(MIN.0), usual(MIN.1));
    let min = (usual.0.min(room.0), usual.1.min(room.1));
    Some(Fit {
        inner: size,
        position,
        min: (min != usual).then_some(min),
    })
}

/// Fits the window later, on the main thread. Later: macOS moves the window where it opens only
/// after it is ready, and this request queues behind that move. On the main thread: tauri reads a
/// monitor's work area on whichever thread asks, and on Linux that is a request on GTK's own X11
/// connection, which no other thread may use (the app aborted at start, now and then).
pub fn apply_later<R: Runtime>(window: Window<R>) {
    std::thread::spawn(move || {
        let on_main = window.clone();
        // Failing means the event loop is gone, and the window with it.
        let _ = window.run_on_main_thread(move || apply(&on_main));
    });
}

/// Fits the window to the monitor it opened on. Best effort: without a monitor, or a place
/// (some Linux window systems give none), the window stays as it is.
fn apply<R: Runtime>(window: &Window<R>) {
    debug_assert_eq!(std::thread::current().name(), Some("main"));
    let monitor = match window.current_monitor() {
        Ok(Some(found)) => Some(found),
        _ => window.primary_monitor().ok().flatten(),
    };
    let (Some(monitor), Ok(outer), Ok(inner), Ok(at)) = (
        monitor,
        window.outer_size(),
        window.inner_size(),
        window.outer_position(),
    ) else {
        return;
    };
    let work = monitor.work_area();
    let area = Rect {
        x: work.position.x,
        y: work.position.y,
        width: work.size.width,
        height: work.size.height,
    };
    let outer = Rect {
        x: at.x,
        y: at.y,
        width: outer.width,
        height: outer.height,
    };
    let inner = (inner.width, inner.height);
    let Some(found) = fit(outer, inner, area, monitor.scale_factor()) else {
        return;
    };
    // The minimum first: it would otherwise hold the window larger than the screen.
    if let Some((width, height)) = found.min {
        let _ = window.set_min_size(Some(PhysicalSize::new(width, height)));
    }
    let _ = window.set_size(PhysicalSize::new(found.inner.0, found.inner.1));
    let _ = window.set_position(PhysicalPosition::new(found.position.0, found.position.1));
}

#[cfg(test)]
#[path = "window_fit_tests.rs"]
mod tests;
