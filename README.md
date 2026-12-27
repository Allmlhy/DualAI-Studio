# DualAI Studio

一个运行在本机的中文开发工作台。可以新建或选择 Orca 中的 Git 项目，查看模型额度、分支和会话，在 Codex 与 Antigravity 之间选择主区智能体。

## Windows 快速启动

1. 安装 Python 3.10+、Node.js 20.18+、Git 和 Orca，确保命令行能运行 `python`、`npm.cmd`、`git`、`orca`。在 Orca 登录所需智能体，或在首次启动后新建项目。
2. 双击 `Start-Studio.cmd`。首次运行会用 npm 下载锁文件指定的依赖并构建前端。之后直接使用已有构建。
3. 默认在 Edge 独立窗口打开 `http://127.0.0.1:43170`，未检测到 Edge 时使用默认浏览器。保留启动窗口，结束服务时按 Ctrl+C。关闭网页不会取消已在 Orca 启动的会话。

服务运行时，再次双击启动器会打开已有服务。工作台每 10 秒检查最新会话和 Git 状态，切到后台后暂停，返回时自动刷新。新登记的项目和模型可能稍后显示，点击「刷新」可立即重新获取。

任务编辑区上方的四个模板只填入文字，已有内容会保留。按 Ctrl + Enter 查看确认页，按 Esc 返回编辑。切换项目会保留各项目在当前页面的草稿，刷新或关闭页面会清空未发送的内容。

本机端口被占用时，可在构建后运行 `python app.py --port 43171 --no-browser`，手动打开控制台打印的地址。

## 创建项目与分配角色

- 点击左侧「新建项目」，输入项目名，选定主区。Studio 在 `H:/OrcaProjects/<项目名>` 初始化 Git 和 main 分支，并在 `H:/OrcaProjects/Worktrees/<项目名>/partner` 建立 ai/partner 工作区。初始提交包含 README.md、AGENTS.md 与 .gitignore。两个工作区会登记到本机 Orca，默认没有远端。
- 同名目录不会被覆盖。如中途失败，已创建的目录会保留。请根据提示检查本机目录和 Orca 登记状态。
- 双人模式点「互换角色」，可让 Antigravity 在主区协调 Codex，或反过来。单人模式点「切换主区」。选择按项目保存在当前浏览器，切换角色不会移动文件或重命名分支。原有 DualAI 协作仓库按项目规则固定由 Codex 协调。
- 左侧「模型额度」按需读取本机登录的 Codex CLI 与 Antigravity CLI（`agy`），显示共享范围、剩余百分比和重置时间。各 CLI 的账号可能与 Orca 登录账号不同。相同账号或同一分组中的共享余额不能累加。未返回的数据标为未提供。查询结果仅在内存中缓存 60 秒，可点「刷新额度」重新获取。

## 第一次派单

先选一个干净的 Git 项目，使用单人模式提交“请只读检查项目目录并概述入口文件，不改动文件”。发送前核对目标、模型与任务。需要确认、补充需求或查看完整结果时，请回到 Orca 对应会话。

双人模式需要同一 Git 仓库中已向 Orca 登记的主工作区及 `ai/partner` 或 `ai/antigravity` 协作分支。请预先在项目中约定协作区路径、派发范围和验收流程。可先运行以下命令核对本机环境。

```powershell
orca worktree list --environment local
orca agent installed --environment local
orca agent models --environment local --agent antigravity --json
git worktree list
```

- 工作区有改动、存在工作中或待输入的会话、协作分支包含主区没有的提交时，先在 Orca 和 Git 中核实。Studio 本身不会清理、切换、合并或推送代码。
- 新项目默认仅在本地交付。如果你已明确授权当前项目自动推送并指定目标仓库，主协调者可在审查、整合和测试通过后按授权推送。可在任务里写「这次仅本地，不推送」临时关闭。
- Studio 通过 `orca agent launch` 启动所选主区智能体。双人模式将目标协作区、协作智能体型号和强度写入协调指令。若 `agy models` 列出了对应的完整型号，优先使用该型号，如 `gemini-4-neon-xhigh`。否则分别指定模型与强度，实际执行以 Orca 的派发回执为准。
- 历史跟踪主会话。回合结束不代表验收通过。结果未知时请先检查 Orca，避免重复执行。活动会话面板也会显示在其他入口启动的会话。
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

前端变更后请重新构建。测试在临时目录创建 Git 仓库和数据库，用模拟回执覆盖派单流程，避免启动计费任务。
