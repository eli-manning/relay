#!/bin/bash
# Opens a second Relay filled with made-up data. Your own Relay and its data are not touched.
# The demo keeps what you change in it. For a fresh start, trash the folder below and run this again.
set -euo pipefail
cd "$(dirname "$0")"
DATA="$HOME/Library/Application Support/Relay Demo"
APP="${RELAY_APP:-/Applications/Relay.app}"
[ -d "$APP" ] || RELAY_APP="$APP" ./build.sh
[ -e "$DATA/data.json" ] || node --no-warnings tools/demo/seed.mjs "$DATA"
open -n --env RELAY_DATA="$DATA" --env RELAY_PAD_PORT=47801 "$APP"
