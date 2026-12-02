#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EXTENSION_DIR="$ROOT/dist-safari"
PROJECT_DIR="$ROOT/ios/NovelVoiceSafari"

if ! xcrun --find safari-web-extension-packager >/dev/null 2>&1; then
  echo "Xcode đầy đủ chưa được chọn. Cài/mở Xcode, chọn Xcode tại Xcode > Settings > Locations, rồi chạy lại." >&2
  exit 1
fi

if [[ -e "$PROJECT_DIR" ]]; then
  echo "Đã có project tại $PROJECT_DIR; giữ nguyên project hiện có." >&2
  exit 1
fi

mkdir -p "$(dirname "$PROJECT_DIR")"
xcrun safari-web-extension-packager "$EXTENSION_DIR" \
  --project-location "$PROJECT_DIR" \
  --app-name NovelVoice \
  --bundle-identifier com.novelvoice.ios \
  --swift \
  --ios-only \
  --no-open \
  --no-prompt

python3 "$ROOT/scripts/configure-safari-ios.py" "$PROJECT_DIR"
XCODE_PROJECT="$(find "$PROJECT_DIR" -type d -name '*.xcodeproj' -print -quit)"
if [[ -z "$XCODE_PROJECT" ]]; then
  echo "Không tìm thấy project Xcode trong $PROJECT_DIR" >&2
  exit 1
fi
echo "Mở $XCODE_PROJECT trong Xcode, chọn Signing Team cho app, rồi chạy trên iPhone."
