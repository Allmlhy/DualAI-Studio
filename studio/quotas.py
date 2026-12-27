"""Read provider counters on demand. Only return the public quota fields."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import math
import shutil
import subprocess
from threading import Lock, Timer
import time

from . import bridge


def percent(value, scale=1):
    if type(value) not in (float, int) or not math.isfinite(value) or not 0 <= value <= scale:
        return None
    return round(value * 100 / scale, 1)


def codex_windows(result):
    limits = result.get("rateLimitsByLimitId") or {}
    windows = []
    for key, data in (limits or {"codex": result["rateLimits"]}).items():
        for slot in ("primary", "secondary"):
            row = data.get(slot)
            if not row:
                continue
            minutes = row.get("windowDurationMins")
            label = {300: "5 小时", 10080: "每周"}.get(minutes)
            reset = row.get("resetsAt")
            used = percent(row.get("usedPercent"), 100)
            windows.append(dict(
                label=label or (f"{minutes} 分钟" if minutes else "用量窗口"),
                model="" if key == "codex" else key,
                resetAt=datetime.fromtimestamp(reset, timezone.utc).isoformat() if reset else "",
                remaining=None if used is None else round(100 - used, 1),
            ))
    return windows


def read_codex():
    cli = shutil.which("codex")
    if not cli:
        raise bridge.Unavailable()
    with subprocess.Popen(
        [cli, "app-server"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    ) as proc:
        def send(**message):
            proc.stdin.write((json.dumps(message) + "\n").encode())
            proc.stdin.flush()

        # Closing the pipe also asks the child behind codex.cmd to exit.
        timer = Timer(20, proc.stdin.close)
        timer.start()
        try:
            send(id=1, method="initialize", params={
                "clientInfo": {"name": "dualai_studio", "title": "DualAI Studio", "version": "1.0"}
            })
            for line in proc.stdout:
                reply = json.loads(line)
                if reply.get("error"):
                    break
                if reply.get("id") == 1:
                    send(method="initialized")
                    send(id=2, method="account/rateLimits/read")
                elif reply.get("id") == 2:
                    return codex_windows(reply["result"])
        finally:
            timer.cancel()
            proc.stdin.close()
            try:
                proc.wait(timeout=4)
            except subprocess.TimeoutExpired:
                proc.kill()
    raise bridge.Unavailable()


def agy_windows(groups, models):
    windows = []
    for group in groups:
        names = {s.strip().casefold() for s in group.get("description", "").split(":", 1)[-1].split(",")}
        ids = [m["id"] for m in models if m["label"].casefold() in names or m["id"].casefold() in names]
        for bucket in group["buckets"]:
            period = bucket.get("window")
            windows.append(dict(
                model="", group=group["name"], models=ids,
                label={"5h": "5 小时", "weekly": "每周"}.get(period, period or "用量窗口"),
                remaining=percent(bucket.get("remaining_fraction")), resetAt=bucket.get("reset_time") or "",
            ))
    return windows


def read_agy():
    data = json.loads(bridge.run(["agy", "usage", "--json"], timeout=20))
    try:
        models = bridge.catalog("antigravity")
    except bridge.Unavailable:
        models = []
    return agy_windows(data["command"]["data"]["groups"], models)


def provider(reader):
    try:
        windows = reader()
        if windows:
            return dict(error="", windows=windows)
    except (bridge.Unavailable, OSError, ValueError, KeyError, TypeError, AttributeError, OverflowError):
        pass
    return dict(error="暂时无法读取额度，请检查本机客户端登录和网络连接。", windows=[])


class Quotas:
    def __init__(self):
        self.lock = Lock()
        self.completed = 0
        self.cache = None

    def get(self, refresh=False):
        start = time.monotonic()
        with self.lock:
            if self.cache and start - self.completed < (0 if refresh else 60):
                return self.cache
            with ThreadPoolExecutor(max_workers=2) as pool:
                rows = pool.map(provider, (read_codex, read_agy))
                providers = dict(zip(bridge.AGENTS, rows))
            self.cache = dict(checkedAt=datetime.now(timezone.utc).isoformat(), providers=providers)
            self.completed = time.monotonic()
            return self.cache
