#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

BACKEND_DIR="$ROOT/backend"
FRONTEND_DIR="$ROOT/frontend"
VENV_DIR="$BACKEND_DIR/.venv"
RUN_DIR="$ROOT/.run"
BACKEND_HOST="${BACKEND_HOST:-127.0.0.1}"
BACKEND_PORT="${BACKEND_PORT:-18080}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
FINMON_API_ORIGIN="${FINMON_API_ORIGIN:-http://${BACKEND_HOST}:${BACKEND_PORT}}"
export FINMON_API_ORIGIN

need() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

pid_alive() {
  local pidfile="$1"
  local pid
  [[ -f "$pidfile" ]] || return 1
  pid="$(tr -d '[:space:]' <"$pidfile")"
  [[ -n "$pid" ]] || return 1
  kill -0 "$pid" 2>/dev/null
}

signal_group() {
  local sig="$1"
  local pid="$2"
  python3 -c 'import os, signal, sys
pid = int(sys.argv[1])
sig = getattr(signal, sys.argv[2])
try:
    os.killpg(pid, sig)
except ProcessLookupError:
    pass
except PermissionError:
    try:
        os.kill(pid, sig)
    except ProcessLookupError:
        pass
' "$pid" "$sig" || true
}

stop_pidfile() {
  local pidfile="$1"
  local pid
  [[ -f "$pidfile" ]] || return 0
  pid="$(tr -d '[:space:]' <"$pidfile")"
  rm -f "$pidfile"
  if [[ -z "$pid" ]] || ! kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  # The process is a session leader with no terminal. SIGINT is discarded
  # for that group. SIGTERM is the graceful stop the jobs already handle.
  signal_group SIGTERM "$pid"
  for _ in $(seq 1 60); do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 1
  done
  signal_group SIGKILL "$pid"
}

cmd_stop() {
  mkdir -p "$RUN_DIR"
  local name alive=0
  for name in profile backfill web api; do
    if pid_alive "$RUN_DIR/${name}.pid"; then
      alive=1
    fi
  done
  if [[ "$alive" == 0 ]]; then
    echo "finmon is not running."
    return 0
  fi
  echo "==> Stopping finmon"
  stop_pidfile "$RUN_DIR/profile.pid"
  stop_pidfile "$RUN_DIR/backfill.pid"
  stop_pidfile "$RUN_DIR/web.pid"
  stop_pidfile "$RUN_DIR/api.pid"
  echo "finmon stopped."
}

launch() {
  local name="$1"
  local dir="$2"
  shift 2
  local logfile="$RUN_DIR/${name}.log"
  local pidfile="$RUN_DIR/${name}.pid"
  : >"$logfile"
  (
    cd "$dir"
    # New session so the terminal can close without SIGHUP, and so stop can
    # signal the whole process group (uvicorn's reloader, npm's node child).
    exec "$VENV_DIR/bin/python" -c 'import os, sys
try:
    os.setsid()
except OSError:
    pass
os.execvp(sys.argv[1], sys.argv[1:])' "$@"
  ) >>"$logfile" 2>&1 &
  local pid=$!
  echo "$pid" >"$pidfile"
  disown "$pid" 2>/dev/null || true
  sleep 0.3
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "Failed to start ${name}. Log:" >&2
    tail -n 40 "$logfile" >&2 || true
    exit 1
  fi
}

cmd_start() {
  mkdir -p "$RUN_DIR"
  local name
  for name in backfill profile api web; do
    if pid_alive "$RUN_DIR/${name}.pid"; then
      echo "finmon is already running."
      echo "  UI:  http://localhost:${FRONTEND_PORT}"
      echo "  API: http://${BACKEND_HOST}:${BACKEND_PORT}"
      echo "  Logs: $RUN_DIR"
      echo "  Stop: $ROOT/start.sh stop"
      return 0
    fi
    rm -f "$RUN_DIR/${name}.pid"
  done

  need python3
  need npm

  if [[ ! -x "$VENV_DIR/bin/python" ]]; then
    echo "==> Creating backend virtualenv"
    python3 -m venv "$VENV_DIR"
  fi
  # shellcheck disable=SC1091
  source "$VENV_DIR/bin/activate"

  echo "==> Installing backend"
  python -m pip install -q -U pip
  python -m pip install -q -e "$BACKEND_DIR[vnstock]"

  echo "==> Waiting for MySQL (DATABASE_URL in backend/.env)"
  (
    cd "$BACKEND_DIR"
    python - <<'PY'
import sys
import time

from sqlalchemy import create_engine, text

from app.config import get_settings

url = get_settings().database_url
engine = create_engine(url, pool_pre_ping=True)
last_error = None
for _ in range(60):
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        sys.exit(0)
    except Exception as exc:
        last_error = exc
        time.sleep(1)
print(f"MySQL did not become ready: {last_error}", file=sys.stderr)
sys.exit(1)
PY
  )

  echo "==> Running migrations"
  (
    cd "$BACKEND_DIR"
    alembic upgrade head
  )

  if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
    echo "==> Installing frontend"
    (
      cd "$FRONTEND_DIR"
      npm install
    )
  fi

  echo "==> Starting backfill"
  launch backfill "$BACKEND_DIR" "$VENV_DIR/bin/python" -m app.jobs.backfill --follow

  echo "==> Starting company profiles"
  launch profile "$BACKEND_DIR" "$VENV_DIR/bin/python" -m app.jobs.company_profile --follow

  echo "==> Starting API at http://${BACKEND_HOST}:${BACKEND_PORT}"
  launch api "$BACKEND_DIR" "$VENV_DIR/bin/python" -m uvicorn app.main:app --reload --host "$BACKEND_HOST" --port "$BACKEND_PORT"

  echo "==> Starting web at http://localhost:${FRONTEND_PORT}"
  launch web "$FRONTEND_DIR" npm run dev -- --host --port "$FRONTEND_PORT"

  echo
  echo "finmon is running in the background."
  echo "  UI:  http://localhost:${FRONTEND_PORT}"
  echo "  API: http://${BACKEND_HOST}:${BACKEND_PORT}"
  echo "  Logs: $RUN_DIR"
  echo "  Stop: $ROOT/start.sh stop"
  echo
}

case "${1:-start}" in
  start) cmd_start ;;
  stop) cmd_stop ;;
  *)
    echo "Usage: $ROOT/start.sh [stop]" >&2
    exit 1
    ;;
esac
