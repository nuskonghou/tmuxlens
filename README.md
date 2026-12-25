# TmuxLens

English · [简体中文](README.zh-CN.md)

**One place for remote coding agents and GPU jobs.**

When projects span several servers, even a quick follow-up can mean another SSH login, a hunt for the right conversation, and a separate terminal to check the queue.

TmuxLens puts Codex, Claude Code, remote files, and GPU jobs in one lightweight app. Connect once per server and switch projects with a tab. Your work stays on the server when you close your laptop.

![Switching between remote Codex and Claude Code sessions. Sample data.](docs/workspace.png)

- **Switch projects without logging in again.** Name your tabs, pick up a conversation, and work out the next steps with your agent. Switch to the terminal whenever you need direct control.
- **Share files right in the conversation.** Drop in a config or paste a screenshot. Preview code and reports alongside the agent’s reply, with tables and formulas formatted for reading.
- **Come back to your work.** Select a saved server and reopen your session. You can start, find, and switch sessions without memorizing tmux commands.

<details>
<summary>See files alongside a conversation</summary>

![The remote file browser and an agent conversation side by side. Sample data.](docs/files.png)

</details>

## Check the queue while you plan

See which jobs are running, why others are waiting, and how many GPUs are allocated on each node. Return to the conversation to ask your agent to submit a job or adjust an experiment. The dashboard is read-only. Slurm handles scheduling. Sessions and files also work on servers without Slurm.

![GPU allocations by model and node. Sample data.](docs/cluster.png)

## Get started

**Windows x64 preview** · macOS coming soon

Download `TmuxLens-v0.1.0-win-x64.zip` from **Releases**, extract it, and run `TmuxLens.exe`. This preview is unsigned. You can also [build from source](#build-and-test).

1. **Enter your usual SSH command**, such as `ssh my-server`. Choose English or 中文 on the start screen.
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
