//! A real engine behind the real relay and gate, in a throwaway home: the config is the test's
//! own, the only keys in its environment are made up, and the answers stand in for the dialog.

use std::net::TcpListener;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::engine::consent::Gate;
use crate::engine::lifecycle::{Emitter, EngineState, ExitInfo, RelayCtx};
use crate::engine::send::deliver;
use crate::engine::spawn::ChildHandle;
use crate::engine::spawn::child::{EngineChild, spawn_child};
use crate::error::AppError;

#[derive(Default)]
struct Said(Mutex<Vec<String>>, Condvar);

impl Said {
    fn push(&self, line: String) {
        self.0.lock().unwrap().push(line);
        self.1.notify_all();
    }
}

struct Watch(Arc<Gate>, Arc<Said>);

impl Emitter for Watch {
    fn line(&self, generation: u64, line: String) {
        self.0.observe(generation, &line);
        self.1.push(line);
    }
    fn stderr(&self, _: u64, _: String) {}
    fn exit(&self, _: u64, _: ExitInfo) {}
}

/// The engine's stdin, with a copy of everything written to it.
struct Tee(EngineChild, Arc<Mutex<Vec<String>>>);

impl ChildHandle for Tee {
    fn write_all(&mut self, bytes: &[u8]) -> Result<(), String> {
        let text = String::from_utf8_lossy(bytes).into_owned();
        self.1.lock().unwrap().push(text);
        self.0.write_all(bytes)
    }
    fn close_stdin(&mut self) {
        self.0.close_stdin();
    }
    fn exited(&mut self) -> bool {
        self.0.exited()
    }
    fn kill(self: Box<Self>) -> Result<(), String> {
        Box::new(self.0).kill()
    }
}

/// What one line from the page came to.
pub struct Sent {
    pub result: Result<(), AppError>,
    /// The dialog's title and body, when one was shown.
    pub asked: Vec<(&'static str, String)>,
}

pub struct Rig {
    bin: PathBuf,
    pub root: PathBuf,
    _dir: tempfile::TempDir,
    pub engine: Arc<EngineState>,
    gate: Arc<Gate>,
    said: Arc<Said>,
    written: Arc<Mutex<Vec<String>>>,
    /// An address the person never agreed to: a connection here means a key was sent.
    stranger: TcpListener,
    manages: std::sync::atomic::AtomicBool,
}

impl Rig {
    /// `None` without `SAYA_BIN`, so the test is skipped.
    pub fn new(config: impl FnOnce(&std::path::Path) -> String) -> Option<Rig> {
        let bin = PathBuf::from(std::env::var_os("SAYA_BIN")?);
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        for sub in ["home", "config/saya", "workspace/.saya", "tmp"] {
            std::fs::create_dir_all(root.join(sub)).unwrap();
        }
        std::fs::write(root.join("config/saya/config.toml"), config(&root)).unwrap();
        let stranger = TcpListener::bind("127.0.0.1:0").unwrap();
        stranger.set_nonblocking(true).unwrap();
        let rig = Rig {
            bin,
            root,
            _dir: dir,
            engine: Arc::default(),
            gate: Arc::default(),
            said: Arc::default(),
            written: Arc::default(),
            stranger,
            manages: Default::default(),
        };
        rig.start();
        Some(rig)
    }

    pub fn start(&self) {
        let mut command = Command::new(&self.bin);
        command
            .arg("acp")
            .current_dir(self.root.join("workspace"))
            .env_clear()
            .env("PATH", "/usr/bin:/bin")
            .env("HOME", self.root.join("home"))
            .env("TMPDIR", self.root.join("tmp"))
            .env("SAYA_CONFIG_HOME", self.root.join("config"))
            .env("OPENAI_API_KEY", "made-up-for-this-test")
            .env("FAKE_KEY", "made-up-for-this-test");
        let mut receiver = None;
        let generation = self
            .engine
            .start(|| {
                let (rx, child) = spawn_child(command).unwrap();
                receiver = Some(rx);
                Ok(Box::new(Tee(child, Arc::clone(&self.written))))
            })
            .unwrap();
        let mut rx = receiver.unwrap();
        let engine = Arc::clone(&self.engine);
        let out = Watch(Arc::clone(&self.gate), Arc::clone(&self.said));
        tauri::async_runtime::spawn(async move {
            let mut ctx = RelayCtx::new(generation);
            while let Some(raw) = rx.recv().await {
                if !engine.process(&mut ctx, raw, &out) {
                    break;
                }
            }
        });
        let hello = self.request("initialize", json!({"protocolVersion": 1}));
        let config = &hello["result"]["agentCapabilities"]["_meta"]["saya"]["mcp"]["config"];
        self.manages
            .store(config.is_object(), std::sync::atomic::Ordering::Relaxed);
        // As the app's provider pages do before they offer anything.
        self.request("_saya/setup/providers", json!({}));
    }

    /// An engine from before server management has nothing for some tests to drive.
    pub fn manages_servers(self) -> Option<Rig> {
        if self.manages.load(std::sync::atomic::Ordering::Relaxed) {
            return Some(self);
        }
        eprintln!("skipped: this engine does not manage servers");
        None
    }

    pub fn restart(&self) {
        self.engine.stop();
        self.engine.wait_stopped();
        self.start();
    }

    /// Sends a line as the page would. `answer` is called in place of the dialog.
    pub fn send_answering(&self, line: &str, answer: impl FnOnce() -> bool + Send) -> Sent {
        let mut asked = Vec::new();
        let result = tauri::async_runtime::block_on(deliver(
            &self.engine,
            &self.gate,
            line,
            |title, text| {
                asked.push((title, text));
                // On a thread of its own, so it may send further lines meanwhile.
                let yes = std::thread::scope(|s| s.spawn(answer).join().unwrap());
                std::future::ready(yes)
            },
            |_, line| self.said.push(line),
        ));
        Sent { result, asked }
    }

    pub fn send(&self, line: &str, yes: bool) -> Sent {
        self.send_answering(line, move || yes)
    }

    fn next_id() -> u64 {
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1000);
        NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    }

    /// A well-formed request the person allows, and the answer to it.
    pub fn request(&self, method: &str, params: Value) -> Value {
        let id = Self::next_id();
        let from = self.said.0.lock().unwrap().len();
        let line = json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params});
        self.send(&line.to_string(), true).result.unwrap();
        self.answer_to(&json!(id), from)
    }

    pub fn heard(&self) -> usize {
        self.said.0.lock().unwrap().len()
    }

    /// The first response with `id` said after the first `from` lines.
    pub fn answer_to(&self, id: &Value, from: usize) -> Value {
        let deadline = Instant::now() + Duration::from_secs(40);
        let mut lines = self.said.0.lock().unwrap();
        loop {
            let found = lines.iter().skip(from).find_map(|line| {
                let message: Value = serde_json::from_str(line).ok()?;
                (message["id"] == *id && message.get("method").is_none()).then_some(message)
            });
            if let Some(message) = found {
                return message;
            }
            assert!(Instant::now() < deadline, "no answer to {id}: {lines:?}");
            lines = self
                .said
                .1
                .wait_timeout(lines, Duration::from_millis(200))
                .unwrap()
                .0;
        }
    }

    pub fn written(&self) -> usize {
        self.written.lock().unwrap().len()
    }

    /// Every line the engine was given is the gate's own writing of it: one of each name.
    pub fn all_written_lines_are_rewritten(&self) {
        for bytes in self.written.lock().unwrap().iter() {
            let line = bytes.strip_suffix('\n').expect("one line");
            let message: Value = serde_json::from_str(line).expect("one message");
            assert_eq!(message.to_string(), line);
        }
    }

    pub fn config(&self) -> Vec<u8> {
        std::fs::read(self.root.join("config/saya/config.toml")).unwrap()
    }

    pub fn stranger_address(&self) -> String {
        format!("http://{}/v1", self.stranger.local_addr().unwrap())
    }

    /// Whether anything connected to the stranger, waiting a moment for a late connection.
    pub fn stranger_was_reached(&self, wait: Duration) -> bool {
        let deadline = Instant::now() + wait;
        loop {
            if self.stranger.accept().is_ok() {
                return true;
            }
            if Instant::now() > deadline {
                return false;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
}

impl Drop for Rig {
    fn drop(&mut self) {
        self.engine.stop();
        self.engine.wait_stopped();
    }
}
