#!/bin/bash
# Builds build/Relay.app for this Mac, and build/Relay-Mac.dmg with --dmg.
# With a signing certificate, macOS keeps the audio permissions across rebuilds. Without one it asks again after each build.
set -euo pipefail
cd "$(dirname "$0")"
APP="${RELAY_APP:-build/Relay.app}"; ARCH="${RELAY_ARCH:-$(uname -m)}"
IDENTITY="${RELAY_IDENTITY:-$(security find-identity -v -p codesigning | awk '/Developer ID Application|Apple Development/{print $2; exit}')}"
# The app carries its own Node. Homebrew's Node needs Homebrew's libraries, so use one from nodejs.org, Volta or nvm.
NODE="${RELAY_NODE:-$(node -p process.execPath)}"
if otool -L "$NODE" | tail -n +2 | grep -qvE '/System/|/usr/lib/'; then echo "$NODE needs other libraries. Set RELAY_NODE to a Node from nodejs.org."; exit 1; fi
file "$NODE" | grep -q "$ARCH" || { echo "$NODE is not built for $ARCH"; exit 1; }
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
./bundle.sh & js=$!
swiftc -O -swift-version 5 -target "$ARCH-apple-macos14.4" native/main.swift native/AudioTap.swift native/Transcriber.swift native/VoiceStart.swift native/Updater.swift -o "$APP/Contents/MacOS/Relay" & sw=$!
wait $js; wait $sw
cp native/bundle/Info.plist "$APP/Contents/"
rsync -a --delete web/ "$APP/Contents/Resources/"
cp native/runner.mjs "$APP/Contents/Resources/"
cp native/bundle/*.icns "$APP/Contents/Resources/"; cp LICENSE THIRD-PARTY.md "$APP/Contents/Resources/"
cp "$NODE" "$APP/Contents/MacOS/relay-node"; chmod 755 "$APP/Contents/MacOS/relay-node"
xattr -cr "$APP"
codesign --force --sign "${IDENTITY:--}" "$APP/Contents/MacOS/relay-node"
codesign --force --sign "${IDENTITY:--}" "$APP"
codesign --verify --deep --strict "$APP"
if [ "${1:-}" = --dmg ]; then
  S=$(mktemp -d); cp -cR "$APP" "$S/"; ln -s /Applications "$S/Applications"
  hdiutil create -quiet -ov -volname Relay -srcfolder "$S" -format ULFO build/Relay-Mac.dmg
fi
