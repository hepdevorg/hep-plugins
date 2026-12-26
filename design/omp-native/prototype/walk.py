"""walk.py <out> [step...]: walks the panel in a real omp. Run by go.sh."""
import os, re, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tern import Tern
here = os.path.dirname(os.path.abspath(__file__)); out = sys.argv[1]; steps = sys.argv[2:]; os.makedirs(out, exist_ok=True)
kinds = open(here + "/kinds-1.0.0.txt").read().split()
def start(dark=True, cols=int(os.environ.get("COLS") or 110)):
    env = {**os.environ, "COLORFGBG": "15;0" if dark else "0;15"}
    t = Tern([env["OMP_BIN"], "-e", env["STUB"], "--no-title", "--no-lsp", "--model", "anthropic/claude-opus-5-5"], env, os.getcwd(), kinds, dark, cols)
    t.pump(6); return t

shown = lambda t: next((n["p"]["selected"].split("/")[-1] for n in t.nodes.values() if n["k"] in ("list", "picker") and n["p"].get("selected")), None)
def to(t, row):
    for _ in range(12):
        if shown(t) == row or (row == "spend" and any(n["p"].get("role") == "hepos.tiles.on" for n in t.nodes.values())): return
        t.key("down")
    raise SystemExit(f"no row {row}: {shown(t)}")
def ok(what, true): print("ok  " if true else "FAIL", what)
primary = lambda t: [n["p"]["text"] for n in t.nodes.values() if n["k"] == "button" and n["p"].get("variant") == "primary"]
def buttons(t): return {n["p"].get("text"): n["id"] for n in t.nodes.values() if n["k"] == "button"}
def opened(t):
    t.key("panel"); t.until("Registry" if look else "Esc", 20); t.pump(4)
look = os.environ["HEPOS_LOOK"]
for theme in os.environ.get("THEMES", "dark light").split():
    t = start(theme == "dark"); snap = lambda name: t.snap(f"{out}/{name}.{theme}.tsp")
    opened(t); snap("main")
    if steps == ["close"]:
        for i in range(3): t.key("esc"); t.pump(1); print(i, "At a glance" in t.words(), [n["id"] for n in t.nodes.values() if n["k"] == "overlay"])
        t.stop(); continue
    if steps == ["main"]: t.stop(); continue
    if not look:  # today's rows
        def on(label):
            for _ in range(12):
                if re.search("› . [^\\n]*" + label, plain(t)): return
                t.key("down", wait=.6)
            raise SystemExit("no row " + label + "\n" + plain(t))
        plain = lambda t: re.sub(r"\x1b\[[0-9;:]*m", "", "\n".join(str(r) for n in t.nodes.values() if n["k"] == "rows" for r in n["p"].get("lines", [])))
        on("Spend"); t.key("enter"); t.pump(2); snap("spend"); t.key("esc"); t.pump(1); on("Workspace"); t.key("enter"); t.pump(2); t.key("down", "enter"); t.pump(1.5); snap("question")
        t.key("esc", wait=2)
        if not plain(t).strip(): opened(t)
        on("MCP"); t.key("enter"); t.pump(2.5); t.key("down", "down"); t.pump(.5); snap("mcp-connect"); t.stop(); continue
    if look == "panes":
        to(t, "spend"); snap("spend"); t.key("up", "down"); to(t, "hepm"); snap("mcp-row"); print("bad", t.bad); t.stop(); continue
    if "walk" in steps:
        ok("starts on what needs the person", shown(t) == "approvals")
        t.key("down"); ok("down moves", shown(t) == "todo"); t.key("up"); ok("up moves back", shown(t) == "approvals")
        t.key("right"); t.until("Approvals", 5); t.pump(.5); ok("right opens details", any("›" in str(n["p"].get("head")) for n in t.nodes.values())); snap("details"); t.key("esc"); t.until("At a glance"); ok("esc goes back", True)
        rows = next(n for n in t.nodes.values() if n["k"] == "list"); item = lambda name: next(c for c in rows["c"] if c.endswith("/" + name))
        t.event("select", rows["id"], item=item("brain")); ok("a click selects", shown(t) == "brain")
        t.event("activate", rows["id"], item=item("workspace")); t.until("Beta Client", 15); ok("a double click opens", True); t.key("esc"); t.until("At a glance")
        t.event("action", next(n["id"] for n in t.nodes.values() if n["k"] == "button" and n["p"]["text"] == "Model"), act="model"); t.until("Sign in to the Gateway", 15); ok("a click on a button acts as its key", True); snap("signin")
        t.event("action", buttons(t)["Cancel"], act="choose:no"); t.until("At a glance"); ok("a click on Cancel goes back", True)
    to(t, "spend"); t.key("enter"); t.until("What you have left", 10); t.pump(1.5); snap("spend")
    if steps == ["spend"]: t.stop(); continue
    t.key("pgdn"); ok("page down asks Tern to scroll", t.scrolled == "page-down"); t.key("esc"); t.until("At a glance")
    to(t, "workspace"); t.key("enter"); t.until("Beta Client", 15); snap("workspaces"); t.key("down", "enter"); t.pump(1.5); snap("question"); print("     buttons", buttons(t).keys(), "Enter does", primary(t))
    ok("a question starts on Cancel", primary(t) == ["Cancel"]); t.key("up"); ok("the arrow moves to the other", primary(t) != ["Cancel"]); t.key("down", "enter"); t.pump(.6)
    ok("Enter on Cancel changes nothing", "Acme" in t.words()); t.key("esc") if "At a glance" not in t.words() else None; t.until("At a glance")
    to(t, "hepm"); t.key("enter"); t.pump(3); snap("mcp"); t.until("Linear", 15); t.key("down", "down"); t.pump(.4); snap("mcp-connect")
    t.paste("goo\rgle dr"); t.pump(1.5); ok("a paste searches, and its Enter chooses nothing", "Google Drive" in t.words() and not os.path.exists(os.environ["WORK"] + "/opened.log")); snap("mcp-search")
    t.key(*["back"] * 12); t.pump(1.5); t.key(*"wiki"); t.pump(1.5); ok("letters search", "Not allowed" in t.words()); snap("mcp-refused"); t.key("esc"); t.until("At a glance")
    t.pump(.5); t.key("esc"); t.pump(2); ok("esc closes the panel", "At a glance" not in t.words()); print("    ", t.words()[:300]); ok("only kinds of Tern 1.0.0", not t.bad); t.stop()
    json.dump({k: sorted(v) for k, v in t.used.items()}, open(f"{out}/used.{theme}.json", "w"), indent=1)
