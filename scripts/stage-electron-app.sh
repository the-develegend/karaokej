#!/usr/bin/env bash
# Stage production NestJS bundle (packed under resources/karaokej-server).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="$ROOT/dist/electron-app"

log() {
  printf '==> %s\n' "$*"
}

cd "$ROOT"

# Stamp version + build time into the web bundle (Settings → About) and stage folder.
# Prefer an already-set KARAOKEJ_BUILT_AT so dist:win can freeze one timestamp for the whole release.
export KARAOKEJ_VERSION="${KARAOKEJ_VERSION:-$(node -p "require('./apps/desktop/package.json').version")}"
export KARAOKEJ_BUILT_AT="${KARAOKEJ_BUILT_AT:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
log "Build info ${KARAOKEJ_VERSION} @ ${KARAOKEJ_BUILT_AT}"

log "Building workspaces"
npm run build

log "Preparing $STAGE"
rm -rf "$STAGE"
mkdir -p "$STAGE/apps/web"
cp -a "$ROOT/apps/web/dist" "$STAGE/apps/web/"

# The API and its dependencies ship as two bundled files instead of node_modules.
log "Bundling API"
node scripts/bundle-api.mjs "$STAGE"

node scripts/write-build-info.mjs "$STAGE/build-info.json" >/dev/null

log "Stage ready at dist/electron-app"
