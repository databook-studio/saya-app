# Offline provider for the app: the newest "case:X" in the last user message picks the failure, or with "write" a file written by a tool call; anything else answers after a delay.
import http.server,json,re,time
ERR={"401":(401,"bad key"),"402":(402,"no credit"),"404":(404,"no model"),"429":(429,"slow down"),"500":(500,"oops"),"ctx":(400,"context_length_exceeded")}
class H(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a): pass
    def do_GET(s): s.send_response(404); s.end_headers()
    def do_POST(s):
        n=s.headers.get("content-length"); b=b""
        if n: b=s.rfile.read(int(n))
        else:
            while True:
                z=int(s.rfile.readline().strip() or b"0",16)
                if z==0: break
                b+=s.rfile.read(z); s.rfile.readline()
        req=json.loads(b)
        users=[json.dumps(m["content"]) for m in req["messages"] if m["role"]=="user"]
        m=re.findall(r"case:(\w+)",users[-1]) if users else []
        c=m[-1] if m and "ummar" not in users[-1][:200] else ""
        print(c or "answer",len(b),flush=True)
        if c in ERR:
            code,t=ERR[c]; t=json.dumps({"error":{"message":t}}).encode()
            s.send_response(code); s.send_header("content-type","application/json"); s.send_header("content-length",str(len(t))); s.end_headers(); s.wfile.write(t); return
        time.sleep(1 if c in ("ok","write") else 12)
        t=lambda d,f=None:"data: "+json.dumps({"id":"x","object":"chat.completion.chunk","choices":[{"index":0,"delta":d,"finish_reason":f}]})+"\n\n"
        s.send_response(200); s.send_header("content-type","text/event-stream"); s.end_headers()
        if c=="write" and req.get("tools") and req["messages"][-1]["role"]!="tool":
            args=json.dumps({"path":"hello.txt","content":"written by the chat\n"})
            call={"index":0,"id":"call_1","type":"function","function":{"name":"write","arguments":args}}
            s.wfile.write((t({"role":"assistant","tool_calls":[call]})+t({},"tool_calls")+"data: [DONE]\n\n").encode()); return
        try: s.wfile.write((t({"role":"assistant","content":"Answer. "*2500})+t({},"stop")+"data: [DONE]\n\n").encode())
        except BrokenPipeError: pass
http.server.ThreadingHTTPServer(("127.0.0.1",1439),H).serve_forever()
