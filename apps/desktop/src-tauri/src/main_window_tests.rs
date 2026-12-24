use tauri::test::mock_app;
use tauri::{LogicalPosition, LogicalSize, Manager as _, WebviewBuilder, WebviewUrl};

#[test]
fn the_window_is_found_with_the_previews_webview_in_it() {
    let app = mock_app();
    assert!(super::get(app.handle()).is_none());
    tauri::WebviewWindowBuilder::new(&app, "main", WebviewUrl::default())
        .build()
        .unwrap();
    assert!(super::get(app.handle()).is_some());
    app.get_window("main")
        .unwrap()
        .add_child(
            WebviewBuilder::new("preview", WebviewUrl::default()),
            LogicalPosition::new(0.0, 0.0),
            LogicalSize::new(10.0, 10.0),
        )
        .unwrap();
    assert!(super::get(app.handle()).is_some());
}
