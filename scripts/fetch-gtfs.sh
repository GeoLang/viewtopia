#!/usr/bin/env bash
# usage: scripts/fetch-gtfs.sh <url>..., replaces the feeds in data/gtfs with the ones at the urls
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -gt 0 ] || { echo "usage: scripts/fetch-gtfs.sh <url>..." >&2; exit 1; }
mkdir -p data/gtfs
download=$(mktemp -d data/gtfs/.download.XXXXXX)
trap 'rm -rf "$download"' EXIT
number=0
for url in "$@"; do
  number=$((number + 1))
  zip=$download/feed-$number.zip
  curl -fsSL --retry 3 --retry-all-errors -o "$zip" "$url"
  [ "$(head -c 2 "$zip")" = PK ] || { echo "$url is not a zip" >&2; exit 1; }
done
feeds=$(ls "$download")
# itinera reads data/gtfs every minute, so a feed is overwritten before old ones are deleted
mv -f "$download"/*.zip data/gtfs/
for zip in data/gtfs/*.zip; do
  grep -qxF "$(basename "$zip")" <<< "$feeds" || rm "$zip"
done
