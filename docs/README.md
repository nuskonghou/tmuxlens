# <img src="assets/tmuxlens.png" width="40" height="40" alt=""> <img src="assets/wordmark.svg" width="96" height="40" alt="TmuxLens">

[English](#product-tour) · [简体中文](#简体中文) · [Get started](../README.md#get-started)

## Product tour

**Your work, right where you left it.** Open a project tab to pick up a conversation with Codex or Claude Code. Switch to the cluster dashboard to check your allocation, then come back to the same session.

[Conversations](#conversations) · [GPU allocation](#gpu-allocation) · [Files](#files) · [Progress](#progress)

### Conversations

Compare results in a rendered table, inspect the commands behind a reply, or switch to the live terminal.

![A conversation about training and evaluation, with a table of results](screenshots/workspace.png)

### GPU allocation

See how many GPUs Slurm has allocated on each node. Select a node to see the jobs running there.

![Slurm cluster dashboard showing allocations for two GPU models](screenshots/cluster.png)

### Files

Drop a file into the conversation or download a result from the remote folder alongside it.

![Remote project files next to a Codex conversation](screenshots/files.png)

### Progress

Leave an agent monitoring a run on the server. Reopen its session later to review the log and decide what to try next.

![An agent following evaluation progress](screenshots/followup.png)

All screenshots use sample data. For the interactive tour, open [`docs/index.html`](index.html) in a browser from a local checkout. No build or server is required.

## 简体中文

**随时回到上次的工作现场。** 在项目标签页里继续与 Codex、Claude Code 讨论实验方案，切到集群看板确认资源分配，再回到原来的对话。

[Agent 对话](#agent-对话) · [GPU 分配](#gpu-分配) · [文件传输](#文件传输) · [实验跟踪](#实验跟踪) · [开始使用](../README.zh-CN.md#开始使用)

### Agent 对话

直接在对话里对比表格中的实验结果。需要核对细节时，展开命令记录，或切回终端操作。

![对话中渲染的训练与评测结果表格](screenshots/workspace.zh-CN.png)

### GPU 分配

查看 Slurm 在每个节点分配了多少张 GPU，点开节点即可查看相关作业。

![集群看板展示两种型号的 GPU 分配情况](screenshots/cluster.zh-CN.png)

### 文件传输

把本地文件拖入对话，也可以从旁边的远程目录下载实验结果。

![在同一窗口查看 Agent 对话和远程项目文件](screenshots/files.zh-CN.png)

### 实验跟踪

离开电脑前，让远程 Agent 继续跟踪实验。回来后打开原来的会话，查看日志并讨论下一步。

![远程 Agent 持续跟踪评测进度](screenshots/followup.zh-CN.png)

截图均为示例数据。下载源码后，用浏览器打开 [`docs/index.html`](index.html) 即可体验交互式产品页，无需构建或启动服务。
