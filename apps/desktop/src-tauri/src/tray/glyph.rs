//! The three menu-bar and tray glyphs: the rings of the logo in one colour. Idle is two rings,
//! running adds a dot in the middle, and "needs you" is the mark filled solid with the inner
//! ring cut out, so the states differ in shape and not in colour. The masks are made by
//! `scripts/logo/make.mjs` and built into the app; nothing is read from disk.

use super::TrayState;

pub const SIZE: u32 = 32;

/// One byte of alpha per pixel, row by row.
fn mask(state: TrayState) -> &'static [u8] {
    match state {
        TrayState::Idle => include_bytes!("../../icons/tray/idle.a8"),
        TrayState::Running => include_bytes!("../../icons/tray/running.a8"),
        TrayState::NeedsYou => include_bytes!("../../icons/tray/needs-you.a8"),
    }
}

/// The glyph's colour. macOS tints a black mask to suit its menu bar; a Windows or Linux tray
/// shows the pixels as they are, on a light bar or a dark one, so there it is a lavender that
/// stands out from both.
fn ink(os: &str) -> [u8; 3] {
    if os == "macos" {
        [0, 0, 0]
    } else {
        [134, 108, 186]
    }
}

/// RGBA pixels, `SIZE` by `SIZE`, row by row.
pub fn render(state: TrayState) -> Vec<u8> {
    let [r, g, b] = ink(std::env::consts::OS);
    mask(state).iter().flat_map(|&a| [r, g, b, a]).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL: [TrayState; 3] = [TrayState::Idle, TrayState::Running, TrayState::NeedsYou];

    fn alpha(pixels: &[u8], x: u32, y: u32) -> u8 {
        pixels[((y * SIZE + x) * 4 + 3) as usize]
    }

    #[test]
    fn every_glyph_is_a_full_rgba_square() {
        for state in ALL {
            assert_eq!(render(state).len(), (SIZE * SIZE * 4) as usize);
        }
    }

    #[test]
    fn the_three_states_look_different() {
        let [idle, running, needs] = ALL.map(render);
        assert_ne!(idle, running);
        assert_ne!(running, needs);
        assert_ne!(idle, needs);
    }

    #[test]
    fn the_middle_tells_them_apart() {
        let middle = SIZE / 2;
        let [idle, running, needs] = ALL.map(render);
        assert_eq!(alpha(&idle, middle, middle), 0);
        assert_eq!(alpha(&running, middle, middle), 255);
        assert_eq!(alpha(&needs, middle, middle), 255);
        // Between the dot and the ring the running glyph is clear; the disc is not.
        assert_eq!(alpha(&running, middle + 5, middle), 0);
        assert_eq!(alpha(&needs, middle + 5, middle), 255);
    }

    #[test]
    fn the_corners_stay_transparent() {
        for state in ALL {
            assert_eq!(alpha(&render(state), 0, 0), 0);
        }
    }

    #[test]
    fn only_the_mac_gets_a_black_mask_elsewhere_it_must_show_on_a_dark_taskbar() {
        assert_eq!(ink("macos"), [0, 0, 0]);
        assert_ne!(ink("windows"), [0, 0, 0]);
        assert_ne!(ink("linux"), [0, 0, 0]);
    }

    #[test]
    fn the_glyphs_are_the_rings_of_the_logo() {
        // Eight pixels right of the middle is the inner ring: ink at rest, cut out of the
        // solid mark when it asks for you.
        let alpha = |state| render(state)[((16 * SIZE + 16 + 7) * 4 + 3) as usize];
        assert!(alpha(TrayState::Idle) > 200);
        assert!(alpha(TrayState::NeedsYou) < 60);
    }

    #[test]
    fn the_coloured_glyph_shows_on_light_and_dark_taskbars() {
        let luminance = |rgb: [u8; 3]| {
            let linear = rgb.map(|c| {
                let c = f32::from(c) / 255.0;
                if c <= 0.04045 {
                    c / 12.92
                } else {
                    ((c + 0.055) / 1.055).powf(2.4)
                }
            });
            0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
        };
        let glyph = luminance(ink("windows"));
        for bar in [[243, 243, 243], [32, 32, 32]] {
            let other = luminance(bar);
            let contrast = (glyph.max(other) + 0.05) / (glyph.min(other) + 0.05);
            assert!(contrast >= 3.0, "{contrast} against {bar:?}");
        }
    }
}
