# Releasing SAYA

A release is a tag. The `release` workflow builds, checks and packages it and leaves a **draft**
release on this repository. Nothing reaches anyone until **you** publish that draft. Publishing
is also what moves the update feed (the `update feed` workflow). It has to be a person: a release
published by a workflow's own token starts no other workflow.

**Never paste a password, key or token into a chat, a file in this repository or an issue.**
Every command below sends it straight from your computer to GitHub.

## Opening day, once

Do these in order. `gh auth login` must have been done.

The app asks `https://saya.databookstudio.com/updates/<beta|stable>/latest.json` for updates.
That address is built into every copy, so **keep the domain on automatic renewal**. Its DNS
record (`CNAME saya` to `databook-studio.github.io`) is already in place. Before anything else,
claim the domain so that nobody else can use that record:

- [ ] GitHub organisation > Settings > Pages > **Add a domain** `databookstudio.com`, and add the
      `TXT` record it shows at your DNS provider. Wait until it says verified.

### 1. Create the repository

- [ ] Create `databook-studio/saya-app`, **public** and **empty**: no README, licence or
      `.gitignore` from GitHub.

### 2. Push one commit

The repository starts with a single commit holding the files as they are. Make it in a new
folder, from the checkout that has the finished `main`; never push that checkout itself.

- [ ] Copy the tracked files:
      `mkdir ../saya-app-public && git archive main | tar -x -C ../saya-app-public`
- [ ] `cd ../saya-app-public && git init -b main`, then choose the address the commit will show
      for everyone, for example your GitHub `noreply` address:
      `git config user.email "<id>+<user>@users.noreply.github.com"`
- [ ] `git add -A && git commit -m "feat: SAYA desktop app"`
- [ ] `git remote add origin https://github.com/databook-studio/saya-app.git`, then
      `git push -u origin main`. No other branch and no tag.

Work in this folder from now on (`npm ci` first). The steps below run there.

### 3. Store the eight secrets

Two belong to updates and six to Apple.

**Updates.** The app installs only packages signed with its own key; the public half is already
in `apps/desktop/src-tauri/tauri.conf.json` (`plugins.updater.pubkey`). **If the private key is
lost, installed copies can never be updated again.** If someone else gets it and your domain,
they can push software to your users.

- [ ] `gh secret set TAURI_SIGNING_PRIVATE_KEY -R databook-studio/saya-app < "$HOME/.saya-release/update.key"`
- [ ] `gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD -R databook-studio/saya-app` and type the
      password at the hidden prompt.
- [ ] Keep a copy **offline**: `update.key`, `update.key.pub` and the password, in your password
      manager and on a drive you put away.

If there is no such key yet, or the public value is being replaced (safe only before the first
release), make one with
`mkdir -p "$HOME/.saya-release" && npm run tauri -w apps/desktop -- signer generate -w "$HOME/.saya-release/update.key"`,
put the line in `update.key.pub` into `tauri.conf.json` and commit it. The public key is not a
secret. This is a key of SAYA's own: do not reuse another product's.

**Apple: signing and notarisation.** GitHub never shows a stored secret again, so these come
from the original files.

| Secret                       | What it is                                                   | Where to find it                                                                     |
| ---------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `APPLE_CERTIFICATE`          | Developer ID Application certificate with its key, as base64 | Keychain Access > My Certificates > "Developer ID Application: …" > Export as `.p12` |
| `APPLE_CERTIFICATE_PASSWORD` | the password you give that export                            | you choose it                                                                        |
| `APPLE_SIGNING_IDENTITY`     | the certificate's full name, with the team id                | `security find-identity -v -p codesigning`                                           |
| `APPLE_API_ISSUER`           | Issuer ID                                                    | App Store Connect > Users and Access > Integrations > App Store Connect API          |
| `APPLE_API_KEY`              | that key's Key ID                                            | same page                                                                            |
| `APPLE_API_KEY_BASE64`       | the key file `AuthKey_<id>.p8`, as base64                    | downloaded once when the key was made; make a new key if it is gone                  |

- [ ] `base64 -i certificate.p12 | gh secret set APPLE_CERTIFICATE -R databook-studio/saya-app`
- [ ] `base64 -i AuthKey_XXXX.p8 | gh secret set APPLE_API_KEY_BASE64 -R databook-studio/saya-app`
- [ ] For the other four, `gh secret set NAME -R databook-studio/saya-app` and type the value at
      the prompt.
- [ ] Delete the exported `.p12`.

### 4. Repository settings

A public repository takes pull requests from strangers. The workflows that run for them
(`checks`, `windows`) read no secret and may write nothing; the release workflow never starts
from a pull request. These settings cover the rest:

- [ ] Settings > Actions > General > **Require approval for all external contributors** (fork
      pull request workflows).
- [ ] Same page, Workflow permissions: **Read repository contents**, and leave "Allow GitHub
      Actions to create and approve pull requests" off.
- [ ] Settings > Advanced Security: turn on **Private vulnerability reporting** (`SECURITY.md`
      sends people there), secret scanning and push protection.
- [ ] Settings > Rules > Rulesets, three of them: `main` (pull request and passing checks, no
      force push); tags `v*` (only you may create them); branches `ci/**` (only you may create or
      push them: a push to `ci/release` runs the release workflow, which can read the secrets).
      Leave `gh-pages` without a pull request rule: the `update feed` workflow pushes to it.
- [ ] Give write access only to people who may release: anyone who has it can read the secrets
      by changing a workflow on a branch.

### 5. The first release

- [ ] Dry run first: Actions > release > Run workflow on `main`, **Dry run** ticked. With the
      secrets stored it signs and notarises the Mac build and publishes nothing.
- [ ] Then follow [Each release](#each-release) up to **Publish**.

### 6. The site branch

- [ ] Publishing runs the `update feed` workflow, which creates the `gh-pages` branch. Check
      that it is green under Actions and that the branch is there.

### 7. Pages and the custom domain

GitHub Pages can be turned on only for the public repository, and only once `gh-pages` exists.
Until it is on, the update address does not answer; no copy that could ask is out yet.

- [ ] Settings > Pages > Deploy from a branch > `gh-pages`, folder `/` (GitHub may already have
      chosen it).
- [ ] Custom domain `saya.databookstudio.com` (the branch already holds its `CNAME` file). When
      the certificate is ready, tick **Enforce HTTPS**.
- [ ] Check that `curl https://saya.databookstudio.com/updates/beta/latest.json` shows the
      version you published.

## The website

The pages at `saya.databookstudio.com` (download, help, privacy) are the files in `site/`. The
`site` workflow copies them onto `gh-pages` when a change to them reaches `main`, and can be run
by hand (Actions > site > Run workflow, on `main`). It only adds and overwrites its own files:
it never changes `CNAME`, `updates/` or `releases/`, and removes nothing, so a page that is no
longer wanted is deleted from `gh-pages` by hand. It waits in the same line as `update feed`.

The download button goes to the Releases page, so no release needs the pages edited. When what
the app sends, asks or stores changes, change `site/privacy.html` and `site/help.html` with it.

## Windows signing (not for the beta)

The beta ships unsigned: Windows shows "Windows protected your PC" and the user picks
**More info > Run anyway**. To sign later, set the variable `WINDOWS_SIGN_COMMAND` (with `%1`
for the file) and give the `Installer` step the secrets the command reads. It is marked
`SIGNING SWITCH` in `.github/workflows/release.yml`.

## Each release

- [ ] The version is raised (`apps/desktop/package.json`; `scripts/version.test.mjs` names what
      follows it), third-party notices are up to date, and `main` is green.
- [ ] Optional dry run: GitHub > Actions > release > Run workflow, **Dry run** ticked. It builds
      everything, keeps the files for 14 days and publishes nothing.
- [ ] Tag and push. Beta: `git tag v0.1.0-beta && git push origin v0.1.0-beta`. Full release:
      the same without `-beta`. The tag must name the version. The workflow stops at once, with a
      list, if anything above is missing.
- [ ] Releases > open the draft. Download the `.dmg` and the `.exe` and
      try them on a computer that did not build them: it opens, a chat answers, a saved key is
      still there after updating from the previous version.
- [ ] Write what changed into the draft and **Publish**. Leave "pre-release" ticked for a beta:
      it decides which feed moves.
- [ ] A few minutes later `https://saya.databookstudio.com/updates/beta/latest.json` shows the new
      version.

If a release is bad: there is no downgrade. Publish a higher version. To stop offering it
meanwhile, put the previous `latest.json` back in the `gh-pages` branch.

## Channels

A beta build reads the beta feed, a full-release build the stable feed. A full release writes
both, so beta users get it, and from then on follow full releases.

## Proving updates on a Mac

`bash scripts/release/update-proof.sh /tmp/saya-proof` builds two versions with a throwaway key
and updates one into the other from this computer. It does not touch your key or your data.
