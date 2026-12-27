"""What 0.1.0 left on a computer, for update-proof.sh: seed it, then check it is still there.

    old-data.py seed <home> <app data dir> [engine of 0.1.0]
    old-data.py check <home> <app data dir> [engine of the updated app]

The app's files are written in 0.1.0's formats. With its engine, two real chats are made too,
answered by the offline provider; one is archived, which is what 0.1.0 called deleting.
"""
import json
import os
import socket
import subprocess
import sys
import time

mode, home, data = sys.argv[1:4]
engine = os.path.abspath(sys.argv[4]) if len(sys.argv) > 4 else None
project = os.path.join(os.path.realpath(home), "project")
copy = os.path.join(os.path.realpath(home), "copy")
kept = os.path.join(home, "..", "seeded.json")
config_home = os.path.join(os.path.realpath(home), "seed-config")


class Engine:
    def __init__(self):
        # The config is only for making the chats; they are kept where the app looks for them.
        env = {"HOME": home, "PATH": "/usr/bin:/bin", "FAKE_KEY": "not-a-real-key"}
        if mode == "seed":
            env["SAYA_CONFIG_HOME"] = config_home
        self.process = subprocess.Popen(
            [engine, "acp"], env=env, cwd=project, text=True,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        )
        self.id = 0
        self.updates = []
        self.call("initialize", {"protocolVersion": 1, "clientCapabilities": {}})

    def call(self, method, params):
        self.id += 1
        self.send({"id": self.id, "method": method, "params": params})
        for line in self.process.stdout:
            message = json.loads(line)
            if "method" in message:
                if "id" in message:
                    self.send({"id": message["id"], "error": {"code": -32601, "message": "no"}})
                else:
                    self.updates.append(message["params"])
            elif message.get("id") == self.id:
                if "error" in message:
                    sys.exit(f"{method}: {message['error']}")
                return message["result"]
        sys.exit(f"{method}: the engine stopped")

    def send(self, message):
        self.process.stdin.write(json.dumps({"jsonrpc": "2.0", **message}) + "\n")
        self.process.stdin.flush()

    def stop(self):
        self.process.stdin.close()
        self.process.wait(30)


def make_chats():
    config = os.path.join(config_home, "saya")
    os.makedirs(config, exist_ok=True)
    with open(os.path.join(config, "config.toml"), "w") as file:
        file.write(
            '[ai]\nprovider = "openai_compatible"\nmodel = "scripted"\n'
            'base_url = "http://127.0.0.1:1439/v1"\napi_key = { env = "FAKE_KEY" }\n'
        )
    fake = os.path.join(os.path.dirname(__file__), "..", "ci", "fake_provider.py")
    provider = subprocess.Popen([sys.executable, fake], stdout=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                socket.create_connection(("127.0.0.1", 1439), 1).close()
                break
            except OSError:
                time.sleep(0.2)
        running = Engine()
        chats = []
        for words in ("case:ok a chat kept from 0.1.0", "case:ok a chat deleted in 0.1.0"):
            made = running.call("session/new", {"cwd": project, "mcpServers": []})
            running.call(
                "session/prompt",
                {"sessionId": made["sessionId"], "prompt": [{"type": "text", "text": words}]},
            )
            chats.append({"id": made["sessionId"], "words": words})
        running.stop()
        return chats
    finally:
        provider.kill()


def holds(now, then):
    """Everything seeded is still there; the app may have added to it."""
    if isinstance(then, dict):
        return isinstance(now, dict) and all(k in now and holds(now[k], v) for k, v in then.items())
    return now == then


if mode == "seed":
    os.makedirs(project)
    git = ["git", "-C", project, "-c", "user.name=proof", "-c", "user.email=proof@localhost"]
    subprocess.run(["git", "init", "-q", project], check=True)
    subprocess.run([*git, "commit", "-q", "--allow-empty", "-m", "start"], check=True)
    subprocess.run([*git, "worktree", "add", "-q", "-b", "saya/proof", copy], check=True)
    chats = make_chats() if engine else []
    first, second = [c["id"] for c in chats] or ["proof-kept", "proof-deleted"]
    files = {
        "chat-meta.json": {
            first: {"title": "Renamed in 0.1.0", "pinned": True},
            second: {"archived": True},
        },
        "app-state.json": {"recent": [project], "lastSessionId": first},
        "settings.json": {"theme": "dark", "textSize": 120, "checkPullRequests": True},
        "drafts.json": {first: "kept across the update"},
        "workspaces.json": [project],
        "worktrees.json": [{"path": copy, "branch": "saya/proof", "repo": project}],
    }
    os.makedirs(data, exist_ok=True)
    for name, value in files.items():
        with open(os.path.join(data, name), "w") as file:
            json.dump(value, file)
    with open(kept, "w") as file:
        json.dump({"files": files, "chats": chats}, file)
    print(f"   seeded {len(files)} files of 0.1.0 and {len(chats)} chats made by its engine")
else:
    with open(kept) as file:
        seeded = json.load(file)
    for name, value in seeded["files"].items():
        with open(os.path.join(data, name)) as file:
            if not holds(json.load(file), value):
                sys.exit(f"{name} lost something that 0.1.0 had saved")
    print(f"   all {len(seeded['files'])} files still hold what 0.1.0 saved")
    if seeded["chats"] and engine:
        running = Engine()
        listed = running.call("session/list", {"cwd": project})["sessions"]
        ids = {s["sessionId"] for s in listed}
        for chat in seeded["chats"]:
            if chat["id"] not in ids:
                sys.exit("a chat made by 0.1.0 is not listed")
            running.updates = []
            running.call(
                "session/load", {"sessionId": chat["id"], "cwd": project, "mcpServers": []}
            )
            if chat["words"] not in json.dumps(running.updates):
                sys.exit("a chat made by 0.1.0 does not show what was said")
        running.stop()
        print(f"   the updated app's engine lists and opens {len(seeded['chats'])} chats of 0.1.0")
