//! A dropped document goes to the engine whole, which is the only thing that reads inside it. Here
//! it is only bytes: read within a size, and only for a file the drop itself named.

use std::io::Read as _;
use std::path::Path;

use serde::Deserialize;

/// The most document bytes one drop carries; a single file can never be asked for beyond this.
pub const MAX_DROP_BYTES: u64 = 16 * 1024 * 1024;

/// How the names of documents end. The page picks among these and can add none.
const ENDINGS: [&str; 11] = [
    "pdf", "docx", "docm", "dotx", "xlsx", "xlsm", "xltx", "pptx", "pptm", "ppsx", "potx",
];

/// How each part packed in an Office file starts, and how far on its name is.
const PART: &[u8] = b"PK\x03\x04";
const PART_NAME: usize = 30;

/// The documents the engine reads, as the page was told.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Documents {
    pub max_bytes: u64,
    pub endings: Vec<String>,
}

impl Documents {
    fn takes(&self, ending: &str) -> bool {
        ENDINGS.contains(&ending) && self.endings.iter().any(|asked| asked == ending)
    }

    /// Whether the file's name ends like one of them.
    pub fn named(&self, path: &Path) -> bool {
        path.extension()
            .and_then(|ending| ending.to_str())
            .is_some_and(|ending| self.takes(&ending.to_ascii_lowercase()))
    }

    /// Whether the file's first bytes are those of one of them.
    pub fn begins(&self, head: &[u8]) -> bool {
        ending_inside(head).is_some_and(|ending| self.takes(ending))
    }
}

/// The ending a file with these first bytes would have. An Office file is told from any other
/// packed file by the name of a part.
fn ending_inside(head: &[u8]) -> Option<&'static str> {
    if head.starts_with(b"%PDF-") {
        return Some("pdf");
    }
    if !head.starts_with(PART) {
        return None;
    }
    head.windows(PART.len())
        .enumerate()
        .filter(|(_, bytes)| *bytes == PART)
        .find_map(|(at, _)| {
            let name = head.get(at + PART_NAME..)?;
            [(&b"word/"[..], "docx"), (b"xl/", "xlsx"), (b"ppt/", "pptx")]
                .into_iter()
                .find_map(|(folder, ending)| name.starts_with(folder).then_some(ending))
        })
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
#[path = "dropped_document_tests.rs"]
mod tests;
