"""Read local Orca and Git metadata. No checkout, fetch or index updates."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess

AGENTS = ("codex", "antigravity")


class Unavailable(Exception):
    pass


def run(args, timeout=12):
    try:
        result = subprocess.run(
            args,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except subprocess.TimeoutExpired:
        raise Unavailable(f"{args[0]} 响应超时") from None
    except OSError:
        raise Unavailable(f"无法运行 {args[0]}，请检查安装和 PATH") from None
    if result.returncode:
        # stderr can include the prompt or environment details. Keep it private.
        raise Unavailable(f"{args[0]} {args[1]} 执行失败，退出码 {result.returncode}")
    return result.stdout.decode("utf-8-sig", errors="replace")


def orca(*args, timeout=15):
    try:
        response = json.loads(run(["orca", *args, "--environment", "local", "--json"], timeout))
        if response.get("ok") is True and isinstance(response.get("result"), dict):
            return response["result"]
    except (ValueError, AttributeError):
        pass
    raise Unavailable("Orca 返回格式异常，请检查版本与连接")


def catalog(agent):
    result = orca("agent", "models", "--agent", agent, timeout=35)
    models = []
    for model in result.get("models", []):
        efforts = [
            {"value": e["value"], "label": e.get("label") or e["value"]} for e in model.get("efforts", [])
        ]
        models.append(
            dict(
                id=model["id"],
                label=model.get("label") or model["id"],
                isDefault=bool(model.get("isDefault")),
                efforts=efforts,
                defaultEffort=model.get("defaultEffort") or "",
            )
        )
    if not models:
        raise Unavailable(f"未找到 {agent} 的可用模型")
    return models


def git_info(path):
    def git(*args):
        return run(["git", "--no-optional-locks", "-C", path, "-c", "core.quotePath=false", *args]).rstrip(
            "\r\n"
        )

    root, common, head = git(
        "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--verify", "HEAD"
    ).splitlines()
    if not os.path.samefile(root, path):
        raise Unavailable("工作区根目录与 Git 不符")
    branch = git("branch", "--show-current")
    changes = git("status", "--porcelain", "--untracked-files=all").splitlines()
    log = git("log", "-6", "--format=%h%x09%s").splitlines()
    return dict(
        branch=branch or "HEAD",
        head=head,
        changes=changes[:100],
        dirty=len(changes),
        commits=[dict(sha=line.partition("\t")[0], subject=line.partition("\t")[2]) for line in log],
        error="" if branch else "分离的 HEAD",
    ), Path(common)


def inspect_workspace(row, sessions):
    workspace = dict(
        id=row["id"],
        name=row["displayName"],
        path=row["path"],
        main=bool(row["isMainWorktree"]),
        branch="",
        head="",
        changes=[],
        commits=[],
        dirty=None,
        sessions=sessions.get(row["id"], []),
    )
    try:
        info, common = git_info(row["path"])
        workspace.update(info)
        return workspace, common
    except (Unavailable, ValueError, OSError):
        workspace["error"] = "无法读取 Git，请检查路径、权限及是否已有提交"
        return workspace, None


def discover():
    with ThreadPoolExecutor(max_workers=4) as pool:
        repos = pool.submit(orca, "repo", "list")
        trees = pool.submit(orca, "worktree", "list", "--limit", "100")
        agents = pool.submit(orca, "agent", "list")
        names = {r["id"]: r["displayName"] for r in repos.result()["repos"] if r["kind"] == "git"}
        rows = [
            w
            for w in trees.result()["worktrees"]
            if w.get("hostId") == "local"
            and w["repoId"] in names
            and not w.get("isArchived")
            and not w.get("isBare")
        ]
        sessions = {}
        for a in agents.result()["agents"]:
            if a.get("hostId", "local") != "local" or not a.get("agent"):
                continue
            sessions.setdefault(a["worktreeId"], []).append(
                dict(id=a.get("orcaSessionId") or "", agent=a["agent"], state=a.get("state") or "unknown")
            )
        projects = {}
        directories = {}
        for row, (workspace, common) in zip(rows, pool.map(lambda w: inspect_workspace(w, sessions), rows)):
            key = row["repoId"]
            project = projects.setdefault(key, dict(id=key, name=names[key], workspaces=[]))
            project["workspaces"].append(workspace)
            directories[workspace["id"]] = common
        for project in projects.values():
            spaces = project["workspaces"]
            spaces.sort(key=lambda w: (not w["main"], w["branch"] != "ai/antigravity"))
            base = directories[spaces[0]["id"]]
            for w in spaces[1:]:
                if directories[w["id"]] != base:
                    w["error"] = "工作区未共享同一 Git 目录"
        incomplete = bool(trees.result().get("truncated") or agents.result().get("truncated"))
        return list(projects.values()), sessions, incomplete


def launch(main, worker, task):
    model = task["codex"]
    argv = [
        "agent",
        "launch",
        "--agent",
        "codex",
        "--surface",
        "chat",
        "--worktree",
        "id:" + main["id"],
        "--model",
        model["model"],
    ]
    if model["effort"]:
        argv.extend(["--effort", model["effort"]])
    if worker:
        selection = task["antigravity"]
        target = selection["model"]
        if selection["effort"]:
            target += "-" + selection["effort"]
        instructions = (
            f"你在主工作区协调双 AI 开发，请先读项目协作规则，核对双方干净且没有其他活动任务。"
            f"仅在协作区 {worker['path']} ({worker['branch']}) 按 Orca orchestration 指南"
            f"派一次独立任务，使用 --agent antigravity --model {target}。核实回执中的模型和强度，"
            "不可降级。你负责主实现、整合和复测。无法拆分时安排独立只读审查。"
        )
    else:
        instructions = "本次由你单独完成，不派发其他智能体。"
    prompt = (
        instructions
        + " 遵守项目规则，不发布、不改全局配置。默认仅本地交付。"
        "仅当用户已明确授权当前项目自动推送并指定目标仓库，且审查、整合及测试均通过时，"
        "才可由主协调者依授权推送。用户本次要求不推送时禁止推送。请用中文报告结果。\n\n用户任务\n"
        + task["prompt"]
    )
    result = orca(*argv, "--prompt", prompt, timeout=75)
    delivery = (result.get("prompt") or {}).get("outcome")
    if delivery and delivery not in ("journaled", "submitted", "delivered"):
        raise Unavailable("已请求打开会话，但未确认任务内容送达")
    outcome = result.get("outcome") or {}
    return (outcome.get("sessionId") or result.get("orcaSessionId") or "").removeprefix("orca_session_id:")
