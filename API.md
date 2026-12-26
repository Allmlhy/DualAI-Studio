# DualAI Studio 本机接口

同源，JSON UTF-8。静态文件由 Python 从 web/dist 提供。所有请求加请求头 X-Studio: 1，POST 还需 Content-Type: application/json。错误为非 2xx 及 {error:string}。不记录或展示其他会话的提示词、对话内容。时间为 ISO 8601 UTC。

## GET /api/state

初次加载及每 10 秒刷新，避免请求重叠。展示真实数据，空列表有引导，提供手动刷新。字段如下。

```ts
type Agent = 'codex'|'antigravity'
type Model = {id:string,label:string,isDefault:boolean,efforts:{value:string,label:string}[],defaultEffort:string}
type Workspace = {id:string,name:string,path:string,branch:string,head:string,dirty:number|null,main:boolean,
  sessions:{id:string,agent:string,state:string}[],commits:{sha:string,subject:string}[],changes:string[],error:string}
type Project = {id:string,name:string,workspaces:Workspace[]}
type Selection = {model:string,effort:string} // effort 可为空字符串
type RequestBody = {projectId:string,mode:'dual'|'solo',prompt:string,codex:Selection,antigravity:Selection,
  targets?: Pick<Workspace,'id'|'branch'|'head'>[]} // 界面确认时依次记录主区、协作区，提交前复核
type Task = RequestBody & {id:string,projectName:string,createdAt:string,status:string,message:string,sessionId:string}
type State = {online:boolean,projects:Project[],models:Record<Agent,Model[]>,tasks:Task[],warnings:string[]}
```

仅列出 Orca 已登记的本机 Git 项目。优先选择有主区及协作区的项目。dual 需要主区及 ai/antigravity 协作分支。solo 只用主区。状态 working / waiting / blocked / done / starting / failed / unknown / idle。done 代表会话回合结束，未验证任务成功。可聚合工作区会话显示智能体状态。changes 最多显示 100 条 git status 记录，commits 最多 6 条。历史最近 100 条，以新到旧。

## POST /api/tasks

正文 RequestBody，prompt 去空白后 1 至 3000 字，solo 时忽略 antigravity。成功返回 Task。发送前二次确认项目、模型、权限及可能产生的费用，发送中锁按钮。实际向主区启动一个 Codex 会话，双人模式由它按提示词和项目规则派发 Antigravity，所选协作模型和强度写入派单指令。任务状态跟踪主会话，详情可展示 sessionId。工作区忙、Git 脏、模型失效等错误直接展示，未知结果禁止自动重发。
