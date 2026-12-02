#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")"
MODEL_ID="${1:-${MODEL_ID:-ngocdang83/HachimiMT-60-QT}}"
PORT="${PORT:-8787}"
NOVELVOICE_BIND_HOST="${NOVELVOICE_BIND_HOST:-127.0.0.1}"
export MODEL_ID
export PORT
export NOVELVOICE_BIND_HOST

if curl -fsS "http://${NOVELVOICE_BIND_HOST}:${PORT}/health" >/dev/null 2>&1; then
  echo "Server đang chạy ngầm sẵn ở cổng ${PORT}"
  exit 0
fi

PYTHON_BIN="${PYTHON_BIN:-}"
if [[ -z "$PYTHON_BIN" ]]; then
  for candidate in python3.12 python3.11 python3.10 python3; do
    if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import sys; raise SystemExit(not ((3, 10) <= sys.version_info[:2] <= (3, 12)))'; then
      PYTHON_BIN="$candidate"
      break
    fi
  done
fi

if [[ -z "$PYTHON_BIN" ]]; then
  echo "Python 3.10–3.12 is required (PyTorch 2.2.2 Intel Mac wheels). Set PYTHON_BIN to a compatible interpreter." >&2
  exit 1
fi

if [[ ! -d .venv ]]; then
  "$PYTHON_BIN" -m venv .venv
fi

.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r requirements.txt
exec .venv/bin/uvicorn server:app --host "$NOVELVOICE_BIND_HOST" --port "$PORT"
