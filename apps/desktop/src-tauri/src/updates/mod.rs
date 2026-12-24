//! Updates from the public releases, run from Rust: the page asks, on the user's click for
//! anything beyond a check, and holds no updater permission. The plugin verifies the signature
//! and that it was made for the announced version, and offers only newer versions.

pub mod policy;
#[cfg(debug_assertions)]
pub mod smoke;

use std::sync::{Arc, Mutex, MutexGuard};

use serde::Serialize;
use tauri::{AppHandle, Manager as _, Runtime, State};
use tauri_plugin_updater::{Update, UpdaterExt as _};

use crate::error::AppError;
use crate::leaving::{self, Leaving};
use crate::{engine::EngineState, workspace::WorkspaceState};

/// The update last found, and its package once it was downloaded and verified.
#[derive(Default)]
pub struct Pending(Mutex<Found>);

#[derive(Default)]
struct Found {
    update: Option<Update>,
    package: Option<Vec<u8>>,
}

impl Pending {
    fn lock(&self) -> MutexGuard<'_, Found> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }
}

#[derive(Serialize)]
pub struct Offer {
    pub version: String,
    /// The release page, for "What changed".
    pub notes_url: Option<String>,
}

#[derive(Serialize)]
pub struct Check {
    /// False in a build with no release key or address: it never looks.
    pub configured: bool,
    pub update: Option<Offer>,
}

fn failed(what: &str) -> AppError {
    AppError::Update(format!("the update could not be {what}"))
}

#[tauri::command]
pub async fn update_check<R: Runtime>(
    app: AppHandle<R>,
    pending: State<'_, Pending>,
) -> Result<Check, AppError> {
    let settings = app.config().plugins.0.get("updater");
    if !policy::configured(settings) {
        return Ok(Check {
            configured: false,
            update: None,
        });
    }
    let found = app
        .updater()
        .map_err(|_| failed("checked for"))?
        .check()
        .await
        .map_err(|_| failed("checked for"))?;
    let offer = found.as_ref().map(|update| Offer {
        version: update.version.clone(),
        notes_url: policy::notes_link(update.body.as_deref()),
    });
    let mut held = pending.lock();
    let same = held.update.as_ref().map(|u| &u.version) == found.as_ref().map(|u| &u.version);
    if !same {
        held.package = None;
    }
    held.update = found;
    Ok(Check {
        configured: true,
        update: offer,
    })
}

/// Fetches and verifies the package. Nothing on disk changes.
#[tauri::command]
pub async fn update_download<R: Runtime>(
    app: AppHandle<R>,
    pending: State<'_, Pending>,
) -> Result<(), AppError> {
    let update = {
        let held = pending.lock();
        if held.package.is_some() {
            return Ok(());
        }
        held.update.clone().ok_or_else(|| failed("found"))?
    };
    let insecure = app
        .config()
        .plugins
        .0
        .get("updater")
        .is_some_and(|u| u["dangerousInsecureTransportProtocol"].as_bool() == Some(true));
    if !policy::may_download(update.download_url.scheme(), insecure) {
        return Err(failed("downloaded"));
    }
    let package = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|_| failed("downloaded and verified"))?;
    pending.lock().package = Some(package);
    Ok(())
}

/// Stops the engine, installs the verified package and relaunches. A terminal that is running a
/// program is asked about first; `false` means the user kept it, and nothing was touched.
#[tauri::command]
pub async fn update_install<R: Runtime>(app: AppHandle<R>) -> Result<bool, AppError> {
    let handle = app.clone();
    let go =
        tauri::async_runtime::spawn_blocking(move || leaving::confirm(&handle, Leaving::Update))
            .await
            .map_err(|_| failed("installed"))?;
    if !go {
        return Ok(false);
    }
    let (update, package) = {
        let pending = app.state::<Pending>();
        let mut held = pending.lock();
        let update = held.update.clone().ok_or_else(|| failed("found"))?;
        let package = held.package.take().ok_or_else(|| failed("downloaded"))?;
        (update, package)
    };
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // Windows cannot replace a program that runs, and the installer ends this one itself.
        handle.state::<Arc<EngineState>>().shutdown();
        handle.state::<Arc<WorkspaceState>>().terminals.close_all();
        update.install(package).map_err(|_| failed("installed"))
    })
    .await
    .map_err(|_| failed("installed"))??;
    app.request_restart();
    Ok(true)
}
