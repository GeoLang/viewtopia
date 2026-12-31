#!/usr/bin/env bash
# usage: scripts/package-release-bundle.sh, writes geolang.zip
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
platform=$work/geolang/platform
mkdir -p "$platform/scripts" "$platform/data"
cp release-bundle/geolang.py release-bundle/README.md LICENSE "$work/geolang/"
cp docker-compose.platform.yml docker-compose.release.yml release-bundle/setup.html release-bundle/geolang.env.example "$platform/"
cp -r deploy release-bundle/samples "$platform/"
# seed-parcels.mjs imports ptolemy-seed.mjs and platform-token.mjs
cp scripts/fetch-osm-extract.sh scripts/fetch-gtfs.sh scripts/platform-token.mjs \
  scripts/ptolemy-seed.mjs scripts/seed-parcels.mjs "$platform/scripts/"
node scripts/fetch-ifc-sample.mjs
cp ifc/public/samples/duplex.ifc "$platform/samples/sample-building.ifc"
curl -fsSL --retry 3 --retry-all-errors https://download.geofabrik.de/index-v1-nogeom.json |
  jq -c '(.features | map({key: .properties.id, value: .properties.name}) | from_entries) as $names
    | [.features[].properties | select(.urls.pbf)
      | {name: (if .parent then "\(.name), \($names[.parent])" else .name end), url: .urls.pbf}]
    | sort_by(.name)' > "$platform/regions.json"
rm -f geolang.zip
(cd "$work" && zip -qrX - geolang) > geolang.zip
