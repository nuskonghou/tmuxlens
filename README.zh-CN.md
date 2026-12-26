# <img src="docs/assets/tmuxlens.png" alt="" width="40" height="40"> <img src="docs/assets/wordmark.svg" alt="TmuxLens" width="96" height="40">

[English](README.md) · 简体中文 · [官网](https://nuskonghou.github.io/tmuxlens/) · [下载 Windows x64 预览版](https://github.com/nuskonghou/tmuxlens/releases/download/v0.3.0/TmuxLens-v0.3.0-win-x64.zip) · [下载 Mac 预览版](https://github.com/nuskonghou/tmuxlens/releases/download/v0.3.0/TmuxLens-v0.3.0-macos-universal.zip) · [产品导览](docs/README.md#简体中文) · [开始使用](#开始使用)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/tmuxlens.png">
  <img src="docs/assets/TmuxLens.gif" alt="披着绿斗篷、围着橙色围巾的 TmuxLens 像素小人发出能量波，击碎代表繁琐操作的词块。">
</picture>

**轻松管理 远程 Agent 与集群算力**

TmuxLens 是面向远程开发与科研实验的轻量级工作台。与 Codex、Claude Code 自然对话，在同一窗口监控 GPU 分配、切换多台服务器上的会话、双向传输文件。

从讨论方案到跟踪进度、分析结果，全程都可以在与 Agent 的对话中完成。表格、公式和代码直接在对话中渲染，让你专注于实验与项目本身。

## 集群计算资源监控

准实时跟踪 Slurm 作业队列与节点状态，按型号查看 GPU 分配，核对 CPU 和内存资源。看板约每分钟自动刷新，也支持手动刷新。

![集群概览与节点 GPU 分配，示例数据](docs/screenshots/cluster.zh-CN.png)

从「我的任务」查看作业进度和排队原因，切回对话后，可让具有相应权限的 Agent 提交或调整任务。看板以只读方式展示调度数据，实际资源调度由 Slurm 负责。

## 多服务器 Agent 会话管理

通过 SSH 连接后，点击 **+** 新建会话，或从侧栏恢复已有会话。<br>
使用标签页管理多个项目，无需记忆 tmux 命令或快捷键。

![多台服务器上的 Codex 和 Claude Code 会话，示例数据](docs/screenshots/workspace.zh-CN.png)

- **Agent 回复渲染**　阅读视图在本地渲染 Markdown 表格和数学公式，支持代码语法高亮。可展开命令日志核对执行过程，也可随时切回原始终端。
- **本地与服务器双向文件传输**　拖放上传文件、粘贴截图、下载实验结果。支持直接预览远程代码、文档和图像。
- **实验跟踪与项目维护**　断开连接后，远程 Agent 仍可按你的指令跟踪实验进度、检查日志并执行回归测试。

<details>
<summary>查看 Agent 跟踪实验进度的示例</summary>

![远程 Agent 检查训练日志，跟踪评测进度并等待执行回归测试。示例数据](docs/screenshots/followup.zh-CN.png)

</details>

<details>
<summary>查看文件传输与预览界面</summary>

![对话与远程文件面板，示例数据](docs/screenshots/files.zh-CN.png)

</details>

## 开始使用

**[v0.3.0 预览版](https://github.com/nuskonghou/tmuxlens/releases/tag/v0.3.0) · Windows x64 与 macOS**

新增 Mac 版，支持 macOS 13.3 及以上版本。两个平台都支持整体缩放界面，重新打开时会保留上次的缩放比例。

- **Windows**　解压 `TmuxLens-v0.3.0-win-x64.zip`，运行 `TmuxLens.exe`。
- **Mac**　解压 `TmuxLens-v0.3.0-macos-universal.zip`，把 **TmuxLens** 拖进「应用程序」再打开。Apple 芯片和 Intel 用同一个包。

当前预览版未签名，首次打开时系统会提醒。确认文件来自本仓库的 Releases 后，可以这样放行：

- **Windows** 提示「已保护你的电脑」时，点「更多信息」→「仍要运行」。
- **macOS** 提示无法验证时，先关掉提示，打开「系统设置 › 隐私与安全性」，滚动到「安全性」，点「仍要打开」。

也可以[从源码构建](#构建与测试)。

1. **连接服务器。** 填写平时登录用的 SSH 命令，如 `ssh -p 2222 user@host`。需要密码、验证码或确认指纹时会弹窗询问。首页可选择中文或 English。
2. **准备 tmux。** 服务器上没有 tmux 时会先征求同意，再自动安装。普通账号也能装，不需要 sudo。也可跳过，直接使用文件传输和 Slurm 看板。
3. **管理会话。** 从侧栏打开已有会话，或点击 **+** 选择工作目录和启动程序。

<details>
<summary>运行要求与连接说明</summary>

| | 需要 | 缺少时 |
| --- | --- | --- |
| Windows | Windows x64、.NET Framework 4.8 | Windows 11 和 Windows 10 1903 起自带 |
| Windows | OpenSSH 客户端 | 新版 Windows 通常自带，也可使用 Git for Windows 里的 SSH |
| Windows | Microsoft Edge WebView2 Runtime | Windows 11 自带。缺少时启动会询问，确认后从微软官网安装 |
| Mac | macOS 13.3 或更高版本 | SSH 和其他组件系统都自带 |
| 服务器 | Linux、Python 3.6+ | 多数发行版自带。缺少时显示安装命令 |
| 服务器 | tmux，仅会话功能需要 | 征求同意后自动安装 |

不用在服务器上安装 TmuxLens，也不需要其他依赖。要使用编程 Agent，请先在服务器上安装并登录相应工具。

**自动安装 tmux 时**，普通账号会使用 [tmux 官方静态版](https://github.com/tmux/tmux-builds)，由你的电脑下载约 1.2 MB，校验后放到服务器的 `~/.local/bin/tmux`，服务器不用联网，删除这个文件即可卸载。root 账号使用系统软件源，失败时可改用官方静态版。支持 x86_64 和 ARM64，其他架构请自行安装。

**连不上时**会弹窗显示 SSH 的原始提示。请先在终端里确认同一条命令能登录。密码不会写入磁盘，程序打开期间留在内存里供断线重连，断开或关闭后清除。

支持 `ssh -p 2222 user@host` 以及 `-J`、`-l`、`-i`，也支持本机 SSH config 里的别名和其他选项（Windows 在 `%USERPROFILE%\.ssh\config`，Mac 在 `~/.ssh/config`）。同一服务器的标签共用一条 SSH 连接，程序在远端启动临时 Python 进程，通过默认 tmux 套接字访问会话。

![连接服务器](docs/screenshots/start.zh-CN.png)

</details>

<p align="center">
  <img src="src/ui/connection.png" width="800" alt="TmuxLens 连接、验证、安装与重试时的十种表情">
</p>

## 标签页和会话

| 快捷键 | 操作 |
| --- | --- |
| Ctrl+T | 新建 tmux 会话，选择目录和启动程序 |
| Ctrl+D | 在当前 tmux 会话中另开一个终端窗口 |
| Ctrl+W | 关闭本地标签，保留远端窗格 |
| Ctrl+Tab | 切换标签 |
| Ctrl+Shift+P | 查找已打开的标签 |
| Ctrl+F | 搜索当前对话或 Slurm 列表 |
| Ctrl++ / Ctrl+- / Ctrl+0 | 放大、缩小或恢复整个界面 |
| Ctrl+/ | 查看快捷键 |

在 Mac 上用 ⌘ 代替 Ctrl。只有 Ctrl+Tab 不变，Ctrl+C 始终发给终端。

- **会话搜索**覆盖已折叠的旧会话。通过窗格菜单收藏、重命名或分屏。分屏会改变远端布局。结束会话、窗口或窗格会停止其中的程序，需要输入会话名确认。
- **新开终端**　在「管理 tmux」里选择窗格，点「新开终端」，再选 Shell、Codex 或 Claude Code。新窗口沿用该会话和目录。Ctrl+D 仍可直接打开 Shell。
- **对话与命令**　在空白输入框键入 `/` 调出远端 Agent 的命令菜单。命令名会同步到远端，参数在发送时提交。启动选项和命令菜单可用 ↑ ↓ 选择、Enter 确认、Esc 取消。遇到特殊的交互界面可以切回「终端」。
- **阅读视图**还原 Markdown、表格和公式。点开命令查看输出。在顶部加载更早的消息，历史范围取决于 tmux 保留的内容。助手报告完成后，外部作业的结果仍需单独确认。
- **文件面板**可以新建和删除远端文件、文件夹。非空文件夹需要再次输入名称确认，删除后无法撤销。支持上传、下载和预览图片、普通文本、Python、Markdown。文本预览显示前 256 KB，图片预览上限为 12 MB。
- **本机连接记录**保存在 `%LOCALAPPDATA%\TmuxLens\connections.json`，Mac 上是 `~/Library/Application Support/TmuxLens/connections.json`，包括服务器名称和 SSH 命令。Windows 升级用户可能沿用原来的 `%LOCALAPPDATA%\PaneDesk` 目录，以保留连接和偏好。私钥由 OpenSSH 管理。断开服务器并关闭相关标签后，可编辑或移除本机连接记录。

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

### Windows

在 Windows x64 上进入仓库根目录，打开 PowerShell。源码内含前端依赖和 WebView2 加载器。构建使用 .NET Framework 编译器，测试还需 Node.js。脚本已在 PowerShell 7 和 Node.js 24 上验证。

```powershell
.\scripts\build.ps1 -Release
.\scripts\test.ps1
```

发布构建生成 `dist\TmuxLens.exe`。直接运行 `.\scripts\build.ps1` 会把程序放在源码目录。运行 `.\scripts\release.ps1 -Version 0.3.0` 可完成构建、测试和打包，ZIP 和 `SHA256SUMS.txt` 位于 `dist\`。本机能通过 `python` 使用 Python 3 时，可在测试或打包命令后加 `-CheckPython`。

### macOS

先用 `xcode-select --install` 安装苹果的命令行工具。测试还需 Node.js。

```bash
./scripts/build-mac.sh
./scripts/test-mac.sh
```

构建生成 `dist/TmuxLens.app` 和 `TmuxLens-v0.3.0-macos-universal.zip`。Mac 窗口用 Swift 编写，使用系统自带的 WebKit 和 OpenSSH。`src/ui` 里的界面和 `src/remote` 里的服务器端代码由两个系统共用。

### 工作流

两个工作流都会在推送和提交拉取请求时运行，macOS 工作流还会用真实窗口连接临时 SSH 服务器做测试。推送 `v0.3.0` 这样的版本标签会生成供手动发布的安装包。安装包附带第三方许可信息，也可在程序首页查看。

## 许可证

TmuxLens 采用 [MIT 许可证](LICENSE)。第三方组件保留各自的许可证。Windows 便携包内附 `LICENSE` 和 `THIRD-PARTY-NOTICES.txt`，Mac 上可从 TmuxLens 菜单打开「组件许可」。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/tmuxlens.png">
  <img src="docs/assets/TmuxLens.gif" alt="披着绿斗篷、围着橙色围巾的 TmuxLens 像素小人发出能量波，击碎代表繁琐操作的词块。">
</picture>
