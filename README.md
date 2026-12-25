# <img src="tmuxlens.png" alt="" width="40" height="40"> <img src="docs/wordmark.svg" alt="TmuxLens" width="154" height="40">

English · [简体中文](README.zh-CN.md)

**One workspace for remote agents and GPU jobs**

TmuxLens is a lightweight desktop app for remote development and research. Work with Codex and Claude Code in natural language and manage projects across servers in a single window.

Monitor cluster resources, switch sessions, and transfer files in both directions. Even when the remote terminal shows plain text, you can read formatted agent replies on your desktop.

## Cluster resource monitoring

Track Slurm queues, inspect node status, and view GPU allocations by model alongside CPU and memory assignments. The dashboard updates about once a minute and supports manual refresh.

![Cluster overview and GPU allocation by node. Sample data.](docs/cluster.png)

Open **My jobs** to check progress or see why a job is pending. Return to the conversation to ask an authorized agent to submit or adjust a job. The dashboard is read-only. Slurm handles scheduling.

## Agent sessions across servers

Connect over SSH, then select **+** to start a session or reopen one from the sidebar.<br>
Manage projects in tabs without memorizing tmux commands or shortcuts.

![Remote Codex and Claude Code sessions in tabs. Sample data.](docs/workspace.png)

- **Formatted agent replies.** The reading view renders Markdown tables and math locally, with syntax highlighting for code. Expand command logs to inspect a run or switch back to the original terminal at any time.
- **Two-way file transfers.** Drag files into a conversation, paste screenshots, and download results. Preview remote code, documents, and images in place.
- **Experiment tracking and maintenance.** After you disconnect, remote agents can continue monitoring runs, checking logs, and running the tests you requested.

<details>
<summary>See how a remote agent tracks an experiment</summary>

![An agent checks training logs and follows evaluation progress before running regression tests. Sample data.](docs/followup.png)

</details>

<details>
<summary>View the remote file panel</summary>

![Agent conversation and remote files side by side. Sample data.](docs/files.png)

</details>

## Get started

**Windows x64 preview** · macOS coming soon

Download `TmuxLens-v0.1.0-win-x64.zip` from **Releases**, extract it, and run `TmuxLens.exe`. This preview is unsigned. You can also [build from source](#build-and-test).

1. **Connect to a saved server** or enter an SSH command such as `ssh my-server`. Choose English or 中文 on the start screen.
2. **TmuxLens checks for tmux.** If it’s missing on a supported host, review the command and confirm installation. You can also skip setup and use files or the cluster dashboard.
3. **Open an existing session** or use **+** to pick a folder and start Codex, Claude Code, or a shell. Add another server whenever you need it.

<details>
<summary>Requirements and first connection</summary>

On Windows x64, you need .NET Framework 4.8, the Microsoft Edge WebView2 Runtime, and OpenSSH. The remote Linux host needs `python3`. Persistent sessions also require `tmux`. We recommend Python 3.9+ and tmux 3.2+. To use an agent, install it and sign in on the remote host first.

In PowerShell, replace `my-server` with your SSH alias. Verify the host fingerprint on first login and configure a key or ssh-agent. Exit the remote shell before running the second command to check that login works without a prompt.

```powershell
ssh my-server
ssh -o BatchMode=yes my-server "python3 --version"
```

**If tmux is missing**, supported hosts show the target and package command (apt-get, dnf, yum, zypper, or apk). Only **Confirm installation** installs tmux and its dependencies. This requires root or non-interactive sudo permission for the command. TmuxLens never requests your administrator password. If needed, ask your administrator to install tmux or install it yourself, then click **Check again**. The app also checks `~/.local/bin/tmux`.

The app accepts `ssh -p 2222 user@host` as well as `-J`, `-l`, and `-i`. Put advanced options in `%USERPROFILE%\.ssh\config`. Tabs on the same host share an SSH connection. TmuxLens runs a temporary Python process on the server and uses the default tmux socket.

![Connect to a server](docs/start.png)

</details>

## Working in tabs

| Shortcut | Action |
| --- | --- |
| Ctrl+T | Choose a directory and program for a new tmux session |
| Ctrl+D | Open another Bash window in the active tmux session |
| Ctrl+W | Close the local tab and leave the remote pane running |
| Ctrl+Tab | Cycle through tabs |
| Ctrl+Shift+P | Find an open tab |
| Ctrl+F | Search the current conversation or Slurm list |
| Ctrl+/ | Show shortcuts |

- **Search** includes collapsed sessions. Use the pane menu to pin, rename or split. Splitting changes the remote layout. Ending a session, window or pane stops the programs inside it and requires confirmation.
- **Reading view** reconstructs Markdown, tables and formulas from Codex and Claude Code output. Expand commands to see their results. Switch to the terminal to review warnings or interact with a menu. The selection arrow shows the cursor position. Tab indicators rely on terminal output from open, connected tabs. Check external job results separately when an agent reports completion. Shells open directly in the terminal.
- **The file panel** supports uploads, downloads and previews of images, plain text, Python and Markdown. Text previews show the first 256 KB. The image preview limit is 12 MB.
- **Saved connections** live in `%LOCALAPPDATA%\TmuxLens\connections.json`. This file contains host names and SSH commands. Existing installations may continue using `%LOCALAPPDATA%\PaneDesk` to preserve connections and preferences. OpenSSH manages the private keys. Disconnect a host and close its tabs before editing or removing its saved connection.

## Slurm dashboard

The read-only dashboard queries `sinfo`, `scontrol` and `squeue` with the permissions of the SSH account. The host you connect to can differ from the nodes assigned to your job. The tmux workspace also works without Slurm.

- Choose a GPU model. Each tile shows one node. Dark segments indicate allocated GPUs, light segments show unallocated GPUs and stripes mark unknown counts. Select a tile for jobs, CPUs, memory and partitions.
- The free-GPU filter skips known unavailable or restricted nodes. The dashboard shows scheduler allocations. Physical device IDs, live utilization and immediate scheduling availability cannot be inferred from the chart.
- On GPU clusters, job lists initially hide confirmed CPU-only jobs. Show all jobs to include them. The overview includes them in its totals. Pending jobs show requests. Running jobs prefer reported allocations.

<details>
<summary>Refresh, visibility and limits</summary>

The visible dashboard updates about once a minute. A manual refresh can reuse data for eight seconds. Submit and start times use the server's time zone. Node names are deduplicated and partitions can overlap. Job arrays may be grouped. The dashboard reads up to 8,000 jobs and 4,000 nodes. Search or filter lists that exceed 500 rows. The overview loads nodes in groups of 120 and searches across all loaded data for the selected model.

</details>

## Build and test

Run these commands from the repository root on Windows x64. The source includes the WebView2 loader and frontend dependencies. Building uses the .NET Framework compiler. Tests also require Node.js. The scripts have been tested with PowerShell 7 and Node.js 24.

```powershell
.\build.ps1 -Release
.\test.ps1
```

The release build writes `dist\TmuxLens.exe`. Running `.\build.ps1` alone puts the executable beside the source files. To build, test and package a version, run `.\release.ps1 -Version 0.1.0`. The ZIP and `SHA256SUMS.txt` appear in `dist\`. Use `-CheckPython` with the test or packaging script if a local Python 3 interpreter is available as `python`.

The Windows workflow runs on pushes and pull requests. Pushing a version tag such as `v0.1.0` also produces a workflow artifact for manual release. Third-party notices are included in the portable ZIP and available from the start screen.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="tmuxlens.png">
  <img src="docs/TmuxLens.gif" alt="The TmuxLens mascot clears away terminal clutter with a burst of light.">
</picture>
