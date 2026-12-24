use super::super::dropped::{Dropped, Seen, classify};
use super::*;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

fn drop_of(root: &Path, files: &[&PathBuf], pdf: Option<u64>) -> Dropped {
    let paths: Vec<PathBuf> = files.iter().map(|p| (*p).clone()).collect();
    let seen = Seen::default();
    seen.record(&paths);
    let asked: Vec<String> = paths
        .iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    classify(Some(root), &asked, &seen.claim(&asked), pdf)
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
    let got = drop_of(&root, &[&inside, &outside, &unnamed, &text], Some(1000));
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
    let got = drop_of(&root, &[&big, &folder], Some(1000));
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
    let got = classify(Some(&root), &asked, &HashSet::new(), Some(1000));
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
    let got = drop_of(&root, &[&a, &b], Some(u64::MAX));
    let data: Vec<bool> = got.files.iter().map(|f| f.data.is_some()).collect();
    assert_eq!(data, [true, false]);
}
