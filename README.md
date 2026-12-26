# DualAI Studio

一个运行在本机的中文开发工作台。选择 Orca 中已有的 Git 项目，查看分支和会话，给 Codex 下达任务。双智能体模式下，Codex 负责协调 Antigravity，具体权限和协作流程由目标项目决定。

## Windows 快速启动

1. 安装 Python 3.10+、Node.js 20.18+、Git 和 Orca，确保命令行能运行 `python`、`npm.cmd`、`git`、`orca`。在 Orca 登录所需智能体，并打开目标 Git 项目。
2. 双击 `Start-Studio.cmd`。首次运行会用 npm 下载锁文件指定的依赖并构建前端。之后直接使用已有构建。
3. 默认在 Edge 独立窗口打开 `http://127.0.0.1:43170`，未检测到 Edge 时使用默认浏览器。保留启动窗口，结束服务时按 Ctrl+C。关闭网页不会取消已在 Orca 启动的会话。

服务运行时，再次双击启动器会打开已有服务。工作台每 10 秒检查最新会话和 Git 状态，切到后台后暂停，返回时自动刷新。新登记的项目和模型可能稍后显示，点击「刷新」可立即重新获取。

任务编辑区上方的四个模板只填入文字，已有内容会保留。按 Ctrl + Enter 查看确认页，按 Esc 返回编辑。切换项目会保留各项目在当前页面的草稿，刷新或关闭页面会清空未发送的内容。

本机端口被占用时，可在构建后运行 `python app.py --port 43171 --no-browser`，手动打开控制台打印的地址。

## 第一次派单

先选一个干净的 Git 项目，使用单人模式提交“请只读检查项目目录并概述入口文件，不改动文件”。发送前核对目标、模型与任务。需要确认、补充需求或查看完整结果时，请回到 Orca 对应会话。

双人模式需要同一 Git 仓库中已向 Orca 登记的主工作区及 `ai/antigravity` 协作分支。请预先在项目中约定协作区路径、派发范围和验收流程。可先运行以下命令核对本机环境。

```powershell
orca worktree list --environment local
orca agent installed --environment local
orca agent models --environment local --agent antigravity --json
git worktree list
```

- 工作区有改动、存在工作中或待输入的会话、协作分支包含主区没有的提交时，先在 Orca 和 Git 中核实。Studio 本身不会清理、切换、合并或推送代码。
- Codex 默认仅在本地交付。如果你已明确授权当前项目自动推送并指定目标仓库，主协调者可在审查、整合和测试通过后按授权推送。可在任务里写「这次仅本地，不推送」临时关闭。
- Studio 通过 `orca agent launch` 启动 Codex。双人模式将目标协作区、Antigravity 型号和强度写入协调指令。若 `agy models` 列出了对应的完整型号，优先使用该型号，如 `gemini-4-neon-xhigh`。否则分别指定模型与强度，实际执行以 Orca 的派发回执为准。
- 历史跟踪 Codex 主会话。回合结束不代表验收通过。结果未知时请先检查 Orca，避免重复执行。活动会话面板也会显示在其他入口启动的会话。
- 模型使用可能计费。任务由智能体按其本机权限执行，可能改写目标项目并将上下文发送至模型服务。请勿在任务里输入密码、令牌等敏感信息。

## 数据和边界

仅绑定 IPv4 回环地址，限制 Host、Origin、请求头和静态资源路径。以当前桌面用户为信任边界，不提供多用户认证。不要反向代理或开放到局域网。本机其他程序可调用此接口。

任务正文、模型、启动时间和主会话编号以明文保存在 `%LOCALAPPDATA%\DualAI-Studio\history.sqlite3`。界面读取最近 100 条。历史仅包含从本实例数据目录提交的任务。Orca 会话列表仅提取状态和编号，不保存其他会话的聊天正文。Git 变更显示前 100 条及总数。

## 架构与开发

- `app.py` 和 `studio/server.py` 提供桌面窗口入口、同源静态资源和 HTTP 接口。
- `studio/bridge.py` 使用独立参数调用本机 Orca 和 Git，不拼接 shell 命令。Git 读取禁用可选锁。
- `studio/service.py` 负责 SQLite 历史、提交前校验、状态更新和并发保护。没有 Python 第三方运行依赖。
- `web/` 使用 React、TypeScript、Vite。数据约定见 [API.md](API.md)。

```powershell
python -m unittest discover -s tests -v
Set-Location web
npm.cmd ci
npm.cmd run build
Set-Location ..
python app.py
```

前端变更后请重新构建。测试在临时目录创建 Git 仓库和数据库，用模拟回执覆盖派单流程，避免启动计费任务。当前版本只接入已有项目。项目初始化向导、费用统计和自动验收尚未提供。
