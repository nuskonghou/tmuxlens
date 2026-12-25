# TmuxLens

[English](README.md) · 简体中文

**和远程 Agent 一起定方案、跑实验、看结果。**

八张卡的训练还在排队，手头有两张卡。是改掉原来的实验，还是先跑个小验证？你想和刚写完训练脚本的 Agent 商量一下，定下来就让它动手。

TmuxLens 把多台服务器上的 Codex、Claude Code 和 GPU 集群放进一个轻量工作台。你可以在原来的对话里调整实验计划，让 Agent 改配置、提交任务，再对照队列和日志，一起决定下一轮怎么跑。

![和 Codex 讨论如何利用两张 GPU，确认方案后由它提交独立验证任务。示例数据](docs/plan.zh-CN.png)

## 一次实验，几个 Agent，怎么配合？

**先分工。** 在一台服务器上让 Codex 提交三组训练、记录作业号。在另一台上让 Claude Code 准备评测脚本。两个会话都能留在服务器上跑，关掉本地窗口，回来还能接着聊。

<details>
<summary>看 Codex 返回的三组实验和作业号</summary>

![Codex 返回实验配置和对应的作业号。示例数据](docs/workspace.zh-CN.png)

</details>

**看实际进度。** Codex 回复「三组都提交了」。点开「我的任务」，两组在跑，第三组 4814 还在等 8 张卡。按型号看各节点的 GPU 分配，就能决定还有哪些小实验值得先试。

![集群看板示例。两组实验运行中，一组排队，下方按节点展示 GPU 分配](docs/cluster.zh-CN.png)

<details>
<summary>查看作业 4814 的排队原因</summary>

![我的任务示例。4812 和 4813 正在运行，4814 等待资源](docs/jobs.zh-CN.png)

</details>

**回到对话，调整安排。** 和 Codex 商量后，保留正式的 8 卡实验，另外用 2 卡跑 200 步验证数据加载。再把日志路径发给 Claude Code，让它检查损失曲线，帮你判断下一轮该改什么。

## 日常用起来

- **多台服务器同时开。** 一个标签对应一段工作。标签会提示谁在处理任务、谁有新回复、谁可能需要你确认。
- **随手给 Agent 补充材料。** 拖入配置文件、粘贴截图，在对话旁预览远端的代码和实验记录。
- **直接读结果。** 表格、公式和命令日志分开展示。需要亲手操作时，一键切回终端。
- **看清集群资源。** 按型号筛选有余卡的节点，查看自己的任务和整个队列。看板只读，提交和调整任务可以交给有相应权限的远程 Agent，实际调度由集群负责。

## 开始使用

**Windows x64 预览版** · macOS 版即将推出

从仓库的 **Releases** 下载 `TmuxLens-v0.1.0-win-x64.zip`，解压运行 `TmuxLens.exe`。当前预览版未签名，也可以[从源码构建](#构建与测试)。

1. **输入常用的 SSH 命令**，如 `ssh my-server`。首页可选择中文或 English。
2. **打开已有会话**，或点 **+** 选择目录并启动 Codex、Claude Code 或 Shell。可以继续添加服务器。
3. **查看集群看板。** 支持 Slurm 的服务器会显示入口。普通 Linux 服务器也能使用会话和文件功能。

<details>
<summary>连接要求与首次检查</summary>

本机需要 Windows x64、.NET Framework 4.8、Microsoft Edge WebView2 Runtime 和 OpenSSH。远程 Linux 主机需提供 `python3` 和 `tmux`，建议使用 Python 3.9+ 和 tmux 3.2+。要使用编程 Agent，请先在远端安装并登录相应工具。

在 PowerShell 里把 `my-server` 换成你的 SSH 别名。首次登录时核对主机指纹并配置好密钥或 ssh-agent。退出后运行第二条命令，检查能否免交互连接。

```powershell
ssh my-server
ssh -o BatchMode=yes my-server "python3 --version && tmux -V"
```

支持 `ssh -p 2222 user@host` 以及 `-J`、`-l`、`-i`。其他选项可以写在 `%USERPROFILE%\.ssh\config`。同一服务器的标签共用一条 SSH 连接，程序在远端启动临时 Python 进程，通过默认 tmux 套接字访问会话。

![连接服务器](docs/start.zh-CN.png)

</details>

## 标签页和会话

| 快捷键 | 操作 |
| --- | --- |
| Ctrl+T | 新建 tmux 会话，选择目录和启动程序 |
| Ctrl+D | 在当前 tmux 会话中另开一个 Bash 窗口 |
| Ctrl+W | 关闭本地标签，保留远端窗格 |
| Ctrl+Tab | 切换标签 |
| Ctrl+Shift+P | 查找已打开的标签 |
| Ctrl+F | 搜索当前对话或 Slurm 列表 |
| Ctrl+/ | 查看快捷键 |

- **会话搜索**覆盖已折叠的旧会话。通过窗格菜单收藏、重命名或分屏。分屏会改变远端布局。结束会话、窗口或窗格会停止其中的程序，需要输入会话名确认。
- **阅读视图**从 Codex 和 Claude Code 的终端文本还原 Markdown、表格和公式。点开命令查看输出。选项旁的箭头表示当前光标位置。核对警告详情或操作交互菜单时可切回「终端」。标签状态来自已打开且保持连接的终端输出。助手报告完成后，外部作业的结果仍需单独确认。普通 Shell 默认进入交互终端。
- **文件面板**支持上传、下载和预览图片、普通文本、Python、Markdown。文本预览显示前 256 KB，图片预览上限为 12 MB。
- **本机连接记录**保存在 `%LOCALAPPDATA%\TmuxLens\connections.json`，包括服务器名称和 SSH 命令。升级用户可能沿用原来的 `%LOCALAPPDATA%\PaneDesk` 目录，以保留连接和偏好。私钥由 OpenSSH 管理。断开服务器并关闭相关标签后，可编辑或移除本机连接记录。

## Slurm 看板

程序以当前 SSH 账号的权限，只读查询 `sinfo`、`scontrol` 和 `squeue`。SSH 所在主机和作业实际运行的节点可能不同。没有安装 Slurm 的服务器也能正常使用 tmux 工作区。

- 选择 GPU 型号后，每一格代表一个节点。深色表示已分配，浅色表示未分配，条纹表示分配量未知。点开节点可查看关联作业、CPU、内存和分区。
- 「有余卡」会排除已知的离线、维护、预留等受限节点。图中反映调度分配量，不能据此判断物理卡号、实时利用率或能否立即调度。
- GPU 集群的「我的任务」和「全部队列」默认隐藏确认只用 CPU 的作业，点「显示全部」可恢复。概览统计仍包含这些作业。排队中的作业显示申请量，运行中的作业优先显示已分配量。

<details>
<summary>刷新、筛选和数据范围</summary>

点击分区可查看节点，点击运行或排队数可筛选对应作业。不同服务器分别保留本次打开期间的看板筛选和浏览位置。窗口可见时约每分钟更新，手动刷新会复用 8 秒内的缓存。提交和启动时间采用服务器时区。

节点按名称去重，分区可能重叠，作业数组可能合并。最多读取 8,000 条作业和 4,000 台节点。单表超过 500 行时可搜索或筛选，概览每次显示 120 台节点，搜索覆盖已读取的全部同型号节点。

</details>

## 构建与测试

在 Windows x64 上进入仓库根目录，打开 PowerShell。源码内含前端依赖和 WebView2 加载器。构建使用 .NET Framework 编译器，测试还需 Node.js。脚本已在 PowerShell 7 和 Node.js 24 上验证。

```powershell
.\build.ps1 -Release
.\test.ps1
```

发布构建生成 `dist\TmuxLens.exe`。直接运行 `.\build.ps1` 会把程序放在源码目录。运行 `.\release.ps1 -Version 0.1.0` 可完成构建、测试和打包，ZIP 和 `SHA256SUMS.txt` 位于 `dist\`。本机能通过 `python` 使用 Python 3 时，可在测试或打包命令后加 `-CheckPython`。

Windows 工作流会在推送和提交拉取请求时运行。推送 `v0.1.0` 这样的版本标签还会生成供手动发布的构建产物。便携包附带第三方许可信息，也可在程序首页查看。
