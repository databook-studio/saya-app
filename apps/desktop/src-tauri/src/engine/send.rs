//! One line from the page: through the gate, then to the engine. The command and the live
//! test both use it; they differ in who answers the question and where a refusal goes.

use std::future::Future;
use std::sync::Arc;

use super::consent::{Gate, Verdict};
use super::lifecycle::EngineState;
use crate::error::AppError;

/// `ask` shows the question (title, body) and says whether it was allowed. `reply` answers
/// the page in the engine's place.
pub(super) async fn deliver<F: Future<Output = bool>>(
    engine: &Arc<EngineState>,
    gate: &Gate,
    line: &str,
    ask: impl FnOnce(&'static str, String) -> F,
    reply: impl Fn(u64, String),
) -> Result<(), AppError> {
    let generation = engine.diagnostics().generation;
    let answer = |line: Option<String>| {
        if let Some(line) = line {
            reply(generation, line);
        }
        Ok(())
    };
    let line = match gate.check(generation, line)? {
        Verdict::Send(line) => line,
        Verdict::Refuse(refusal) => return answer(refusal),
        Verdict::Ask(question) => {
            let yes = ask(question.title, question.text.clone()).await;
            match gate.answer(*question, yes) {
                Ok(line) => line,
                Err(refusal) => return answer(refusal),
            }
        }
    };
    let engine = Arc::clone(engine);
    tauri::async_runtime::spawn_blocking(move || engine.send_to(generation, &line))
        .await
        .map_err(|e| AppError::Write(e.to_string()))?
}
