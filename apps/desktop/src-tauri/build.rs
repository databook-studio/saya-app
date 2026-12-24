fn main() {
    // A build that will be published must carry the real update key and an address: without
    // them nobody who installs it could ever be updated.
    println!("cargo:rerun-if-env-changed=SAYA_PUBLISH");
    println!("cargo:rerun-if-env-changed=TAURI_CONFIG");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    if std::env::var("SAYA_PUBLISH").as_deref() == Ok("1") {
        let config = std::fs::read_to_string("tauri.conf.json").unwrap_or_default();
        let overlay = std::env::var("TAURI_CONFIG").unwrap_or_default();
        assert!(
            !config.contains("\"NOT-A-KEY") || overlay.contains("\"pubkey\""),
            "the update public key is still the placeholder: see docs/releasing.md"
        );
    }
    tauri_build::build()
}
