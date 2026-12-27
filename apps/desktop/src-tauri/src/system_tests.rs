use super::*;

#[test]
fn reads_a_mac_version_from_its_system_file() {
    let plist = "<dict>\n\t<key>ProductName</key>\n\t<string>macOS</string>\n\t<key>ProductVersion</key>\n\t<string>15.2.1</string>\n</dict>";
    assert_eq!(mac(plist).as_deref(), Some("macOS 15.2.1"));
    for bad in [
        "",
        "<key>ProductVersion</key>",
        "<key>ProductVersion</key><string>/Users/x</string>",
    ] {
        assert_eq!(mac(bad), None, "{bad}");
    }
}

#[test]
fn reads_a_linux_name_and_version_and_nothing_else() {
    let release = "PRETTY_NAME=\"Ubuntu 24.04 LTS\"\nNAME=\"Ubuntu\"\nVERSION_ID=\"24.04\"\nHOME_URL=\"https://x\"\n";
    assert_eq!(linux(release).as_deref(), Some("Ubuntu 24.04"));
    assert_eq!(linux("NAME=Arch Linux\n").as_deref(), Some("Arch Linux"));
    assert_eq!(linux("NAME=\"/home/me\"\n"), None);
    assert_eq!(linux(&format!("NAME={}\n", "x".repeat(200))), None);
    assert_eq!(linux(""), None);
}

#[test]
fn reads_a_windows_version_whatever_the_language_calls_it() {
    let said = "\r\nMicrosoft Windows [Version 10.0.22631.4317]\r\n";
    assert_eq!(windows(said).as_deref(), Some("Windows 10.0.22631.4317"));
    let german = "Microsoft Windows [Version 10.0.19045]";
    assert_eq!(windows(german).as_deref(), Some("Windows 10.0.19045"));
    assert_eq!(windows("nothing here"), None);
}

#[test]
fn names_this_system() {
    let said = described();
    assert!(said.contains(std::env::consts::ARCH), "{said}");
    assert!(!said.starts_with('('), "{said}");
}
