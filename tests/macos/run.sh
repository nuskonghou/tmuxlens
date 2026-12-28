#!/bin/bash
# Run the Mac window against a throwaway SSH server on the same machine, then check that
# nothing stays behind. For CI only: it needs sudo, adds a user and writes to ~/.ssh.
#   tests/macos/run.sh [folder for screenshots]
set -euo pipefail
cd "$(dirname "$0")/../.."
[ "${CI:-}" = true ] || { echo 'This test changes the machine it runs on. Run it in CI.' >&2; exit 1; }
[ -d dist/TmuxLens.app ] || { echo 'Run scripts/build-mac.sh first.' >&2; exit 1; }

shots=${1:-dist/shots}
mkdir -p "$shots" ~/.ssh
shots=$(cd "$shots" && pwd)
work=$(mktemp -d)
user=lenstest
password=$(uuidgen)

# The same program and resources as the shipping app, with the test as its entry point.
app="$work/Test.app"
cp -R dist/TmuxLens.app "$app"
xcrun swiftc -wmo -swift-version 5 -target "$(uname -m)-apple-macos13.3" -module-name TmuxLens -o "$app/Contents/MacOS/TmuxLens" \
  src/macos/Desk.swift src/macos/Connection.swift tests/macos/main.swift &
compile=$!

# The official build. On Intel, Homebrew would compile tmux from source for longer than the test may run.
build=tmux-3.8a-macos-$(uname -m).tar.gz
curl -fsSL --retry 3 -o "$work/$build" "https://github.com/tmux/tmux-builds/releases/download/v3.8a/$build"
(cd "$work" && grep "$build" | shasum -a 256 -c) <<EOF
548ea629c0439c44d8fdae413af509aa26e1ede9fc579fd9bdd731ef7d918aa9  tmux-3.8a-macos-arm64.tar.gz
d672f75b75151c27554ba0bd2ed18077db3d4117546381ec38ae5e669b2a2aba  tmux-3.8a-macos-x86_64.tar.gz
EOF
sudo mkdir -p /usr/local/bin
sudo tar -xzf "$work/$build" -C /usr/local/bin tmux

# Stands in for an agent, so the conversation view, the model panel and a command menu can be tried.
xcrun clang -x c -o "$work/claude" - <<'EOF'
#include <stdio.h>
#include <string.h>
int main(void) {
  char line[80];
  printf("❯ 你好\n● 质能关系是 $E=mc^2$。\n");
  for (;;) {
    printf("\n────────────────\n❯ \n────────────────\n  ? for shortcuts\033[2A\r\033[2C");
    fflush(stdout);
    if (!fgets(line, sizeof line, stdin)) return 0;
    printf("\033[J");
    int model = !strcmp(line, "/model\n");
    if (!model && strcmp(line, "/permissions\n")) continue;
    printf(model ? "\nSelect model\n\n❯ 1. Default ✔   Balanced\n  2. Other    Longer context\n\nEnter to confirm · Esc to exit\n"
                 : "\n▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\n  Permissions   Allow   Ask\n\n  ❯ 1. Add a new rule…\n    2. Bash(ls:*)\n\n  Enter to select · Esc to close\n");
    fflush(stdout);
    if (!fgets(line, sizeof line, stdin)) return 0;
    printf("\033[H\033[2J● %s\n", model ? "已选择 Default" : "已添加规则");
  }
}
EOF
sudo cp "$work/claude" /usr/local/bin/claude

sudo sysadminctl -addUser "$user" -password "$password" -home "/Users/$user" -shell /bin/zsh 2>/dev/null
sudo createhomedir -c -u "$user" >/dev/null 2>&1 || true
sudo dseditgroup -o edit -a "$user" -t user com.apple.access_ssh 2>/dev/null || true
ssh-keygen -q -t ed25519 -N '' -f "$work/host"
ssh-keygen -q -t ed25519 -N '' -f "$work/plain"
ssh-keygen -q -t ed25519 -N 'open sesame' -f "$work/my key"
sudo mkdir -p "/Users/$user/.ssh"
cat "$work/plain.pub" "$work/my key.pub" | sudo tee "/Users/$user/.ssh/authorized_keys" >/dev/null
sudo touch "/Users/$user/.zshrc"
sudo chown -R "$user" "/Users/$user/.ssh" "/Users/$user/.zshrc"
sudo chmod 700 "/Users/$user/.ssh"
# Python starts slowly the first time a new account runs it. Get that over with while the test compiles.
sudo -H -u "$user" python3 -c pass &

cat > "$work/sshd_config" <<EOF
Port 2222
ListenAddress 127.0.0.1
ListenAddress ::1
HostKey $work/host
PidFile $work/sshd.pid
UsePAM yes
PasswordAuthentication yes
KbdInteractiveAuthentication no
EOF
sudo /usr/sbin/sshd -f "$work/sshd_config" -E "$work/sshd.log"

cat >> ~/.ssh/config <<EOF
Host proxied shared
  HostName 127.0.0.1
  Port 2222
  User $user
  StrictHostKeyChecking no
Host proxied
  IdentityFile $work/plain
  ProxyCommand nc 127.0.0.1 2222
Host shared
  PreferredAuthentications password
  ControlPath $work/share
EOF
chmod 600 ~/.ssh/config

finish() {
  status=$?
  if [ $status != 0 ]; then
    sudo tail -n 40 "$work/sshd.log" || true
    ps -u "$user" -o pid,ppid,etime,command | cut -c 1-220 || true
  fi
  ssh -O exit shared 2>/dev/null || true
  sudo kill "$(sudo cat "$work/sshd.pid")" 2>/dev/null || true
  exit $status
}
trap finish EXIT

wait $compile
codesign --force --sign - "$app"
TMUXLENS_DATA="$work/data" TEST_RESULT="$work/result" TEST_SHOTS="$shots" TEST_WORK="$work" TEST_USER="$user" TEST_PASSWORD="$password" \
  perl -e 'alarm 240; exec @ARGV' "$app/Contents/MacOS/TmuxLens"
[ "$(cat "$work/result")" = PASS ]

sleep 1
if pgrep -fl 'ssh -T -x -C'; then echo 'ssh is still running after quitting.' >&2; exit 1; fi
if ls -d "${TMPDIR:-/tmp}"/tmuxlens-* 2>/dev/null; then echo 'A sign-in channel was left behind.' >&2; exit 1; fi

# The shipping app, opened the way a person would.
open dist/TmuxLens.app
sleep 5
pgrep -f 'dist/TmuxLens.app/Contents/MacOS/TmuxLens' >/dev/null || { echo 'The app did not stay open.' >&2; exit 1; }
screencapture -x "$shots/desktop.png" || true
pkill -f 'dist/TmuxLens.app/Contents/MacOS/TmuxLens'
echo 'The packaged app opens.'
