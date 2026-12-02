#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")"
WORK_DIR="$(pwd)"
MODEL_ID="${1:-${MODEL_ID:-ngocdang83/HachimiMT-60-QT}}"
PORT="${PORT:-8787}"
NOVELVOICE_BIND_HOST="${NOVELVOICE_BIND_HOST:-127.0.0.1}"
export MODEL_ID
export PORT
export NOVELVOICE_BIND_HOST
PLIST_LABEL="com.novelvoice.translator"
PLIST_PATH="$HOME/Library/LaunchAgents/${PLIST_LABEL}.plist"
SYSTEMD_SERVICE="novelvoice-translator.service"
SYSTEMD_DIR="$HOME/.config/systemd/user"
SYSTEMD_PATH="${SYSTEMD_DIR}/${SYSTEMD_SERVICE}"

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

if [[ "$(uname -s)" == "Darwin" ]]; then
  mkdir -p "$HOME/Library/LaunchAgents"

  cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${PLIST_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${WORK_DIR}/.venv/bin/uvicorn</string>
    <string>server:app</string>
    <string>--host</string>
    <string>${NOVELVOICE_BIND_HOST}</string>
    <string>--port</string>
    <string>${PORT}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>MODEL_ID</key>
    <string>${MODEL_ID}</string>
    <key>PORT</key>
    <string>${PORT}</string>
    <key>NOVELVOICE_BIND_HOST</key>
    <string>${NOVELVOICE_BIND_HOST}</string>
  </dict>
  <key>WorkingDirectory</key>
  <string>${WORK_DIR}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/novelvoice-translator.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/novelvoice-translator.err.log</string>
</dict>
</plist>
EOF

  GUI_DOMAIN="gui/$(id -u)"
  launchctl bootout "${GUI_DOMAIN}/${PLIST_LABEL}" 2>/dev/null || true
  sleep 1
  launchctl bootstrap "$GUI_DOMAIN" "$PLIST_PATH"
elif [[ "$(uname -s)" == "Linux" ]]; then
  mkdir -p "$SYSTEMD_DIR"

  cat > "$SYSTEMD_PATH" <<EOF
[Unit]
Description=NovelVoice Local Translator Service
After=network.target

[Service]
Type=simple
WorkingDirectory=${WORK_DIR}
Environment="MODEL_ID=${MODEL_ID}" "PORT=${PORT}" "NOVELVOICE_BIND_HOST=${NOVELVOICE_BIND_HOST}"
ExecStart=${WORK_DIR}/.venv/bin/uvicorn server:app --host ${NOVELVOICE_BIND_HOST} --port ${PORT}
Restart=always
RestartSec=3
StandardOutput=file:/tmp/novelvoice-translator.log
StandardError=file:/tmp/novelvoice-translator.err.log

[Install]
WantedBy=default.target
EOF

  systemctl --user daemon-reload
  systemctl --user enable --now "$SYSTEMD_SERVICE"
else
  echo "Hệ điều hành $(uname -s) không hỗ trợ tự động cài đặt background service." >&2
  exit 1
fi

sleep 2
health=""
for ((attempt = 0; attempt < 30; attempt++)); do
  if health="$(curl -fsS --max-time 2 "http://${NOVELVOICE_BIND_HOST}:${PORT}/health" 2>/dev/null)"; then
    break
  fi
  sleep 1
done

if [[ -z "$health" ]]; then
  echo "Local Translator did not become healthy; see /tmp/novelvoice-translator.err.log" >&2
  exit 1
fi

echo "$health"
echo "Đã cài đặt và khởi chạy dịch vụ chạy ngầm ${PLIST_LABEL} ở cổng ${PORT}."
