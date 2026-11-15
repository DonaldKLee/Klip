#!/bin/bash
# Installs Klip from the latest GitHub release:
#   curl -fsSL https://raw.githubusercontent.com/DonaldKLee/Klip/main/scripts/install.sh | bash
# It downloads one DMG, copies Klip.app to /Applications and opens it. It runs nothing else.
set -euo pipefail

REPO="DonaldKLee/Klip"
ASSET="Klip-arm64.dmg"
URL="https://github.com/${REPO}/releases/latest/download/${ASSET}"
DEST="/Applications/Klip.app"

say() { printf '%s\n' "$*"; }
die() { printf 'Klip install: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "Klip is for macOS."
[ "$(uname -m)" = "arm64" ] || die "The download is for Apple silicon. On an Intel Mac, run it from source (see the README)."
major="$(sw_vers -productVersion | cut -d. -f1)"
[ "$major" -ge 14 ] || die "Klip needs macOS 14 or later (this Mac has $(sw_vers -productVersion))."

work="$(mktemp -d)"
mount="$work/mount"
cleanup() {
  hdiutil detach "$mount" -quiet 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

say "Downloading Klip (about 140 MB)..."
curl -fL --progress-bar -o "$work/$ASSET" "$URL" || die "Download failed. Check your connection, or get the DMG from https://github.com/${REPO}/releases/latest"

say "Installing to /Applications..."
mkdir -p "$mount"
hdiutil attach "$work/$ASSET" -nobrowse -readonly -quiet -mountpoint "$mount"
[ -d "$mount/Klip.app" ] || die "Klip.app is not in the download."

if pgrep -x Klip >/dev/null 2>&1; then
  say "Quitting the running Klip..."
  osascript -e 'tell application "Klip" to quit' >/dev/null 2>&1 || true
  sleep 2
fi
rm -rf "$DEST" 2>/dev/null || sudo rm -rf "$DEST"
cp -R "$mount/Klip.app" /Applications/ 2>/dev/null || sudo cp -R "$mount/Klip.app" /Applications/

# The build is not notarized yet, so clear the download flag. Nothing else is changed.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

say "Done. Opening Klip."
say "Next: make sure an agent CLI is signed in (for example: kiro-cli login), then click Try a practice task."
open "$DEST"
