# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Local MCP server (stdio) that lets Claude run tools/pipeline.py: start, stop, status.

It has no parameters and runs no other command, so text in a file or a prompt cannot turn it
into a general shell. What the runner does is decided by the status in specs/current_task.md.
"""
from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import time

import pipeline
from pipeline import LOCK_PORT, REPORTS, ROOT, STOP_FILE, Spec, load_state

RUNNER_LOG = REPORTS / "runner.log"
PROTOCOLS = ("2025-06-18", "2025-03-26", "2024-11-05")
START_WAIT_S = 25
STOP_WAIT_S = 45

TOOLS = [
    {"name": "start", "description": "Start the superkeyboard agents (planner, worker, validator) for specs/current_task.md. "
     "Works only if its status is APPROVED (build until Checkpoint B) or ACCEPTED (merge into main and push to GitHub). "
     "Resumes at the first unfinished step. Returns after a few seconds; follow the run with status.",
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True}},
    {"name": "stop", "description": "Stop the running superkeyboard agents. Committed steps are kept; start resumes later.",
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True}},
    {"name": "status", "description": "Show whether the superkeyboard agents run, the current phase and step, and the last log lines.",
     "annotations": {"readOnlyHint": True}},
]


def running() -> bool:
    """The runner holds LOCK_PORT for as long as it lives, also when started from a terminal."""
    with socket.socket() as s:
        try:
            s.bind(("127.0.0.1", LOCK_PORT))
            return False
        except OSError:
            return True


def status() -> str:
    state = load_state()
    out = [f"runner: {'running' if running() else 'not running'}"]
    try:
        spec = Spec()
        out.append(f"spec: {spec.id} {spec.status}")
    except (pipeline.Stop, OSError, ValueError) as e:
        out.append(f"spec: {e}")
    out += [f"{k}: {state[k]}" for k in ("phase", "step", "steps", "message", "checks", "updated") if state.get(k) not in (None, "")]
    logs = sorted((REPORTS / "logs").glob("*.log"), key=lambda p: p.stat().st_mtime)
    if logs:
        age = time.time() - logs[-1].stat().st_mtime
        out.append(f"newest agent log: {logs[-1].name}, {logs[-1].stat().st_size} bytes, last written {age:.0f} s ago")
    if RUNNER_LOG.exists():
        out += ["", "runner.log:", *RUNNER_LOG.read_text(encoding="utf-8", errors="replace").splitlines()[-20:]]
    return "\n".join(out)


def start() -> str:
    if running():
        return "Already running.\n\n" + status()
    spec = Spec()
    if spec.status not in ("APPROVED", "ACCEPTED"):
        return f"Not started: {spec.id} is {spec.status}. The owner has to approve it first."
    REPORTS.mkdir(exist_ok=True)
    flags = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
    with RUNNER_LOG.open("w", encoding="utf-8") as log:
        p = subprocess.Popen([sys.executable, str(ROOT / "tools" / "pipeline.py"), "--once"], cwd=ROOT, stdin=subprocess.DEVNULL,
                             stdout=log, stderr=subprocess.STDOUT, creationflags=flags, start_new_session=os.name != "nt",
                             env=os.environ | {"PYTHONUTF8": "1"})
    end = time.time() + START_WAIT_S
    while time.time() < end and p.poll() is None and load_state().get("phase") not in ("plan", "build", "validate"):
        time.sleep(0.5)
    return status()


def stop() -> str:
    if not running():
        return "Not running.\n\n" + status()
    STOP_FILE.touch()
    end = time.time() + STOP_WAIT_S
    while time.time() < end and running():
        time.sleep(0.5)
    return ("Still finishing the current check; it stops after that.\n\n" if running() else "Stopped.\n\n") + status()


def handle(msg: dict) -> dict | None:
    """Answer one JSON-RPC message; None for notifications."""
    method, params = msg.get("method"), msg.get("params") or {}
    if "id" not in msg or method is None:
        return None
    if method == "initialize":
        asked = params.get("protocolVersion")
        result = {"protocolVersion": asked if asked in PROTOCOLS else PROTOCOLS[0], "capabilities": {"tools": {}},
                  "serverInfo": {"name": "superkeyboard", "version": "0.1.0"}}
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": [t | {"inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}} for t in TOOLS]}
    elif method == "tools/call" and params.get("name") in ("start", "stop", "status"):
        try:
            text, failed = {"start": start, "stop": stop, "status": status}[params["name"]](), False
        except Exception as e:  # report every failure to the client instead of ending the server
            text, failed = f"{type(e).__name__}: {e}", True
        result = {"content": [{"type": "text", "text": text}], "isError": failed}
    else:
        return {"jsonrpc": "2.0", "id": msg["id"], "error": {"code": -32601, "message": f"unknown method or tool: {method}"}}
    return {"jsonrpc": "2.0", "id": msg["id"], "result": result}


def main() -> None:
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            answer = handle(json.loads(line))
        except ValueError as e:
            answer = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": str(e)}}
        if answer:
            print(json.dumps(answer, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
