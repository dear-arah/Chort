#!/usr/bin/env bash
# Device/emulator helpers for Phase 1 verification. Prints model and Android
# version only (never the serial number).
# Usage:
#   scripts/device-check.sh <serial> info
#   scripts/device-check.sh <serial> push-fixtures      # copies fixtures to Pictures/ChortFixtures
#   scripts/device-check.sh <serial> hash-fixtures      # sha256 of fixtures on the device
#   scripts/device-check.sh <serial> remove-fixture <name>
#   scripts/device-check.sh <serial> cleanup-fixtures   # removes only the pushed fixtures
#   scripts/device-check.sh <serial> db-header          # first 16 bytes of Chort's db (needs debuggable build)
set -euo pipefail
: "${ANDROID_HOME:=$HOME/Library/Android/sdk}"
adb="$ANDROID_HOME/platform-tools/adb"
serial="$1"; cmd="$2"
root="$(cd "$(dirname "$0")/.." && pwd)"
dir=/sdcard/Pictures/ChortFixtures
a() { "$adb" -s "$serial" "$@"; }
rescan() {
  # Ask MediaStore to index a path (API-level dependent; both are harmless).
  # Device-side time limits: on some API levels these calls can block indefinitely.
  a shell "timeout 60 content call --uri content://media --method scan_volume --arg external_primary" >/dev/null 2>&1 || true
  a shell "timeout 15 am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://$1" >/dev/null 2>&1 || true
}
case "$cmd" in
  info)
    echo "model=$(a shell getprop ro.product.model | tr -d '\r') android=$(a shell getprop ro.build.version.release | tr -d '\r') sdk=$(a shell getprop ro.build.version.sdk | tr -d '\r')" ;;
  push-fixtures)
    a shell mkdir -p "$dir"
    for f in "$root"/test-artifacts/fixtures/chort_fx_*; do a push "$f" "$dir/" >/dev/null; rescan "$dir/$(basename "$f")"; done
    a shell ls -l "$dir" ;;
  hash-fixtures)
    a shell "cd $dir && sha256sum chort_fx_*" ;;
  remove-fixture)
    a shell rm "$dir/$3"; rescan "$dir/$3" ;;
  cleanup-fixtures)
    a shell "rm -f $dir/chort_fx_* && rmdir $dir" || true; rescan "$dir" ;;
  db-header)
    a shell "run-as app.chort head -c 16 files/SQLite/chort.db" | xxd | head -1 ;;
  *) echo "unknown command"; exit 2 ;;
esac
