# <img src="docs/assets/tmuxlens.png" alt="" width="40" height="40"> <img src="docs/assets/wordmark.svg" alt="TmuxLens" width="96" height="40">

[English](README.md) · 简体中文 · [官网](https://nuskonghou.github.io/tmuxlens/) · [下载 Windows x64 预览版](https://github.com/nuskonghou/tmuxlens/releases/download/v0.4.0/TmuxLens-v0.4.0-win-x64.zip) · [下载 Mac 预览版](https://github.com/nuskonghou/tmuxlens/releases/download/v0.4.0/TmuxLens-v0.4.0-macos-universal.zip) · [产品导览](docs/README.md#简体中文) · [开始使用](#开始使用)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/tmuxlens.png">
  <img src="docs/assets/TmuxLens.gif" alt="披着绿斗篷、围着橙色围巾的 TmuxLens 像素小人发出能量波，击碎代表繁琐操作的词块。">
</picture>

**轻松管理 远程 Agent 与集群算力**

TmuxLens 是一款轻量级的远程开发与科研工作台。在一个窗口里，你就能同时管理多个集群：查看 GPU 分配和 Slurm 作业队列，使用各个集群上的 Codex 和 Claude Code 会话，再根据空余资源把任务交给合适的集群。

关上电脑，实验照常在集群上运行。重新连接后，可以在原来的对话里接着分析结果，也可以切到同一会话的原生终端。

## 集群计算资源监控

从整个集群到单个节点，GPU、CPU 和内存的分配情况都在一张看板上。哪些节点还有空余资源，自己的作业跑在哪里、为什么还在排队，一眼就能看清。

![集群概览与节点 GPU 分配，示例数据](docs/screenshots/cluster.zh-CN.png)

规划下一轮实验时，可以对照集群里剩余的资源，和 Agent 讨论要申请多少算力。看板只读，作业仍由 Slurm 调度。

## 多集群 Agent 会话管理

像浏览网页一样，在标签页之间切换远程会话。TmuxLens 会按集群自动分组，每组都有自己的颜色。看一眼标签上的状态图标，就知道哪些 Agent 在工作，哪些在等你确认。

![按集群分组的四个 Agent 标签页和当前 Codex 对话，示例数据](docs/screenshots/workspace.zh-CN.png)

- **标签页视图**　每个集群一组标签页，颜色不同，可以整组收起。把标签页拖出来，就能在新窗口里并排查看。[更多用法](#标签页和会话)
- **对话与终端**　在对话里阅读表格、公式和代码，想自己运行命令时，随时可以切到原生终端。两种视图共用同一个远程会话。
- **双向文件传输**　拖入文件或粘贴截图，TmuxLens 会自动上传，并把远程路径填进消息草稿。远程文件就在对话旁边，代码、文本和图片都能先预览再下载。
- **实验跟踪与项目维护**　离开电脑前，可以让远程 Agent 继续跟踪实验、检查日志或运行测试。

<details>
<summary>示例 · 核对评测报告，下载实验结果</summary>

在文件面板里打开 `review.md`，看看哪些样本需要复查。想进一步分析时，再下载 `results.csv`。

![对话与远程文件面板，示例数据](docs/screenshots/files.zh-CN.png)

</details>

## 跨集群交接任务 <img src="docs/assets/new.svg" alt="NEW" height="22">

这个集群的 GPU 还在排队，另一个集群却有空余？在对话里点「交接」，就能把任务部署过去接着做，不用自己整理进展、打包文件、重新交代一遍。

![交接弹窗里列出 Agent 推荐的文件、理由和大小，示例数据](docs/screenshots/handoff.zh-CN.png)

1. **写文档**　当前的 Agent 写一份 `HANDOFF.md`，讲清目标、进展、下一步，以及换机器要留意的环境差异。
2. **选去处**　写文档的同时，你在弹窗里选集群、目录、接手的 Agent 和模型。可以新建 tmux 会话，也可以交给那边已有的对话。
3. **挑文件**　Agent 列出建议带上的文件，附上理由和大小。非常推荐的已经勾好，其余由你决定。
4. **接着做**　文件经过你的电脑中转，集群之间不需要互通。那边的 Agent 先读文档、对比环境，说说自己的理解，再等你指示。

原来的任务不会停。暂时不交也行，可以只把文档存到自己的电脑。

<details>
<summary>示例 · 8 卡训练排不上队，换个集群接着跑</summary>

周五下班前，训练还卡在 Atlas 的队列里。

1. **看看哪边有空**　同时连上 Atlas 和 Orbit。训练要用一台节点上的 8 张 GPU，Atlas 每台最多空出 6 张，Orbit 却有三台整机空闲。
2. **找到排队的任务**　在 Atlas 那组标签页里打开 `training`，Codex 确认代码和配置已经就绪，只差 GPU。
3. **交给 Orbit**　点「交接」，选好目录和接手的 Agent，核对交接文档和要带的文件，然后发送。
4. **在新集群上跑起来**　Orbit 上的 Codex 发现显存少了一半，数据路径也不同。它提出改法，你同意后先跑小测试，再提交 8 卡训练。这时回 Atlas 取消排队的旧作业，避免重复训练。
5. **第二天接着看**　合上电脑，训练照常进行。周六早上回到同一个对话，问一句「昨晚跑得怎么样？」就知道进展。

![Orbit 上的 Codex 对比两个集群的环境，得到同意后提交 8 卡训练。示例数据](docs/screenshots/takeover.zh-CN.png)

[在官网看每一步的截图](https://nuskonghou.github.io/tmuxlens/?lang=zh#example)

</details>

现在是一次交接一个任务，接下来我们会继续完善多集群之间的协作。

## 开始使用

**[v0.4.0](https://github.com/nuskonghou/tmuxlens/releases/tag/v0.4.0) · Windows x64 与 macOS · [更新内容](#版本记录)**

Windows x64 主程序约 3 MB，Mac 版需要 macOS 13.3 或更高版本。两个版本都沿用本机的 SSH 配置，无需在集群上安装 TmuxLens。

- **Windows**　解压 `TmuxLens-v0.4.0-win-x64.zip`，运行 `TmuxLens.exe`。
- **Mac**　解压 `TmuxLens-v0.4.0-macos-universal.zip`，把 **TmuxLens** 拖到「应用程序」文件夹再打开。这个安装包同时适用于 Apple 芯片和 Intel 机型。

当前预览版尚未签名，第一次打开时系统可能会提醒你。继续之前，请先确认安装包来自本仓库的 [Releases 页面](https://github.com/nuskonghou/tmuxlens/releases)。

- **Windows** 提示「已保护你的电脑」时，点「更多信息」→「仍要运行」。
- **macOS** 提示无法验证应用时，先关闭提示，再打开「系统设置 › 隐私与安全性」，在「安全性」下点「仍要打开」。


1. **连接集群**　输入平时登录用的 SSH 命令，例如 `ssh -p 2222 user@host`。没有 Slurm 的普通服务器也能连接，只是没有集群看板。下文的「服务器」都指你用 SSH 登录的这台机器。需要输入密码、验证码或确认主机指纹时，会弹窗提示。首页可以切换中文和英文。
2. **配置 tmux**　如果服务器上还没有 tmux，TmuxLens 会先征得你的同意再安装，无需 sudo。只想传输文件或查看 Slurm 看板，可以跳过这一步。
3. **打开会话**　从侧栏进入已有会话，或点 **+** 选择项目目录，启动 Codex、Claude Code 或终端。

<details>
<summary>运行要求与连接说明</summary>

| 平台 | 系统要求 | 说明 |
| --- | --- | --- |
| Windows | Windows x64、.NET Framework 4.8 | Windows 10 1903 起及 Windows 11 自带 .NET Framework 4.8 或更高版本 |
| Windows | OpenSSH 客户端 | 新版 Windows 通常自带，也可使用 Git for Windows 里的 SSH |
| Windows | Microsoft Edge WebView2 Runtime | Windows 11 自带。若未安装，TmuxLens 会在启动时询问，确认后从微软官网下载并安装 |
| Mac | macOS 13.3 或更高版本 | 系统自带 OpenSSH 和 WebKit |
| 服务器 | Linux、Python 3.6+ | 多数发行版自带 Python。若未安装，TmuxLens 会显示安装命令 |
| 服务器 | tmux | 只有会话功能需要。安装前会征得你的同意 |

要使用 Codex 或 Claude Code，请先在服务器上安装并登录相应工具。

**安装 tmux**　使用普通账号时，TmuxLens 会在本机下载约 1.2 MB 的 [tmux 官方静态版](https://github.com/tmux/tmux-builds)，校验后再上传到服务器的 `~/.local/bin/tmux`。服务器无需联网。要卸载，删除这个文件即可。

使用 root 账号时，TmuxLens 会优先通过系统包管理器安装，失败后可改用静态版。自动安装适用于 x86_64 和 ARM64，其他架构请手动安装。

**连接失败时**　弹窗会显示 SSH 返回的错误信息。可以先在终端里试试同一条命令能否登录。为方便断线重连，TmuxLens 只在内存中暂存密码，断开连接或退出程序后就会清除。

**Windows 后台运行**　点最后一个窗口右上角的 × 会将 TmuxLens 收到系统托盘，保留现有连接。单击托盘图标或再次打开快捷方式即可恢复窗口。要结束程序，请右键单击托盘图标，选择「退出」。

**Mac 后台运行**　关闭最后一个窗口后，TmuxLens 会留在程序坞，保留现有连接。点击程序坞图标即可恢复窗口。要结束程序，请按 ⌘Q。

**SSH 配置**　除了 `ssh -p 2222 user@host`，还可以使用 `-J`、`-l`、`-i` 等选项，或直接使用本机 SSH 配置里的别名。Windows 的配置文件在 `%USERPROFILE%\.ssh\config`，Mac 的在 `~/.ssh/config`。同一个集群的标签页共用一条 SSH 连接。TmuxLens 在服务器上启动临时 Python 进程，通过默认的 tmux 套接字访问会话。

![连接服务器](docs/screenshots/start.zh-CN.png)

</details>

<p align="center">
  <img src="src/ui/connection.png" width="800" alt="TmuxLens 连接、验证、安装与重试时的十种表情">
</p>

## 标签页和会话

同一个集群的标签页会自动排在一起。点击彩色组名就能收起或展开整组标签页，拖动组名可以整组移动。要调整组内顺序，直接拖动标签页即可。切换到哪个集群，哪一组就展开，其余的自动收起。

想同时开几个窗口，把标签页或组名拖出标签栏，或者右键点它，选「移到新窗口」。拖到另一个 TmuxLens 窗口上松手，就会移过去。所有窗口共用每个集群的同一条 SSH 连接，不用重新登录。开着几个窗口时，关掉其中一个不影响其他窗口的连接。

| 快捷键 | 操作 |
| --- | --- |
| Ctrl+T | 新建 tmux 会话，选择目录和启动程序 |
| Ctrl+D | 在当前 tmux 会话中另开一个终端窗口 |
| Ctrl+Shift+N（Mac 上是 ⌘N） | 新建 TmuxLens 窗口 |
| Ctrl+W | 关闭本地标签，保留远端窗格 |
| Ctrl+Tab | 切换标签 |
| Ctrl+Shift+P | 查找已打开的标签 |
| Ctrl+F | 搜索当前对话或 Slurm 列表 |
| Ctrl++ / Ctrl+- / Ctrl+0 | 放大、缩小或重置界面缩放比例 |
| Ctrl+/ | 查看快捷键 |

在 Mac 上，除 Ctrl+Tab 外，表中的快捷键都用 ⌘ 代替 Ctrl。Ctrl+C 始终发给终端。

- **会话搜索**　收起的会话也能搜到。窗格菜单里可以收藏、重命名或分屏。分屏会改变远程布局。结束会话、窗口或窗格会停止其中运行的程序，需要输入会话名确认。
- **新开终端**　在「管理 tmux」里选中窗格，点「新开终端」，再选 Shell、Codex 或 Claude Code。新窗口会沿用当前会话和目录。按 Ctrl+D 可以直接打开 Shell。
- **对话与命令**　在空白输入框里键入 `/`，常用命令会先显示，随后会列出远程工具提供的其他命令。继续输入可以筛选。用 ↑ ↓ 选择，按 Tab 补全、Enter 执行、Esc 取消。输入时只有命令名会同步到服务器，参数在发送前留在本机。
- **模型与选项**　点输入框下方的模型按钮或选择 `/model`，就能切换模型。如果远程工具支持，还可以调整推理强度。Agent 的提问和授权请求会在弹窗里显示，授权前请核对操作内容。点 × 可以暂时收起弹窗，再点「查看选项」就能继续。其他 `/` 命令打开菜单时，会自动切到「终端」，选完再回到「对话」。
- **交接任务**　想让 Agent 在文档里特别写明什么，填在「写作要求」里。发送前可以预览整份文档，再用「修改意见」让它改。「接手要求」写给那边的 Agent，不填的话，它会先读懂再等你指示。虚拟环境、缓存和常见的密钥文件不会打包，同名文件不会被覆盖。中途关掉弹窗，进度会保留。文档存放在项目的 `.tmuxlens` 文件夹里，下次可以接着用。
- **对话**　打开对话时先显示最近 10 轮问答，向上滚动就能查看更早的消息。较长的提问默认只显示前三行，点「展开全文」查看其余内容。翻看历史消息时也能发送新消息，点「回到底部」查看最新回复。输入框上方会显示思考和压缩进度。
- **终端**　Shell 会话直接打开终端。使用 Codex 或 Claude Code 时，可以在「对话」和「终端」之间切换。终端显示 tmux 窗格的原始输出。向上滚动时，每次最多加载 200 行历史记录。当前标签页会在内存里保留已加载的内容，回到底部后仍能往上翻。部分全屏程序会自行处理鼠标滚轮，能往回翻多远取决于远程程序和 tmux 保留了多少内容。
- **对话记录**　TmuxLens 优先读取当前 Agent 保存在服务器上的对话。如果找不到对应记录，就显示终端内容。出现「匹配当前对话」时，可以手动选择对应的记录。新消息仍发往原来的窗格。较长的问答可能会分批加载，超出大小限制或损坏的记录会跳过并提示。TmuxLens 不会在本机另存聊天记录。
- **文件面板**　可以上传和下载文件，也可以在服务器上新建或删除文件和文件夹。删除非空文件夹时，需要输入文件夹名称确认，删除后无法撤销。普通文本、Python、Markdown 和图片都能预览。文本预览显示前 256 KB，图片预览上限为 12 MB。
- **本机连接记录**　服务器名称和 SSH 命令保存在本机。Windows 的记录文件在 `%LOCALAPPDATA%\TmuxLens\connections.json`，Mac 的在 `~/Library/Application Support/TmuxLens/connections.json`。从旧版升级的 Windows 用户可能仍在使用 `%LOCALAPPDATA%\PaneDesk` 目录，以保留原有连接和偏好。私钥由 OpenSSH 管理。断开服务器并关闭相关标签页后，可以编辑或移除连接记录。

## Slurm 看板

看板使用当前 SSH 账号的权限，只读查询 `sinfo`、`scontrol` 和 `squeue`。你登录的服务器和作业实际运行的节点可能不同。服务器上没有 Slurm，也能照常使用 tmux 工作区。

- 选择 GPU 型号后，每一格代表一个节点。深色表示已分配，浅色表示未分配，条纹表示分配量未知。点开节点可查看关联作业、CPU、内存和分区。
- 「有余卡」会排除已知处于离线、维护或预留等受限状态的节点。看板显示的是 Slurm 分配了多少资源，无法查看物理卡号或实时利用率。有空余 GPU 也不代表作业能立即启动。
- 在 GPU 集群上，「我的任务」和「全部队列」默认隐藏已确认只用 CPU 的作业。点「显示全部」就能看到，概览统计始终包含这些作业。排队中的作业显示申请的资源量，运行中的作业优先显示 Slurm 报告的实际分配量。

<details>
<summary>刷新、筛选和数据范围</summary>

点分区可以查看其中的节点，点运行中或排队中的作业数可以筛选作业。应用打开期间，每个集群都会保留各自的筛选条件和浏览位置。看板显示时约每分钟更新一次，手动刷新可能会复用 8 秒内的缓存。提交和启动时间按服务器时区显示。

同名节点只统计一次，不同分区可以包含相同节点。作业数组可能合并显示。看板最多读取 8,000 个作业和 4,000 个节点。列表超过 500 行时，可用搜索或筛选缩小范围。概览每次显示 120 个节点，搜索范围包括当前 GPU 型号下所有已加载的节点。

</details>

## 版本记录

### v0.4.0 · 2026-12-29

- **跨集群交接任务**　Agent 写好 `HANDOFF.md`，连同你选的文件一起交给另一个集群，由那边的 Agent 接着做。
- **分组标签页与多窗口**　标签页按集群分组，每组一种颜色，可以整组收起。把标签页拖出来就是新窗口，所有窗口共用同一条 SSH 连接。
- **弹窗选择**　Agent 的提问和授权请求、模型和推理强度，都在像素弹窗里选。其他 `/` 菜单会自动切到「终端」，选完再回到「对话」。
- **更完整的对话**　直接读取 Agent 保存在服务器上的对话，打开就能看到最近 10 轮问答，向上滚动查看更早的消息。
- **Mac 后台运行**　关闭窗口后留在程序坞，保留现有连接。

更早的版本见 [Releases 页面](https://github.com/nuskonghou/tmuxlens/releases)。

## 构建与测试

### Windows

在 Windows x64 上，使用 Windows PowerShell 5.1 进入仓库根目录。源码内含前端依赖和 WebView2 加载器。构建使用 .NET Framework 编译器，测试还需 Node.js（已用 Node.js 24 验证）。

```powershell
.\scripts\build.ps1 -Release
.\scripts\test.ps1
```

发布构建生成 `dist\TmuxLens.exe`。直接运行 `.\scripts\build.ps1` 会把程序放在源码目录。运行 `.\scripts\release.ps1 -Version 0.4.0` 可完成构建、测试和打包，ZIP 和 `SHA256SUMS.txt` 位于 `dist\`。本机能通过 `python` 使用 Python 3 时，可在测试或打包命令后加 `-CheckPython`。

### macOS

先用 `xcode-select --install` 安装苹果的命令行工具。测试还需 Node.js。

```bash
./scripts/build-mac.sh
./scripts/test-mac.sh
```

构建生成 `dist/TmuxLens.app` 和 `TmuxLens-v0.4.0-macos-universal.zip`。Mac 窗口用 Swift 编写，使用系统自带的 WebKit 和 OpenSSH。`src/ui` 里的界面和 `src/remote` 里的服务器端代码由两个系统共用。

### 工作流

两个工作流都会在推送和提交拉取请求时运行，macOS 工作流还会用真实窗口连接临时 SSH 服务器做测试。推送 `v0.4.0` 这样的版本标签会生成供手动发布的安装包。安装包附带第三方许可信息，也可在程序首页查看。

## 许可证

TmuxLens 采用 [MIT 许可证](LICENSE)。第三方组件保留各自的许可证。Windows 便携包内附 `LICENSE` 和 `THIRD-PARTY-NOTICES.txt`，Mac 上可从 TmuxLens 菜单打开「组件许可」。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/tmuxlens.png">
  <img src="docs/assets/TmuxLens.gif" alt="披着绿斗篷、围着橙色围巾的 TmuxLens 像素小人发出能量波，击碎代表繁琐操作的词块。">
</picture>
