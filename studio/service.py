"""Task history and launch checks, independent of HTTP."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
import json
import sqlite3
from threading import Lock
import time
from uuid import uuid4

from . import bridge, projects, quotas


class Invalid(Exception):
    pass


class Conflict(Exception):
    pass


class History:
    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, body TEXT NOT NULL)")

    def reserve(self, task):
        """Serialize launch reservations across all Studio windows sharing this database."""
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            for row in db.execute("SELECT body FROM tasks ORDER BY rowid DESC LIMIT 100"):
                previous = json.loads(row[0])
                if previous["projectId"] != task["projectId"]:
                    continue
                age = datetime.now(timezone.utc) - datetime.fromisoformat(previous["createdAt"])
                if age.total_seconds() < 90 and previous["status"] in ("starting", "unknown"):
                    raise Conflict("最近一次启动尚未确认，请先在 Orca 核对")
                break
            db.execute("INSERT INTO tasks(id, body) VALUES (?, ?)", (task["id"], json.dumps(task)))

    def save(self, task):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "UPDATE tasks SET body=? WHERE id=?",
                (json.dumps(task, ensure_ascii=False), task["id"]),
            )

    def recent(self):
        with closing(sqlite3.connect(self.path)) as db:
            return [
                json.loads(row[0])
                for row in db.execute("SELECT body FROM tasks ORDER BY rowid DESC LIMIT 100")
            ]


def validate(body, models):
    if not isinstance(body, dict) or body.get("mode") not in ("dual", "solo"):
        raise Invalid("请选择协作模式")
    prompt = body.get("prompt")
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 3000 or "\0" in prompt:
        raise Invalid("任务内容应为 1 至 3000 字")
    task = dict(mode=body["mode"], prompt=prompt.strip(), projectId=body.get("projectId"))
    task["lead"] = body.get("lead", "codex")
    if task["lead"] not in bridge.AGENTS:
        raise Invalid("请选择主区智能体")
    for agent in bridge.AGENTS:
        if agent != task["lead"] and task["mode"] == "solo":
            task[agent] = dict(model="", effort="")
            continue
        choice = body.get(agent)
        if not isinstance(choice, dict):
            raise Invalid(f"请选择 {agent} 的模型")
        model = next((m for m in models[agent] if m["id"] == choice.get("model")), None)
        effort = choice.get("effort", "")
        if not model or effort not in ["", *(item["value"] for item in model["efforts"])]:
            raise Invalid(f"{agent} 的模型或推理强度已失效，请刷新后选择")
        task[agent] = dict(model=model["id"], effort=effort)
    return task


def targets(project, dual):
    primary = [w for w in project["workspaces"] if w["main"]]
    if len(primary) != 1:
        raise Conflict("未找到唯一的主工作区")
    main, worker = primary[0], None
    if dual:
        worker = next(
            (w for w in project["workspaces"] if not w["main"] and w["branch"] in ("ai/antigravity", "ai/partner")), None
        )
        if not worker:
            raise Conflict("请先在 Orca 登记 ai/partner 或 ai/antigravity 协作分支，或选择单人模式")
    for w in (main, worker):
        if not w:
            continue
        if w["error"] or w["dirty"] != 0:
            raise Conflict(f"{w['name']} 工作区有未提交文件或 Git 异常，请先检查")
        if any(s["state"] not in ("done", "idle") for s in w["sessions"]):
            raise Conflict(f"{w['name']} 有会话正在工作或等待输入，请先在 Orca 确认")
    if worker and main["head"] != worker["head"]:
        try:
            bridge.run(
                [
                    "git",
                    "--no-optional-locks",
                    "-C",
                    main["path"],
                    "merge-base",
                    "--is-ancestor",
                    worker["head"],
                    main["head"],
                ]
            )
        except bridge.Unavailable:
            raise Conflict("无法确认协作区可安全快进，请先检查未合并的提交") from None
    return main, worker


UNKNOWN = "暂时无法确认会话，请在 Orca 核对，避免重复发送。"


class Studio:
    def __init__(self, database):
        self.history = History(database)
        self.quotas = quotas.Quotas()
        self.launching = Lock()
        self.checking = Lock()
        self.cached = None
        self.expires = 0
        self.registry = {}
        self.registry_expires = 0
        self.catalogs = {}
        self.catalog_expires = {}

    def state(self, refresh=False):
        with self.checking:
            now = time.monotonic()
            if not refresh and self.cached and now < self.expires:
                return self.cached
            if refresh or now >= self.registry_expires:
                self.registry.clear()
                self.registry_expires = now + 45
            state = dict(online=False, projects=[], warnings=[], models={}, tasks=self.history.recent())
            with ThreadPoolExecutor(max_workers=3) as pool:
                catalogs = {}
                for agent in bridge.AGENTS:
                    if refresh or now >= self.catalog_expires.get(agent, 0):
                        catalogs[agent] = pool.submit(bridge.catalog, agent)
                    else:
                        state["models"][agent] = self.catalogs[agent]
                try:
                    projects, sessions, incomplete = bridge.discover(self.registry)
                except bridge.Unavailable as exc:
                    self.registry.clear()
                    state["warnings"].append(f"{exc}。请打开本机 Orca。")
                else:
                    state.update(online=not incomplete, projects=projects)
                    if incomplete:
                        state["warnings"].append("Orca 未返回完整会话或工作区列表，暂停派单。")
                    self._sync(state["tasks"], sessions)
                for agent, result in catalogs.items():
                    try:
                        state["models"][agent] = result.result()
                        self.catalogs[agent] = state["models"][agent]
                        self.catalog_expires[agent] = time.monotonic() + 120
                    except bridge.Unavailable as exc:
                        self.catalog_expires.pop(agent, None)
                        state["models"][agent] = []
                        state["warnings"].append(f"{agent} 模型查询失败。{exc}")
            self.cached = state
            self.expires = time.monotonic() + 2
            return state

    def _sync(self, tasks, sessions):
        active = {s["id"]: s["state"] for group in sessions.values() for s in group if s["id"]}
        for task in tasks:
            if task["status"] in ("done", "failed") or task.get("deliveryUnconfirmed"):
                continue
            if not task["sessionId"]:
                # Another process may still be waiting for its CLI receipt.
                age = datetime.now(timezone.utc) - datetime.fromisoformat(task["createdAt"])
                if task["status"] == "starting" and age.total_seconds() > 90:
                    task.update(status="unknown", message=UNKNOWN)
                    self.history.save(task)
                continue
            status = active.get(task["sessionId"], "unknown")
            if status == task["status"]:
                continue
            task["status"] = status
            task["message"] = {
                "done": "主会话本轮已结束，请在 Orca 核对结果。",
                "waiting": "主会话等待输入。",
                "blocked": "主会话需要处理。",
                "working": "主会话执行中。",
                "idle": "主会话空闲。",
            }.get(status, UNKNOWN)
            self.history.save(task)

    def create_project(self, body):
        if not isinstance(body, dict) or not projects.valid_name(body.get("name")):
            raise Invalid("项目名请用 1–60 个中文、字母、数字、空格、点、下划线或短横线，避开保留名和首尾空格或点。")
        if not self.launching.acquire(blocking=False):
            raise Conflict("正在处理另一个请求，请稍后再试")
        try:
            try:
                return projects.create(body["name"])
            except projects.ProjectError as exc:
                raise Conflict(str(exc)) from None
        finally:
            with self.checking:
                self.registry.clear()
                self.expires = 0
            self.launching.release()

    def submit(self, body):
        if not self.launching.acquire(blocking=False):
            raise Conflict("正在启动会话，请勿重复发送")
        try:
            state = self.state(refresh=True)
            if not state["online"]:
                raise Conflict("无法验证 Orca 状态，未发送")
            task = validate(body, state["models"])
            project = next((p for p in state["projects"] if p["id"] == task["projectId"]), None)
            if not project:
                raise Invalid("请选择已登记的 Git 项目")
            if project.get("fixedLead", task["lead"]) != task["lead"]:
                raise Conflict("项目规则指定由 Codex 负责主区")
            main, worker = targets(project, task["mode"] == "dual")
            confirmed = [{key: w[key] for key in ("id", "branch", "head")} for w in (main, worker) if w]
            if "targets" in body and body["targets"] != confirmed:
                raise Conflict("工作区、分支或提交已变化，请刷新后重新确认")
            task.update(
                id=uuid4().hex,
                createdAt=datetime.now(timezone.utc).isoformat(),
                projectName=project["name"],
                sessionId="",
                status="starting",
                message="正在启动主会话。",
            )
            self.history.reserve(task)
            try:
                session = bridge.launch(main, worker, task)
            except bridge.UnconfirmedDelivery as exc:
                task.update(
                    status="unknown",
                    sessionId=exc.session_id,
                    deliveryUnconfirmed=True,
                    message=f"{exc}。请在 Orca 核对，避免重复发送。",
                )
            except bridge.Unavailable as exc:
                task.update(status="unknown", message=f"{exc}。{UNKNOWN}")
            else:
                if session:
                    task.update(sessionId=session, message="Orca 已接受启动请求。")
                else:
                    task.update(status="unknown", message=UNKNOWN)
            with self.checking:
                self.history.save(task)
                self.expires = 0
            return task
        finally:
            self.launching.release()
