#!/usr/bin/env bash
# usage: scripts/package-release-bundle.sh <version>, writes geolang-platform-<version>.tar.gz
set -euo pipefail
cd "$(dirname "$0")/.."
bundle=geolang-platform-$1
mkdir -p "$bundle/scripts" "$bundle/data"
cp docker-compose.platform.yml docker-compose.release.yml "$bundle/"
cp -r deploy "$bundle/deploy"
# seed-parcels.mjs imports ptolemy-seed.mjs and platform-token.mjs
cp scripts/fetch-osm-extract.sh scripts/fetch-gtfs.sh scripts/platform-token.mjs \
  scripts/ptolemy-seed.mjs scripts/seed-parcels.mjs "$bundle/scripts/"
cp release-bundle/README.md release-bundle/.env.platform.example \
  release-bundle/geolang.env.example "$bundle/"
tar czf "$bundle.tar.gz" "$bundle"
rm -r "$bundle"
