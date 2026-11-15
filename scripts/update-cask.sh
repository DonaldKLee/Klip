#!/bin/bash
# After uploading Klip-arm64.dmg to the release v<version>, point the cask at it:
#   scripts/update-cask.sh 0.1.1
set -euo pipefail
v="${1:?usage: update-cask.sh <version>}"
cask="$(dirname "$0")/../homebrew/klip.rb"
sha="$(curl -fsSL "https://github.com/DonaldKLee/Klip/releases/download/v${v}/Klip-arm64.dmg" | shasum -a 256 | cut -d' ' -f1)"
sed -i '' -E "s/^  version \".*\"/  version \"${v}\"/; s/^  sha256 \".*\"/  sha256 \"${sha}\"/" "$cask"
echo "Cask now at ${v} (${sha}). Copy it to Casks/klip.rb in DonaldKLee/homebrew-klip and push."
