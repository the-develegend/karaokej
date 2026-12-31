#!/usr/bin/env bash
# Build Karaokej Windows NSIS installer from WSL (requires wine for electron-builder).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

bash scripts/bump-release-version.sh

# One timestamp for the whole release (installer + Settings About).
export KARAOKEJ_BUILT_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
export KARAOKEJ_VERSION="$(node -p "require('./apps/desktop/package.json').version")"

bash scripts/patch-electron-builder-linux-nsis.sh

bash scripts/fetch-vendor-win.sh
bash scripts/stage-electron-app.sh

npm install -w karaokej-desktop
npm run build -w karaokej-desktop
npm run pack -w karaokej-desktop

echo ""
echo "Installer output: release/Karaokej-Setup-*.exe"
echo "Test the full installer on a Windows PC (not under WSL)."
