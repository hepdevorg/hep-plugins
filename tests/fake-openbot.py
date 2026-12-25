"""An OpenBot 1.3.3 as setup.py meets it: what openbot.sh needs of the REST API, on 127.0.0.1.

Usage: fake-openbot.py <directory> [<setting>...]. It writes its port to <directory>/port and each request to
<directory>/calls. Settings: personal, member, slow (429 once), moved (redirects everything), connected (hepm's
actions are known, with two that setup.json does not list), private (hepos is there, for the admin alone), alone (nobody
signs in, so the install token is what counts).
"""
import json, os, sys, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

work, settings = sys.argv[1], sys.argv[2:]
ROOT = "/api/v2/organizations/default/"
rules, apps = {}, {}
slowed = []


def app(visibility):
    names = [("brain_recall", "read"), ("brain_remember", "write"), ("brain_new", "write"), ("todo_look", "read")]
    tools = [{"name": name, "ref": f"hepos/{name}", "description": "", "effect": effect, "destructive": False, "grantedTo": []}
             for name, effect in names] if "connected" in settings else []
    return {"id": "hepos", "title": "hepos", "source": "address", "directoryEntryId": None, "address": "https://gw.mcp.hep.dev/",
            "visibility": visibility, "everyBot": False, "signIn": True, "tools": tools, "lastError": None}


if "private" in settings:
    apps["hepos"] = app("private")


class OpenBot(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def answer(self, status, body=None, **headers):
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name.replace("_", "-"), value)
        text = b"" if body is None else json.dumps(body).encode()
        self.send_header("Content-Length", str(len(text)))
        self.end_headers()
        self.wfile.write(text)

    def problem(self, status, code, detail, **more):
        self.answer(status, {"status": status, "code": code, "detail": detail, **more})

    def handle_any(self):
        length = int(self.headers.get("Content-Length") or 0)
        text = self.rfile.read(length).decode()
        body = json.loads(text) if text else None
        path, _, query = self.path.partition("?")
        with open(f"{work}/calls", "a", encoding="utf-8") as calls:
            calls.write(f"{self.command} {path.removeprefix(ROOT)} {json.dumps(body) if body else ''}".rstrip() + "\n")
        if "moved" in settings:
            return self.answer(302, Location=f"http://localhost:{self.server.server_port}/elsewhere")
        signed_in = self.headers.get("Authorization") == "Bearer obk_test"
        if "alone" in settings:
            signed_in = self.headers.get("X-OpenBot-Install-Token") == "obk_test"
        if not signed_in:
            return self.problem(401, "AUTH_UNAUTHENTICATED", "Authentication is required.")
        if self.command != "GET" and not self.headers.get("Idempotency-Key"):
            return self.problem(400, "INVALID_REQUEST", "Idempotency-Key is required.")
        if "slow" in settings and self.command == "PUT" and not slowed:
            slowed.append(1)
            return self.answer(429, {"status": 429, "code": "RATE_LIMITED", "detail": "Too fast."}, Retry_After="1")
        parts = [urllib.parse.unquote(part) for part in path.removeprefix(ROOT).split("/")]
        personal = "personal" in settings
        if parts == ["deployment"]:
            return self.answer(200, {"edition": "personal" if personal else "team"})
        if parts == ["people", "me"]:
            return self.answer(200, {"person": {"id": "p1", "role": "member" if "member" in settings else "admin"}, "openbotVersion": "v1.3.3"})
        if parts[:2] == ["people", "me"] and personal:
            parts = parts[2:]
        elif personal and parts[0] == "tool-permissions":
            return self.problem(404, "NOT_FOUND", "Not in the personal edition.")
        if parts == ["apps"] and self.command == "GET":
            # Two pages, the first without hepos.
            if "cursor=" not in query:
                return self.answer(200, {"apps": [{**app("public"), "id": "notion", "address": None}], "nextCursor": "next"})
            return self.answer(200, {"apps": list(apps.values()), "nextCursor": None})
        if parts == ["apps"]:
            apps["hepos"] = app(body.get("visibility", "public"))
            return self.answer(201, apps["hepos"])
        if parts[0] == "apps" and parts[1] in apps:
            if self.command == "DELETE":
                del apps[parts[1]]
                return self.answer(204)
            apps[parts[1]].update(body)
            return self.answer(200, apps[parts[1]])
        if parts == ["tool-permissions"]:
            return self.answer(200, {"toolPermissions": [{"toolRef": "/".join(at), "appId": at[0], "toolName": at[1], "level": level}
                                                         for at, level in rules.items()], "nextCursor": None})
        if parts[0] == "tool-permissions" and self.command == "PUT":
            at = tuple(parts[1:])
            if body["level"] in ("members_choose", "needs_approval"):
                rules.pop(at, None)
            else:
                rules[at] = body["level"]
            return self.answer(200, {"toolRef": "/".join(at), "appId": at[0], "toolName": at[1], "level": body["level"]})
        self.problem(404, "NOT_FOUND", "There is no such thing.")

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = handle_any


server = ThreadingHTTPServer(("127.0.0.1", 0), OpenBot)
with open(f"{work}/port.new", "w", encoding="utf-8") as file:
    file.write(str(server.server_port))
os.rename(f"{work}/port.new", f"{work}/port")
server.serve_forever()
