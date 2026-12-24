//! The commands the webview may call. Each validates its input and returns `AppError`.

use std::sync::Arc;

use tauri::{AppHandle, Emitter as _, Manager as _, Runtime, State};
use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind, MessageDialogResult};

use super::consent::{Gate, Question, Verdict};
use super::lifecycle::{Diagnostics, Emitter, EngineState, ExitInfo, RelayCtx};
use super::spawn::{ENGINE_ARGS, sidecar_path, spawn_engine};
use crate::error::AppError;
use crate::login_path::LoginPath;

pub const EVENT_LINE: &str = "engine://line";
pub const EVENT_EXIT: &str = "engine://exit";
pub const EVENT_STDERR: &str = "engine://stderr";
const ALLOW: &str = "Allow";

#[derive(Clone, serde::Serialize)]
struct LinePayload {
    generation: u64,
    line: String,
}

#[derive(Clone, serde::Serialize)]
struct ExitPayload {
    generation: u64,
    #[serde(flatten)]
    info: ExitInfo,
}

struct TauriEmitter<R: Runtime>(AppHandle<R>);

impl<R: Runtime> Emitter for TauriEmitter<R> {
    fn line(&self, generation: u64, line: String) {
        // Before the page sees it, so that a question can be asked about what it names next.
        if let Some(gate) = self.0.try_state::<Gate>() {
            gate.observe(generation, &line);
        }
        let _ = self.0.emit(EVENT_LINE, LinePayload { generation, line });
    }
    fn stderr(&self, generation: u64, line: String) {
        let _ = self.0.emit(EVENT_STDERR, LinePayload { generation, line });
    }
    fn exit(&self, generation: u64, info: ExitInfo) {
        let _ = self.0.emit(EVENT_EXIT, ExitPayload { generation, info });
    }
}

/// Starts `saya acp` and begins relaying its output as events. Returns the generation that
/// tags every event of this child. Fails if an engine is already running.
#[tauri::command]
pub async fn engine_start<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, Arc<EngineState>>,
) -> Result<u64, AppError> {
    // A stopping engine still holds its session locks.
    wait_stopped(state.inner()).await?;
    let path = engine_path(&app).await;
    let mut receiver = None;
    let generation = state.start(|| {
        let (rx, child) = spawn_engine(&app, path)?;
        receiver = Some(rx);
        Ok(child)
    })?;
    let Some(mut rx) = receiver else {
        return Err(AppError::Spawn("no output channel".into()));
    };
    let engine = Arc::clone(state.inner());
    let out = TauriEmitter(app);
    tauri::async_runtime::spawn(async move {
        let mut ctx = RelayCtx::new(generation);
        while let Some(raw) = rx.recv().await {
            if !engine.process(&mut ctx, raw, &out) {
                break;
            }
        }
    });
    Ok(generation)
}

/// The longer `PATH` for the engine, waiting off the async threads while it is being asked for.
async fn engine_path<R: Runtime>(app: &AppHandle<R>) -> Option<std::ffi::OsString> {
    let login = Arc::clone(app.try_state::<Arc<LoginPath>>()?.inner());
    tauri::async_runtime::spawn_blocking(move || login.get().map(ToOwned::to_owned))
        .await
        .ok()?
}

/// Writes one JSON-RPC line to the engine. What would start a program or send data somewhere
/// new waits for a native yes first (see `consent`); a no is answered in the engine's place.
#[tauri::command]
pub async fn engine_send<R: Runtime>(
    app: AppHandle<R>,
    line: String,
    state: State<'_, Arc<EngineState>>,
    gate: State<'_, Gate>,
) -> Result<(), AppError> {
    let generation = state.diagnostics().generation;
    let answer = |line: Option<String>| {
        if let Some(line) = line {
            let _ = app.emit(EVENT_LINE, LinePayload { generation, line });
        }
        Ok(())
    };
    let line = match gate.check(generation, &line)? {
        Verdict::Send(line) => line,
        Verdict::Refuse(refusal) => return answer(refusal),
        Verdict::Ask(question) => {
            let yes = ask(&app, &question).await;
            match gate.answer(*question, yes) {
                Ok(line) => line,
                Err(refusal) => return answer(refusal),
            }
        }
    };
    let engine = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || engine.send_to(generation, &line))
        .await
        .map_err(|e| AppError::Write(e.to_string()))?
}

/// The native question. Anything but the allow button is a no.
async fn ask<R: Runtime>(app: &AppHandle<R>, question: &Question) -> bool {
    let (app, title, text) = (app.clone(), question.title, question.text.clone());
    tauri::async_runtime::spawn_blocking(move || {
        let answer = crate::dialog::message(&app, text)
            .title(title)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(
                ALLOW.into(),
                "Don't allow".into(),
            ))
            .blocking_show_with_result();
        matches!(&answer, MessageDialogResult::Custom(label) if label == ALLOW)
            || matches!(answer, MessageDialogResult::Ok)
    })
    .await
    .unwrap_or(false)
}

/// Stops the engine. Safe to call when it is not running.
#[tauri::command]
pub async fn engine_stop(state: State<'_, Arc<EngineState>>) -> Result<(), AppError> {
    state.stop();
    wait_stopped(state.inner()).await
}

async fn wait_stopped(state: &Arc<EngineState>) -> Result<(), AppError> {
    let engine = Arc::clone(state);
    tauri::async_runtime::spawn_blocking(move || engine.wait_stopped())
        .await
        .map_err(|e| AppError::Spawn(e.to_string()))
}

/// Lifecycle facts and the redacted stderr tail, for the diagnostics view.
#[tauri::command]
pub async fn engine_diagnostics(
    state: State<'_, Arc<EngineState>>,
) -> Result<Diagnostics, AppError> {
    Ok(state.diagnostics())
}

/// What the app starts, for the settings page: the binary's path and its fixed arguments.
#[derive(serde::Serialize)]
pub struct EngineInfo {
    path: String,
    args: Vec<&'static str>,
}

#[tauri::command]
pub async fn engine_info() -> Result<EngineInfo, AppError> {
    let exe = std::env::current_exe().map_err(|_| AppError::NotFound("no app path".into()))?;
    let path = sidecar_path(&exe).ok_or_else(|| AppError::NotFound("no engine path".into()))?;
    Ok(EngineInfo {
        path: path.to_string_lossy().into_owned(),
        args: ENGINE_ARGS.to_vec(),
    })
}
