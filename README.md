# ViewTopia

[![CI](https://github.com/GeoLang/viewtopia/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/viewtopia/actions)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)

ViewTopia is the GeoLang web viewer. It brings a Cesium globe, MapLibre and
Leaflet maps, browser-based analysis tools and an agent that can drive the map
into one app.

## Open your QGIS and ArcGIS projects

Drop a QGIS project, an ArcGIS Pro project or map, or an ArcGIS Online web map on the map, together
with its data files. Layers have their colours, classes and labels, and a report lists what was not
carried over. See [what is read from a project](docs/reference.md#projects-of-other-gis-programs).

## Self-hosted preview

Download [geolang.zip](https://github.com/GeoLang/viewtopia/releases/latest/download/geolang.zip),
unpack it and run `geolang.py`. It opens a setup page that starts all GeoLang services in Docker,
see the [quick start](https://geolang.github.io/quick-start/) and the
[README of the zip](release-bundle/README.md). [Feature status](docs/FEATURES.md) describes the
current source tree.

## Requirements

For frontend development, use the current Node.js 22 release used by CI, the
pnpm version pinned in `package.json`, and a browser with WebGL2. See the
[full requirements](docs/reference.md#requirements) for building the platform
from source.

## Quick Start

From a checkout with pnpm enabled:

```sh
pnpm install
pnpm run dev
```

Open `http://localhost:5173`. The viewer can start on its own. A running
platform stack on port 5174 adds the backend services.

Try a local layer from the checkout. Save the file below and drop
`example.geojson` onto the map. It adds a Monaco layer and zooms to the point
if it is outside the current view.

```sh
cat > example.geojson <<'EOF'
{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"name":"Monte Carlo"},"geometry":{"type":"Point","coordinates":[7.4264,43.7397]}}]}
EOF
```

## IFC page

`pnpm dev:ifc` serves the browser-only IFC page in `src/ifcPage/`, and `pnpm build:ifc` builds it into `dist-ifc`.
Its wasm comes from tiletopia's `scripts/build-wasm.sh`. Raise `READ_ANSWER_VERSION` in `savedModels.ts` when
`ReadAnswer` changes, so models saved in a browser are read again from their IFC.

## Scan page

`pnpm dev:scan` serves the browser-only lidar scan page in `src/scanPage/`, and `pnpm build:scan` builds it into
`dist-scan`. Its wasm is tiletopia's `tiletopia-scan-wasm` crate, built by the same `scripts/build-wasm.sh`.

## Static viewer

`pnpm build:static` builds the viewer without a server into `dist-static`, for files, IFC models and QGIS or ArcGIS projects.
Any file server can serve it under any path, see the [reference](docs/reference.md#static-viewer).

## Documentation

- [Features and status](docs/FEATURES.md)
- [Windows setup](docs/reference.md#developing-on-windows) and [full platform from source](docs/reference.md#full-platform-from-source)
- [Collaboration](docs/reference.md#collaboration-guide), [embedding](docs/reference.md#embedding) and [plugin development](docs/plugins.md)
- [Architecture](DESIGN.md) and [GitHub Pages](https://geolang.github.io/viewtopia/)

## License

AGPL-3.0-or-later, see [LICENSE](LICENSE).

Copyright (C) 2026 Grok Image Compression Inc.
