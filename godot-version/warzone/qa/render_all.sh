#!/bin/bash
# renders the eight required stills sequentially under lavapipe (960x540) into $OUT; logs per shot
OUT=${1:-/opt/data/cache/scratch/shots}
PROJ=/opt/data/projects/warzone/godot-version/warzone
mkdir -p "$OUT"
run() { # scenario shot
  echo "=== $2 $(date +%T)" >> "$OUT/render.log"
  timeout 1100 /opt/data/projects/warzone/tools/godot.sh --rendering-driver vulkan --resolution 960x540 --path "$PROJ" -- --scenario=$1 --shot=$2 --quality=still --frames=${FRAMES:-24} --god --out="$OUT" 2>&1 | grep -v "invalid UID\|^     at\|^WARNING" >> "$OUT/render.log"
}
run spawn departure
run spawn technician
run fight crossfire
run fight hold
run fight impact
run boss loader
run win convoy
run lose loss
echo "ALL DONE $(date +%T)" >> "$OUT/render.log"
