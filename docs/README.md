# <img src="assets/tmuxlens.png" width="40" height="40" alt=""> <img src="assets/wordmark.svg" width="96" height="40" alt="TmuxLens">

[English](#product-tour) · [简体中文](#简体中文) · [Get started](../README.md#get-started)

## Product tour

**One workspace for remote agents and GPU jobs.** Manage several clusters in one window: keep an eye on the Slurm queue, work with Codex and Claude Code, and move tasks to the cluster with room to run them. Your experiments keep running while you’re offline. When you return, pick up the conversation and review the results.

[Conversations](#conversations) · [GPU allocation](#gpu-allocation) · [Handoff](#handoff) <img src="assets/new.svg" alt="NEW" height="16"> · [Files](#files) · [Progress](#progress)

### Conversations

Browser-style tabs keep sessions on the same cluster together. Each tab shows what the agent is doing, so you can see when another agent needs your input without switching conversations.

![Two groups of agent tabs above a Codex conversation](screenshots/workspace.png)

In the example above, Codex spotted missing inputs in one evaluation after an overnight run. You can ask it to fix the inputs, rerun just that evaluation, and keep the original results for comparison.

### GPU allocation

See how many GPUs are still unallocated on each node, along with CPU and memory allocations. **My jobs** shows where your jobs are running, how long they’ve been running, and why others are queued.

![Slurm cluster dashboard showing allocations for two GPU models](screenshots/cluster.png)

Suppose your next run needs four GPUs on a single node. In the screenshot, `gpu-04` has four unallocated GPUs, while `gpu-03` has only two.

### Handoff

When one cluster is full, hand the task to another. Your agent writes a `HANDOFF.md` while you choose the cluster, folder, agent, and model.

![Codex recommends files for the handoff, with reasons and sizes](screenshots/handoff.png)

Here, an eight-GPU run is stuck in the queue on Atlas, so it moves to Orbit. Codex highly recommends the code, configs, scripts, and pinned dependencies, which are already ticked. The `.env` file with its keys and a dataset outside the project stay on Atlas.

The agent on Orbit reads the document, compares the environment, and explains how it understands the task. It starts once you tell it to. The website shows [this example from start to finish](https://nuskonghou.github.io/tmuxlens/?lang=en#example). Closer collaboration between clusters is what we’re working on next.

### Files

Your remote files sit alongside the conversation. Drop in a local file or paste a screenshot to share it with your agent. Preview reports and download results from the same window.

![Remote project files next to a Codex conversation](screenshots/files.png)

Here, Codex listed the samples that need review in `review.md`. You can read the report in the file panel and download `results.csv` for further analysis.

### Progress

Ask your agent to keep an eye on a run while you’re away. When you reconnect, the latest progress report is right there in the conversation.

![An agent following evaluation progress](screenshots/followup.png)

Codex reports that training is 70% complete and evaluation is 92% complete. As requested, it will start regression tests once the evaluation finishes.

All screenshots use sample data. To explore the interactive tour locally, open [`docs/index.html`](index.html) in a browser. No build or web server is required.

## 简体中文

**轻松管理 远程 Agent 与集群算力。** 在同一个窗口里同时管理多个集群：查看 Slurm 作业队列，使用远程的 Codex 和 Claude Code，再把任务交给有空余资源的集群。关上电脑，实验照常运行。重新连接后，就能在原来的对话里接着分析结果。

[Agent 对话](#agent-对话) · [GPU 分配](#gpu-分配) · [跨集群交接](#跨集群交接) <img src="assets/new.svg" alt="NEW" height="16"> · [文件传输](#文件传输) · [实验跟踪](#实验跟踪) · [开始使用](../README.zh-CN.md#开始使用)

### Agent 对话

远程会话像浏览器标签页一样排在一起，按集群自动分组。即使在看别的对话，也能从标签上的状态图标看出哪个 Agent 在等你确认。

![按集群分组的两组标签页和下方的 Codex 对话](screenshots/workspace.zh-CN.png)

昨晚的训练已经结束，但有一组评测缺少输入数据。Codex 在表格里列出了需要复查的项目和对应文件。你可以让它补齐数据，只重跑这一组，保留原来的结果做对比。

### GPU 分配

看板上能看到每个节点还有多少 GPU 未分配，以及 CPU 和内存的分配情况。「我的任务」里还能查到作业跑在哪台机器上、已经跑了多久，以及其他作业还在排队的原因。

![集群看板展示两种型号的 GPU 分配情况](screenshots/cluster.zh-CN.png)

假设下一轮训练需要在同一个节点上用四张 GPU。图里的 `gpu-04` 还有四张未分配，`gpu-03` 则只剩两张。

### 跨集群交接

一个集群排满了，就把任务交给另一个。Agent 写 `HANDOFF.md` 的同时，你来选集群、目录、接手的 Agent 和模型。

![Codex 为交接推荐要带的文件，并列出理由和大小](screenshots/handoff.zh-CN.png)

图里的 8 卡训练在 Atlas 上排不上队，于是交给 Orbit。Codex 非常推荐带上代码、配置、脚本和依赖清单，这几项已经勾好。带密钥的 `.env` 和项目外的数据集会留在 Atlas。

Orbit 上的 Agent 先读文档、对比环境，说说自己的理解，等你发话再开始。官网上有[这个例子的完整过程](https://nuskonghou.github.io/tmuxlens/?lang=zh#example)。多集群协作是我们接下来的重点。

### 文件传输

远程文件就在对话旁边。把本地文件拖进对话，或直接粘贴截图，就能发给 Agent。实验结果也可以先预览，再决定下载哪些文件。

![在同一窗口查看 Agent 对话和远程项目文件](screenshots/files.zh-CN.png)

这次，Codex 把需要复查的样本列在了 `review.md` 里。你可以直接在文件面板里读这份报告，再下载 `results.csv` 做进一步分析。

### 实验跟踪

离开电脑前，让远程 Agent 继续检查日志、跟踪实验。回来后打开原来的对话，就能看到它汇报的进展。

![远程 Agent 持续跟踪评测进度](screenshots/followup.zh-CN.png)

Codex 的回复显示，训练完成了 70%，评测完成了 92%，日志里没发现新错误。按之前的安排，评测结束后才会开始回归测试。

截图均使用示例数据。下载源码后，用浏览器打开 [`docs/index.html`](index.html) 就能浏览交互式产品页，无需构建或启动服务。
