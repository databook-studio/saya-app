//! Turning the child's raw output into relayed lines, stderr and one exit report.

use super::*;

impl EngineState {
    /// Handles one raw event from the child. Returns false when the relay should stop reading.
    pub fn process(&self, ctx: &mut RelayCtx, event: RawEvent, out: &dyn Emitter) -> bool {
        let generation = ctx.generation;
        match event {
            RawEvent::Stdout(bytes) => match frame_incoming(bytes) {
                IncomingLine::Line(line) => {
                    if !line.is_empty() {
                        out.line(generation, line);
                    }
                    true
                }
                IncomingLine::TooLong => self.close_with(ctx, "line_too_long", out),
                IncomingLine::NotUtf8 => self.close_with(ctx, "not_utf8", out),
            },
            RawEvent::Stderr(bytes) => {
                let text = String::from_utf8_lossy(&bytes).into_owned();
                let kept = self.lock_ring_push(generation, &text);
                if let Some(kept) = kept {
                    out.stderr(generation, kept);
                }
                true
            }
            RawEvent::Failed(message) => {
                let kept = self.lock_ring_push(generation, &format!("read error: {message}"));
                if let Some(kept) = kept {
                    out.stderr(generation, kept);
                }
                true
            }
            RawEvent::Exited { code, signal } => {
                let info = ExitInfo {
                    code,
                    signal,
                    reason: None,
                };
                if !ctx.exit_reported {
                    self.lock().record_exit(generation, &info);
                }
                if !ctx.exit_reported {
                    ctx.exit_reported = true;
                    out.exit(generation, info);
                }
                false
            }
        }
    }

    fn lock_ring_push(&self, generation: u64, text: &str) -> Option<String> {
        let mut inner = self.lock();
        // Output from a child that is no longer current is dropped.
        let current = inner
            .running
            .as_ref()
            .is_some_and(|r| r.generation == generation);
        current.then(|| inner.ring.push(text))
    }

    /// Ends the session because the engine broke the framing rules.
    fn close_with(&self, ctx: &mut RelayCtx, reason: &str, out: &dyn Emitter) -> bool {
        let generation = ctx.generation;
        let child = {
            let mut inner = self.lock();
            if inner
                .running
                .as_ref()
                .is_some_and(|r| r.generation == generation)
            {
                inner.running.take().map(|r| r.child)
            } else {
                None
            }
        };
        if let Some(child) = child {
            self.retire(child);
        }
        let info = ExitInfo {
            code: None,
            signal: None,
            reason: Some(reason.to_string()),
        };
        if !ctx.exit_reported {
            self.lock().record_exit(generation, &info);
            ctx.exit_reported = true;
            out.exit(generation, info);
        }
        false
    }
}
