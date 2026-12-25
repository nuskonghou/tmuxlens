# Finds Python 3.6+ on the server and hands over to bridge.py, which arrives on stdin.
# Desk.cs drops these comments and joins the lines into a single: sh -c '...'
# So end each statement with a semicolon and never use a single quote.
echo;

# tmux and old Python versions need a UTF-8 locale, which a non-interactive login may lack.
if [ "$(locale charmap 2>/dev/null)" != UTF-8 ]; then
  u=$(locale -a 2>/dev/null | grep -iE "^(C|en_US)[.]utf-?8" | head -n 1);
  if [ -n "$u" ]; then unset LC_ALL; export LC_CTYPE="$u"; fi;
fi;

try() {
  "$1" -c "import sys;sys.exit(sys.version_info<(3,6))" </dev/null >/dev/null 2>&1 &&
  exec "$1" -u -c "import base64,sys;exec(base64.b64decode(sys.stdin.buffer.readline()))";
};
for p in python3 /usr/bin/python3 /usr/local/bin/python3 "$HOME/.local/bin/python3" "$HOME"/*conda*/bin/python3 "$HOME/miniforge3/bin/python3" /opt/*conda*/bin/python3 /opt/homebrew/bin/python3 /usr/libexec/platform-python python3.14 python3.13 python3.12 python3.11 python3.10 python3.9 python3.8 python3.7 python3.6 python; do
  try "$p";
done;

# Module systems and conda often set PATH only for login or interactive shells.
try "$("${SHELL:-sh}" -lic "command -v python3" </dev/null 2>/dev/null | tail -n 1)";

m=;
for k in apt-get dnf yum zypper apk pacman; do
  if [ -z "$m" ] && command -v $k >/dev/null 2>&1; then m=$k; fi;
done;
r=false;
if [ "$(id -u)" = 0 ]; then r=true; fi;
printf "{\042ready\042:false,\042manager\042:\042%s\042,\042root\042:%s}\n" "$m" "$r";
