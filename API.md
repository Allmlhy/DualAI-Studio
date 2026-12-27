# DualAI Studio 本机接口

同源，JSON UTF-8。静态文件由 Python 从 web/dist 提供。所有请求加请求头 X-Studio: 1，POST 还需 Content-Type: application/json。错误为非 2xx 及 {error:string}。不记录或展示其他会话的提示词、对话内容。时间为 ISO 8601 UTC。

## GET /api/state

页面可见时每 10 秒请求一次，隐藏后暂停，返回时刷新。服务端短期复用最近 2 秒的结果。项目登记信息缓存 45 秒，模型目录缓存 120 秒。常规刷新重新读取会话和 Git 状态，提交记录按工作区和 HEAD 复用。手动刷新使用 `GET /api/state?refresh=1`，与派单前检查一样重新获取项目、模型、会话及工作区状态。

启动器使用 `GET /api/health` 识别正在运行的本机 Studio，响应为 `{"app":"DualAI Studio"}`，不会查询 Orca 或 Git。

```ts
type Agent = 'codex'|'antigravity'
type Model = {id:string,label:string,isDefault:boolean,efforts:{value:string,label:string}[],defaultEffort:string}
type Workspace = {id:string,name:string,path:string,branch:string,head:string,dirty:number|null,main:boolean,
  sessions:{id:string,agent:string,state:string}[],commits:{sha:string,subject:string}[],changes:string[],error:string}
type Project = {fixedLead?:Agent,id:string,name:string,workspaces:Workspace[]}
type Selection = {model:string,effort:string} // effort 可为空字符串
type RequestBody = {lead?:Agent,projectId:string,mode:'dual'|'solo',prompt:string,codex:Selection,antigravity:Selection,
  targets?: Pick<Workspace,'id'|'branch'|'head'>[]} // 界面确认时依次记录主区、协作区，提交前复核
type Task = RequestBody & {id:string,projectName:string,createdAt:string,status:string,message:string,sessionId:string}
type State = {online:boolean,projects:Project[],models:Record<Agent,Model[]>,tasks:Task[],warnings:string[]}
```

仅列出 Orca 已登记的本机 Git 项目。优先选择有主区及协作区的项目。dual 需要主区及 ai/partner 或 ai/antigravity 协作分支。solo 只用主区。状态 working / waiting / blocked / done / starting / failed / unknown / idle。done 代表会话回合结束，未验证任务成功。可聚合工作区会话显示智能体状态。changes 最多显示 100 条 git status 记录，commits 最多 6 条。历史最近 100 条，以新到旧。

## POST /api/tasks

正文 RequestBody，prompt 去空白后 1 至 3000 字，lead 默认为 codex，solo 时仅检查所选主区智能体。成功返回 Task。发送前二次确认项目、模型、权限及可能产生的费用，发送中锁按钮。实际向主区启动所选智能体的会话，双人模式由它按提示词和项目规则派发另一智能体，所选协作模型和强度写入派单指令。任务状态跟踪主会话，详情可展示 sessionId。工作区忙、Git 脏、模型失效等错误直接展示，未知结果禁止自动重发。

## POST /api/projects

正文 `{"name":"示例项目"}`。仅接受 1 至 60 个安全名称字符，禁止路径、Windows 设备名或已存在的项目目录。由服务端决定主目录和协作目录。创建本地 Git 双工作区，并核实 Orca 已登记两个目录后返回 HTTP 201 和 `{projectId:string}`。失败时保留已写入的文件，不自动重试。

## GET /api/quotas

仅打开额度页面时查询。缓存 60 秒，手动刷新使用 `?refresh=1`。各提供商独立返回错误，未提供百分比用 null，未提供重置时间用空字符串。model 非空时为独立额度。model 为空时，group 表示分组共享，models 为该组已匹配的模型编号。无分组时为账号共享。

```ts
type QuotaWindow = {label:string, model:string, remaining:number|null, resetAt:string, group?:string, models?:string[]}
type Quotas = {checkedAt:string, providers:Record<Agent,{error:string, windows:QuotaWindow[]}>}
```
