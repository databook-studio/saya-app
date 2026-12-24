//! Commands behind "Push branch", "Create PR" and the PR chip. The webview names only a
//! folder (resolved through `Roots`) and, for a pull request, its title and body. The remote,
//! the branch, the program and every flag are decided here, and a native question that names
//! the remote and branch comes first: the webview cannot answer it.

use serde::Serialize;
use tauri::{AppHandle, Runtime};
use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind, MessageDialogResult};
use tauri_plugin_opener::OpenerExt as _;

use super::commands::{Ws, blocking};
use super::gh::{Gh, PrStatus, is_github_url};
use super::git_commands::ask;
use super::pr_target::{self, Repo, Target};
use super::ship_git::{self, PUSH_TIMEOUT, PushPlan};
use super::ship_lfs;
use crate::error::AppError;
use crate::shown;

/// A push to more addresses than this says how many are left out.
const MAX_ADDRESSES: usize = 6;

#[derive(Debug, Serialize)]
pub struct PushOutcome {
    pub pushed: bool,
    pub branch: String,
    pub remote: String,
}

#[derive(Debug, Serialize)]
pub struct PrOutcome {
    pub created: bool,
    pub url: Option<String>,
}

/// The project's hooks are never run here, and the user should not think they were.
const NO_PROJECT_HOOKS: &str =
    "The project's own Git hooks (such as a check before pushing) are not run.";

fn target(plan: &PushPlan) -> String {
    let addresses: Vec<String> = plan
        .urls
        .iter()
        .take(MAX_ADDRESSES)
        .map(|url| shown::address(url, 120))
        .collect();
    let more = match plan.urls.len().saturating_sub(MAX_ADDRESSES) {
        0 => String::new(),
        n => format!(", and {n} more"),
    };
    format!(
        "branch {} on {} ({}{more})",
        shown::text(&plan.branch, 80),
        plan.remote,
        addresses.join(", ")
    )
}

pub fn push_question(plan: &PushPlan) -> String {
    let mut text = format!("Push {}?", target(plan));
    if plan.is_default {
        text.push_str(&format!(
            "\n\n{} is the default branch of {}. Pushing it publishes your commits there directly.",
            shown::text(&plan.branch, 80),
            plan.remote
        ));
    }
    format!("{text}\n\n{NO_PROJECT_HOOKS}")
}

/// `owner/name on host`, safe to show.
fn place(repo: &Repo) -> String {
    format!(
        "{} on {}",
        shown::text(&repo.short(), 120),
        shown::text(&repo.host, 80)
    )
}

fn titled(title: &str) -> String {
    let title = title.trim();
    if title.is_empty() {
        "The title and description come from your commits.".to_string()
    } else {
        format!("Title: {}", shown::text(title, 160))
    }
}

pub fn pr_question(target: &Target, title: &str) -> String {
    format!(
        "Create a pull request in {}, into branch {}?\n\nFrom branch {} of {}.\n\n{}\n\n\
         {NO_PROJECT_HOOKS}",
        place(&target.repo),
        shown::text(&target.base, 80),
        shown::text(&target.branch, 80),
        place(&target.from),
        titled(title)
    )
}

/// `origin` is a fork: the person picks which of the two repositories gets the pull request.
pub fn fork_question(parent: &Target, own: &Target, title: &str) -> String {
    format!(
        "{} is a fork of {}. Where should the pull request go?\n\nFrom branch {}, into branch {} of \
         {}, or into branch {} of {}.\n\n{}\n\n{NO_PROJECT_HOOKS}",
        place(&own.repo),
        place(&parent.repo),
        shown::text(&own.branch, 80),
        shown::text(&parent.base, 80),
        place(&parent.repo),
        shown::text(&own.base, 80),
        place(&own.repo),
        titled(title)
    )
}

/// Which of the two buttons was pressed. Some systems answer Yes/No, others the label.
fn picked(answer: &MessageDialogResult, labels: &[String; 2]) -> Option<usize> {
    match answer {
        MessageDialogResult::Yes => Some(0),
        MessageDialogResult::No => Some(1),
        MessageDialogResult::Custom(pressed) => labels.iter().position(|label| label == pressed),
        _ => None,
    }
}

/// Asks in a native dialog where the pull request goes; None when the user declines.
fn choose<R: Runtime>(app: &AppHandle<R>, targets: &[Target], title: &str) -> Option<Target> {
    match targets {
        [only] => ask(
            app,
            "Create pull request?",
            pr_question(only, title),
            "Create",
        )
        .then(|| only.clone()),
        [parent, own] => {
            let into = |t: &Target| format!("Into {}", shown::text(&t.repo.short(), 120));
            let labels = [into(parent), into(own)];
            let answer = crate::dialog::message(app, fork_question(parent, own, title))
                .title("Which repository?")
                .kind(MessageDialogKind::Warning)
                .buttons(MessageDialogButtons::YesNoCancelCustom(
                    labels[0].clone(),
                    labels[1].clone(),
                    "Cancel".into(),
                ))
                .blocking_show_with_result();
            picked(&answer, &labels).map(|i| targets[i].clone())
        }
        _ => None,
    }
}

/// `git push -u origin <current branch>` after a native confirmation; never forced.
#[tauri::command]
pub async fn git_push<R: Runtime>(
    app: AppHandle<R>,
    cwd: String,
    ws: Ws<'_>,
) -> Result<PushOutcome, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || {
        let plan = ship_git::plan(&root)?;
        let yes = if plan.is_default {
            "Push to default branch"
        } else {
            "Push"
        };
        let outcome = |pushed| PushOutcome {
            pushed,
            branch: plan.branch.clone(),
            remote: plan.remote.clone(),
        };
        // Before the question: a push that would be refused is not offered.
        ship_lfs::check(&root, &plan.branch)?;
        if !ask(&app, "Push branch?", push_question(&plan), yes) {
            return Ok(outcome(false));
        }
        ship_git::push(&root, &plan, PUSH_TIMEOUT)?;
        Ok(outcome(true))
    })
    .await
}

/// `gh pr create` for the current branch after a native confirmation. A blank title and body
/// let gh fill them from the commits. Refused on the default branch.
#[tauri::command]
pub async fn pr_create<R: Runtime>(
    app: AppHandle<R>,
    cwd: String,
    title: String,
    body: String,
    ws: Ws<'_>,
) -> Result<PrOutcome, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || {
        let gh = Gh::locate();
        let plan = ship_git::plan(&root)?;
        if plan.is_default {
            return Err(AppError::Denied(format!(
                "{} is the default branch. Start a new branch for the pull request first.",
                plan.branch
            )));
        }
        // Only after the click, and only for a host the user chose.
        let origin = pr_target::origin_repo(&plan.urls, &pr_target::ssh_alias)?;
        gh.ready(&root, &origin.host)?;
        let mut targets = gh.targets(&root, &plan)?;
        targets.retain(|t| t.head() != t.base);
        if targets.is_empty() {
            return Err(AppError::Denied(format!(
                "{} is the branch the pull request would go into. Start a new branch first.",
                plan.branch
            )));
        }
        let Some(target) = choose(&app, &targets, &title) else {
            return Ok(PrOutcome {
                created: false,
                url: None,
            });
        };
        // The question named a branch and where it was pushed: still so?
        if ship_git::plan(&root)? != plan {
            return Err(AppError::Denied(
                "The branch or its remote changed while you were asked. Nothing was created."
                    .into(),
            ));
        }
        let made = gh.create_pr(&root, &target, &title, &body)?;
        Ok(PrOutcome {
            created: true,
            url: made.url,
        })
    })
    .await
}

/// The chip's data: the pull request of the folder's branch, or None.
#[tauri::command]
pub async fn pr_status(cwd: String, ws: Ws<'_>) -> Result<Option<PrStatus>, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || Ok(Gh::locate().pr_status(&root))).await
}

/// Opens a pull request in the default browser. Only https://github.com addresses.
#[tauri::command]
pub async fn pr_open<R: Runtime>(app: AppHandle<R>, url: String) -> Result<(), AppError> {
    if !is_github_url(&url) {
        return Err(AppError::Denied(
            "only github.com links are opened here".into(),
        ));
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| AppError::Workspace("could not open the link".into()))
}

#[cfg(test)]
#[path = "ship_commands_tests.rs"]
mod tests;
