"""tern.py: stands in for Tern 1.0.0 in front of a real omp. Answers as Tern does, keeps what omp draws, sends keys,
pastes and clicks, and writes each screen as a .tsp file for Tern's own renderer."""
import codecs, json, os, pty, re, select, signal, struct, fcntl, termios, time
APC = re.compile(r"\x1b_tsp;(\w+);((?:[A-Za-z0-9_]+=[^;]*;)*)(.*?)\x1b\\", re.S)
FEATURES = "blobs settle adopt dock reduce-motion aside scroll styles flow font pace tray annotate window jobs inline hold hibernate".split()
class Tern:
    def __init__(self, argv, env, cwd, kinds, dark=True, cols=110, rows=40, ver="1.0.0", features=FEATURES):
        self.kinds, self.dark, self.cols, self.rows, self.ver, self.features = kinds, dark, cols, rows, ver, features
        self.pid, self.fd = pty.fork()
        if not self.pid:
            os.chdir(cwd); os.execve(argv[0], argv, env)
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
        self.buf, self.parts, self.sf, self.nodes, self.sheets, self.bad, self.used, self.text = "", {}, None, {}, [], [], {}, codecs.getincrementaldecoder("utf8")("replace")
        self.open = None; self.scrolled = self.focus = None; self.raw = ""
    def write(self, s): os.write(self.fd, s.encode())
    def say(self, verb, body): self.write(f"\x1b_tsp;{verb};{json.dumps(body, ensure_ascii=False)}\x1b\\")
    def pump(self, seconds=.1):
        end = time.time() + seconds
        while (left := end - time.time()) > 0:
            if select.select([self.fd], [], [], left)[0]:
                try: data = os.read(self.fd, 1 << 16)
                except OSError: return False
                if not data: return False
                self.take(self.text.decode(data))
        return True
    def take(self, s):
        self.buf += s
        def message(m):
            verb, params, body = m[1], dict(p.split("=", 1) for p in m[2].split(";") if p), m[3]
            if "c" in params:
                held = self.parts.setdefault(params["c"], [verb, ""]); held[1] += body
                if params.get("m") == "1": return ""
                verb, body = self.parts.pop(params["c"])
            if verb != "b": self.message(verb, json.loads(body))
            return ""
        self.buf = APC.sub(message, self.buf)
        cut = self.buf.rfind("\x1b"); rest = self.buf if cut < 0 else self.buf[:cut] if "\x1b_tsp" in self.buf[cut:] or len(self.buf) - cut < 12 else self.buf
        for ask, answer in (("\x1b[c", "\x1b[?62;22c"), ("\x1b[?u", "\x1b[?0u"), ("\x1b]11;?", "\x1b]11;rgb:%s\x07" % ("1e1e/1e1e/2e2e" if self.dark else "ffff/ffff/ffff")), ("\x1b]10;?", "\x1b]10;rgb:%s\x07" % ("dddd/dddd/dddd" if self.dark else "2222/2222/2222")), ("\x1b[?996n", "\x1b[?997;%dn" % (1 if self.dark else 2))):
            for _ in range(rest.count(ask)): self.write(answer)
        self.raw = (self.raw + rest)[-20000:]; self.buf = self.buf[len(rest):]
    def message(self, verb, b):
        if os.environ.get("TERN_LOG"): open(os.environ["TERN_LOG"], "a").write(verb + ";" + json.dumps(b, ensure_ascii=False)[:1500] + "\n")
        if verb == "q" and b.get("q") == "hello":
            self.say("r", {"r": "hello", "v": 1, "term": "tern", "ver": self.ver, "kinds": self.kinds, "features": self.features, "apc": 65536, "credits": 2, "cols": self.cols, "cell": {"w": 7.8, "h": 17}, "dark": self.dark, "reduceMotion": False, "hour12": False})
        elif verb == "q" and b.get("q") == "blobs": self.say("r", {"r": "blobs", "have": []})
        elif verb == "o": self.sf, self.open, self.nodes = b["id"], b, {b["id"]: {"id": b["id"], "k": "", "p": {}, "c": []}}
        elif verb == "s": self.sheets.append(b)
        elif verb == "f":
            for op in b.get("ops", []): self.op(op)
            self.say("e", {"ev": "ack", "sf": b["sf"], "s": b["s"]})
    def add(self, node, parent, before):
        self.used.setdefault(node["k"], set()).update((node.get("p") or {}).keys())
        if node["k"] not in self.kinds: self.bad.append(f"kind {node['k']}")
        mine = {"id": node["id"], "k": node["k"], "p": dict(node.get("p") or {}), "c": [], "up": parent}
        self.nodes[node["id"]] = mine; kids = self.nodes[parent]["c"]
        kids.insert(kids.index(before) if before in kids else len(kids), node["id"])
        for child in node.get("c") or []: self.add(child, node["id"], None)
    def op(self, op):
        name, id, *a = op if len(op) > 1 else [op[0], None]
        if name == "add": self.add(a[2], a[0], a[1])
        elif name == "set" and id in self.nodes:
            for k, v in a[0].items(): self.nodes[id]["p"].pop(k, None) if v is None else self.nodes[id]["p"].__setitem__(k, v)
            self.used.setdefault(self.nodes[id]["k"], set()).update(a[0])
        elif name == "text" and id in self.nodes: p = self.nodes[id]["p"]; p["text"] = (p.get("text", "") if a[0] == "append" else "") + a[1]
        elif name == "splice" and id in self.nodes: p = self.nodes[id]["p"]; t = p.get("text", ""); p["text"] = t[:a[0]] + a[2] + t[a[0] + a[1]:]
        elif name in ("move", "del") and id in self.nodes:
            up = self.nodes[self.nodes[id]["up"]]["c"]; up.remove(id)
            if name == "del": return self.drop(id)
            self.nodes[id]["up"] = a[0]; kids = self.nodes[a[0]]["c"]; kids.insert(kids.index(a[1]) if a[1] in kids else len(kids), id)
        elif name == "focus": self.focus = id
        elif name == "scroll": self.scrolled = a[0]
    def drop(self, id):
        for c in self.nodes.pop(id)["c"]: self.drop(c)
    def tree(self, id):
        n = self.nodes[id]; return {"id": n["id"], "k": n["k"], "p": n["p"], "c": [self.tree(c) for c in n["c"]]}
    def words(self, root="layer"):
        if root not in self.nodes: return ""
        n = self.nodes[root]; out = []
        if n["p"].get("hidden"): return ""
        def walk(v):
            if isinstance(v, str): out.append(v)
            elif isinstance(v, dict): [walk(x) for k, x in v.items() if k not in ("s", "id", "icon", "role", "fg", "seed", "dot", "tone", "k", "variant")]
            elif isinstance(v, list): [walk(x) for x in v]
        walk(n["p"]); return " ".join(out + [self.words(c) for c in n["c"]])
    def until(self, pattern, seconds=20, root="layer"):
        end = time.time() + seconds
        while time.time() < end:
            if re.search(pattern, self.words(root)): return True
            if not self.pump(.1): break
        raise SystemExit(f"no {pattern!r} in: {self.words(root)[:1500]}\n--- raw: {self.raw[-1500:]!r}")
    def key(self, *keys, wait=.25):
        for k in keys: self.write({"up": "\x1b[A", "down": "\x1b[B", "right": "\x1b[C", "left": "\x1b[D", "enter": "\r", "esc": "\x1b", "back": "\x7f", "pgdn": "\x1b[6~", "pgup": "\x1b[5~", "panel": "\x1b[106;7u"}.get(k, k)); self.pump(wait)
    def paste(self, s): self.write(f"\x1b[200~{s}\x1b[201~"); self.pump(.4)
    def find(self, test): return [n for n in self.nodes.values() if test(n)]
    def event(self, ev, id, **more): self.say("e", {"ev": ev, "sf": self.sf, "id": id, **more}); self.pump(.4)
    # One screen: what stands in the layer now, over an empty chat.
    def snap(self, path):
        self.pump(.5); sf = {k: v for k, v in self.open.items() if k not in ("adopt",)}
        ops = [["add", r, self.sf, None, {"id": r, "k": "col"} if r != "layer" else self.tree(r)] for r in ("main", "dock", "layer")]
        lines = [f"tsp;o;{json.dumps(sf, ensure_ascii=False)}", *(f"tsp;s;{json.dumps(s, ensure_ascii=False)}" for s in self.sheets), f"tsp;f;{json.dumps({'sf': self.sf, 's': 1, 'ops': ops}, ensure_ascii=False)}"]
        open(path, "w").write("\n".join(lines) + "\n")
    def stop(self):
        try: os.kill(self.pid, signal.SIGTERM)
        except ProcessLookupError: return
        for _ in range(50):
            self.pump(.05)
            if os.waitpid(self.pid, os.WNOHANG)[0]: return
        os.kill(self.pid, signal.SIGHUP)
