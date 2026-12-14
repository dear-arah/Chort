#!/usr/bin/env bash
# Builds the release APK and checks its permissions:
#  - fails if android.permission.INTERNET is present
#  - fails unless all four scoped media permissions are present
# Usage: scripts/verify-release-permissions.sh [--no-build]
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
: "${ANDROID_HOME:=$HOME/Library/Android/sdk}"
aapt="$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -1)aapt"
apk="$root/android/app/build/outputs/apk/release/app-release.apk"

if [ "${1:-}" != "--no-build" ]; then
  (cd "$root/android" && ./gradlew assembleRelease --console=plain -q)
fi

perms="$("$aapt" dump permissions "$apk")"
echo "$perms"
status=0
if grep -q "android.permission.INTERNET'" <<<"$perms"; then
  echo "FAIL: release APK requests INTERNET"; status=1
fi
if grep -q "android.permission.WRITE_EXTERNAL_STORAGE'" <<<"$perms"; then
  echo "FAIL: release APK requests WRITE_EXTERNAL_STORAGE"; status=1
fi
for p in READ_MEDIA_IMAGES READ_MEDIA_VIDEO READ_MEDIA_VISUAL_USER_SELECTED READ_EXTERNAL_STORAGE; do
  if ! grep -q "android.permission.$p'" <<<"$perms"; then
    echo "FAIL: missing android.permission.$p"; status=1
  fi
done
[ $status -eq 0 ] && echo "PASS: no INTERNET or WRITE_EXTERNAL_STORAGE; all media permissions declared"
exit $status
