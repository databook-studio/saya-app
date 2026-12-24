//! Where the preview sits, as the page measured it (CSS pixels from the window's top-left).

use crate::error::AppError;

/// Larger than any screen; keeps a bad number from reaching the window system.
const MAX_EXTENT: f64 = 20_000.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    /// Finite, non-negative, bounded numbers only.
    pub fn new(x: f64, y: f64, width: f64, height: f64) -> Result<Self, AppError> {
        let sane = |v: f64| v.is_finite() && (0.0..=MAX_EXTENT).contains(&v);
        if [x, y, width, height].into_iter().all(sane) {
            Ok(Self {
                x,
                y,
                width,
                height,
            })
        } else {
            Err(AppError::Denied("The preview area is not valid.".into()))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_a_normal_area() {
        assert!(Rect::new(0.0, 44.0, 400.0, 600.5).is_ok());
    }

    #[test]
    fn refuses_numbers_that_are_not_an_area() {
        for (x, y, w, h) in [
            (f64::NAN, 0.0, 1.0, 1.0),
            (0.0, f64::INFINITY, 1.0, 1.0),
            (-1.0, 0.0, 1.0, 1.0),
            (0.0, 0.0, -5.0, 1.0),
            (0.0, 0.0, 1.0, 20_001.0),
        ] {
            assert!(Rect::new(x, y, w, h).is_err(), "{x} {y} {w} {h}");
        }
    }
}
