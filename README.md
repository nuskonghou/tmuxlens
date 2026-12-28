# <img src="docs/assets/tmuxlens.png" alt="" width="40" height="40"> <img src="docs/assets/wordmark.svg" alt="TmuxLens" width="96" height="40">

English · [简体中文](README.zh-CN.md) · [Website](https://nuskonghou.github.io/tmuxlens/?lang=en) · [Download for Windows x64](https://github.com/nuskonghou/tmuxlens/releases/download/v0.4.0/TmuxLens-v0.4.0-win-x64.zip) · [Download for Mac](https://github.com/nuskonghou/tmuxlens/releases/download/v0.4.0/TmuxLens-v0.4.0-macos-universal.zip) · [Product tour](docs/README.md) · [Get started](#get-started)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/tmuxlens.png">
  <img src="docs/assets/TmuxLens.gif" alt="The TmuxLens mascot clears away terminal clutter with a burst of light.">
</picture>

**One workspace for remote agents and GPU jobs**

TmuxLens is a lightweight desktop app for remote development and research. Manage several clusters in one window: check GPU allocations and Slurm jobs, work with Codex and Claude Code on each of them, and move tasks to the cluster with room to run them.

Your experiments keep running on the cluster while you’re offline. When you reconnect, pick up where you left off in chat or in the terminal.

## Cluster resource monitoring

See how GPUs, CPUs, and memory are allocated across the cluster, down to each node. Find out where your jobs are running, why others are queued, and how much capacity is left for your next run.

![Cluster overview and GPU allocation by node. Sample data.](docs/screenshots/cluster.png)

You can check the dashboard while planning your next experiment with an agent. The dashboard is read-only. Slurm handles scheduling.

## Manage agent sessions across clusters

Switch between remote sessions just as you would between browser tabs. TmuxLens groups tabs by cluster and gives each group a distinct color. Status icons tell you which agents are working and which need your input, even when you’re in another tab.

![Four agent tabs grouped by cluster and the active Codex conversation. Sample data.](docs/screenshots/workspace.png)

- **Tabs.** Each cluster has its own group of tabs in its own color, and you can collapse a whole group. Drag a tab out to see it side by side in a new window. [More about tabs](#working-in-tabs)
- **Chat and Terminal.** Read formatted tables, equations, and code in Chat. Switch to Terminal to run commands in the same remote session.
- **Two-way file transfers.** Drop a file or paste a screenshot into chat. TmuxLens uploads it and adds the remote path to your draft. You can preview and download results from the file panel beside the conversation.
- **Long-running experiments.** Your agent can monitor progress, check logs, and run tests while you’re away.

<details>
<summary>Example · Review an evaluation report and download the results</summary>

Preview `review.md` in the file panel to see which samples need a closer look. Download `results.csv` when you’re ready to analyze the full results.

![Agent conversation and remote files side by side. Sample data.](docs/screenshots/files.png)

</details>

## Hand off tasks between clusters <img src="docs/assets/new.svg" alt="NEW" height="22">

Waiting for GPUs on one cluster while another has some free? Select **Hand off** in a conversation to continue the task there. You don’t have to write up the progress, pack the files, or explain everything again.

![The handoff dialog lists the files the agent recommends, with reasons and sizes. Sample data.](docs/screenshots/handoff.png)

1. **Write it down.** Your agent writes a `HANDOFF.md` with the goal, the progress, the next steps, and what to watch for on a different machine.
2. **Choose where it goes.** Meanwhile, you pick the cluster, folder, agent, and model in a dialog. Start a new tmux session or hand the task to a conversation that’s already there.
3. **Pick the files.** The agent lists what to bring, with a reason and a size for each item. The highly recommended ones are ticked. The rest is up to you.
4. **Carry on.** Files travel through your computer, so the clusters don’t need to reach each other. The new agent reads the document, compares the environment, tells you how it understands the task, and waits for your instructions.

The original job keeps running. If you’re not ready to hand it over, you can just save the document to your computer.

<details>
<summary>Example · Move an 8-GPU run to a cluster with room</summary>

It’s Friday evening and your training run is stuck in the queue on Atlas.

1. **See who has room.** Connect to Atlas and Orbit at the same time. The run needs 8 GPUs on one node. Atlas has at most 6 free on any node, while Orbit has three empty nodes.
2. **Find the waiting task.** Open `training` in the Atlas group of tabs. Codex confirms that the code and config are ready and only the GPUs are missing.
3. **Hand it to Orbit.** Select **Hand off**, choose the folder and the agent that takes over, review the document and the files, and send them.
4. **Start the run there.** Codex on Orbit finds half the GPU memory and a different data path, and suggests changes. Once you agree, it runs a short test and submits the 8-GPU run. Now cancel the old job on Atlas so it doesn’t run twice.
5. **Check in the next day.** Close your laptop and the training goes on. On Saturday morning, open the same conversation and ask, “How did it go overnight?”

![Codex on Orbit compares the two clusters and submits the 8-GPU run once you agree. Sample data.](docs/screenshots/takeover.png)

[See every step on the website](https://nuskonghou.github.io/tmuxlens/?lang=en#example)

</details>

Today you hand off one task at a time. Closer collaboration between clusters is what we’re working on next.

## Get started

**[v0.4.0](https://github.com/nuskonghou/tmuxlens/releases/tag/v0.4.0) · Windows x64 and macOS · [What’s new](#release-notes)**

The Windows executable is about 3 MB. The Mac app runs on macOS 13.3 or later. Both versions use your existing SSH configuration. You don’t need to install TmuxLens on the cluster.

- **Windows** — Extract `TmuxLens-v0.4.0-win-x64.zip` and run `TmuxLens.exe`.
- **Mac** — Unzip `TmuxLens-v0.4.0-macos-universal.zip`, drag **TmuxLens** to Applications, and open it. The same download works on Apple silicon and Intel Macs.

The preview builds are unsigned. If you see a warning the first time you open TmuxLens, verify that you downloaded it from this repository’s [Releases page](https://github.com/nuskonghou/tmuxlens/releases) before you continue.

- **Windows** — If you see “Windows protected your PC,” select **More info**, then **Run anyway**.
- **macOS** — If macOS can’t verify the app, dismiss the alert. Go to **System Settings › Privacy & Security**, scroll to **Security**, and select **Open Anyway**.


1. **Connect to a cluster.** Enter your usual SSH command, such as `ssh -p 2222 user@host`. A server without Slurm works too, just without the dashboard. From here on, “server” means the machine you sign in to over SSH. TmuxLens prompts you for a password, a verification code, or confirmation of the host fingerprint as needed. You can switch between English and 中文 on the start screen.
2. **Set up tmux.** If tmux is missing, TmuxLens can install it with your permission, even without sudo access. You can skip this step if you only need file transfers or the Slurm dashboard.
3. **Open a session.** Pick an existing session in the sidebar, or select **+** to choose a project folder and start Codex, Claude Code, or a shell.

<details>
<summary>Requirements and connection details</summary>

| Platform | Requirement | Notes |
| --- | --- | --- |
| Windows | Windows x64 and .NET Framework 4.8 | Windows 10 (version 1903 or later) and Windows 11 include .NET Framework 4.8 or later |
| Windows | OpenSSH client | Usually included with Windows. The SSH client bundled with Git for Windows also works |
| Windows | Microsoft Edge WebView2 Runtime | Included with Windows 11. If it’s missing, TmuxLens offers to install it from Microsoft at startup |
| Mac | macOS 13.3 or later | macOS includes OpenSSH and WebKit |
| Server | Linux and Python 3.6+ | Most distributions include Python. If it’s missing, TmuxLens shows the installation command |
| Server | tmux | Required for sessions only. TmuxLens asks before installing it |

To use Codex or Claude Code, install it and sign in on the server first.

**Installing tmux.** For non-root accounts, TmuxLens downloads the [official static build](https://github.com/tmux/tmux-builds) (about 1.2 MB) to your computer, verifies the checksum, and copies it to `~/.local/bin/tmux` on the server. The server doesn’t need internet access. To uninstall tmux, delete that file.

For root accounts, TmuxLens tries the system package manager first and can fall back to the static build. Automatic installation supports x86_64 and ARM64. On other architectures, install tmux manually.

**Connection problems.** If you can’t connect, TmuxLens shows the error from SSH. Try the same command in a terminal to check that you can sign in. TmuxLens keeps passwords in memory for reconnection until you disconnect or quit. It never writes them to disk.

**On Windows**, clicking × on the last window hides it in the system tray and keeps your connections open. Click the tray icon or open the shortcut again to restore the window. To quit, right-click the tray icon and choose **Exit**.

**On a Mac**, closing the last window leaves TmuxLens in the Dock and keeps your connections open. Click the Dock icon to restore the window. To quit, press ⌘Q.

**SSH options.** TmuxLens accepts commands such as `ssh -p 2222 user@host` and supports `-J`, `-l`, and `-i`. It also reads aliases and other options from your SSH config file (`%USERPROFILE%\.ssh\config` on Windows or `~/.ssh/config` on Mac). Tabs on the same cluster share an SSH connection. TmuxLens runs a temporary Python process on the server and uses the default tmux socket.

![Connect to a server](docs/screenshots/start.png)

</details>

<p align="center">
  <img src="src/ui/connection.png" width="800" alt="The TmuxLens mascot during connection, authentication, setup, and retries">
</p>

## Working in tabs

Tabs are grouped by cluster. Click a colored group name to collapse or expand it. Drag the name to move the whole group, or drag a tab to reorder it within its group. Switching clusters opens that cluster’s group and collapses the others.

To work in several windows, drag a tab or a group name off the tab bar, or right-click it and choose **Move to new window**. Drop it on another TmuxLens window to move it there. All windows share one SSH connection per cluster, so you don’t sign in again. Closing one of several windows leaves the others connected.

| Shortcut | Action |
| --- | --- |
| Ctrl+T | Choose a directory and program for a new tmux session |
| Ctrl+D | Open another terminal window in the active tmux session |
| Ctrl+Shift+N (⌘N on Mac) | Open a new TmuxLens window |
| Ctrl+W | Close the local tab and leave the remote pane running |
| Ctrl+Tab | Cycle through tabs |
| Ctrl+Shift+P | Find an open tab |
| Ctrl+F | Search the current conversation or Slurm list |
| Ctrl++ / Ctrl+- / Ctrl+0 | Zoom in, zoom out, or reset the zoom level |
| Ctrl+/ | Show shortcuts |

On Mac, use ⌘ in place of Ctrl for these shortcuts, except for Ctrl+Tab. Ctrl+C always goes to the terminal.

- **Session search** includes sessions in collapsed groups. Use the pane menu to pin, rename, or split a pane. Splitting a pane changes the layout on the server. Ending a session, window, or pane stops the programs running inside it. TmuxLens asks you to confirm first.
- **New terminal** opens a new window in the selected tmux session and directory. In **Manage tmux**, select a pane, choose **New terminal**, then pick Shell, Codex, or Claude Code. Ctrl+D opens a shell directly.
- **Agent commands** appear when you type `/` in an empty message box. Common commands appear first, followed by suggestions from the remote CLI. Keep typing to filter the list. Use ↑ and ↓ to navigate, Tab to complete a command, Enter to run it, and Esc to cancel. TmuxLens sends the command name to the agent as you type. Arguments stay on your computer until you send the message.
- **Models and approvals.** Use the model button or `/model` to choose a model and adjust reasoning effort when available. Questions and approval requests from the agent appear in a dialog. Review each action before approving it. Select × to set the dialog aside and **Show choices** to bring it back. Menus of other `/` commands open in **Terminal**, and **Chat** returns when you finish.
- **Handoff details.** At the start, you can tell the agent what the document should cover in particular. Before you send it, read the whole document and ask for changes. You can also write requests for the new agent. Without any, it reads the document and waits for you. Virtual environments, caches, and common key files stay behind, and existing files are never overwritten. If you close the dialog halfway, your progress is kept. The document stays in the project’s `.tmuxlens` folder so you can use it again.
- **Chat** shows the latest 10 turns. Scroll up to load earlier messages. Long prompts show the first three lines by default. Select **Show more** to read the rest. You can send a message even while reading older replies. Progress appears above the message box.
- **Terminal** opens by default for shell sessions. With Codex or Claude Code, you can switch between **Chat** and **Terminal**. Terminal shows the original output from the tmux pane. Scroll up to load up to 200 lines of history at a time. Each tab keeps those lines in memory so you can scroll back to them later. Some full-screen programs handle mouse scrolling themselves. How far you can scroll back depends on the program and your tmux settings.
- **Chat history** comes from the active agent’s conversation on the server. If TmuxLens can’t find a matching conversation, Chat displays terminal output. When **Match current chat** is available, you can select the conversation that belongs to the pane. Your messages still go to the same pane. Long exchanges may load in batches. TmuxLens flags and skips invalid or oversized records and keeps no separate chat archive on your computer.
- **Files.** Upload and download files, or create and delete files and folders on the server. To permanently delete a nonempty folder, type its name to confirm. You can preview plain text, Python, Markdown, and images. Text previews show the first 256 KB. Image previews are limited to 12 MB.
- **Saved connections** are stored in `%LOCALAPPDATA%\TmuxLens\connections.json` on Windows or `~/Library/Application Support/TmuxLens/connections.json` on Mac. This file contains host names and SSH commands. Existing Windows installations may continue using `%LOCALAPPDATA%\PaneDesk` to preserve connections and preferences. OpenSSH manages the private keys. Disconnect a host and close its tabs before editing or removing its saved connection.

## Slurm dashboard

The dashboard runs `sinfo`, `scontrol`, and `squeue` with your SSH account’s permissions. It only reads data from Slurm. Your jobs may run on different nodes from the one you connect to. You can use the rest of TmuxLens on servers without Slurm.

- Each tile represents one node for the selected GPU model. Dark segments show allocated GPUs, light segments show unallocated GPUs, and stripes indicate an unknown count. Select a node to see its jobs, CPUs, memory, and partitions.
- The **Free GPUs** filter excludes nodes known to be unavailable or restricted. The chart shows what Slurm has allocated. It doesn’t show physical GPU IDs or live utilization, and an unallocated GPU may still be unavailable to your job.
- On GPU clusters, **My jobs** and **All jobs** hide confirmed CPU-only jobs by default. Choose **Show all** to include them. The overview always counts them. For pending jobs, the dashboard shows requested resources. For running jobs, it shows actual allocations when Slurm reports them.

<details>
<summary>Refresh, visibility and limits</summary>

Select a partition to see its nodes, or a running or pending job count to filter the list. TmuxLens remembers your filters and scroll position for each cluster while the app is open. The dashboard updates about once a minute while visible. A manual refresh may reuse data less than eight seconds old. Submission and start times use the server’s time zone.

The dashboard reads up to 8,000 jobs and 4,000 nodes. It counts each node name once, even when partitions overlap. Job arrays may appear as a single entry. Use search or filters for lists with more than 500 rows. The overview displays 120 nodes at a time. Search covers all loaded nodes for the selected GPU model.

</details>

## Release notes

### v0.4.0 · December 29, 2026

- **Handoff between clusters.** The agent writes a `HANDOFF.md`. TmuxLens sends it to another cluster with the files you choose, and the agent there carries on.
- **Tab groups and several windows.** Tabs are grouped by cluster, with one color per group, and groups can be collapsed. Drag a tab out to open it in a new window. All windows share one SSH connection per cluster.
- **Dialogs for choices.** Answer the agent’s questions, approve requests, and pick the model and reasoning effort in a pixel-style dialog. Menus of other `/` commands open in **Terminal**, and **Chat** returns when you finish.
- **More complete conversations.** Chat reads the conversation the agent saved on the server. It opens with the latest 10 turns, and you can scroll up for earlier messages.
- **Mac app in the background.** Closing the window leaves the app in the Dock with its connections open.

For earlier versions, see the [Releases page](https://github.com/nuskonghou/tmuxlens/releases).

## Build and test

### Windows

Run the following commands from the repository root in Windows PowerShell 5.1 on Windows x64. The build uses the .NET Framework compiler. The repository includes the WebView2 loader and front-end dependencies. Tests also require Node.js (tested with Node.js 24).

```powershell
.\scripts\build.ps1 -Release
.\scripts\test.ps1
```

The release build writes `dist\TmuxLens.exe`. Running `.\scripts\build.ps1` alone puts the executable beside the source files. To build, test and package a version, run `.\scripts\release.ps1 -Version 0.4.0`. The ZIP and `SHA256SUMS.txt` appear in `dist\`. Use `-CheckPython` with the test or packaging script if a local Python 3 interpreter is available as `python`.

### macOS

Install Apple's Command Line Tools with `xcode-select --install`. Tests also require Node.js.

```bash
./scripts/build-mac.sh
./scripts/test-mac.sh
```

The build produces `dist/TmuxLens.app` and `TmuxLens-v0.4.0-macos-universal.zip`. The Mac app uses Swift and the versions of WebKit and OpenSSH included with macOS. Both platforms share the interface in `src/ui` and the server code in `src/remote`.

### Workflows

Both workflows run on pushes and pull requests. The macOS workflow also tests the app by connecting to a temporary SSH server through the desktop UI. Pushing a version tag such as `v0.4.0` builds the packages for a manual release. The packages include third-party notices, which you can also read from the start screen.

## License

TmuxLens is available under the [MIT License](LICENSE). Bundled dependencies retain their own licenses. The Windows ZIP includes both `LICENSE` and `THIRD-PARTY-NOTICES.txt`. On a Mac, choose **Licenses** in the TmuxLens menu.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/tmuxlens.png">
  <img src="docs/assets/TmuxLens.gif" alt="The TmuxLens mascot clears away terminal clutter with a burst of light.">
</picture>
