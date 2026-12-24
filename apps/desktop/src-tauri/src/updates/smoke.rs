//! Debug builds only: with `SAYA_UPDATE_SMOKE=1` the app updates itself without a click and
//! says what happened, so a local proof can drive the real commands end to end.

use tauri::{AppHandle, Manager as _, Runtime};

use super::{Pending, update_check, update_download, update_install};
use crate::error::AppError;

pub const SMOKE_ENV: &str = "SAYA_UPDATE_SMOKE";

pub fn at_start<R: Runtime>(app: &AppHandle<R>) {
    if std::env::var(SMOKE_ENV).as_deref() != Ok("1") {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        match run(&app).await {
            // The install asked for a relaunch: the new version reports next.
            Ok(true) => {}
            Ok(false) => app.exit(0),
            Err(error) => {
                println!("SAYA_UPDATE failed: {error}");
                app.exit(1);
            }
        }
    });
}

async fn run<R: Runtime>(app: &AppHandle<R>) -> Result<bool, AppError> {
    let version = app.package_info().version.to_string();
    let check = update_check(app.clone(), app.state::<Pending>()).await?;
    let Some(offer) = check.update else {
        let state = if check.configured { "none" } else { "off" };
        println!("SAYA_UPDATE {state}: running {version}");
        return Ok(false);
    };
    println!("SAYA_UPDATE found {} : running {version}", offer.version);
    update_download(app.clone(), app.state::<Pending>()).await?;
    println!("SAYA_UPDATE verified {}", offer.version);
    update_install(app.clone()).await?;
    println!("SAYA_UPDATE installed {}", offer.version);
    Ok(true)
}
