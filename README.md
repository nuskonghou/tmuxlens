# PaneDesk

**Windows x64** · English / [简体中文](README.zh-CN.md)

Open your Linux tmux sessions in tabs, follow Codex and Claude Code conversations, and check Slurm GPU allocations from one Windows app. PaneDesk uses your existing OpenSSH configuration and shares one SSH connection across tabs on each server.

![PaneDesk workspace with sample data](docs/workspace.png)

## First connection

1. **On Windows** use a 64-bit Windows installation with .NET Framework 4.8, Microsoft Edge WebView2 Runtime and the Windows OpenSSH client. Download the Windows x64 ZIP from **Releases**, extract it and run `PaneDesk.exe`. You can also [build from source](#build-and-test).
2. **On the Linux host** make sure `python3` and `tmux` are available to non-interactive SSH commands. Python 3.9+ and tmux 3.2+ are recommended. PaneDesk runs a temporary Python process over SSH and uses the default tmux socket. Slurm and coding agents are optional.
3. **In PowerShell** replace `my-server` with your SSH alias. On the first connection, check the host fingerprint and configure a key or ssh-agent. Exit the shell, then run the second command to confirm that login works without a prompt.

   ```powershell
   ssh my-server
   ssh -o BatchMode=yes my-server "python3 --version && tmux -V"
   ```

4. **In PaneDesk** choose English or 中文 on the start screen. The app remembers your choice. Enter `ssh my-server` or `ssh -p 2222 user@host`. The input accepts `-p`, `-J`, `-l` and `-i`. Put advanced options in `%USERPROFILE%\.ssh\config` and connect using an alias.
5. Open a pane in the sidebar or use **+** to create a session. Add another host to keep both connected.

<details>
<summary>Start screen</summary>

![Language selector and SSH command field](docs/start.png)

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
- **Reading view** reconstructs Markdown, tables and formulas from Codex and Claude Code output. Expand commands to see their results. Switch to the terminal to review warnings or interact with a menu. The selection arrow shows the cursor position. Check external job results separately when an agent reports completion. Shells open directly in the terminal.
- **The file panel** supports uploads, downloads and previews of images, plain text, Python and Markdown. Text previews show the first 256 KB. The image preview limit is 12 MB.
- **Saved connections** live in `%LOCALAPPDATA%\PaneDesk\connections.json`. This file contains host names and SSH commands. OpenSSH manages the private keys. Disconnect a host and close its tabs before editing or removing its saved connection.

## Slurm dashboard

The dashboard reads `sinfo`, `scontrol` and `squeue` with the permissions of the SSH account. The host you connect to can differ from the nodes assigned to your job. The tmux workspace also works without Slurm.

![Slurm allocation by GPU model and node, using sample data](docs/cluster.png)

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

The release build writes `dist\PaneDesk.exe`. Running `.\build.ps1` alone puts the executable beside the source files. To build, test and package a version, run `.\release.ps1 -Version 0.1.0`. The ZIP and `SHA256SUMS.txt` appear in `dist\`. Use `-CheckPython` with the test or packaging script if a local Python 3 interpreter is available as `python`.

The Windows workflow runs on pushes and pull requests. Pushing a version tag such as `v0.1.0` also produces a workflow artifact for manual release. Third-party notices are included in the portable ZIP and available from the start screen.
