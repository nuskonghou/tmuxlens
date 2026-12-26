# <img src="docs/assets/tmuxlens.png" alt="" width="40" height="40"> <img src="docs/assets/wordmark.svg" alt="TmuxLens" width="96" height="40">

English · [简体中文](README.zh-CN.md) · [Website](https://nuskonghou.github.io/tmuxlens/?lang=en) · [Download for Windows x64](https://github.com/nuskonghou/tmuxlens/releases/download/v0.3.0/TmuxLens-v0.3.0-win-x64.zip) · [Download for Mac](https://github.com/nuskonghou/tmuxlens/releases/download/v0.3.0/TmuxLens-v0.3.0-macos-universal.zip) · [Product tour](docs/README.md) · [Get started](#get-started)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/tmuxlens.png">
  <img src="docs/assets/TmuxLens.gif" alt="The TmuxLens mascot clears away terminal clutter with a burst of light.">
</picture>

**One workspace for remote agents and GPU jobs**

Work with Codex and Claude Code across servers in one lightweight desktop app. Monitor GPU allocations, switch between sessions, and move files in both directions.

From planning a run to reviewing results, follow the whole workflow in one conversation. Tables, equations, and code render inline, so you can focus on your experiments and projects.

## Cluster resource monitoring

Track Slurm queues, inspect node status, and view GPU allocations by model alongside CPU and memory assignments. The dashboard updates about once a minute and supports manual refresh.

![Cluster overview and GPU allocation by node. Sample data.](docs/screenshots/cluster.png)

Open **My jobs** to check progress or see why a job is pending. Return to the conversation to ask an authorized agent to submit or adjust a job. The dashboard is read-only. Slurm handles scheduling.

## Cross-Server agent console 

Connect over SSH, then select **+** to start a session or reopen one from the sidebar.<br>
Manage projects in tabs without memorizing tmux commands or shortcuts.

![Remote Codex and Claude Code sessions in tabs. Sample data.](docs/screenshots/workspace.png)

- **Formatted agent replies.** The reading view renders Markdown tables and math locally, with syntax highlighting for code. Expand command logs to inspect a run or switch back to the original terminal at any time.
- **Two-way file transfers.** Drag files into a conversation, paste screenshots, and download results. Preview remote code, documents, and images in place.
- **Experiment tracking and maintenance.** After you disconnect, remote agents can continue monitoring runs, checking logs, and running the tests you requested.

<details>
<summary>See how a remote agent tracks an experiment</summary>

![An agent checks training logs and follows evaluation progress before running regression tests. Sample data.](docs/screenshots/followup.png)

</details>

<details>
<summary>View the remote file panel</summary>

![Agent conversation and remote files side by side. Sample data.](docs/screenshots/files.png)

</details>

## Get started

**[v0.3.0 Preview](https://github.com/nuskonghou/tmuxlens/releases/tag/v0.3.0) · Windows x64 and macOS**

TmuxLens now runs on macOS 13.3 and later. On both platforms, you can zoom the entire workspace. TmuxLens remembers your zoom level between sessions.

- **Windows:** extract `TmuxLens-v0.3.0-win-x64.zip` and run `TmuxLens.exe`.
- **Mac:** extract `TmuxLens-v0.3.0-macos-universal.zip`, move **TmuxLens** to Applications, and open it. The same app runs on Apple silicon and Intel.

This preview is unsigned, so your system warns you the first time. If the file came from this repository's Releases, you can allow it:

- **Windows** shows "Windows protected your PC". Choose **More info**, then **Run anyway**.
- **macOS** says that it cannot verify the app. Close the message, open **System Settings › Privacy & Security**, scroll down to **Security**, and choose **Open Anyway**.

You can also [build from source](#build-and-test).

1. **Connect to a server.** Enter the SSH command you normally use, such as `ssh -p 2222 user@host`. TmuxLens asks for a password, code, or fingerprint approval when needed. Choose English or 中文 on the start screen.
2. **Get tmux.** If the server has no tmux, TmuxLens asks first and then installs it. Ordinary accounts work too, without sudo. You can also skip this and use files or the cluster dashboard.
3. **Open an existing session** or use **+** to pick a folder and start Codex, Claude Code, or a shell. Add another server whenever you need it.

<details>
<summary>Requirements and connection details</summary>

| | Needed | If it is missing |
| --- | --- | --- |
| Windows | Windows x64 and .NET Framework 4.8 | Included in Windows 11 and in Windows 10 since version 1903 |
| Windows | OpenSSH client | Usually included in current Windows. The SSH that comes with Git for Windows also works |
| Windows | Microsoft Edge WebView2 Runtime | Included in Windows 11. Otherwise TmuxLens offers to install it from Microsoft at startup |
| Mac | macOS 13.3 or later | SSH and everything else is included in macOS |
| Server | Linux and Python 3.6+ | Included in most distributions. Otherwise the install command is shown |
| Server | tmux, for sessions only | Installed after you confirm |

You don't install TmuxLens or anything else on the server. To use an agent, install it and sign in on the server first.

**Installing tmux:** ordinary accounts get the [official static build](https://github.com/tmux/tmux-builds). Your computer downloads about 1.2 MB, and after a checksum it goes into `~/.local/bin/tmux` on the server. The server needs no internet access, and deleting that file uninstalls it. Root accounts use the system package manager and can fall back to the static build. x86_64 and ARM64 are supported. Install tmux yourself on other systems.

**If a connection fails**, a window shows what SSH reported. Check that the same command signs in from a terminal first. Passwords are never written to disk. They stay in memory for reconnecting until you disconnect or close the app.

The app accepts `ssh -p 2222 user@host` as well as `-J`, `-l`, and `-i`, plus aliases and other options from your SSH config (`%USERPROFILE%\.ssh\config` on Windows, `~/.ssh/config` on a Mac). Tabs on the same host share an SSH connection. TmuxLens runs a temporary Python process on the server and uses the default tmux socket.

![Connect to a server](docs/screenshots/start.png)

</details>

<p align="center">
  <img src="src/ui/connection.png" width="800" alt="TmuxLens connection and setup expressions">
</p>

## Working in tabs

| Shortcut | Action |
| --- | --- |
| Ctrl+T | Choose a directory and program for a new tmux session |
| Ctrl+D | Open another terminal window in the active tmux session |
| Ctrl+W | Close the local tab and leave the remote pane running |
| Ctrl+Tab | Cycle through tabs |
| Ctrl+Shift+P | Find an open tab |
| Ctrl+F | Search the current conversation or Slurm list |
| Ctrl++ / Ctrl+- / Ctrl+0 | Enlarge, shrink or reset the whole window |
| Ctrl+/ | Show shortcuts |

On a Mac, use ⌘ instead of Ctrl. Only Ctrl+Tab stays the same, and Ctrl+C always goes to the terminal.

- **Search** includes collapsed sessions. Use the pane menu to pin, rename or split. Splitting changes the remote layout. Ending a session, window or pane stops the programs inside it and requires confirmation.
- **New terminal** in **Manage tmux** lets you open Shell, Codex or Claude Code in a new window in the selected session and directory. Ctrl+D still opens a shell directly.
- **Agent menus** appear in chat. Type `/` in an empty composer to see the remote agent’s commands. The command name syncs as you type. Arguments stay local until you send. Use ↑ ↓ to navigate, Enter to confirm and Esc to cancel. Switch to Terminal for other interactive prompts.
- **Reading view** reconstructs Markdown, tables and formulas from terminal output. Expand commands to see their results. Load earlier messages at the top of the conversation, up to the history retained by tmux. Check external job results separately when an agent reports completion.
- **The file panel** lets you create and delete remote files and folders. To delete a nonempty folder, type its name to confirm permanent removal. Upload, download and preview images, plain text, Python and Markdown. Text previews show the first 256 KB. The image preview limit is 12 MB.
- **Saved connections** live in `%LOCALAPPDATA%\TmuxLens\connections.json`, or `~/Library/Application Support/TmuxLens/connections.json` on a Mac. This file contains host names and SSH commands. Existing Windows installations may continue using `%LOCALAPPDATA%\PaneDesk` to preserve connections and preferences. OpenSSH manages the private keys. Disconnect a host and close its tabs before editing or removing its saved connection.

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

### Windows

Run these commands from the repository root on Windows x64. The source includes the WebView2 loader and frontend dependencies. Building uses the .NET Framework compiler. Tests also require Node.js. The scripts have been tested with PowerShell 7 and Node.js 24.

```powershell
.\scripts\build.ps1 -Release
.\scripts\test.ps1
```

The release build writes `dist\TmuxLens.exe`. Running `.\scripts\build.ps1` alone puts the executable beside the source files. To build, test and package a version, run `.\scripts\release.ps1 -Version 0.3.0`. The ZIP and `SHA256SUMS.txt` appear in `dist\`. Use `-CheckPython` with the test or packaging script if a local Python 3 interpreter is available as `python`.

### macOS

Install Apple's Command Line Tools with `xcode-select --install`. Tests also require Node.js.

```bash
./scripts/build-mac.sh
./scripts/test-mac.sh
```

The build writes `dist/TmuxLens.app` and `TmuxLens-v0.3.0-macos-universal.zip`. The Mac window is written in Swift and uses the WebKit and OpenSSH that come with macOS. The interface in `src/ui` and the server side in `src/remote` are the same on both systems.

### Workflows

Both workflows run on pushes and pull requests. The macOS workflow also drives the real window against a temporary SSH server. Pushing a version tag such as `v0.3.0` produces the packages for a manual release. Third-party notices are included and available from the start screen.

## License

TmuxLens is available under the [MIT License](LICENSE). Bundled dependencies retain their own licenses. The Windows ZIP includes both `LICENSE` and `THIRD-PARTY-NOTICES.txt`. On a Mac, choose **Licenses** in the TmuxLens menu.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/tmuxlens.png">
  <img src="docs/assets/TmuxLens.gif" alt="The TmuxLens mascot clears away terminal clutter with a burst of light.">
</picture>
