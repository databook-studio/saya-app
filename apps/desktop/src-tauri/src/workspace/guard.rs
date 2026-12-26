//! Path confinement. Every path the webview sends is resolved here: canonicalised (so `..`
//! and symlinks are followed to their real target) and required to lie inside a folder the
//! app has opened as a chat workspace.

use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use super::persist;
use crate::error::AppError;

/// Most workspace folders the app remembers at once.
pub(super) const MAX_ROOTS: usize = 64;

#[derive(Default)]
pub struct Roots {
    allowed: Mutex<Vec<PathBuf>>,
    /// The app's own folder of chats without a folder: always open, never saved or dropped.
    own: Mutex<Option<PathBuf>>,
    store: Mutex<Option<PathBuf>>,
    asking: AtomicBool,
}

fn denied(what: &str) -> AppError {
    AppError::Denied(what.to_string())
}

impl Roots {
    /// Where roots are saved, and the roots saved there so far. Called once at startup.
    pub fn attach(&self, file: PathBuf) {
        let saved = persist::load(&file);
        if let Ok(mut allowed) = self.allowed.lock() {
            *allowed = saved;
        }
        if let Ok(mut store) = self.store.lock() {
            *store = Some(file);
        }
    }

    /// Records a folder the USER chose (a native dialog answered in Rust). Only the dialog
    /// commands call this: the webview has no command that grants a root.
    pub(super) fn grant(&self, folder: &Path) -> Result<PathBuf, AppError> {
        let real = crate::os::canonical(folder)
            .map_err(|_| AppError::NotFound("the folder does not exist".into()))?;
        if !real.is_dir() {
            return Err(denied("the workspace must be a folder"));
        }
        if real.parent().is_none() {
            return Err(denied("the filesystem root cannot be a workspace"));
        }
        let mut allowed = self
            .allowed
            .lock()
            .map_err(|_| denied("state unavailable"))?;
        if !allowed.contains(&real) {
            if allowed.len() >= MAX_ROOTS {
                allowed.remove(0);
            }
            allowed.push(real.clone());
            if let Some(file) = self.store.lock().ok().and_then(|s| s.clone()) {
                persist::save(&file, &allowed);
            }
        }
        Ok(real)
    }

    /// Opens the app's own folder, and what is below it, without a question.
    pub fn keep(&self, folder: PathBuf) {
        if let Ok(mut own) = self.own.lock() {
            *own = Some(folder);
        }
    }

    fn kept(&self, real: &Path) -> bool {
        self.own
            .lock()
            .is_ok_and(|own| own.as_ref().is_some_and(|own| real.starts_with(own)))
    }

    /// Whether the canonical folder is exactly a root.
    pub fn is_root(&self, folder: &Path) -> bool {
        crate::os::canonical(folder)
            .is_ok_and(|real| self.allowed.lock().is_ok_and(|a| a.contains(&real)))
    }

    /// Access for a folder the app does not know yet: true when it already is a root;
    /// otherwise `confirm` (a native dialog) decides. Refuses without asking while another
    /// question is open.
    pub(super) fn request_with(
        &self,
        folder: &Path,
        confirm: impl FnOnce(&Path) -> bool,
    ) -> Result<bool, AppError> {
        let real = crate::os::canonical(folder)
            .map_err(|_| AppError::NotFound("the folder does not exist".into()))?;
        if self.kept(&real) || self.is_root(&real) {
            return Ok(true);
        }
        if self.asking.swap(true, Ordering::SeqCst) {
            return Ok(false);
        }
        let yes = confirm(&real);
        self.asking.store(false, Ordering::SeqCst);
        if yes {
            self.grant(&real)?;
        }
        Ok(yes)
    }

    fn contains(&self, real: &Path) -> bool {
        self.kept(real)
            || self
                .allowed
                .lock()
                .is_ok_and(|a| a.iter().any(|root| real.starts_with(root)))
    }

    /// The canonical workspace folder for `cwd`; it must lie inside an allowed root.
    pub fn workspace(&self, cwd: &str) -> Result<PathBuf, AppError> {
        let real = crate::os::canonical(cwd)
            .map_err(|_| AppError::NotFound("the folder does not exist".into()))?;
        if real.is_dir() && self.contains(&real) {
            Ok(real)
        } else {
            Err(denied("the folder is not an open workspace"))
        }
    }

    /// An existing path under `cwd`, by workspace-relative path. `..`, absolute paths and
    /// symlinks that leave the workspace are refused. An empty `rel` is the workspace itself.
    pub fn resolve(&self, cwd: &str, rel: &str) -> Result<PathBuf, AppError> {
        let root = self.workspace(cwd)?;
        let rel = checked_relative(rel)?;
        let real = crate::os::canonical(root.join(rel))
            .map_err(|_| AppError::NotFound("the path does not exist".into()))?;
        if real.starts_with(&root) {
            Ok(real)
        } else {
            Err(denied("the path leaves the workspace"))
        }
    }

    /// An existing absolute path that lies inside any allowed workspace.
    pub fn resolve_absolute(&self, path: &str) -> Result<PathBuf, AppError> {
        let real = crate::os::canonical(path)
            .map_err(|_| AppError::NotFound("the path does not exist".into()))?;
        if self.contains(&real) {
            Ok(real)
        } else {
            Err(denied("the path is not inside an open workspace"))
        }
    }
}

/// A workspace-relative path with only plain components: no `..`, no root, no prefix.
pub fn checked_relative(rel: &str) -> Result<PathBuf, AppError> {
    if rel.contains('\0') {
        return Err(denied("invalid path"));
    }
    let path = Path::new(rel);
    for part in path.components() {
        if !matches!(part, Component::Normal(_) | Component::CurDir) {
            return Err(denied("the path must be relative to the workspace"));
        }
    }
    Ok(path.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roots_with(dir: &Path) -> Roots {
        let roots = Roots::default();
        roots.grant(dir).unwrap();
        roots
    }

    #[test]
    fn resolves_inside_and_refuses_dotdot() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "x").unwrap();
        let roots = roots_with(dir.path());
        let cwd = dir.path().to_str().unwrap();
        assert!(roots.resolve(cwd, "a.txt").is_ok());
        assert!(roots.resolve(cwd, "").is_ok());
        assert!(matches!(
            roots.resolve(cwd, "../a.txt"),
            Err(AppError::Denied(_))
        ));
        assert!(matches!(
            roots.resolve(cwd, "/etc/passwd"),
            Err(AppError::Denied(_))
        ));
        assert!(matches!(
            roots.resolve(cwd, "a\0.txt"),
            Err(AppError::Denied(_))
        ));
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_symlink_that_escapes() {
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(outside.path().join("secret"), "s").unwrap();
        let dir = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(outside.path(), dir.path().join("link")).unwrap();
        let roots = roots_with(dir.path());
        let cwd = dir.path().to_str().unwrap();
        assert!(matches!(
            roots.resolve(cwd, "link/secret"),
            Err(AppError::Denied(_))
        ));
        assert!(matches!(
            roots.resolve(cwd, "link"),
            Err(AppError::Denied(_))
        ));
    }

    #[test]
    fn refuses_folders_that_were_never_opened() {
        let open = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let roots = roots_with(open.path());
        assert!(roots.workspace(other.path().to_str().unwrap()).is_err());
        assert!(
            roots
                .resolve_absolute(other.path().to_str().unwrap())
                .is_err()
        );
        let sub = open.path().join("sub");
        std::fs::create_dir(&sub).unwrap();
        assert!(roots.workspace(sub.to_str().unwrap()).is_ok());
    }

    #[test]
    fn the_apps_own_folder_is_open_without_a_question_and_stays_open() {
        let own = tempfile::tempdir().unwrap();
        let chat = own.path().join("chat");
        std::fs::create_dir(&chat).unwrap();
        let roots = Roots::default();
        roots.keep(crate::os::canonical(own.path()).unwrap());
        assert!(
            roots
                .request_with(&chat, |_| panic!("must not ask"))
                .unwrap()
        );
        // More folders than the app remembers do not push it out.
        let many: Vec<_> = (0..=MAX_ROOTS)
            .map(|_| tempfile::tempdir().unwrap())
            .collect();
        for folder in &many {
            roots.grant(folder.path()).unwrap();
        }
        assert!(roots.workspace(chat.to_str().unwrap()).is_ok());
    }

    #[test]
    fn refuses_the_filesystem_root_and_files() {
        let roots = Roots::default();
        assert!(roots.grant(Path::new("/")).is_err());
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("f");
        std::fs::write(&file, "x").unwrap();
        assert!(roots.grant(&file).is_err());
        assert!(roots.grant(Path::new("/definitely/not/here")).is_err());
    }

    #[test]
    fn a_request_asks_once_and_a_refusal_or_a_busy_dialog_grants_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let roots = Roots::default();
        assert!(!roots.request_with(dir.path(), |_| false).unwrap());
        assert!(!roots.is_root(dir.path()));
        let nested = roots.request_with(dir.path(), |_| {
            // a second request while the first dialog is open is refused without asking
            let other = tempfile::tempdir().unwrap();
            let asked = std::cell::Cell::new(false);
            let got = roots
                .request_with(other.path(), |_| {
                    asked.set(true);
                    true
                })
                .unwrap();
            assert!(!got && !asked.get());
            true
        });
        assert!(nested.unwrap() && roots.is_root(dir.path()));
        // already a root: true with no question
        assert!(
            roots
                .request_with(dir.path(), |_| panic!("must not ask"))
                .unwrap()
        );
    }
}
