#!/bin/bash
# UI harness: the real renderer files in headless Edge, demo library (test/ui/demo.js). Prints RESULT {…: PASS/FAIL} per page.
cd "$(dirname "$0")"
EDGE="${EDGE:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
# A persistent profile, not a fresh temp one per run: on a fresh profile Edge checks whether the Windows password
# is blank by trying a logon with an empty one, and ten runs in ten minutes locked the Windows account (2026-12-05).
PROFILE="${LOCALAPPDATA:-$TEMP}\\MoreDesk-ui-edge"
for page in ui-test app-test; do
  echo -n "$page: "
  "$EDGE" --headless=new --user-data-dir="$PROFILE" --disable-gpu --allow-file-access-from-files --window-size=1888,508 --virtual-time-budget=120000 \
    --dump-dom "file:///$(pwd -W)/$page.html" 2>/dev/null | grep -o 'RESULT {[^<]*' || echo "no result"
done
