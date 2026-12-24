//! A dropped PDF goes to the engine whole, which is the only thing that reads inside it. Here it
//! is only bytes: read within a size, and only for a file the drop itself named.

use std::io::Read as _;
use std::path::Path;

/// The most PDF bytes one drop carries; a single file can never be asked for beyond this.
pub const MAX_DROP_BYTES: u64 = 16 * 1024 * 1024;

pub fn named_pdf(path: &Path) -> bool {
    path.extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("pdf"))
}

/// The file as base64, when it is a regular file of at most `max` bytes that fits what is left
/// of the drop's budget.
pub fn read_whole(path: &Path, max: u64, left: &mut u64) -> Option<String> {
    let max = max.min(*left);
    if !path.metadata().ok()?.is_file() {
        return None;
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(max.saturating_add(1))
        .read_to_end(&mut bytes)
        .ok()?;
    // Read one past the limit, so a file that grew since it was looked at is not cut short.
    if bytes.len() as u64 > max {
        return None;
    }
    *left -= bytes.len() as u64;
    Some(base64(&bytes))
}

pub fn base64(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let block = [0, 1, 2].map(|i| u32::from(chunk.get(i).copied().unwrap_or(0)));
        let n = (block[0] << 16) | (block[1] << 8) | block[2];
        for i in 0..4 {
            if i <= chunk.len() {
                out.push(LETTERS[(n >> (18 - 6 * i)) as usize & 63] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

#[cfg(test)]
#[path = "dropped_pdf_tests.rs"]
mod tests;
