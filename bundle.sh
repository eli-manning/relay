#!/bin/bash
# Bundles the web UI, the iPad page and the local server into web/.
set -euo pipefail
cd "$(dirname "$0")"
E=node_modules/.bin/esbuild
rm -rf web/js
$E src/ui/ts-worker.js src/ui/lua-worker.js --bundle --define:process=undefined --define:process.env.FENGARICONF=undefined --minify --outdir=web/js --log-level=warning
$E src/ui/main.js src/ui/pad.js --bundle --entry-names=[name] --format=esm --splitting --minify --outdir=web/js --chunk-names=c-[hash] --log-level=warning &
$E src/cast/worker.js --bundle --format=esm --minify --outfile=web/js/cast-worker.js --log-level=warning &
$E src/ui/whisper-worker.js --bundle --format=esm --minify --outfile=web/js/whisper-worker.js --log-level=error &
$E src/server.mjs --bundle --platform=node --format=esm --outfile=web/server.mjs --log-level=warning &
$E src/cli.mjs --bundle --platform=node --format=esm --outfile=web/relay-cli.mjs --log-level=warning &
$E src/desktop/main.mjs --bundle --platform=node --format=cjs --external:electron --outfile=desktop/main.cjs --log-level=warning &
# ONNX Runtime for on-device transcription (Windows, Linux, browsers).
mkdir -p web/ort
rm -f web/ort/ort-wasm-simd-threaded.mjs web/ort/ort-wasm-simd-threaded.wasm
for f in ort-wasm-simd-threaded.asyncify.mjs ort-wasm-simd-threaded.asyncify.wasm; do
  cmp -s node_modules/onnxruntime-web/dist/$f web/ort/$f || cp node_modules/onnxruntime-web/dist/$f web/ort/$f
done
wait
