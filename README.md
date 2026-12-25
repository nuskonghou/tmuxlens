# TmuxLens

English · [简体中文](README.zh-CN.md)

**Plan, run, and review experiments with your remote coding agents.**

Your training run needs eight GPUs. Two are free. What could you test while you wait? Ask the agent that wrote the training script, agree on a plan, and have it launch a smaller run.

TmuxLens brings Codex, Claude Code, and your GPU clusters into one lightweight workspace. Work with agents across servers, check the queue and logs, then pick up the same conversation to decide what to run next.

![Discussing a two-GPU test with Codex and asking it to submit the agreed run. Sample data.](docs/plan.png)

## One experiment, several agents

**Split the work.** Ask Codex to launch three training runs and record the job IDs. On another server, have Claude Code prepare the evaluation script. Their sessions stay on the servers, so you can close your laptop and pick up where you left off.

<details>
<summary>See the three runs and job IDs from Codex</summary>

![Codex returns the GPU requests and job IDs. Sample data.](docs/workspace.png)

</details>

**Check what actually started.** Codex says all three runs are submitted. Open **My jobs**. Two are running and job 4814 is waiting for eight GPUs. Check which nodes have spare capacity before planning a smaller test.

![Two running jobs, one pending job, and GPU allocations by node. Sample data.](docs/cluster.png)

<details>
<summary>See why job 4814 is still queued</summary>

![My jobs shows 4812 and 4813 running and 4814 waiting for resources. Sample data.](docs/jobs.png)

</details>

**Change the plan together.** Keep the eight-GPU job queued. Ask Codex to submit a separate 200-step run on two GPUs to check the data pipeline. Share the logs with Claude Code and ask what the loss curve suggests for your next run.

## Everyday tools

- **Work across servers.** Keep a tab for each conversation. Indicators help you spot agents that are working, have replied, or may need your input.
- **Share context.** Drop in a config, paste a screenshot, and preview remote code and experiment notes alongside the conversation.
- **Review results.** Read tables and formulas, expand command logs, or switch to the terminal when you want direct control.
- **Check cluster capacity.** Filter nodes by GPU model and available capacity, inspect your jobs, and browse the full queue. The dashboard is read-only. An authorized remote agent can submit or change jobs, and the cluster scheduler assigns resources.

## Get started

**Windows x64 preview** · macOS coming soon

Download `TmuxLens-v0.1.0-win-x64.zip` from **Releases**, extract it, and run `TmuxLens.exe`. This preview is unsigned. You can also [build from source](#build-and-test).

1. **Enter your usual SSH command**, such as `ssh my-server`. Choose English or 中文 on the start screen.
2. **Open an existing session** or use **+** to pick a folder and start Codex, Claude Code, or a shell. Add another server whenever you need it.
3. **Open Cluster** on a host with Slurm. Sessions and file transfers also work on servers without Slurm.

<details>
<summary>Requirements and first connection</summary>

On Windows x64, you need .NET Framework 4.8, the Microsoft Edge WebView2 Runtime, and OpenSSH. The remote Linux host needs `python3` and `tmux`. We recommend Python 3.9+ and tmux 3.2+. To use an agent, install it and sign in on the remote host first.

In PowerShell, replace `my-server` with your SSH alias. Verify the host fingerprint on first login and configure a key or ssh-agent. Exit the remote shell before running the second command to check that login works without a prompt.

```powershell
ssh my-server
ssh -o BatchMode=yes my-server "python3 --version && tmux -V"
```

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
