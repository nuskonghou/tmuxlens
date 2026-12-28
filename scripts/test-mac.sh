#!/bin/bash
# Check the shared code and dist/TmuxLens.app. Needs Node.js and Python 3.
set -euo pipefail
cd "$(dirname "$0")/.."
app=dist/TmuxLens.app
web="$app/Contents/Resources/web"
[ -d "$app" ] || { echo 'Run scripts/build-mac.sh before testing.' >&2; exit 1; }

for file in src/ui/*.js docs/site.js docs/animation.js; do node --check "$file"; done
node --test tests/*.test.js
python3 -c "import pathlib; compile(pathlib.Path('src/remote/bridge.py').read_bytes(), 'bridge.py', 'exec')"
python3 -B tests/test_setup.py
python3 -B tests/test_compat.py
python3 -B tests/test_terminal.py
python3 -B tests/test_windows.py
python3 -B tests/test_handoff.py

# Verify the shipped resources against the checkout.
count=0
while IFS='=' read -r name file; do
  if [ "$name" != licenses.txt ]; then cmp "$file" "$web/$name"; fi
  count=$((count + 1))
done < <(sed -n "s/^ *'\([^']*\)'='\([^']*\)'.*/\1=\2/p" scripts/assets.ps1 | tr '\\' '/')
[ "$count" -gt 25 ]
for font in vendor/katex/dist/fonts/*.woff2; do cmp "$font" "$web/fonts/$(basename "$font")"; done
for package in xterm unicode marked purify highlight katex; do
  grep -qF "$(tail -n 1 "vendor/$package/LICENSE")" "$web/licenses.txt"
done
grep -oE '<(script|link|img)[^>]*(src|href)="[^"]+"' src/ui/index.html | sed 's/.*"\([^"]*\)"$/\1/' | while read -r name; do
  [ -f "$web/$name" ] || { echo "Unregistered page resource: $name" >&2; exit 1; }
done

lipo "$app/Contents/MacOS/TmuxLens" -verify_arch arm64 x86_64
codesign --verify --strict "$app"
plutil -lint "$app/Contents/Info.plist" "$app"/Contents/Resources/*.lproj/InfoPlist.strings
# Only system libraries, so there is nothing to install.
if otool -L "$app/Contents/MacOS/TmuxLens" | grep -E '^\s' | grep -vE '^\s+(/usr/lib/|/System/Library/)'; then
  echo 'The app depends on something that Macs do not include.' >&2; exit 1
fi
(cd dist && shasum -a 256 -c SHA256SUMS-macos.txt)
echo "Verified $count page resources and the package."
