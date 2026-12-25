# PaneDesk

**Windows x64** · [English](README.md) / 简体中文

在 Windows 上用标签页打开 Linux 服务器的 tmux 会话，阅读 Codex 和 Claude Code 的对话，查看 Slurm 分配给各节点的 GPU。PaneDesk 复用本机 OpenSSH 配置，同一台服务器的多个标签页共用一条 SSH 连接。

![PaneDesk 工作区示例](docs/workspace.zh-CN.png)

## 首次连接

1. **Windows 端**需要 x64 系统、.NET Framework 4.8、Microsoft Edge WebView2 Runtime 和系统 OpenSSH 客户端。从 **Releases** 下载 Windows x64 版 ZIP，解压后运行 `PaneDesk.exe`，也可以[从源码构建](#构建与测试)。
2. **Linux 服务器**需要能在非交互式 SSH 环境中找到 `python3` 和 `tmux`。建议使用 Python 3.9 及以上、tmux 3.2 及以上。程序通过 SSH 启动临时 Python 进程，使用 tmux 默认套接字。Slurm 和编程助手都是可选项。
3. **在 PowerShell 里验证连接**。将 `my-server` 替换为你的 SSH 别名。首次登录时核对主机指纹，配置好密钥或 ssh-agent。退出远端后运行第二条命令，确认登录无需交互。

   ```powershell
   ssh my-server
   ssh -o BatchMode=yes my-server "python3 --version && tmux -V"
   ```

4. **在 PaneDesk 首页**选择中文或 English，程序会记住选择。输入 `ssh my-server` 或 `ssh -p 2222 user@host`。输入框支持 `-p`、`-J`、`-l`、`-i`。其他选项请写入 `%USERPROFILE%\.ssh\config`，再用别名连接。
5. 在侧栏打开已有窗格，或点 **+** 新建会话。添加另一台服务器后可以同时连接。

<details>
<summary>查看首页</summary>

![首页的语言选择和 SSH 命令输入框](docs/start.zh-CN.png)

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
- **阅读视图**从 Codex 和 Claude Code 的终端文本还原 Markdown、表格和公式。点开命令查看输出。选项旁的箭头表示当前光标位置。核对警告详情或操作交互菜单时可切回「终端」。助手报告完成后，外部作业的结果仍需单独确认。普通 Shell 默认进入交互终端。
- **文件面板**支持上传、下载和预览图片、普通文本、Python、Markdown。文本预览显示前 256 KB，图片预览上限为 12 MB。
- **本机连接记录**保存在 `%LOCALAPPDATA%\PaneDesk\connections.json`，包括服务器名称和 SSH 命令。私钥由 OpenSSH 管理。断开服务器并关闭相关标签后，可编辑或移除本机连接记录。

## Slurm 看板

程序以当前 SSH 账号的权限，只读查询 `sinfo`、`scontrol` 和 `squeue`。SSH 所在主机和作业实际运行的节点可能不同。没有安装 Slurm 的服务器也能正常使用 tmux 工作区。

![按型号和节点查看 GPU 分配情况，图中为示例数据](docs/cluster.zh-CN.png)

- 选择 GPU 型号后，每一格代表一台节点。深色表示已分配，浅色表示未分配，条纹表示分配量未知。点开节点可查看关联作业、CPU、内存和分区。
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

发布构建生成 `dist\PaneDesk.exe`。直接运行 `.\build.ps1` 会把程序放在源码目录。运行 `.\release.ps1 -Version 0.1.0` 可完成构建、测试和打包，ZIP 和 `SHA256SUMS.txt` 位于 `dist\`。本机能通过 `python` 使用 Python 3 时，可在测试或打包命令后加 `-CheckPython`。

Windows 工作流会在推送和提交拉取请求时运行。推送 `v0.1.0` 这样的版本标签还会生成供手动发布的构建产物。便携包附带第三方许可信息，也可在程序首页查看。
