#!/bin/bash
# Bundles, starts a throwaway server and runs the tests. Tests that share the server's whiteboard
# run on their own at the end; everything else runs at the same time.
set -uo pipefail
cd "$(dirname "$0")/.."
./bundle.sh || exit 1
export RELAY_PAD_PORT=47811
lsof -tnP -iTCP:8742 -sTCP:LISTEN >/dev/null 2>&1 && { echo "Port 8742 is in use, so the tests would talk to an old server. Stop it first."; exit 1; }
export RELAY_DATA="${TMPDIR:-/tmp}/relay-tests"
node web/server.mjs >/dev/null 2>&1 & srv=$!
trap 'kill $srv' EXIT
sleep 0.6
out=$(mktemp -d); bad=0; pids=(); names=()
# A test that hangs fails after four minutes instead of holding everything up.
limit=(); for t in timeout gtimeout; do "$t" --version 2>/dev/null | grep -q coreutils && { limit=("$t" -k 5 240); break; }; done
# Build machines are small, so they run one test at a time.
start() { local n=$1; shift; while [ -n "${CI:-}" ] && [ "$(jobs -rp | wc -l)" -ge 2 ]; do sleep 1; done; ${limit[@]+"${limit[@]}"} "$@" >"$out/$n.log" 2>&1 & pids+=($!); names+=("$n"); }
finish() { for i in "${!pids[@]}"; do if wait "${pids[$i]}" && ! grep -qE 'FAIL|pageerror' "$out/${names[$i]}.log"; then echo "ok   ${names[$i]}: $(tail -1 "$out/${names[$i]}.log")"; else bad=1; echo "FAIL ${names[$i]}"; tail -20 "$out/${names[$i]}.log"; fi; done; pids=(); names=(); }
start convo node tests/convo.mjs
start brief node tests/brief.mjs
start host node tests/host.mjs
start mcp node tests/mcp.cjs
start connect node tests/connect.cjs
start languages node tests/languages.cjs
start review node tests/review.cjs "$out"
start positions node tests/positions.cjs
start transcribe node tests/transcribe.cjs
start desktop node tests/desktop.cjs
start usability node tests/usability.cjs
start welcome node tests/welcome.cjs
start home node tests/home.cjs
start jobs node tests/jobs.cjs
start places node tests/places.mjs
finish
start ui-smoke node tests/ui-smoke.cjs "$out"
finish
[ "$(uname)" = Darwin ] && start mac-link node tests/mac-link.cjs   # the Mac app's own voice link, timed to the millisecond
[ "$(uname)" = Darwin ] && start face-motion node tests/face-motion.cjs "$out"
start cast node tests/cast.cjs "$out"
finish
[ "$(uname)" = Darwin ] && [ -d build/Relay.app ] && start mac-update tests/mac-update.sh
start board-sync node tests/board-sync.cjs "$out"
finish
echo "screenshots in $out"; exit $bad
