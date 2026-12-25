# <img src="tmuxlens.png" alt="" width="40" height="40"> <img src="docs/wordmark.svg" alt="TmuxLens" width="154" height="40">

[English](README.md) · 简体中文

**轻松管理 远程 Agent 与集群算力**

TmuxLens 是面向远程开发和科研实验的轻量级工作台。通过自然语言与 Codex、Claude Code 协作，在同一窗口管理多台服务器上的项目、任务和文件。

在同一窗口监控集群算力、切换会话和双向传输文件。即使远程终端只显示纯文本，也能在本地阅读视图中查看排版后的 Agent 回复。

## 集群计算资源监控

准实时跟踪 Slurm 作业队列与节点状态，按型号查看 GPU 分配，核对 CPU 和内存资源。看板约每分钟自动刷新，也支持手动刷新。

![集群概览与节点 GPU 分配，示例数据](docs/cluster.zh-CN.png)

从「我的任务」查看作业进度和排队原因，切回对话后，可让具有相应权限的 Agent 提交或调整任务。看板以只读方式展示调度数据，实际资源调度由 Slurm 负责。

## 多服务器 Agent 会话管理

通过 SSH 连接后，点击 **+** 新建会话，或从侧栏恢复已有会话。<br>
使用标签页管理多个项目，无需记忆 tmux 命令或快捷键。

![多台服务器上的 Codex 和 Claude Code 会话，示例数据](docs/workspace.zh-CN.png)

- **Agent 回复渲染**　阅读视图在本地渲染 Markdown 表格和数学公式，支持代码语法高亮。可展开命令日志核对执行过程，也可随时切回原始终端。
- **本地与服务器双向文件传输**　拖放上传文件、粘贴截图、下载实验结果。支持直接预览远程代码、文档和图像。
- **实验跟踪与项目维护**　断开连接后，远程 Agent 仍可按你的指令跟踪实验进度、检查日志并执行回归测试。

<details>
<summary>查看 Agent 跟踪实验进度的示例</summary>

![远程 Agent 检查训练日志，跟踪评测进度并等待执行回归测试。示例数据](docs/followup.zh-CN.png)

</details>

<details>
<summary>查看文件传输与预览界面</summary>

![对话与远程文件面板，示例数据](docs/files.zh-CN.png)

</details>

## 开始使用

**Windows x64 预览版** · macOS 版即将推出

从仓库的 **Releases** 下载 `TmuxLens-v0.1.0-win-x64.zip`，解压运行 `TmuxLens.exe`。当前预览版未签名，也可以[从源码构建](#构建与测试)。

1. **连接服务器。** 选择已保存的连接，或输入 SSH 命令，如 `ssh my-server`。首页可选择中文或 English。
2. **检测运行环境。** 连接后自动检测 tmux。如需安装，支持的服务器会显示安装命令，经确认后执行。也可跳过安装，直接使用文件传输和 Slurm 看板。
3. **管理会话。** 从侧栏打开已有会话，或点击 **+** 选择工作目录和启动程序。

<details>
<summary>连接要求与首次检查</summary>

本机需要 Windows x64、.NET Framework 4.8、Microsoft Edge WebView2 Runtime 和 OpenSSH。远程 Linux 主机需提供 `python3`，远程会话需要 `tmux`。建议使用 Python 3.9+ 和 tmux 3.2+。要使用编程 Agent，请先在远端安装并登录相应工具。

在 PowerShell 里把 `my-server` 换成你的 SSH 别名。首次登录时核对主机指纹并配置好密钥或 ssh-agent。退出后运行第二条命令，检查能否免交互连接。

```powershell
ssh my-server
ssh -o BatchMode=yes my-server "python3 --version"
```

**缺少 tmux 时**，程序会在支持 apt-get、dnf、yum、zypper 或 apk 的环境里显示目标主机和安装命令。只有点击「确认安装」才会安装 tmux 及依赖。需要 root 或允许免交互执行该命令的 sudo 权限，程序不会收集管理员密码。没有权限时请联系管理员，或在服务器上自行安装 tmux，再点「重新检测」。程序也会查找 `~/.local/bin/tmux`。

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

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="tmuxlens.png">
  <img src="docs/TmuxLens.gif" alt="披着绿斗篷、围着橙色围巾的 TmuxLens 像素小人发出能量波，击碎代表繁琐操作的词块。">
</picture>
