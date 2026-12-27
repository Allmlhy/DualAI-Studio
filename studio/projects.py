"""Bootstrap a new local project without touching existing directories."""
from pathlib import Path
import re

from . import bridge

ROOT = Path("H:/OrcaProjects")
RULES = """# 工作区协作

先核对所在目录、分支与 git status -sb。使用中文。
主工作区由 Studio 本次选择的智能体负责协调、实现、审查、合并和测试。
ai/partner 分支只完成所分派的任务，按文件本地提交并报告验证结果，不再派单或推送。
双人模式先阅读 orca skills get orchestration，确认协作区空闲、双方干净，
将协作区快进到 main 后再派单。双方各改不同文件，未提交的文件不会同步。
收到交付后检查提交和差异，测试通过再合并，复测后将协作区快进到 main。
遇到冲突、独有提交或未知改动时保留现场并报告。禁止强制同步、修改全局配置或读取密钥。
默认仅本地交付。未经用户明确授权，不得上传或推送。
"""


class ProjectError(Exception):
    pass


def valid_name(name):
    return (
        isinstance(name, str) and re.fullmatch(r"[\w. -]{1,60}", name) is not None
        and name.strip(" .") == name and not name.startswith("-")
        and name.casefold() != "worktrees"
        and not re.fullmatch(r"con|prn|aux|nul|(?:com|lpt)[0-9¹²³]", name.split(".")[0].rstrip(), re.I)
    )


def create(name):
    if not valid_name(name):
        raise ProjectError("项目名无效")
    main = ROOT / name
    parent = ROOT / "Worktrees" / name
    partner = parent / "partner"
    if main.exists() or parent.exists():
        raise ProjectError("项目或协作目录已存在，请更换项目名。不会覆盖已有文件。")
    stage = "检查 Orca"
    created = False
    try:
        bridge.orca("repo", "list")
        stage = "建立目录"
        ROOT.mkdir(exist_ok=True)
        parent.parent.mkdir(exist_ok=True)
        if parent.parent.resolve() != ROOT.resolve() / "Worktrees":
            raise ProjectError("协作目录指向其他位置，请检查 Worktrees。")
        main.mkdir()
        created = True
        parent.mkdir()
        stage = "初始化 Git"
        git = ["git", "-C", str(main)]
        bridge.run([*git, "init", "-b", "main"])
        for filename, contents in {
            "README.md": f"# {name}\n\n本机双工作区项目。主分支 main，协作分支 ai/partner。\n",
            "AGENTS.md": RULES,
            ".gitignore": ".env\n.env.*\n!.env.example\nnode_modules/\n__pycache__/\n.venv/\ndist/\n",
        }.items():
            with (main / filename).open("x", encoding="utf-8", newline="\n") as file:
                file.write(contents)
        bridge.run([*git, "add", "--", "README.md", "AGENTS.md", ".gitignore"])
        bridge.run([*git, "-c", "user.name=DualAI Studio", "-c", "user.email=studio@example.invalid",
                    "commit", "-m", "初始化双工作区项目"])
        stage = "创建协作分支"
        bridge.run([*git, "worktree", "add", "-b", "ai/partner", str(partner), "main"])
        stage = "登记到 Orca"
        bridge.orca("repo", "add", "--path", main.as_posix(), "--kind", "git")
        bridge.orca("repo", "set", "--repo", "path:" + main.as_posix(),
                    "--external-worktree-visibility", "show")
        stage = "核对两个工作区"
        rows = bridge.orca("worktree", "list", "--limit", "100")["worktrees"]
        local = {Path(w["path"]): w["repoId"] for w in rows if w.get("hostId") == "local"
                 and not w.get("isArchived")}
        if local.get(main) and local.get(partner) == local[main]:
            return {"projectId": local[main]}
        raise bridge.Unavailable()
    except (OSError, bridge.Unavailable, KeyError) as exc:
        detail = f"已保留 {main}，请在 Orca 检查登记和协作目录。" if created else "请检查本机 Orca 和目录权限。"
        raise ProjectError(f"{stage}失败。{detail}") from exc
