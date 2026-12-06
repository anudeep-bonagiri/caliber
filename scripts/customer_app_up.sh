#!/usr/bin/env bash
# Start the customer app's own stack on database caliber-app, beside the live demo and isolated from it.
#   scripts/customer_app_up.sh     publish caliber-app (fresh data), mint its identities, load company data,
#                                  start the worker (replay), the inbox watcher, the upload service and the web
#                                  dev server, stage the clock to day 41 and drop the two opening statements.
#   scripts/customer_app_down.sh   stop what this script started (pid files in logs/).
# It never starts, stops or restarts the SpacetimeDB server on 127.0.0.1:3100 (the live demo owns it), never runs
# `spacetime login`, and refuses to write to any database but caliber-app. Every key is exported empty.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.local/bin:$PATH"

DB=caliber-app
URI=http://127.0.0.1:3100
WEB_PORT=5174
UPLOAD_PORT=5175

step() { printf '\n==> %s\n' "$*"; }
die() { echo "customer_app_up: $*" >&2; exit 1; }
envval() { grep "^$1=" .env | tail -1 | cut -d= -f2-; }
# Print the database a write will use; abort unless it is caliber-app, in the environment and in .env alike.
guard() {
  echo "STDB_DB=$STDB_DB  ($1)"
  [ "$STDB_DB" = "$DB" ] || die "STDB_DB is '$STDB_DB', not $DB; aborting before: $1"
  [ "$(envval STDB_DB)" = "$DB" ] || die ".env STDB_DB is not $DB; aborting before: $1"
}

step "0 preflight"
[ "$(basename "$ROOT")" = "caliber-customer-app" ] || die "run this from the caliber-customer-app worktree, not $ROOT"
[ -f "$ROOT/.git" ] || die "$ROOT is not a git worktree"
[ "$(git -C "$ROOT" rev-parse --abbrev-ref HEAD)" = "customer-app" ] || die "branch is not customer-app"
[ -f .env ] || die ".env missing"
[ "$(envval STDB_DB)" = "$DB" ] || die ".env must say STDB_DB=$DB"
[ "$(envval STDB_URI)" = "$URI" ] || die ".env must say STDB_URI=$URI"
[ -n "$(envval STDB_SEED_TOKEN)" ] || die ".env has no STDB_SEED_TOKEN"
export STDB_URI="$URI" STDB_DB="$DB" WORKER_MODE=replay
export FACTORY_API_KEY="" ANTHROPIC_API_KEY="" NESSIE_API_KEY="" ELASTIC_API_KEY="" ELASTIC_MCP_API_KEY="" \
       ELASTICSEARCH_URL="" KIBANA_URL="" ASI_ONE_API_KEY=""
curl -sf "$URI/v1/ping" >/dev/null || die "no SpacetimeDB server on $URI; this script never starts one (the live demo owns it)"
# The CLI must already be logged in as this tree's seed identity; this script never changes the global login.
CLI_ID=$(spacetime login show 2>/dev/null | grep -Eo '[0-9a-f]{64}' | head -1 || true)
[ "$CLI_ID" = "$(envval STDB_SEED_IDENTITY)" ] || die "the spacetime CLI is not logged in as STDB_SEED_IDENTITY; not changing the global login"
mkdir -p logs inbox

if ls logs/*.pid >/dev/null 2>&1; then
  echo "stopping the previous run of this stack (its own pid files only)"
  scripts/customer_app_down.sh
fi
for p in $WEB_PORT $UPLOAD_PORT; do
  if lsof -nP -iTCP:$p -sTCP:LISTEN >/dev/null 2>&1; then die "port $p is already in use"; fi
done

step "1/7 publish the module as $DB (fresh data)"
( cd spacetimedb && [ -d node_modules ] || npm install --silent )
guard "spacetime publish $DB --delete-data=always"
# --no-config: ignore spacetime.json / spacetime.local.json (the latter names the live database).
OUT=$( cd spacetimedb && spacetime publish "$DB" --module-path . --server local3100 --no-config --delete-data=always --yes 2>&1 ) \
  || { printf '%s\n' "$OUT" | tail -5; die "publish failed"; }
printf '%s\n' "$OUT" | tail -2
printf '%s' "$OUT" | grep -q "name: $DB" || die "publish output does not name $DB"

step "2/7 agent, controller and reader identities for $DB"
guard "mint_identities.py --db $DB"
python3 scripts/mint_identities.py --uri "$URI" --db "$DB"
# mint_identities.py generates INVESTIGATOR_SEED when it is missing. This tree runs no agents and keeps no
# agent seeds, so the line is removed again.
python3 - <<'PY'
from pathlib import Path
p = Path('.env')
lines = [l for l in p.read_text().splitlines() if not l.startswith(('INVESTIGATOR_SEED=', 'AGENT_SEED='))]
p.write_text('\n'.join(lines) + '\n')
PY

step "3/7 company data only (no transactions; they arrive as statements)"
[ -d node_modules ] || npm ci --silent
( cd scripts && [ -d node_modules ] || npm install --silent )
guard "load_fixtures.ts --skip-transactions"
( cd scripts && npx tsx load_fixtures.ts --skip-transactions )

# Each long-running process gets its own process group (set -m), so the pid in its pid file is also the group id
# and customer_app_down.sh can stop it and its children without matching names. The command lines are chosen so
# the live demo's pkill patterns ("tsx src/index.ts", "scripts/ingest_watch.py", "vite.*--port 5173") miss them.
set -m
start() { # name, then the command (run from ROOT)
  local name=$1; shift
  nohup "$@" > "logs/$name.log" 2>&1 &
  echo $! > "logs/$name.pid"
  echo "$name: pid $(cat "logs/$name.pid"), log logs/$name.log"
}

step "4/7 worker in replay, every key empty"
( cd worker && [ -d node_modules ] || npm install --silent )
guard "worker (agent identity)"
start worker bash -c 'cd worker && exec node --import tsx ./src/index.ts'

step "5/7 inbox watcher on $ROOT/inbox and the upload service on 127.0.0.1:$UPLOAD_PORT"
guard "ingest_watch.py (seed identity)"
start ingest bash -c "cd scripts && exec python3 -u ingest_watch.py --inbox '$ROOT/inbox'"
start upload bash -c "cd scripts && exec python3 -u upload_service.py --port $UPLOAD_PORT"

step "6/7 web dev server on 127.0.0.1:$WEB_PORT (reads $DB)"
( cd web && [ -d node_modules ] || npm install --silent )
start web bash -c "cd web && VITE_STDB_URI=$URI VITE_STDB_DB=$DB exec npx vite --host 127.0.0.1 --port $WEB_PORT --strictPort"
set +m

for i in $(seq 1 60); do
  grep -q "subscriptions applied" logs/worker.log 2>/dev/null && grep -q "watching" logs/ingest.log 2>/dev/null \
    && curl -sf "http://127.0.0.1:$UPLOAD_PORT/health" >/dev/null 2>&1 && curl -sf "http://127.0.0.1:$WEB_PORT/" >/dev/null 2>&1 && break
  sleep 0.5
done
grep -q "subscriptions applied" logs/worker.log || die "worker did not connect; see logs/worker.log"
grep -q "watching" logs/ingest.log || die "watcher did not start; see logs/ingest.log"
curl -sf "http://127.0.0.1:$UPLOAD_PORT/health" >/dev/null || die "upload service did not start; see logs/upload.log"
curl -sf "http://127.0.0.1:$WEB_PORT/" >/dev/null || die "web dev server did not start; see logs/web.log"

step "7/7 stage the clock to day 41 and drop the two opening statements"
guard "run_days.ts --until 41"
( cd scripts && npx tsx run_days.ts --until 41 )
for f in fuel_card_wex_day41_sample.csv maintenance_invoices_sample.csv; do
  cp "seed/fixtures/inbox/$f" "inbox/.$f.part"
  mv "inbox/.$f.part" "inbox/$f"
done
for i in $(seq 1 120); do
  ls inbox/*.csv >/dev/null 2>&1 || break
  sleep 0.5
done
tail -3 logs/ingest.log

cat <<EOF

Customer app stack is up on $DB.
  web            http://127.0.0.1:$WEB_PORT
  upload         http://127.0.0.1:$UPLOAD_PORT  (POST /upload, GET /status?file=, GET /health)
  ledger         $URI  database $DB
  logs           logs/worker.log logs/ingest.log logs/upload.log logs/web.log
  stop           scripts/customer_app_down.sh
EOF
