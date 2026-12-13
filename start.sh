#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

BACKEND_DIR="$ROOT/backend"
FRONTEND_DIR="$ROOT/frontend"
VENV_DIR="$BACKEND_DIR/.venv"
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

BACKEND_PID=""
FRONTEND_PID=""
BACKFILL_PID=""
PROFILE_PID=""
stop_pid() {
  local pid="$1"
  if [[ -z "$pid" ]] || ! kill -0 "$pid" >/dev/null 2>&1; then
    return
  fi
  kill -INT "$pid" >/dev/null 2>&1 || true
  for _ in $(seq 1 60); do
    kill -0 "$pid" >/dev/null 2>&1 || return
    sleep 1
  done
  if kill -0 "$pid" >/dev/null 2>&1; then
    kill -TERM "$pid" >/dev/null 2>&1 || true
  fi
}
cleanup() {
  stop_pid "$PROFILE_PID"
  stop_pid "$BACKFILL_PID"
  if [[ -n "$FRONTEND_PID" ]] && kill -0 "$FRONTEND_PID" >/dev/null 2>&1; then
    kill "$FRONTEND_PID" >/dev/null 2>&1 || true
  fi
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" >/dev/null 2>&1; then
    kill "$BACKEND_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

echo "==> Starting backfill"
(
  cd "$BACKEND_DIR"
  exec python -m app.jobs.backfill --follow
) &
BACKFILL_PID=$!

echo "==> Starting company profiles"
(
  cd "$BACKEND_DIR"
  exec python -m app.jobs.company_profile --follow
) &
PROFILE_PID=$!

echo "==> Starting API at http://${BACKEND_HOST}:${BACKEND_PORT}"
(
  cd "$BACKEND_DIR"
  exec uvicorn app.main:app --reload --host "$BACKEND_HOST" --port "$BACKEND_PORT"
) &
BACKEND_PID=$!

echo "==> Starting web at http://localhost:${FRONTEND_PORT}"
(
  cd "$FRONTEND_DIR"
  exec npm run dev -- --host --port "$FRONTEND_PORT"
) &
FRONTEND_PID=$!

echo
echo "finmon is running."
echo "  UI:  http://localhost:${FRONTEND_PORT}"
echo "  API: http://${BACKEND_HOST}:${BACKEND_PORT}"
echo "  Backfill: python -m app.jobs.backfill --follow"
echo "  Profiles: python -m app.jobs.company_profile --follow"
echo "Press Ctrl+C to stop."
echo

wait "$BACKEND_PID" "$FRONTEND_PID" "$BACKFILL_PID" "$PROFILE_PID"
