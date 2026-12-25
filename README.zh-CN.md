# TmuxLens

[English](README.md) · 简体中文

**轻松管理远程 Agent 和 GPU 任务**

用 Codex 和 Claude Code 做项目、跑实验，哪怕工作分散在几台服务器上，也能在 TmuxLens 的同一个窗口里处理。

每台服务器连一次，就能开多个 Agent。切换项目不用重新登录，查 GPU 队列不用另开终端。关上电脑，任务留在服务器上继续跑。

![跨服务器切换 Codex 和 Claude Code 对话，示例数据](docs/workspace.zh-CN.png)

- **多台服务器，随时切换。** 给标签起个项目名。点回原来的对话，继续和 Agent 讨论方案、安排任务，或切回终端自己操作。
- **材料直接发给 Agent。** 文件拖进对话，截图直接粘贴。代码和报告能在旁边预览，回复里的表格、公式也能直接读。
- **断开连接，保留进度。** 回来点开保存的服务器，选中原来的会话，就能接着做。新建、查找、切换会话都不用记 tmux 命令。

<details>
<summary>查看对话旁的远程文件</summary>

![远程目录和对话并排显示，示例数据](docs/files.zh-CN.png)

</details>

## 安排实验时，顺手看看 GPU

在集群看板里查看自己的任务、等待原因和每个节点的 GPU 分配。看完点回原来的对话，让 Agent 按你的安排提交或调整实验。看板只读，实际调度由 Slurm 负责。没有 Slurm 的服务器也能使用会话和文件功能。

![按型号和节点查看 GPU 分配，示例数据](docs/cluster.zh-CN.png)

## 开始使用

**Windows x64 预览版** · macOS 版即将推出

从仓库的 **Releases** 下载 `TmuxLens-v0.1.0-win-x64.zip`，解压运行 `TmuxLens.exe`。当前预览版未签名，也可以[从源码构建](#构建与测试)。

1. **输入常用的 SSH 命令**，如 `ssh my-server`。首页可选择中文或 English。
2. **连接后自动检测 tmux。** 已安装就直接使用。缺少时，在支持的服务器上确认安装，完成后无需重连。也可以跳过，先传文件或查看集群。
3. **打开已有会话**，或点 **+** 选择目录并启动 Codex、Claude Code 或 Shell。可以继续添加服务器。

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
