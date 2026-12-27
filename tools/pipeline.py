# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Runner for the superkeyboard agents.

Waits for specs/current_task.md to become APPROVED, then drives the OpenCode agents
planner -> worker -> validator, checks every result and does all git work.
It stops at Checkpoint B. When the spec becomes ACCEPTED it fast-forwards main and pushes it.

  uv run --script tools/pipeline.py          wait for approved tasks
  uv run --script tools/pipeline.py --once   one pass, then exit
  uv run --script tools/pipeline.py --check  test tools, agents and models, change nothing
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from functools import cache
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "specs" / "current_task.md"
PLAN = ROOT / "tasks" / "plan.json"
REPORTS = ROOT / "reports"
STATE = REPORTS / "pipeline-state.json"
SUMMARY = REPORTS / "checkpoint_summary.md"
STOP_FILE = REPORTS / "stop-request"
AGENTS = ("planner", "worker", "validator")
CONTROL = (".gitignore", ".gitattributes", "opencode.json", "specs/", "tools/", "docs/", "src/texts/")  # files the project manager or owner may change
POLL_S = 15
LOCK_PORT = 47631  # held while the runner works, so that two runners never share the repo
AGENT_TIMEOUT_S = 60 * 60
MIN_CONTEXT = 32768
MAX_FILES_PER_STEP = 3


class Stop(Exception):
    """Needs a decision or a fix by the project manager."""


class Wait(Exception):
    """Temporary problem (workstation off); try again later."""


class Halt(Exception):
    """Stop requested through tools/mcp_server.py; the next start resumes at the first unfinished step."""


class Retry(Exception):
    """The attempt failed; the agent gets the problems and one more try."""

    def __init__(self, problems: list[str]) -> None:
        super().__init__("; ".join(problems))
        self.problems = problems


# ---------- small helpers ----------

def say(text: str) -> None:
    print(f"{time.strftime('%H:%M:%S')}  {text}", flush=True)


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")


def check_stop() -> None:
    if STOP_FILE.exists():
        STOP_FILE.unlink()
        raise Halt


def refresh_path() -> None:
    """Windows: add PATH entries from the registry. The Claude app may have started before they were set."""
    if os.name != "nt":
        return
    import winreg
    have = os.environ.get("PATH", "").split(os.pathsep)
    for root, key in ((winreg.HKEY_CURRENT_USER, "Environment"),
                      (winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment")):
        try:
            with winreg.OpenKey(root, key) as k:
                value = winreg.ExpandEnvironmentStrings(winreg.QueryValueEx(k, "Path")[0])
        except OSError:
            continue
        have += [d for d in value.split(os.pathsep) if d and d not in have]
    os.environ["PATH"] = os.pathsep.join(have)


def load_state() -> dict:
    try:
        return json.loads(read(STATE))
    except (OSError, ValueError):
        return {}


def save_state(**changes) -> dict:
    state = load_state() | changes | {"updated": time.strftime("%Y-%m-%d %H:%M:%S")}
    write(STATE, json.dumps(state, ensure_ascii=False, indent=2) + "\n")
    return state


def git(*args: str, check: bool = True) -> str:
    p = subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=ROOT, capture_output=True,
                       text=True, encoding="utf-8", errors="replace")
    if check and p.returncode:
        raise Stop(f"git {args[0]}: {(p.stderr or p.stdout).strip()}")
    return p.stdout


def changed_files() -> list[str]:
    out = git("status", "--porcelain", "-z", "--untracked-files=all", "--no-renames")
    return [entry[3:] for entry in out.split("\0") if entry]


def commit(paths: list[str], message: str) -> str:
    """Commit exactly these paths. Returns the short sha, or "" if nothing changed."""
    paths = [p for p in paths if p in changed_files()]
    if not paths:
        return ""
    git("add", "--", *paths)
    git("commit", "-q", "-m", message, "--", *paths)
    return git("rev-parse", "--short", "HEAD").strip()


# ---------- spec ----------

class Spec:
    def __init__(self) -> None:
        self.text = read(SPEC)
        head = re.search(r"^# Task (\S+) — (.+)$", self.text, re.M)
        status = re.search(r"^- \*\*Status:\*\* `([A-Z]+)`", self.text, re.M)
        branch = re.search(r"^- \*\*Branch:\*\* `([\w./-]+)`", self.text, re.M)
        manifest = re.search(r"^```json manifest\n(.*?)^```", self.text, re.S | re.M)
        if not (head and status and branch and manifest):
            raise Stop("specs/current_task.md: missing title, status, branch or manifest")
        self.id, self.title = head.groups()
        self.status, self.branch = status.group(1), branch.group(1)
        self.manifest = json.loads(manifest.group(1))
        self.sha = hashlib.sha256(self.text.encode()).hexdigest()[:12]
        self.data_files = dict(re.findall(r"^```[a-z]+ file=(\S+)\n(.*?)^```", self.text, re.S | re.M))
        parts = re.split(r"^(?=## \d+\. )", self.text, flags=re.M)
        self.sections = {re.match(r"## (\d+)\.", p).group(1): p.rstrip() + "\n" for p in parts[1:]}

    def pick(self, refs) -> str:
        keys = {str(r).lstrip("§").split(".")[0] for r in refs}
        return "\n".join(self.sections[k] for k in sorted(keys, key=int) if k in self.sections)


# ---------- OpenCode ----------

def opencode_config() -> dict:
    """Merge the global and the repo config far enough to find agents, models and endpoints.

    OpenCode 2 reads providers in the old form (provider.options) and in the new one (providers.settings).
    """
    base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "opencode" / "opencode.json"
    merged: dict = {"providers": {}, "agents": {}}
    for path in (base, ROOT / "opencode.json"):
        if path.exists():
            cfg = json.loads(read(path))
            merged["agents"] |= cfg.get("agents", {})
            for name, entry in (cfg.get("provider", {}) | cfg.get("providers", {})).items():
                merged["providers"][name] = entry.get("settings") or entry.get("options") or {}
    return merged


def http_json(url: str, key: str, body: dict | None = None, timeout: int = 15) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # LAN only, never through a proxy
    with opener.open(req, timeout=timeout) as r:
        return json.loads(r.read())


@cache
def find_opencode() -> tuple[tuple[str, ...], str]:
    """How to start OpenCode: (command prefix, description).

    If no program file is on PATH, ask PowerShell: it also knows .ps1 files, aliases and profile functions.
    """
    for name in ("opencode.exe", "opencode.cmd", "opencode.bat") if os.name == "nt" else ("opencode",):
        if path := shutil.which(name):
            return (path,), path
    ask = "$c = Get-Command opencode -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { \"FOUND $($c.CommandType) $($c.Definition)\" }"
    for shell in filter(None, map(shutil.which, ("pwsh", "powershell"))):
        p = subprocess.run([shell, "-NoLogo", "-Command", ask], cwd=ROOT, stdin=subprocess.DEVNULL, capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=120)
        if m := re.search(r"^FOUND (.+)", p.stdout, re.M):
            return (shell, "-NoLogo", "-Command"), f"{Path(shell).stem}, {m.group(1).strip()}"
    raise Stop("opencode found neither on PATH nor by PowerShell")


def opencode_cmd(*args: str) -> list[str]:
    prefix, _ = find_opencode()
    if len(prefix) == 1:
        return [*prefix, *args]
    quote = lambda a: "'" + a.replace("'", "''") + "'"
    return [*prefix, f"Set-Location -LiteralPath {quote(str(ROOT))}; & opencode {' '.join(map(quote, args))}; exit $LASTEXITCODE"]


def preflight() -> None:
    if not shutil.which("git"):
        raise Stop("git is not on PATH")
    how = find_opencode()[1]
    p = subprocess.run(opencode_cmd("--version"), cwd=ROOT, stdin=subprocess.DEVNULL, capture_output=True,
                       text=True, encoding="utf-8", errors="replace", timeout=180)
    version = re.search(r"\bv?(\d+)\.\d+\.\d+\S*", p.stdout)
    if not version:
        raise Stop(f"opencode --version failed ({how}): {(p.stderr or p.stdout).strip()[-300:]}")
    if version.group(1) != "2":
        raise Stop(f"OpenCode {version.group(0)} found; the agents in opencode.json are written for version 2")
    say(f"OpenCode {version.group(0)} ({how})")
    cfg = opencode_config()
    tested: set[str] = set()
    for name in AGENTS:
        ref = cfg["agents"].get(name, {}).get("model", "")
        if "/" not in ref:
            raise Stop(f"agent {name} has no model in opencode.json")
        if ref in tested:
            continue
        tested.add(ref)
        provider, model = ref.split("/", 1)
        opts = cfg["providers"].get(provider, {})
        url, key = opts.get("baseURL", "").rstrip("/"), opts.get("apiKey", "")
        if not url:
            raise Stop(f"provider {provider} has no baseURL in opencode.json")
        try:
            ids = [m["id"] for m in http_json(f"{url}/models", key).get("data", [])]
            if model not in ids:
                raise Stop(f"{provider} does not serve {model}")
            http_json(f"{url}/chat/completions", key, {"model": model, "max_tokens": 1, "messages": [{"role": "user", "content": "ping"}]}, 600)
        except urllib.error.HTTPError as e:
            raise Stop(f"{provider}: HTTP {e.code} for {model}") from None
        except (OSError, ValueError) as e:
            raise Wait(f"{provider} is not reachable ({getattr(e, 'reason', e)})") from None
        context, on_gpu = ollama_info(url, model)
        if context and context < MIN_CONTEXT:
            raise Stop(f"{model} runs with a context of {context} tokens; at least {MIN_CONTEXT} are needed")
        say(f"model radi: {ref}" + (f" (kontekst {context}, {on_gpu:.0%} na GPU-u)" if context else ""))


def ollama_info(url: str, model: str) -> tuple[int, float]:
    """Context length and GPU share of the loaded model; (0, 1) if the server is not Ollama or does not tell."""
    try:
        running = http_json(url.removesuffix("/v1") + "/api/ps", "")
        m = next(m for m in running["models"] if m["name"] == model)
        return int(m["context_length"]), m["size_vram"] / m["size"]
    except (OSError, ValueError, LookupError, TypeError, StopIteration, ZeroDivisionError):
        return 0, 1.0


def run_agent(agent: str, name: str, prompt: str) -> None:
    """Run one agent. The prompt goes through a file because Windows limits command lines to 32k."""
    prompt_file = REPORTS / "prompts" / f"{name}.md"
    log_file = REPORTS / "logs" / f"{name}.log"
    write(prompt_file, prompt)
    log_file.parent.mkdir(parents=True, exist_ok=True)
    rel = prompt_file.relative_to(ROOT).as_posix()
    # --standalone: a private server that reads the current config and ends with the run
    cmd = opencode_cmd("run", "--standalone", "--agent", agent, "--title", name, f"Read {rel} and carry it out.")
    start = time.time()
    with log_file.open("w", encoding="utf-8") as log:
        p = subprocess.Popen(cmd, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
        try:
            while (code := p.poll()) is None:
                check_stop()
                if time.time() - start > AGENT_TIMEOUT_S:
                    raise Retry([f"{agent} did not finish within {AGENT_TIMEOUT_S // 60} minutes"])
                time.sleep(1)
        finally:
            if p.poll() is None:
                if os.name == "nt":  # opencode.cmd and PowerShell start a child process
                    subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True)
                else:
                    p.kill()
                p.wait()
    say(f"{agent} {name}: {time.time() - start:.0f} s")
    text = re.sub(r"\x1b\[[0-9;]*m", "", log_file.read_text(encoding="utf-8", errors="replace"))
    blocked = re.search(r"^BLOCKED: (.+)$", text, re.M)
    if blocked:
        raise Stop(f"{agent}: {blocked.group(1)}")
    if code:
        raise Retry([f"opencode exit code {code}: {text.strip().splitlines()[-1] if text.strip() else 'no output'}"])


def twice(label: str, attempt) -> None:
    """Run attempt(previous_problems) at most twice, then stop."""
    problems: list[str] = []
    for n in (1, 2):
        try:
            attempt(n, problems)
            return
        except Retry as e:
            problems = e.problems
            say(f"{label}: pokušaj {n} nije prošao ({problems[0][:160]})")
    raise Stop(f"{label} failed twice: " + "; ".join(problems[:5]))


def failure_note(problems: list[str]) -> str:
    if not problems:
        return ""
    return "\n# The previous attempt failed. Fix these problems\n\n" + "\n".join(f"- {p}" for p in problems[:30]) + "\n"


# ---------- checks ----------

def static_problems(spec: Spec, only: list[str] | None = None) -> list[str]:
    out = []
    for rule in spec.manifest.get("forbidden", []):
        globs = rule["files"] if isinstance(rule["files"], list) else [rule["files"]]
        for path in sorted({p for g in globs for p in ROOT.glob(g)}):
            rel = path.relative_to(ROOT).as_posix()
            if not path.is_file() or (only is not None and rel not in only):
                continue
            for i, line in enumerate(read(path).split("\n"), 1):
                if re.search(rule["pattern"], line):
                    out.append(f"{rel}:{i}: {rule['why']}: {line.strip()[:100]}")
    for rel in only if only is not None else spec.manifest["workerFiles"]:
        path = ROOT / rel
        if not path.is_file() or not path.read_bytes().strip():
            out.append(f"{rel}: missing or empty")
        elif path.read_bytes().startswith(b"\xef\xbb\xbf"):
            out.append(f"{rel}: has a BOM")
    html = spec.manifest.get("html")
    if html and (only is None or html["file"] in only) and (ROOT / html["file"]).is_file():
        out += html_problems(html)
    return out


def html_problems(rule: dict) -> list[str]:
    ids: list[str] = []
    keys: list[str] = []

    class Parser(HTMLParser):
        def handle_starttag(self, tag, attrs):
            a = dict(attrs)
            if a.get("id"):
                ids.append(a["id"])
            if a.get("data-i18n"):
                keys.append(a["data-i18n"])
            for pair in (a.get("data-i18n-attr") or "").split(";"):
                if ":" in pair:
                    keys.append(pair.split(":", 1)[1].strip())

    Parser().feed(read(ROOT / rule["file"]))
    pack = read(ROOT / rule["pack"])
    strings = json.loads(pack[pack.index("{"):pack.rindex("}") + 1])["strings"]
    out = [f"{rule['file']}: id {i} occurs {ids.count(i)} times, expected 1" for i in rule["ids"] if ids.count(i) != 1]
    return out + [f"{rule['file']}: translation key {k} is not in the pack" for k in sorted(set(keys)) if k not in strings]


def find_browser() -> str | None:
    if os.name == "nt":
        for var in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"):
            for rel in (r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe"):
                path = Path(os.environ.get(var, "")) / rel
                if os.environ.get(var) and path.exists():
                    return str(path)
    return next((p for p in map(shutil.which, ("msedge", "google-chrome", "chromium", "chrome")) if p), None)


def browse(page: str, *extra: str) -> str:
    """Open a repo page through file:// in a headless browser with an empty profile. Returns the DOM."""
    browser = find_browser()
    if not browser:
        raise Stop("no Edge or Chrome found for the browser check")
    with tempfile.TemporaryDirectory(dir=REPORTS, prefix="browser-", ignore_cleanup_errors=True) as profile:
        cmd = [browser, "--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions", f"--user-data-dir={profile}",
               "--window-size=1440,1000", "--virtual-time-budget=40000", *extra, (ROOT / page).as_uri()]
        if hasattr(os, "geteuid") and os.geteuid() == 0:
            cmd.insert(1, "--no-sandbox")
        try:
            p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
        except subprocess.TimeoutExpired:
            raise Stop("the headless browser did not finish") from None
    return p.stdout


def check_page(page: str) -> tuple[int, int, list[str]]:
    """Open a test page that writes its result into <pre id="sk-check-result">. Returns passed, total, failures."""
    m = re.search(r'<pre id="sk-check-result"[^>]*>(.*?)</pre>', browse(page, "--dump-dom"), re.S)
    if not m:
        return 0, 1, [f"{page}: no test result; the page or the test script stopped early"]
    lines = m.group(1).replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").strip().split("\n")
    head = re.match(r"(?:PASS|FAIL) (\d+)/(\d+)", lines[0])
    if not head:
        return 0, 1, [f"{page}: {lines[0]}"]
    return int(head.group(1)), int(head.group(2)), [f"{Path(page).stem}: {x}" for x in lines if x.startswith("FAIL ") and x != lines[0]]


def app_test_page(rule: dict) -> str:
    """The real app page plus a test script, written to reports/ so that src/ stays clean."""
    page, script = Path(rule["page"]), rule["script"]
    html = read(ROOT / page).replace("<head>", f'<head>\n<base href="../{page.parent.as_posix()}/">', 1)
    up = "../" * len(page.parent.parts)
    write(REPORTS / "app-test.html", html.replace("</body>", f'<script defer src="{up}{script}"></script>\n</body>', 1))
    return "reports/app-test.html"


def browser_problems(spec: Spec) -> tuple[list[str], str]:
    pages = [spec.manifest["contractCheck"]]
    if "appTest" in spec.manifest:
        pages.append(app_test_page(spec.manifest["appTest"]))
    results = [check_page(p) for p in pages]
    out = [x for r in results for x in r[2]]
    boot = spec.manifest["boot"]
    dom = browse(boot["page"], "--dump-dom")
    out += [f"{boot['page']}: {s} not found after boot" for s in boot["contains"] if s not in dom]
    out += [f"{boot['page']}: {s} found {dom.count(s)} times after boot, expected {n}" for s, n in boot["count"].items() if dom.count(s) != n]
    passed, total = sum(r[0] for r in results), sum(r[1] for r in results)
    if passed != total and not out:
        out.append(f"{passed}/{total} checks passed")
    return out, f"{'FAIL' if out else 'PASS'} {passed}/{total}"


# ---------- phases ----------

def prepare(spec: Spec) -> None:
    current = git("branch", "--show-current").strip()
    exists = bool(git("branch", "--list", spec.branch).strip())
    allowed = set(spec.manifest["workerFiles"]) | set(spec.data_files) | set(spec.manifest.get("extract", {})) | {"tasks/plan.json"}
    foreign = [f for f in changed_files() if not f.startswith(CONTROL) and not (f in allowed and current == spec.branch)]
    if foreign:
        raise Stop("uncommitted changes outside this task: " + ", ".join(foreign[:10]))
    if current != spec.branch:
        git("switch", "-q", *([spec.branch] if exists else ["-c", spec.branch, "main"]))
    ignored = [f for f in git("ls-files", "-ci", "--exclude-standard", "-z").split("\0") if f]
    if ignored:  # tracked although .gitignore excludes them: stop tracking, keep the files on disk
        git("rm", "-q", "--cached", "--", *ignored)
        git("commit", "-q", "-m", f"{spec.id}: stop tracking ignored files")  # no paths: that would add them again
        say("više se ne prate: " + ", ".join(ignored))
    commit([f for f in changed_files() if f.startswith(CONTROL)], f"{spec.id}: approved spec and tooling")
    for rel, text in spec.data_files.items():
        write(ROOT / rel, text)
    for rel, refs in spec.manifest.get("extract", {}).items():
        write(ROOT / rel, f"# {Path(rel).parent.name}: contract ({spec.id})\n\nExtracted from the task spec by tools/pipeline.py.\n\n{spec.pick(refs)}")
    commit([*spec.data_files, *spec.manifest.get("extract", {})], f"{spec.id}: data files and module contracts")


def plan_problems(spec: Spec) -> list[str]:
    if not PLAN.exists():
        return ["tasks/plan.json was not written"]
    try:
        plan = json.loads(read(PLAN))
        steps = plan["steps"]
        out = [] if plan["taskId"] == spec.id else [f"taskId is {plan['taskId']}, expected {spec.id}"]
        seen: list[str] = []
        for n, s in enumerate(steps, 1):
            if s["id"] != n:
                out.append(f"step {n}: id is {s['id']}")
            if not 1 <= len(s["files"]) <= MAX_FILES_PER_STEP:
                out.append(f"step {n}: {len(s['files'])} files, allowed 1 to {MAX_FILES_PER_STEP}")
            if any(not isinstance(d, int) or d >= n for d in s["dependsOn"]):
                out.append(f"step {n}: dependsOn must list earlier steps only")
            if not spec.pick(s["specRefs"]):
                out.append(f"step {n}: specRefs names no section of the spec")
            seen += s["files"]
        want = spec.manifest["workerFiles"]
        out += [f"file not planned: {f}" for f in want if f not in seen]
        out += [f"file not allowed: {f}" for f in sorted(set(seen)) if f not in want]
        out += [f"file planned more than once: {f}" for f in sorted(set(seen)) if seen.count(f) > 1]
        return out
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        return [f"tasks/plan.json: {type(e).__name__}: {e}"]


def make_plan(spec: Spec) -> list[dict]:
    def attempt(n: int, problems: list[str]) -> None:
        run_agent("planner", f"plan-{n}", f"# Write tasks/plan.json for task {spec.id}\n{failure_note(problems)}\n{spec.text}")
        found = plan_problems(spec)
        if found:
            raise Retry(found)

    if plan_problems(spec):
        save_state(phase="plan", message="planner piše plan")
        twice("plan", attempt)
    commit(["tasks/plan.json"], f"{spec.id}: plan")
    return json.loads(read(PLAN))["steps"]


def done_steps(spec: Spec) -> set[int]:
    path = REPORTS / f"{spec.id}-handoff.md"
    return {int(n) for n in re.findall(r"^\[x\] step (\d+) ", read(path), re.M)} if path.exists() else set()


def work(spec: Spec, name: str, body: str, files: list[str], check) -> None:
    """One worker task with checks: only listed files may change, then check() must return no problems."""
    def attempt(n: int, problems: list[str]) -> None:
        run_agent("worker", f"{name}-{n}", body + failure_note(problems))
        outside = [f for f in changed_files() if f not in files]
        if outside:
            raise Stop(f"{name} changed files outside its list: " + ", ".join(outside))
        found = check()
        if found:
            raise Retry(found)

    twice(name, attempt)


def build(spec: Spec) -> None:
    preflight()
    prepare(spec)
    steps = make_plan(spec)
    done = done_steps(spec)
    for s in steps:
        if s["id"] in done:
            continue
        save_state(phase="build", step=s["id"], steps=len(steps), message=s["title"])
        say(f"korak {s['id']}/{len(steps)}: {s['title']}")
        body = (f"# Step {s['id']} of task {spec.id}\n\n```json\n{json.dumps(s, ensure_ascii=False, indent=2)}\n```\n\n"
                f"Files that exist already: {', '.join(git('ls-files', 'src').split())}\n\n{spec.pick(s['specRefs'])}")
        work(spec, f"step-{s['id']:02d}", body, s["files"], lambda s=s: static_problems(spec, s["files"]) + [f"{f}: not changed by this step" for f in s["files"] if f not in changed_files()])
        sha = commit(s["files"], f"{spec.id} step {s['id']}: {s['title']}") or git("rev-parse", "--short", "HEAD").strip()
        with (REPORTS / f"{spec.id}-handoff.md").open("a", encoding="utf-8", newline="\n") as f:
            f.write(f"[x] step {s['id']} {sha} {s['title']}\n")
    validate(spec)


def validate(spec: Spec) -> None:
    save_state(phase="validate", message="automatske provjere")

    def all_problems() -> list[str]:
        found = static_problems(spec)
        found += [f"{rel}: differs from the spec" for rel, text in spec.data_files.items() if read(ROOT / rel) != text]
        return found or browser_problems(spec)[0]

    problems = all_problems()
    if problems:
        files = spec.manifest["workerFiles"]
        say(f"provjere: {len(problems)} grešaka, worker ispravlja")
        refs = spec.manifest["contracts"]
        body = (f"# Repair task {spec.id}\n\nThe automatic acceptance checks failed. Find the cause and fix it. You may edit: {', '.join(files)}\n"
                f"The tests are in `{Path(spec.manifest['contractCheck']).parent.as_posix()}`. Do not edit them. If a test contradicts "
                f"the contracts below, answer with a line `BLOCKED: <reason>`.\n"
                f"{failure_note(problems)}\n{spec.pick(refs)}")
        work(spec, "repair", body, files, all_problems)
        commit(files, f"{spec.id}: fix acceptance check failures")

    result = browser_problems(spec)[1]
    shot = REPORTS / f"{spec.id}-screenshot.png"
    browse(spec.manifest["boot"]["page"], f"--screenshot={shot}")
    if "appTest" in spec.manifest:
        browse("reports/app-test.html", f"--screenshot={REPORTS / f'{spec.id}-screenshot-test.png'}")
    say(f"automatske provjere: {result}")

    SUMMARY.unlink(missing_ok=True)
    save_state(message="validator pregledava kod", checks=result)
    body = (f"# Review task {spec.id}\n\nAutomatic checks passed ({result}; static rules; boot on file://).\n"
            f"Files to review: {', '.join(spec.manifest['workerFiles'])}\n\n{spec.text}")
    try:
        run_agent("validator", "review", body)
    except Retry as e:
        say(f"validator nije završio: {e}")
    if changed_files():
        raise Stop("validator changed files: " + ", ".join(changed_files()))
    review = SUMMARY.exists()
    git_range = f"main..{spec.branch}"
    write(REPORTS / f"{spec.id}-result.json", json.dumps({
        "taskId": spec.id, "branch": spec.branch, "checks": result, "review": review, "screenshot": shot.name if shot.exists() else None,
        "commits": git("log", "--oneline", git_range).strip().split("\n"), "files": git("diff", "--stat", git_range).strip().split("\n"),
    }, ensure_ascii=False, indent=2) + "\n")
    save_state(phase="checkpointB", message="čeka odluku na Checkpointu B", review=review)
    say("CHECKPOINT B: gotovo. Javi se Claudeu.")


def merge(spec: Spec) -> None:
    """Checkpoint B passed: fast-forward main and push it. Safe to repeat after a failed push."""
    if not load_state().get("checks", "").startswith("PASS"):
        raise Stop(f"{spec.id} is ACCEPTED but has no passed checks")
    if git("branch", "--show-current").strip() == spec.branch:
        foreign = [f for f in changed_files() if not f.startswith(CONTROL)]
        if foreign:
            raise Stop("uncommitted changes: " + ", ".join(foreign[:10]))
        commit([f for f in changed_files() if f.startswith(CONTROL)], f"{spec.id}: accepted")
        # Move main without checking it out: a checkout of the old main would overwrite and then
        # delete files that this branch stopped tracking. fetch refuses anything but a fast-forward.
        git("fetch", "-q", ".", f"{spec.branch}:main")
        git("switch", "-q", "main")
    if not git("tag", "--list", spec.id).strip():
        git("tag", spec.id, "main")
    git("push", "-q", "origin", "main", "--tags")
    save_state(phase="done", message="spojeno u main i poslano na GitHub")
    say(f"{spec.id} je spojen u main i poslan na GitHub.")


# ---------- main loop ----------

def tick() -> None:
    spec = Spec()
    state = load_state()
    if state.get("taskId") != spec.id:
        state = save_state(taskId=spec.id, phase="new", step=0, steps=0, checks="", specSha="", message="")
    phase = state.get("phase")
    if phase == "stopped" and state.get("specSha") == spec.sha:
        return  # resumes when the spec changes, when phase is set to "retry", or when the runner is restarted
    if spec.status == "APPROVED" and phase != "checkpointB":
        if phase != "waiting":
            say(f"{spec.id} odobren: {spec.title}")
        save_state(phase="start", specSha=spec.sha, message="")
        build(spec)
    elif spec.status == "ACCEPTED" and phase != "done":
        save_state(specSha=spec.sha)
        merge(spec)


def main() -> int:
    ap = argparse.ArgumentParser(description="superkeyboard agent runner")
    ap.add_argument("--once", action="store_true", help="one pass, then exit")
    ap.add_argument("--check", action="store_true", help="test tools, agents and models, change nothing")
    args = ap.parse_args()
    refresh_path()
    if args.check:
        try:
            preflight()
            say(f"preglednik: {find_browser() or 'NEMA'}")
            return 0
        except (Stop, Wait) as e:
            say(f"GREŠKA: {e}")
            return 1
    lock = socket.socket()
    try:
        lock.bind(("127.0.0.1", LOCK_PORT))
    except OSError:
        say("Skripta već radi u drugom prozoru.")
        return 1
    STOP_FILE.unlink(missing_ok=True)
    if load_state().get("phase") == "stopped":
        save_state(phase="retry")
    say("Čekam odobren zadatak u specs/current_task.md (Ctrl+C za kraj).")
    last = ""
    while True:
        try:
            tick()
            last = ""
        except Wait as e:
            save_state(phase="waiting", message=str(e))
            if str(e) != last:
                say(f"čekam: {e}")
            last = str(e)
        except Stop as e:
            save_state(phase="stopped", message=str(e))
            say(f"STOP: {e}. Javi se Claudeu.")
        except (KeyboardInterrupt, Halt):
            save_state(phase="paused", message="prekinuto na zahtjev")
            say("Prekinuto. Pri sljedećem pokretanju nastavlja od prvog nedovršenog koraka.")
            return 0
        if args.once:
            return 0
        try:
            for _ in range(POLL_S):
                check_stop()
                time.sleep(1)
        except (KeyboardInterrupt, Halt):
            return 0


if __name__ == "__main__":
    sys.exit(main())
