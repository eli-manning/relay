#!/bin/bash
# A real update on this Mac, with throwaway copies: an older Relay finds a newer one, checks its signature, replaces itself and
# reopens. A copy that isn't signed by the same developer must be refused. Needs build/Relay.app (./build.sh) and a certificate.
set -uo pipefail
cd "$(dirname "$0")/.."
ID=$(security find-identity -v -p codesigning | awk '/Developer ID Application|Apple Development/{print $2; exit}'); [ -n "$ID" ] || { echo "SKIP no certificate"; exit 0; }
T=$(mktemp -d); T=$(cd "$T" && pwd -P); bad=0; plist() { /usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $2" "$1/Contents/Info.plist"; }
ver() { /usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$1/Contents/Info.plist"; }
mine() { ps ax -o pid,command | grep "${T#/private}/" | grep -v grep | awk "{print \$1}"; }
cleanup() { mine | xargs kill 2>/dev/null; kill $srv 2>/dev/null; rm -rf "$T"; }; trap cleanup EXIT
mkdir -p "$T/good" "$T/evil" "$T/a" "$T/b"
make() { cp -cR build/Relay.app "$1"; plist "$1" "$2"; codesign --force --sign "$3" "$1" 2>/dev/null; }
make "$T/good/Relay.app" 99.0.0 "$ID" & make "$T/evil/Relay.app" 99.0.0 - & make "$T/a/Relay.app" 0.0.1 "$ID" & make "$T/b/Relay.app" 0.0.1 "$ID" & wait
for k in good evil; do hdiutil create -quiet -volname Relay -srcfolder "$T/$k" -format ULFO "$T/$k.dmg" & done; wait
port=$((20000 + RANDOM % 20000)); for k in good evil; do echo "{\"tag_name\":\"v99.0.0\",\"assets\":[{\"name\":\"Relay-Mac.dmg\",\"browser_download_url\":\"http://127.0.0.1:$port/$k.dmg\"}]}" > "$T/$k.json"; done
(cd "$T" && exec python3 -m http.server $port --bind 127.0.0.1 >/dev/null 2>&1) & srv=$!; sleep 1
try() { open -n -g --env RELAY_DATA="$T/data-$1" --env RELAY_PAD_PORT=$2 --env RELAY_UPDATE_TEST=1 --env RELAY_UPDATE_URL="http://127.0.0.1:$port/$3.json" "$T/$1/Relay.app"; }
try a 47931 good; try b 47932 evil
for _ in $(seq 1 40); do sleep 1; [ "$(ver "$T/a/Relay.app")" = 99.0.0 ] && break; done; sleep 4
[ "$(ver "$T/a/Relay.app")" = 99.0.0 ] && echo "updated" || { echo "FAIL did not update"; bad=1; }
codesign --verify --deep --strict "$T/a/Relay.app" && echo "still signed" || { echo "FAIL signature broken"; bad=1; }
pgrep -f "${T#/private}/a/Relay.app/Contents/MacOS/Relay$" >/dev/null && echo "reopened" || { echo "FAIL did not reopen"; bad=1; }
[ "$(ver "$T/b/Relay.app")" = 0.0.1 ] && echo "refused the unsigned copy" || { echo "FAIL took an unsigned copy"; bad=1; }
[ $bad = 0 ] && echo "MAC UPDATE PASS" || echo "MAC UPDATE FAIL"; exit $bad
