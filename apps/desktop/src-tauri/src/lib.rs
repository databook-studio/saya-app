//! The SAYA desktop shell: a window, a few OS integrations, and exactly one child process,
//! the pinned `saya acp` sidecar. No business logic lives here.

mod about;
#[cfg(target_os = "macos")]
mod app_menu;
mod appdata;
mod chats;
mod dialog;
mod engine;
mod error;
mod leaving;
mod login_path;
mod main_window;
mod notify;
mod os;
mod power;
mod preview;
mod program_pick;
mod provider_keys;
mod reach;
mod reminders;
mod saya_file;
mod shown;
mod smoke;
mod system;
mod tray;
mod updates;
mod window_fit;
mod workspace;

use std::sync::Arc;

use tauri::{Manager, RunEvent};

/// Keeps the paths of a drop on the app's own view (never one on the previewed page).
fn saw_drop(app: &tauri::AppHandle, label: &str, event: &tauri::DragDropEvent) {
    if let tauri::DragDropEvent::Drop { paths, .. } = event
        && label == "main"
    {
        app.state::<Arc<workspace::WorkspaceState>>()
            .drops
            .record(paths);
    }
}

pub fn run() {
    let builder = tauri::Builder::default();
    // The standard Quit ends the app without asking anyone; ours can ask about terminals first.
    #[cfg(target_os = "macos")]
    let builder = builder.menu(app_menu::build).on_menu_event(|app, event| {
        if event.id().as_ref() == app_menu::QUIT {
            leaving::quit(app);
        }
    });
    // First, so that a second start ends before anything else of it runs: it brings the running
    // window forward instead. Its arguments are not read.
    #[cfg(any(windows, target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        notify::commands::show_window(app);
    }));
    let mut context = tauri::generate_context!();
    let start = reach::prepare(context.config_mut());
    let built = builder
        .plugin(main_window::navigation_guard())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .manage(Arc::new(engine::EngineState::default()))
        .manage(engine::consent::Gate::default())
        .manage(Arc::new(login_path::LoginPath::default()))
        .manage(Arc::new(workspace::WorkspaceState::default()))
        .manage(Arc::new(preview::PreviewState::default()))
        .manage(Arc::new(power::KeepAwake::default()))
        .manage(Arc::new(tray::Tray::default()))
        .manage(updates::Pending::default())
        .manage(Arc::new(chats::Chats::default()))
        .manage(Arc::new(reminders::service::Reminders::default()))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(move |app| {
            reach::at_setup(app, start);
            // Asked early and off the main thread; the engine's start waits for it, no window does.
            let login = Arc::clone(&app.state::<Arc<login_path::LoginPath>>());
            std::thread::spawn(move || {
                login.get();
            });
            // Saved workspace roots live in a Rust-owned file; the webview cannot touch it.
            if let Ok(dir) = app.path().app_data_dir() {
                // Before anything reads this folder.
                appdata::migrate::at_start(app.handle(), &dir);
                app.state::<Arc<workspace::WorkspaceState>>()
                    .roots
                    .attach(dir.join("workspaces.json"));
                app.state::<Arc<workspace::WorkspaceState>>()
                    .worktrees
                    .attach(dir.join("worktrees.json"));
                let chats = app.state::<Arc<chats::Chats>>();
                if let Ok(root) = chats.attach(&dir) {
                    app.state::<Arc<workspace::WorkspaceState>>()
                        .roots
                        .keep(root);
                }
                workspace::git_trust::attach(dir.join("git-trust.json"));
                app.state::<Arc<reminders::service::Reminders>>()
                    .start(app.handle().clone(), dir.join("reminders.json"));
            }
            #[cfg(debug_assertions)]
            updates::smoke::at_start(app.handle());
            Ok(())
        })
        // Recorded here, from the window system, so that the page cannot name files to read.
        .on_window_event(|window, event| {
            leaving::on_window_event(window, event);
            if let tauri::WindowEvent::DragDrop(drop) = event {
                saw_drop(window.app_handle(), window.label(), drop);
            }
        })
        .on_webview_event(|webview, event| {
            if let tauri::WebviewEvent::DragDrop(drop) = event {
                saw_drop(webview.app_handle(), webview.label(), drop);
            }
        })
        .invoke_handler(tauri::generate_handler![
            engine::commands::engine_start,
            engine::commands::engine_send,
            engine::commands::engine_stop,
            engine::commands::engine_diagnostics,
            engine::commands::engine_info,
            program_pick::pick_program,
            provider_keys::commands::provider_key_store,
            provider_keys::commands::provider_key_delete,
            provider_keys::commands::provider_key_page,
            appdata::commands::app_store_load,
            appdata::commands::app_store_save,
            appdata::commands::app_set_badge,
            appdata::export::export_markdown,
            appdata::export::export_csv,
            appdata::export::export_picture,
            appdata::export::print_window,
            notify::commands::notify_chat,
            reminders::commands::reminders_list,
            reminders::commands::reminders_chat_list,
            reminders::commands::reminders_chat_cancel,
            reminders::commands::reminders_add,
            reminders::commands::reminders_cancel,
            reminders::commands::reminders_done,
            reminders::commands::reminders_snooze,
            reminders::commands::reminders_allow_model,
            power::commands::keep_awake,
            tray::commands::tray_set_state,
            tray::commands::tray_set_visible,
            reach::commands::reach_status,
            reach::commands::reach_set_shortcut,
            reach::commands::reach_set_login,
            reach::commands::reach_set_keep_running,
            about::app_about,
            updates::update_check,
            updates::update_download,
            updates::update_install,
            chats::commands::chats_root,
            chats::commands::chat_folder_create,
            chats::commands::chat_folder_open,
            chats::commands::chat_folder_save,
            chats::commands::chat_folder_delete,
            chats::commands::chat_folder_confirm_delete,
            workspace::commands::pick_workspace,
            workspace::commands::workspace_request,
            workspace::dropped::drop_resolve,
            workspace::commands::files_list,
            workspace::commands::files_read,
            workspace::commands::files_search,
            workspace::commands::git_branch,
            workspace::commands::git_status,
            workspace::commands::git_diff,
            workspace::trust_commands::git_trust_blocked,
            workspace::trust_commands::git_trust_grant,
            workspace::git_commands::git_stage,
            workspace::git_commands::git_unstage,
            workspace::git_commands::git_stage_all,
            workspace::git_commands::git_commit,
            workspace::git_commands::git_last_commit,
            workspace::git_commands::git_new_branch,
            workspace::git_commands::git_branches,
            workspace::git_commands::git_switch,
            workspace::git_commands::git_discard,
            workspace::ship_commands::git_push,
            workspace::ship_commands::pr_create,
            workspace::ship_commands::pr_status,
            workspace::ship_commands::pr_open,
            workspace::git_commands::worktree_create,
            workspace::git_commands::worktree_list,
            workspace::git_commands::worktree_remove,
            workspace::git_commands::worktree_remove_clean,
            workspace::git_commands::worktree_reveal,
            workspace::git_commands::worktree_state,
            workspace::commands::instruction_files,
            workspace::commands::reveal_path,
            workspace::commands::open_in_editor,
            saya_file::commands::open_saya_file,
            workspace::commands::pty_open,
            workspace::commands::pty_write,
            workspace::commands::pty_resize,
            workspace::commands::pty_close,
            preview::commands::preview_show,
            preview::commands::preview_bounds,
            preview::commands::preview_hide,
            preview::commands::preview_close,
            preview::commands::preview_step,
            smoke::smoke_config,
            smoke::smoke_finish,
        ])
        .build(context);
    let app = match built {
        Ok(app) => app,
        Err(error) => {
            eprintln!("SAYA could not start: {error}");
            std::process::exit(1);
        }
    };

    app.run(move |handle, event| {
        #[cfg(target_os = "macos")]
        match &event {
            // Gives the keyboard back to what had it before a quiet start.
            RunEvent::Ready if start == reach::plan::Start::Hidden => {
                let _ = handle.hide();
            }
            // The Dock icon, when no window is shown.
            RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } => notify::commands::show_window(handle),
            _ => {}
        }
        // Not in `setup`, and not at once: see `apply_later`.
        if matches!(event, RunEvent::Ready)
            && let Some(window) = main_window::get(handle)
        {
            window_fit::apply_later(window);
        }
        // Window close and app quit both end here: leave no engine behind.
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            // Closing its stdin does not block. On the last event the app waits (at most the
            // stop grace, windows already gone) so an engine that does not exit is killed.
            let engine = handle.state::<Arc<engine::EngineState>>();
            if matches!(event, RunEvent::Exit) {
                engine.shutdown();
            } else {
                engine.stop();
            }
            handle.state::<Arc<power::KeepAwake>>().release();
            handle
                .state::<Arc<workspace::WorkspaceState>>()
                .terminals
                .close_all();
        }
    });
}
