#!/usr/bin/env bash
# Stop the customer app stack: only the processes scripts/customer_app_up.sh started, by the pids in logs/*.pid.
# Each pid is its process group's id (the up script starts every process with job control), so the group is
# signalled, which also reaches children such as vite's esbuild. A pid whose command line is not the one this
# stack started (the process ended and the pid was reused) is left alone. The database caliber-app and the
# SpacetimeDB server are not touched.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

expect() { # the command fragment each named process must show
  case "$1" in
    worker) echo "./src/index.ts" ;;
    ingest) echo "ingest_watch.py" ;;
    upload) echo "upload_service.py" ;;
    web) echo "--port 5174" ;;
    *) echo "" ;;
  esac
}

for f in logs/worker.pid logs/ingest.pid logs/upload.pid logs/web.pid; do
  [ -f "$f" ] || continue
  name=$(basename "$f" .pid)
  pid=$(tr -dc '0-9' < "$f")
  if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
    echo "$name: not running"; rm -f "$f"; continue
  fi
  cmd=$(ps -o command= -p "$pid" 2>/dev/null || true)
  want=$(expect "$name")
  if [ -z "$want" ] || [[ "$cmd" != *"$want"* ]]; then
    echo "$name: pid $pid is now '$cmd', not this stack's; left alone"; rm -f "$f"; continue
  fi
  pgid=$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')
  if [ "$pgid" = "$pid" ]; then kill -TERM -- "-$pid" 2>/dev/null; else kill -TERM "$pid" 2>/dev/null; fi
  for i in $(seq 1 40); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
  if kill -0 "$pid" 2>/dev/null; then
    if [ "$pgid" = "$pid" ]; then kill -KILL -- "-$pid" 2>/dev/null; else kill -KILL "$pid" 2>/dev/null; fi
    echo "$name: pid $pid killed after 10 s"
  else
    echo "$name: pid $pid stopped"
  fi
  rm -f "$f"
done
