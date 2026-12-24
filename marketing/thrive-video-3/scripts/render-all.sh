#!/bin/bash
# 🖨️ Whole film in small resumable chunks, 4 at a time. Usage: scripts/render-all.sh <frameDir> [quality]
cd "$(dirname "$0")/.."; O=${1:-out/frames}; Q=${2:-1}; export BUNDLE=${BUNDLE:-$PWD/out/bundle-$(date +%s)}
node scripts/render.mjs bundle x 1
for a in $(seq 0 50 850); do echo "$a $((a + 49))"; done | xargs -P 4 -L 1 node scripts/render.mjs film "$O" "$Q" 2>&1 | grep -v "GPU stall"
ls "$O" | grep -c 'png$'
