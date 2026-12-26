#!/bin/bash
# Build dist/TmuxLens.app for Apple silicon and Intel Macs, plus the ZIP to share.
# Needs only Apple's Command Line Tools: xcode-select --install
#   scripts/build-mac.sh [version]
set -euo pipefail
cd "$(dirname "$0")/.."

# Without an argument, use the version in the Windows source.
version=${1:-$(sed -n 's/.*AssemblyFileVersion("\([0-9.]*\)\.0").*/\1/p' src/windows/Desk.cs)}
version=${version#v}
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.-]+)?$ ]] || { echo "Unexpected version: $version" >&2; exit 1; }

app=dist/TmuxLens.app
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/web/fonts"

minimum=$(plutil -extract LSMinimumSystemVersion raw src/macos/Info.plist)
jobs=()
for arch in arm64 x86_64; do
  xcrun swiftc -O -swift-version 5 -target "$arch-apple-macos$minimum" -module-name TmuxLens -o "$work/$arch" src/macos/*.swift &
  jobs+=($!)
done
for job in "${jobs[@]}"; do wait "$job"; done
lipo -create -output "$app/Contents/MacOS/TmuxLens" "$work/arm64" "$work/x86_64"
strip -x "$app/Contents/MacOS/TmuxLens"

# The page resources are listed once, for both systems, in assets.ps1.
web="$app/Contents/Resources/web"
sed -n "s/^ *'\([^']*\)'='\([^']*\)'.*/\1=\2/p" scripts/assets.ps1 | tr '\\' '/' | while IFS='=' read -r name file; do
  cp "$file" "$web/$name"
done
cp vendor/katex/dist/fonts/*.woff2 "$web/fonts/"
for package in xterm unicode marked purify highlight katex; do
  echo "$(plutil -extract name raw "vendor/$package/package.json") $(plutil -extract version raw "vendor/$package/package.json")"
  cat "vendor/$package/LICENSE"
  printf '\n\n'
done > "$web/licenses.txt"
cat vendor/purify/LICENSE-MPL >> "$web/licenses.txt"

cp src/macos/Info.plist "$app/Contents/Info.plist"
cp src/macos/TmuxLens.icns "$app/Contents/Resources/"
cp -R src/macos/*.lproj "$app/Contents/Resources/"
plutil -replace CFBundleShortVersionString -string "${version%%-*}" "$app/Contents/Info.plist"
plutil -replace CFBundleVersion -string "${version%%-*}" "$app/Contents/Info.plist"

# Apple silicon refuses to run code without a signature. This one names no developer.
xattr -cr "$app"
codesign --force --sign - "$app"
codesign --verify --strict "$app"

package="TmuxLens-v$version-macos-universal.zip"
rm -f "dist/$package"
ditto -c -k --norsrc --keepParent "$app" "dist/$package"
(cd dist && shasum -a 256 "$package" > SHA256SUMS-macos.txt)
ls -l "dist/$package"
