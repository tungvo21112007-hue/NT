#!/bin/bash
set -euo pipefail

PLIST_LABEL="com.novelvoice.translator"
PLIST_PATH="$HOME/Library/LaunchAgents/${PLIST_LABEL}.plist"
SYSTEMD_SERVICE="novelvoice-translator.service"
SYSTEMD_PATH="$HOME/.config/systemd/user/${SYSTEMD_SERVICE}"

if [[ "$(uname -s)" == "Darwin" ]]; then
  GUI_DOMAIN="gui/$(id -u)"
  launchctl bootout "${GUI_DOMAIN}/${PLIST_LABEL}" 2>/dev/null || true
  rm -f "$PLIST_PATH"
  echo "Đã gỡ dịch vụ chạy ngầm ${PLIST_LABEL} (macOS LaunchAgent)."
elif [[ "$(uname -s)" == "Linux" ]]; then
  systemctl --user disable --now "${SYSTEMD_SERVICE}" 2>/dev/null || true
  rm -f "$SYSTEMD_PATH"
  systemctl --user daemon-reload 2>/dev/null || true
  echo "Đã gỡ dịch vụ chạy ngầm ${SYSTEMD_SERVICE} (Linux systemd)."
else
  echo "Hệ điều hành $(uname -s) không hỗ trợ." >&2
  exit 1
fi
