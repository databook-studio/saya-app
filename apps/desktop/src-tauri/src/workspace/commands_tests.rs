//! Source-level guard: only the two dialog commands may put a folder into the root set.

const SOURCE: &str = include_str!("commands.rs");
const LIB: &str = include_str!("../lib.rs");

#[test]
fn the_webview_has_no_command_that_grants_a_root_without_a_dialog() {
    assert!(!LIB.contains("workspace_allow"));
    // `grant` / `request_with` appear only inside the two native-dialog commands.
    let uses = |needle: &str| SOURCE.matches(needle).count();
    assert_eq!(uses(".grant("), 1, "pick_workspace only");
    assert_eq!(uses(".request_with("), 1, "workspace_request only");
    let pick = SOURCE.split("pub async fn pick_workspace").nth(1).unwrap();
    let pick = pick.split("pub async fn workspace_request").next().unwrap();
    assert!(pick.contains("blocking_pick_folder") && pick.contains(".grant("));
    let request = SOURCE
        .split("pub async fn workspace_request")
        .nth(1)
        .unwrap();
    let request = request.split("pub async fn files_list").next().unwrap();
    assert!(request.contains("blocking_show") && request.contains(".request_with("));
}

#[test]
fn every_path_command_resolves_through_the_roots_first() {
    for name in [
        "files_list",
        "files_read",
        "files_search",
        "git_status",
        "git_diff",
        "git_branch",
        "instruction_files",
        "reveal_path",
        "open_in_editor",
        "pty_open",
    ] {
        let body = SOURCE
            .split(&format!("pub async fn {name}"))
            .nth(1)
            .unwrap();
        let body = body.split("#[tauri::command]").next().unwrap();
        assert!(
            body.contains("ws.roots."),
            "{name} must resolve through the roots"
        );
    }
}
