#!/usr/bin/env python3
"""Usage: setup.py [--dry-run | --remove] [--install-token] <address of your OpenBot>

Adds hepos to an OpenBot (CopilotKit) that you administer: one connector, which each person signs in to
with their own hepos account, and a rule for every action of hepos that changes something, so OpenBot
asks before it, in every approval mode. Then every Bot may use it. Run it again at any time: it changes only
what is missing, and gives new hepos actions their rule. A stricter rule of yours (Blocked) stays.

It asks for an API key that you made in OpenBot under Settings > API keys, or reads it from standard input.
The key goes to your OpenBot only, and is never written down or shown. Revoke it when you are done. An OpenBot that
nobody signs in to has no API keys: use --install-token and give the OPENBOT_INSTALL_TOKEN of its .env instead.

--dry-run shows what would change. --remove ends everybody's hepos sign-in there and takes the connector and its
rules out; skills are removed by whoever uploaded them. Needs Python 3.8 or later and nothing else.
"""
import argparse, getpass, json, os, sys, time, urllib.error, urllib.parse, urllib.request, uuid

LOOPBACK = ("localhost", "127.0.0.1", "::1")


class Refused(Exception):
    def __init__(self, status, problem):
        super().__init__(problem.get("detail") or f"OpenBot answered {status}.")
        self.status, self.problem = status, problem


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None  # urllib would send the key along to wherever it is sent


class OpenBot:
    def __init__(self, address, credential):
        self.base = f"{address}/api/v2/organizations/default/"
        self.credential = credential
        self.opener = urllib.request.build_opener(NoRedirect)

    def call(self, method, path, body=None):
        headers = {"Accept": "application/json", "User-Agent": "hepos-openbot-setup", **self.credential}
        if method != "GET":
            headers["Idempotency-Key"] = str(uuid.uuid4())
        if body is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, body, headers, method=method)
        waited = 0
        while True:
            try:
                with self.opener.open(request, timeout=60) as answer:
                    text = answer.read()
                    return json.loads(text) if text else None
            except urllib.error.HTTPError as error:
                wait = int(error.headers.get("Retry-After") or 5) if error.code == 429 else 0
                if wait and waited + wait <= 180:
                    waited += wait
                    time.sleep(wait)
                    continue
                try:
                    problem = json.loads(error.read())
                except ValueError:
                    problem = {}
                raise Refused(error.code, problem if isinstance(problem, dict) else {}) from None

    def pages(self, path, field):
        cursor = ""
        while cursor is not None:
            page = self.call("GET", f"{path}?limit=100" + (f"&cursor={cursor}" if cursor else ""))
            yield from page[field]
            cursor = page["nextCursor"]


def address(text):
    url = urllib.parse.urlsplit(text if "://" in text else f"https://{text}")
    if url.username or url.password or not url.hostname:
        raise argparse.ArgumentTypeError("give the address you open OpenBot at, such as https://bot.example.com")
    if url.scheme != "https" and not (url.scheme == "http" and url.hostname in LOOPBACK):
        raise argparse.ArgumentTypeError(
            "the address must start with https://, or your key would be readable on the way. "
            "On the server itself, http://localhost:<port> works too")
    return f"{url.scheme}://{url.netloc}"


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n", 1)[1], formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("address", type=address)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--remove", action="store_true")
    parser.add_argument("--install-token", action="store_true")
    args = parser.parse_args()
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "setup.json"), encoding="utf-8") as file:
        hepos = json.load(file)
    asked = "OPENBOT_INSTALL_TOKEN" if args.install_token else "OpenBot API key"
    key = (getpass.getpass(f"{asked} (it is not shown): ") if sys.stdin.isatty() else sys.stdin.readline()).strip()
    if not key:
        parser.error(f"no {asked} given")
    bot = OpenBot(args.address, {"X-OpenBot-Install-Token": key} if args.install_token else {"Authorization": f"Bearer {key}"})

    def change(what, *call):
        print(f"{'would ' if args.dry_run else ''}{what}")
        return None if args.dry_run else bot.call(*call)

    me = bot.call("GET", "people/me")
    team = bot.call("GET", "deployment")["edition"] == "team"
    if team and me["person"]["role"] not in ("owner", "admin"):
        sys.exit("This key belongs to somebody who is not an admin of this OpenBot. Nothing was changed.")
    print(f"OpenBot {me['openbotVersion'] or '(no version given)'} at {args.address}")
    # An organization's rule holds for every person; the personal edition has one person and only theirs.
    rules, clear = ("tool-permissions", "members_choose") if team else ("people/me/tool-permissions", "needs_approval")

    host = urllib.parse.urlsplit(hepos["url"]).hostname
    app = next((app for app in bot.pages("apps", "apps") if urllib.parse.urlsplit(app["address"] or "").hostname == host), None)

    if args.remove:
        if not app:
            print("hepos is not a connector here.")
            return
        ruled = [rule["toolName"] for rule in bot.pages(rules, "toolPermissions") if rule["appId"] == app["id"]]
        # The connector goes first, so no action is ever left without its rule.
        change(f"remove the connector {app['title']} and end every sign-in to it", "DELETE", f"apps/{quote(app['id'])}")
        for name in ruled:
            bot.call("PUT", f"{rules}/{quote(app['id'])}/{quote(name)}", {"level": clear})
        print(f"removed {len(ruled)} rules" + ("" if args.install_token else ". Revoke the API key in OpenBot now."))
        return

    if not app:
        app = change(f"add the connector {hepos['title']} ({hepos['url']})", "POST", "apps",
                     {"from": "address", "title": hepos["title"], "url": hepos["url"], **({"visibility": "public"} if team else {})})
        if not app:
            print(f"would make OpenBot ask before {len(hepos['asks'])} actions, and give the connector to every Bot")
            return
    where = f"apps/{quote(app['id'])}"

    # Whatever hepos doesn't list as reading asks, so a new action asks too.
    offered = {tool["name"] for tool in app["tools"]}
    strict = {rule["toolName"] for rule in bot.pages(rules, "toolPermissions")
              if rule["appId"] == app["id"] and rule["level"] in ("always_ask", "blocked")}
    missing = sorted((set(hepos["asks"]) | offered - set(hepos["reads"])) - strict)
    if missing:
        print(f"{'would make' if args.dry_run else 'making'} OpenBot ask before {len(missing)} actions")
    for name in missing if not args.dry_run else ():
        bot.call("PUT", f"{rules}/{quote(app['id'])}/{quote(name)}", {"level": "always_ask"})

    # Bots and other people get it only now that the rules are in place.
    if team and app["visibility"] == "private":
        change("let everyone here connect it, each with their own hepos account", "PATCH", where, {"visibility": "public"})
    if team and not app["everyBot"]:
        change("give it to every Bot", "PATCH", where, {"everyBot": True})
    if args.dry_run:
        return
    print("hepos is ready." if offered else "hepos is ready. OpenBot learns its actions when somebody signs in: run this once more after that.")
    print(f"Each person signs in here: {args.address}/connections/{quote(app['id'])}")


def quote(text):
    return urllib.parse.quote(text, safe="")


try:
    main()
except Refused as error:
    sys.exit({401: "OpenBot does not know this key. Make one under Settings > API keys, or see --install-token in --help."}
             .get(error.status) or f"OpenBot refused: {error}")
except urllib.error.URLError as error:
    sys.exit(f"Can't reach OpenBot: {error.reason}")
except KeyboardInterrupt:
    sys.exit("\nStopped. Run it again to finish.")
