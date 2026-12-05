#!/bin/bash
# UI harness: the real renderer files in headless Edge, demo library (test/ui/demo.js). Prints RESULT {…: PASS/FAIL} per page.
cd "$(dirname "$0")"
EDGE="${EDGE:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
for page in ui-test app-test; do
  echo -n "$page: "
  "$EDGE" --headless=new --disable-gpu --allow-file-access-from-files --window-size=1888,508 --virtual-time-budget=120000 \
    --dump-dom "file:///$(pwd -W)/$page.html" 2>/dev/null | grep -o 'RESULT {[^<]*' || echo "no result"
done
