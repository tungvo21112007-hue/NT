#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="$ROOT/ios/NovelVoiceSafari/NovelVoice/NovelVoice.xcodeproj"
DERIVED="/tmp/novelvoice-ios-build"
BUNDLE_ID="com.novelvoice.NovelVoice"

cd "$ROOT"

echo "▶ [1/4] Build Safari Web Extension (dist-safari)..."
npm run build:safari

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"

# Detect connected physical iOS device (CoreDevice UUID + Xcode UDID)
COREDEVICE_ID="$(xcrun devicectl list devices 2>/dev/null | awk '/connected/ { for (i=1; i<=NF; i++) if ($i ~ /^[0-9A-F-]{36}$/) { print $i; exit } }')"

if [[ "${1:-}" != "--simulator" && -n "$COREDEVICE_ID" ]]; then
  XCODE_ID="$(xcodebuild -project "$PROJECT" -scheme NovelVoice -showdestinations 2>/dev/null | sed -n 's/.*platform:iOS, arch:arm64, id:\([^,}]*\).*/\1/p' | head -n1)"
  if [[ -z "$XCODE_ID" ]]; then
    echo "Không tìm thấy iPhone trong Xcode destinations. Hãy mở Xcode kiểm tra kết nối." >&2
    exit 1
  fi
  echo "▶ [2/4] Build Xcode cho iPhone ($XCODE_ID)..."
  xcodebuild -project "$PROJECT" -scheme NovelVoice -destination "id=$XCODE_ID" -configuration Debug -derivedDataPath "$DERIVED" -allowProvisioningUpdates build >/tmp/novelvoice-xcodebuild.log
  echo "▶ [3/4] Cài đặt NovelVoice.app lên iPhone ($COREDEVICE_ID)..."
  xcrun devicectl device install app --device "$COREDEVICE_ID" "$DERIVED/Build/Products/Debug-iphoneos/NovelVoice.app"
  echo "▶ [4/4] Mở app NovelVoice trên iPhone..."
  xcrun devicectl device process launch --device "$COREDEVICE_ID" "$BUNDLE_ID" >/dev/null 2>&1 || true
else
  SIM_ID="$(xcrun simctl list devices booted 2>/dev/null | sed -n 's/.*(\([0-9A-F-]\{36\}\)) (Booted).*/\1/p' | head -n1)"
  if [[ -z "$SIM_ID" ]]; then
    echo "Không có iPhone kết nối và không có iOS Simulator nào đang mở." >&2
    exit 1
  fi
  echo "▶ [2/4] Build Xcode cho Simulator ($SIM_ID)..."
  xcodebuild -project "$PROJECT" -scheme NovelVoice -destination "id=$SIM_ID" -configuration Debug -derivedDataPath "$DERIVED" build >/tmp/novelvoice-xcodebuild.log
  echo "▶ [3/4] Cài đặt lên Simulator..."
  xcrun simctl install "$SIM_ID" "$DERIVED/Build/Products/Debug-iphonesimulator/NovelVoice.app"
  echo "▶ [4/4] Mở app trên Simulator..."
  xcrun simctl launch "$SIM_ID" "$BUNDLE_ID" >/dev/null 2>&1 || true
fi

if [[ -n "$LAN_IP" ]]; then
  if lsof -iTCP:8787 -sTCP:LISTEN -n -P 2>/dev/null | grep -q "$LAN_IP:8787"; then
    echo "✅ Server Mac đang chạy sẵn tại: http://${LAN_IP}:8787"
  else
    echo "⚠️  Server chưa bind IP LAN. Chạy lệnh sau để bật:"
    echo "    NOVELVOICE_BIND_HOST=${LAN_IP} ./local-translator/start.sh"
  fi
fi

echo "🎉 Deploy hoàn tất!"
