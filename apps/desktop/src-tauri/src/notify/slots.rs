//! A bound on how many notifications wait for a click at once. Only macOS reports clicks, so
//! only its delivery (and the tests) use this.

use std::sync::atomic::{AtomicUsize, Ordering};

/// Notifications that may wait for a click at the same time; further ones are shown without it.
#[cfg(target_os = "macos")]
pub const MAX_WAITING: usize = 16;

/// A counter of notifications waiting for a click, with a ceiling.
pub struct Slots {
    used: AtomicUsize,
    max: usize,
}

/// One waiting place; freed when dropped.
pub struct Slot<'a>(&'a Slots);

impl Slots {
    pub const fn new(max: usize) -> Self {
        Self {
            used: AtomicUsize::new(0),
            max,
        }
    }

    pub fn take(&self) -> Option<Slot<'_>> {
        let mut used = self.used.load(Ordering::SeqCst);
        loop {
            if used >= self.max {
                return None;
            }
            match self
                .used
                .compare_exchange(used, used + 1, Ordering::SeqCst, Ordering::SeqCst)
            {
                Ok(_) => return Some(Slot(self)),
                Err(now) => used = now,
            }
        }
    }

    #[cfg(test)]
    pub fn in_use(&self) -> usize {
        self.used.load(Ordering::SeqCst)
    }
}

impl Drop for Slot<'_> {
    fn drop(&mut self) {
        self.0.used.fetch_sub(1, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_so_many_notifications_wait_for_a_click_and_a_place_is_freed_when_done() {
        let slots = Slots::new(2);
        let a = slots.take().unwrap();
        let _b = slots.take().unwrap();
        assert!(slots.take().is_none());
        assert_eq!(slots.in_use(), 2);
        drop(a);
        assert_eq!(slots.in_use(), 1);
        assert!(slots.take().is_some());
    }
}
