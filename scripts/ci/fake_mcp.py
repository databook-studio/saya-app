# A tool server with one tool, for the installed-app check. It leaves a mark when it is started,
# so a check can tell that nothing was: fake_mcp.py <mark file>.
import json
import sys

with open(sys.argv[1], "a", encoding="utf-8") as mark:
    mark.write("started\n")

for line in sys.stdin:
    message = json.loads(line)
    if "id" not in message:
        continue
    method = message.get("method")
    result = {}
    if method == "initialize":
        result = {
            "protocolVersion": message["params"]["protocolVersion"],
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "fake", "version": "1"},
        }
    elif method == "tools/list":
        result = {"tools": [{"name": "hello", "description": "Says hello", "inputSchema": {"type": "object"}}]}
    print(json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": result}), flush=True)
