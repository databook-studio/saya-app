# Security policy

SAYA is beta software. Security fixes are made for the newest release only.

## Reporting a vulnerability

Please do not open a public issue for a vulnerability that is not fixed yet. Report it privately
on GitHub: this repository > **Security** > **Report a vulnerability**. Say which version and
operating system, how to reproduce it and what it lets someone do. Do not include live keys or
other people's data.

A problem in the agent itself (what it runs, asks or sends to a model) is in the
[SAYA CLI](https://github.com/databook-studio/saya-cli) engine. Report it in either repository.

## What to know when using SAYA

- A command you approve runs with your own rights. On Windows there is no sandbox.
- A folder you open may hold instructions, settings and Git configuration written by someone
  else. Read what an approval asks before allowing it.
- The app checks `saya.databookstudio.com` for updates and installs one only when you ask. An
  update is installed only if it is signed with the app's update key.
- The beta for Windows is not code-signed. Download it only from this repository's Releases
  page and compare it with `SHA256SUMS` there.
