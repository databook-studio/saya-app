use super::super::dropped::{Dropped, Seen, classify};
use super::*;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

fn drop_of(root: &Path, files: &[&PathBuf], documents: Option<Documents>) -> Dropped {
    let paths: Vec<PathBuf> = files.iter().map(|p| (*p).clone()).collect();
    let seen = Seen::default();
    seen.record(&paths);
    let asked: Vec<String> = paths
        .iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    classify(Some(root), &asked, &seen.claim(&asked), documents.as_ref())
}

fn takes(max_bytes: u64, endings: &[&str]) -> Option<Documents> {
    let endings = endings.iter().map(|ending| (*ending).to_owned()).collect();
    Some(Documents { max_bytes, endings })
}

/// The start of a packed file whose parts have these names.
fn packed(parts: &[&str]) -> Vec<u8> {
    let mut bytes = Vec::new();
    for part in parts {
        bytes.extend_from_slice(b"PK\x03\x04");
        bytes.extend_from_slice(&[0; 26]);
        bytes.extend_from_slice(part.as_bytes());
        bytes.extend_from_slice(b"some bytes");
    }
    bytes
}

#[test]
fn an_office_file_comes_whole_by_its_name_or_its_first_bytes() {
    let dir = tempfile::tempdir().unwrap();
    let base = crate::os::canonical(dir.path()).unwrap();
    let root = base.join("work");
    fs::create_dir(&root).unwrap();
    let first = "[Content_Types].xml";
    let files = [
        (root.join("in.DOCX"), packed(&[first])),
        (base.join("letter"), packed(&[first, "word/document.xml"])),
        (base.join("budget"), packed(&[first, "xl/workbook.xml"])),
        (base.join("talk"), packed(&[first, "ppt/presentation.xml"])),
        (base.join("other.zip"), packed(&["notes/word/a.txt"])),
    ];
    for (path, bytes) in &files {
        fs::write(path, bytes).unwrap();
    }
    let paths: Vec<&PathBuf> = files.iter().map(|(path, _)| path).collect();
    let whole =
        |got: &Dropped| -> Vec<bool> { got.files.iter().map(|file| file.data.is_some()).collect() };
    let got = drop_of(&root, &paths, takes(1000, &["pdf", "docx", "xlsx", "pptx"]));
    assert!(got.inside.is_empty(), "{:?}", got.inside);
    assert_eq!(whole(&got), [true, true, true, true, false]);
    // For an engine that reads only PDFs they are what any other file is.
    let got = drop_of(&root, &paths, takes(1000, &["pdf"]));
    assert_eq!(got.inside, ["in.DOCX"]);
    assert_eq!(whole(&got), [false; 4]);
}

#[test]
fn the_page_cannot_ask_for_another_kind_of_file_whole() {
    let dir = tempfile::tempdir().unwrap();
    let root = crate::os::canonical(dir.path()).unwrap();
    let key = root.join("server key.pem");
    let note = root.join("note.txt");
    for file in [&key, &note] {
        fs::write(file, "text").unwrap();
    }
    let got = drop_of(&root, &[&key, &note], takes(1000, &["pem", "txt", ""]));
    assert_eq!(got.inside, ["note.txt"]);
    assert!(got.files.iter().all(|file| file.data.is_none()));
}

#[test]
fn base64_is_the_usual_one() {
    for (plain, coded) in [
        (&b""[..], ""),
        (b"f", "Zg=="),
        (b"fo", "Zm8="),
        (b"foo", "Zm9v"),
        (b"foobar", "Zm9vYmFy"),
        (&[0xff, 0xfe, 0x00], "//4A"),
    ] {
        assert_eq!(base64(plain), coded);
    }
}

#[test]
fn a_pdf_comes_whole_when_the_page_takes_documents() {
    let dir = tempfile::tempdir().unwrap();
    let base = crate::os::canonical(dir.path()).unwrap();
    let root = base.join("work");
    fs::create_dir(&root).unwrap();
    let inside = root.join("in.pdf");
    let outside = base.join("out.PDF");
    let unnamed = base.join("scan");
    let text = base.join("notes.txt");
    for file in [&inside, &outside, &unnamed] {
        fs::write(file, b"%PDF-1.7 body").unwrap();
    }
    fs::write(&text, "plain").unwrap();
    let got = drop_of(
        &root,
        &[&inside, &outside, &unnamed, &text],
        takes(1000, &["pdf"]),
    );
    // The one in the folder is attached, not mentioned.
    assert!(got.inside.is_empty(), "{:?}", got.inside);
    let data: Vec<bool> = got.files.iter().map(|f| f.data.is_some()).collect();
    assert_eq!(data, [true, true, true, false]);
    assert_eq!(
        got.files[0].data.as_deref(),
        Some(&*base64(b"%PDF-1.7 body"))
    );
    // Without documents nothing changes: a mention inside, first bytes outside.
    let got = drop_of(&root, &[&inside, &outside], None);
    assert_eq!(got.inside, ["in.pdf"]);
    assert!(got.files[0].data.is_none());
}

#[test]
fn a_pdf_over_the_size_sends_no_data_and_a_folder_named_like_one_is_mentioned() {
    let dir = tempfile::tempdir().unwrap();
    let root = crate::os::canonical(dir.path()).unwrap();
    let big = root.join("big.pdf");
    fs::write(&big, vec![b'x'; 2000]).unwrap();
    let folder = root.join("old.pdf");
    fs::create_dir(&folder).unwrap();
    let got = drop_of(&root, &[&big, &folder], takes(1000, &["pdf"]));
    assert_eq!(got.inside, ["old.pdf"]);
    assert_eq!(got.files[0].size, 2000);
    assert!(got.files[0].data.is_none());
}

#[test]
fn a_pdf_nobody_dropped_is_never_read() {
    let dir = tempfile::tempdir().unwrap();
    let root = crate::os::canonical(dir.path()).unwrap();
    let file = root.join("a.pdf");
    fs::write(&file, "%PDF-").unwrap();
    let asked = [file.to_string_lossy().into_owned()];
    let got = classify(
        Some(&root),
        &asked,
        &HashSet::new(),
        takes(1000, &["pdf"]).as_ref(),
    );
    assert_eq!(got.inside, ["a.pdf"]);
    assert!(got.files.is_empty());
}

#[test]
fn one_drop_carries_no_more_than_its_budget() {
    let dir = tempfile::tempdir().unwrap();
    let root = crate::os::canonical(dir.path()).unwrap();
    let size = (MAX_DROP_BYTES / 2) as usize + 1;
    let (a, b) = (root.join("a.pdf"), root.join("b.pdf"));
    for file in [&a, &b] {
        fs::write(file, vec![b'x'; size]).unwrap();
    }
    let got = drop_of(&root, &[&a, &b], takes(u64::MAX, &["pdf"]));
    let data: Vec<bool> = got.files.iter().map(|f| f.data.is_some()).collect();
    assert_eq!(data, [true, false]);
}
