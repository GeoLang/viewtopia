# Tools that need the server, and what can move to the browser

2026-12-31, for "Ease of use" item 9. Viewer code: worktree viewtopia-browser-only, aedd9e67. Server code: `origin/HEAD` of each repository as last fetched on this laptop, because the local checkouts are from 2026-12-22.

## Summary

- 50 functions call a server. 11 can move with a crate or library that exists, 13 need code to be written, 26 stay on the server.
- 35 menu tools run in the browser today without any server, and others with a public outside service.
- The browser had raster operations on terrano wasm until 2026-12-30. Commit c44d9488 deleted that panel in favour of the server tool. Moving raster tools back reverses part of that decision, with a second engine beside the server one.
- First five: terrain heights, rasters from local files, raster tools, IFC models, file geodatabases.
- The viewer runs from a plain file server at the root of a host. Under `/<repo>/` it does not start, because every path starts at the root.

How to read the evidence: "tested" means I ran it in a browser on 2026-12-31, "checked" means one request to the outside address. All else is from reading code. No crate was compiled, so every statement that a crate will build for wasm32 is inferred from its dependencies, unless a vendored build or CI shows it.

## 1. What runs in the browser today

| Part | What it does | Package |
|---|---|---|
| topoi | Geoprocessing panel, line and area repair, snapping | `src/toolbox/wasm`, 1.7 MB (0.6 MB compressed), in a worker |
| nubis-statistics | Regression, Moran, LISA, hot spots | `src/toolbox/statistics-wasm`, 0.3 MB, same worker |
| projicio | Coordinate systems, Image Overlay, Survey, import of files in another CRS | `src/overlay/wasm`, 11.1 MB (3.0 MB) |
| jung-classification | Class breaks | `src/features/symbology/class-breaks-wasm`, 30 kB |
| fenestra-sld | SLD import | `src/features/symbology/sld-wasm`, 180 kB (78 kB compressed) |
| nubis-surfaces | Surface from points | `src/features/surfaces/browser/surfaces-wasm`, 357 kB (141 kB compressed), in the worker of the raster tools |
| tiletopia-wasm | IFC page only: read, tile, cut, edit | `src/ifcPage/wasm`, 8.3 MB |
| tiletopia-scan-wasm | Scan page and main viewer: read, place, tile, slice LAS and LAZ | `src/scanPage/wasm`, 11.3 MB (2.9 MB from GitHub Pages, checked) |
| DuckDB with spatial | GeoPackage, Shapefile, FlatGeobuf, GeoParquet, SQL, Convert, SQL cells | npm package and `public/duckdb-extensions`, 14.7 MB compressed on first use (tested) |
| JavaScript | k-means plugin, PMTiles writer, PDF, networks, eight space-time analyses, BCF and IDS of the IFC page (`@ifc-lite`) | npm |

How our crates are packaged: a small `*-wasm` crate with wasm-bindgen, built by `wasm-pack build --target web --release`, and the result committed in the viewer with a README that names the commit. A worker loads it. No Rust is needed to build the viewer. All of them use one thread, and nothing in `src/` uses shared memory.

Menu tools without a server: Draw, Annotate, Bookmarks, GeoJSON Editor, Style Editor, Clip, Model Section without its fill, Heatmap, Shadows, Volume, Statistics, Lighting, Offline, Drone, A11y, Flythrough, Walk, Charts, Split View, Stories, Timeline, Data Table without Rasters, Print Layout, Project file, glTF Models, Vector Tiles, Image Overlay, Geoprocessing, Convert, Tracks without roads, Data Sources, Share Link, Tour, Plugin Manager, Notebooks with SQL.

With an outside service: Buildings and OSM Downloader (Overpass), Weather and Wind (Open-Meteo), Traffic, Photo, STAC Browser, Cesium Ion, Google 3D, Street View and Panoramax, ArcGIS and Open data tabs.

Chat: 41 of the 69 viewer actions need no GeoLang service besides the chat itself. The other 28 are 6 `analysis.*`, `terrain.set_asset`, 3 `dataset.*`, 2 `history.*`, 8 `live.*`, 2 `project.*`, `scenario.compare`, 3 `tileset.*` that pick elements, and 2 `bim.*`. `sql_query` runs in the browser. Every action needs the chat server to be called.

## 2. Functions that call a server

Paths are below `src/`, `features/` left out where it is clear. "crate" means it can move with an existing crate or library, "write" means code has to be written, "server" means it stays.

| # | Menu | Request | Computed by | Why on the server today | Group | Note |
|---|---|---|---|---|---|---|
| 1 | Analysis > Raster tools, first set: hillshade, slope, aspect, reclassify, band index, contours, polygons from cells, rasterize, neighbourhood statistics, zones | `features/rasterTools/rasterOps.ts:277,292` tiletopia `GET, POST /api/v1/raster-ops` | geoplumb over terrano-core, as a job in a child process | Full size rasters, one panel for all ops, result stored in the account | crate | terrano-wasm. All of these are exported today. The viewer had them until c44d9488 (2026-12-30), see section 2 |
| 2 | Raster tools, water and terrain set, with the menu entries Viewshed, Flood, Solar: about 45 more ops | Same route, `features/rasterTools/terrainOps.ts` | geoplumb calls terrano-core functions: `viewshed`, `flood_depth`, `daily_sun`, `flow_accumulation`, `watershed`, `least_cost`, `groundwater` and others | Same | crate | terrano-core. Needs exports in terrano-wasm, and the settings lists that geoplumb-server publishes |
| 3 | Raster tools, image set: k-means, principal components, land cover from examples, accuracy, image objects, texture, pansharpening, fill holes, distance, colour relief | Same route | geoplumb, its own code (`kmeans.rs`, `forest.rs`, `segmentation/`, smartcore) | Same | write | geoplumb does not build for wasm, see section 2. The algorithm files have to go into a crate without its readers |
| 4 | Raster tools, Buildings of an aerial photo | Same route, `building_jobs.rs` | ONNX model of 98 MB on ONNX Runtime | Model size, up to 25 km² of photo | server | 98 MB download for a draft result. ONNX Runtime has a browser build, so it is possible later |
| 5 | Analysis > Profile, Analysis > Section, Terrain Profile plugin, chat `analysis.terrain_profile` and `analysis.cross_section` | `lib/elevationProfile.tsx:39` tiletopia `GET /elevation/profile` | Heights at up to 300 points per request, from SRTM files, in `elevation.rs` | A fixed terrain source with an account limit. Until 2026-12-28 the line went to api.open-elevation.com | write | Little code. tiletopia downloads the SRTM files from the public bucket `elevation-tiles-prod`, and that bucket allows browsers (checked) |
| 6 | Data > Terrain (3D relief) | `lib/mapTerrain.ts:11` `/tiles/v1/terrain/rgb`, `GlobalTerrainPanel.tsx:33,35,70` `/terrain/`, `/terrain/global/`, `/terrain/bundles` | PNG and quantized-mesh tiles from SRTM, Copernicus or uploaded bundles (tiletopia-terrain) | CesiumJS and MapLibre need tiles | write | MapLibre: a `raster-dem` source on the same bucket with `terrarium` encoding. CesiumJS: a height map provider on the same tiles. Uploaded bundles stay on the server |
| 7 | Rasters of a dropped QGIS or ArcGIS project: GeoTIFF, JPEG, PNG with world file, .asc, .flt | `features/gisProject/rasterUpload.ts:18,81` tiletopia `POST /assets`, then image tiles | Tiles, reprojection and project colours (geoplumb, terrano) | Tiles for files of any size | write | geotiff.js, projicio wasm and `raster/renderer.ts` are in the viewer. The missing part draws tiles from a local file and applies the project colours |
| 8 | JPEG 2000 files (project rasters, Assets) | Same upload | excalibur | The same | crate | excalibur-wasm. The only one besides projicio with a wasm build in CI. Its threaded build cannot run on GitHub Pages, the plain build can |
| 9 | Data Table > Rasters, Inspect > values under a click | `features/rasterValues/rasterValues.ts:52` tiletopia `POST /raster-values`, `/raster-statistics` | Cells at points and statistics per polygon (geoplumb, terrano) | The raster is in the account | crate | For a local file: geotiff.js for points, `rasterize` and `zonalStats` of terrano-wasm for polygons. Uploaded rasters stay on the server |
| 10 | Analysis > Surface from points, chat `analysis.surface` | tiletopia `POST /surfaces` only over the limits, `features/surfaces/browser/surfaceRun.ts` | `nubis-surfaces-wasm`, the same crate as in tiletopia | Runs over the limits: 2,000 points for kriging, 1,500 for its variance, 10,000 for the others, about 60 seconds in up to 8 workers | done | 357 kB, 141 kB compressed |
| 11 | Style Editor > SLD import | None, `features/symbology/sldConversion.ts` | `fenestra-sld-wasm`, XML to classes and colours | Done, in the browser | done | 180 kB, 78 kB compressed. The viewer does not call fenestra `POST /sld/symbology` any more |
| 12 | File geodatabase (.gdb), dropped or in a project | `features/gisProject/dataFiles.ts:128` tiletopia `POST /geodatabases/geopackage` | `geoplumb-filegdb-wasm`, gives features as GeoJSON | Done, in the browser | done | Up to 160 MB per layer |
| 13 | Assets: IFC upload, Model Elements tree, properties, property edit, section fill, drawing | `AssetsPanel.tsx:78`, `elements/elementService.ts:147`, `elements/elementEdits.ts:81`, `scene/sectionCut.ts:78`, `scene/DrawingView.tsx:28` | tiletopia-ingest with ifc-lite, tiles and an element table in SQLite | Large models, sharing, versions | crate | tiletopia-wasm. The IFC page already opens, tiles, cuts, edits and saves an IFC with no server. Blocker: the main viewer reads elements by asset id over HTTP, the page from memory |
| 14 | Model Elements: IDS check, issues (BCF), comparison of two versions | `coordination/api.ts:300-498` | Python ifctester for IDS, tiletopia `bcf.rs` and `change_reports.rs` | Issues are shared by a team | crate | Code of the IFC page: `checkIds.ts`, `issues.ts`, `compareModels.ts`. Team issues and stored reports stay on the server |
| 15 | Model Elements: quantities, clash tests, schedule, combined models, alignments, DXF export | `elements/quantities.ts:46`, `clashes/`, `schedule/schedule.ts:54`, `combinedModels/combinedModelsApi.ts:9`, `scene/AlignmentScrub.tsx:30`, `coordination/api.ts:467` | tiletopia-server `groupings.rs`, `clash.rs` (632 lines), `dxf_export.rs` (1,131 lines) | Results shared by versions and guests, long runs | write | The code is in the server crate and reads its database. Low priority |
| 16 | LAS and LAZ to look at | None, `features/localScans` | `tiletopia-scan-wasm`, the same reader as on the scan page | Scans to share or with more than 100 million points | done | 11.3 MB, 2.9 MB compressed, loaded with the first scan |
| 17 | Analysis > Lidar: terrain model, surface model, heights, cleaned, cut and joined scans | `lidar/scanOps.ts:92,97` tiletopia `POST /scan-ops` | nubis-core, terrano for the GeoTIFF | Full scans, results in the account | write | nubis-core reads and writes files by path (`scan.rs`, `scan_cleaning.rs`, `scan_cutting.rs`). It needs byte input, and a limit on points |
| 18 | Assets: other models and splats (OBJ, FBX, DAE, PLY, E57, SPZ, DWG, DXF, LandXML) | `AssetsPanel.tsx:78` | tiletopia-ingest readers | Tiles for large files | crate | tiletopia-ingest is compiled into both wasm crates already. Each format needs an export and a test. DGN: `dgn-read` states that it builds for wasm |
| 19 | Construction > cut and fill | `scene/earthworks.ts:102` tiletopia `/earthworks` | tiletopia-server `earthworks.rs` (642 lines) on LandXML or IFC surfaces | Reads uploaded surveys | write | Code has to leave the server crate |
| 20 | Assets: netCDF voxel grids | `AssetsPanel.tsx:78` | tiletopia `voxels.rs`, netcdf-reader | Tiles | write | Rare. Needs a wasm crate |
| 21 | Analysis > Satellite images | `satelliteImages/imagePeriods.ts:52,56` tiletopia `/image-periods` | geoplumb-server: STAC search, cloud masks, composites | Up to 1 GB of downloads and 15 minutes per run, 8 requests at once | write | Possible for one Sentinel-2 index over a small view, since the image bucket allows browsers. Long periods, trends and radar stay on the server |
| 22 | Analysis > Timelapse and Values over time, Data Sources > Live layer | `lib/geoplumb.ts:88,172,186` geoplumb `/layers`, `/tiles`, `/zonal` | Median of a month of Sentinel-2 per tile | The same | write | Same code as the row above. The PMTiles source of Timelapse needs no server today |
| 23 | Tools > Notebooks, Python cells | `notebooks/jupyter.ts:206,219` Jupyter | Python with numpy, pandas, matplotlib | Python | crate | Pyodide (MPL-2.0). Large download, not measured. Files of the browser have to be handed to Python |
| 24 | Chat tools on layers: buffer and clip, spatial join, Voronoi, clusters, nearest in a straight line, comparison, aggregation, heatmap, regression, Moran | geolang `src/agents/tools/*.py`, about 12 of 46 tools | geopandas and other Python libraries on files the browser uploaded | The tools are Python and read files only | write | Viewer actions over topoi, nubis and DuckDB, as `toolbox.run` is. The model call itself stays on the server. No upload is needed then |
| 25 | Tools > Dashboards | `projects/api.ts:123` ptolemy project state | Storage only | Shared in a project | write | Charts are computed in the browser. Without a project it needs a place in the project file |
| 26 | Map > Fly to place, Actions > Search, address in Route, CSV with addresses | `services/geocode.ts:58,87` geokode | Search in an OpenStreetMap index | Index of a country or the planet | server | The index is too large for a page. Typed coordinates can be read locally, today they are sent to geokode too |
| 27 | Actions > Route by car | `services/route.ts:90` itinera `/route` | Contraction hierarchies on the loaded extract | Road graph: 66 to 134 MB for Toronto alone | server | A public OSRM server is already the fallback |
| 28 | Route by transit | `lib/transit.ts:9-11` itinera `/transit` | Timetable search with live feeds | Toronto needs 590 MB of memory | server |  |
| 29 | Analysis > Travel Time, OD matrix | `lib/travelTime.ts:104,125` itinera `/isochrone`, `/od-matrix` | Search in the road graph | Same graph | server |  |
| 30 | Analysis > Networks: nearest facility, public roads. Data > Tracks: put on roads | `lib/travelTime.ts:161`, `roads/publicRoads.ts:40,74,113` itinera | Closest facility, busiest and cut off roads, map matching | Same graph | server |  |
| 31 | Delivery (Logistics) | `lib/verticals.ts:199` itinera `/delivery/optimize` | Order of stops by road time | Same graph | server |  |
| 32 | Analysis > Raw satellite scene | `rawScenes/rawScenes.ts:58,62` tiletopia `/scenes` | geoplumb: RPC and radar terrain correction | Uploads of up to 4 GB, minutes per run | server |  |
| 33 | Vector files over 50 MB, .geojson.gz | `tilesets/api.ts:110` tiletopia `/tilesets` | tippecanoe, C++ | File size | server | DuckDB and the PMTiles writer of Convert are local and serve smaller files |
| 34 | Assets: storage, hosting, tile keys, RVT, NWC and NWD, CityGML, photo sets | `AssetsPanel.tsx:739-1016`, `lib/userStorage.ts:16` | Tiling jobs, rvt-rs, NwcIO (.NET), OpenDroneMap | Large files, long jobs, sharing | server |  |
| 35 | Tools > Export, cut out a piece, hosted outlines | `Export3DPanel.tsx:128,186`, `modelCuts/cuts.ts:19,43`, `modelCuts/outline.ts:12` | Archives of stored assets | They work on stored assets | server |  |
| 36 | Datasets, Dataset Editor and its Check tab | `listings/listings.ts:40`, `lib/branchFeatures.ts:66`, `datasetCheck/datasetChecks.ts:98-159` ptolemy | PostGIS with branches | Shared, versioned data | server | Geoprocessing has the validity and repair tools for files |
| 37 | Scenario (compare and merge branches) | `scenario/compare.ts:131`, `scenario/mergePreview.ts:55` ptolemy | PostGIS buffers and differences | Shared data | server |  |
| 38 | Networks: save and open | `lineNetworks/savedLines.ts` ptolemy | Storage | Shared data | server | The tracing is computed in the browser |
| 39 | Real Estate, Environmental, Agriculture, Telecom towers, Construction lists | `lib/realEstate.ts:67`, `lib/verticals.ts:34` ptolemy | Search in datasets | Shared data | server |  |
| 40 | Emergency: incidents and evacuation | `plugins/emergency/api.ts:43,70` ptolemy, itinera | Search and routes | Shared data, road graph | server |  |
| 41 | Projects, workspaces, invitations | `projects/api.ts:123` ptolemy | Storage and roles | Accounts | server | Data > Project saves the map as a local file today |
| 42 | Live maps, comments, region watch, sensor feeds, time bar | `live/api.ts:67`, `live/socket.ts:49` agora | Shared document, schedules | Several users at once | server |  |
| 43 | Tools > Collaborate | `store/collaboration.ts:145` tiletopia relay | Messages between users | Several users at once | server |  |
| 44 | Accounts, organisation, access tokens | `auth/store.ts:100-157`, `auth/accountApi.ts`, `auth/accessTokenApi.ts` | Sessions and rights | Accounts | server |  |
| 45 | Chat, sessions, model settings, plans and Run History | `hooks/useSSE.ts:207`, `lib/agentSessions.ts:26`, `SettingsPanel.tsx:225`, `workflow/plan.ts:159`, `runs/runHistory.ts:106` | sibyl, geolang, geodukt | Language model and its keys, long jobs | server |  |
| 46 | Chat upload of a dropped file | `dataSources/uploadToAgent.ts:38` geolang `/upload` | Copy of the file for the Python tools | Python tools read files | server | It shrinks when the chat tools on layers move |
| 47 | Dictation | `speech/dictationSocket.ts:55` Aavaaz | Speech to text | Speech model | server |  |
| 48 | Tools > Indoor | `lib/indoorMaps.ts:110` interiora | Venues, floors, routes indoors | Shared venues | server |  |
| 49 | Data > Field Data | `lib/collecta.ts:56` collecta | Forms and submissions | Devices send data to it | server |  |
| 50 | Open data portals of Toronto and, over http, Canada | `openData/portals.ts:9,17` nginx proxy | Forwards the request | The Toronto portal is reached through nginx | server |  |

### State of the crates

| Crate | Builds for wasm32 | What blocks it |
|---|---|---|
| projicio-wasm | Yes, in CI | Nothing |
| excalibur-wasm | Yes, in CI, one plain and one threaded build | Not vendored in the viewer yet |
| terrano-wasm | It did, the viewer had its build until 2026-12-30. Not in CI | 12 functions left: `applyUnary`, `applyBinary` and `fillSinks` were deleted as unused in f58dbdf. Rayon runs on one thread, and `solar.rs` has a branch for wasm |
| topoi-wasm, nubis-statistics-wasm, jung-classification-wasm | Yes, vendored. Not in CI | Nothing |
| tiletopia-wasm, tiletopia-scan-wasm | Yes, vendored. Not in CI. Need clang | Nothing |
| nubis-surfaces-wasm | Yes, vendored. Not in CI | Nothing. It compiles all of nubis-core, whose readers the optimizer removes |
| nubis-core | Yes, inside nubis-surfaces-wasm | For scans: files by path. Its parallel LAZ reading was not run in a browser |
| fenestra-sld-wasm | Yes, vendored. Not in CI | Nothing. fenestra-core with tiny-skia and png compiles, and the optimizer removes the renderer |
| geoplumb | No, inferred | libjpeg-turbo in C, bundled SQLite, a PostgreSQL client, blocking HTTP, a tokio runtime with threads, memory maps |
| itinera-core, -graph | Not known | Size of the graph, not the code. itinera-osm reads by path |
| dgn-read | Its README says yes | No wasm crate |

A crate without a wasm build in CI can stop building without anybody noticing. Add that step when a crate gets a second user in the browser.

### Limits of a browser

- wasm32 can address 4 GB, and a tab on a phone gets much less. The IFC page refuses meshes over 2.5 GB, the scan page stops at 100 million points, 20 million on a phone.
- terrano has 8 bytes per cell. 4096 × 4096 cells are 134 MB, and an operation with an input, a result and one work raster takes about 400 MB. 8192 × 8192 take 1.6 GB. A limit of 4096 × 4096 for the browser is a safe start, larger rasters go to the server.
- The deleted panel shrank rasters to 1024 cells a side, so its slopes were wrong for fine terrain. A new one must read the full size and refuse what is too large.
- Threads need the headers COOP and COEP. GitHub Pages does not send them (checked) and has no setting for it. A service worker can add them, but the page then has rules for every outside tile server. Plan for one thread in a worker.

## 3. Order

Groups of the website: P is questions about a place, G is GIS and environmental analysis, B is buildings and infrastructure, A is apps and platforms. How often a group meets a tool is my estimate from the website and the menus, there are no usage numbers. Effort: S is a change in the viewer only or one small wasm crate, M is a crate and a new data path in the viewer, L is work in several repositories.

| Rank | What | Rows | P | G | B | A | Effort |
|---|---|---|---|---|---|---|---|
| 1 | Terrain heights: profile, section, relief | 5, 6 | often | often | often | some | S |
| 2 | Local rasters: draw, project colours, values, tables | 7, 9 | some | often | some | some | M |
| 3 | Raster tools up to 4096 × 4096 cells | 1, 2 | some | often | some | rare | M for the first set with viewshed, flood and water, L for all |
| 4 | IFC in the main viewer | 13, 14 | rare | rare | often | some | M |
| 5 | File geodatabase | 12 | some | often | some | some | M |
| 6 | SLD import | 11 | rare | some | rare | some | S, done |
| 7 | Surface from points | 10 | some | some | rare | rare | S to M, done |
| 8 | Scans to look at in the main viewer | 16 | rare | some | often | some | M, done |
| 9 | Chat tools on layers | 24 | often | some | rare | some | L |
| 10 | JPEG 2000 | 8 | rare | some | rare | rare | S after rank 2 |
| 11 | Python cells | 23 | rare | some | rare | some | M |
| 12 | Other model formats | 18 | rare | rare | some | some | S per format |
| 13 | Image tools, lidar products, cut and fill | 3, 17, 19 | rare | some | some | rare | L |
| 14 | Satellite images of a small view, Timelapse | 21, 22 | some | some | rare | rare | L |
| 15 | Dashboards without a project, voxels, clash tests and quantities | 15, 20, 25 | some | rare | some | rare | S, M, L |

### The first five

1. **Terrain heights.** Read the height tiles in the browser for profile, section and relief. It takes the account away from a basic tool, and ranks 3 and the terrain input of Raster tools build on it. The source needs a credit line, see joerd's attribution page. Heights from the browser and from tiletopia differ slightly: the PNG tiles and the SRTM files are two products of one bucket, and an operator can put a finer DEM on the server.
2. **Rasters from local files.** Draw a dropped GeoTIFF and the rasters of a QGIS project without upload, with values under a click. A QGIS project with a raster is incomplete without an account today.
3. **Raster tools on terrano wasm.** Bring the build back, add exports, and keep one panel: a local raster under the limit is computed in the browser, an uploaded or larger one on the server. The settings lists come from geoplumb-server, so store them as a generated file in the viewer, else the two lists drift. Start with the 12 exported functions, then viewshed, flood, fill, flow and basins.
4. **IFC in the main viewer.** The IFC page has the reader, tree, properties, cuts, IDS, issues and comparison. The work is one interface for the element data with two sources, memory and server.
5. **File geodatabase.** It is the usual format of people who leave ArcGIS. The same crate then serves geoplumb, verne and the browser.

### Recommended decision

Say yes to a second engine for raster tools, only for local files under the limit. The cost is two code paths for one panel. The other choice, server only, leaves the largest part of the GIS tools without a function in the viewer without an install.

## 4. The viewer without an install

I served the build of worktree viewtopia-usability with a plain static server that answers 404 for a missing file, in headless Chromium with internet. That build is from 2026-12-31 10:16, so it has QGIS and ArcGIS projects, and not yet the open data tab, the dark start page, statistics and walking.

### At the root of a host (tested)

- The viewer starts, with the OpenFreeMap basemap. A QGIS project with two GeoJSON files opens with "2 of 2 layers are on the map". A shapefile is imported through DuckDB.
- Requests that fail at start: `/api/v1/health`, `/tiles/v1/health`, `/agora/health`, `/agent/health`, `/speech/health`. The first four are repeated every 30 seconds. The header shows a red "4 SERVICES DOWN".
- The welcome card says that uploads and chat need an account and offers to create one. The login form then says "The sign-in methods could not be read: The server has no such entry."

| Control | What a visitor sees |
|---|---|
| Fly to place, Search | "Geocoding failed place search answered HTTP 404" |
| Route | The same text, also for typed coordinates, so the public OSRM fallback is never reached |
| Data > Terrain | "Platform terrain enabled" in green, no relief, every tile 404. This is a defect with a server too, when the tiles are missing |
| Dataset Editor, Networks, Datasets | "ptolemy GET /datasets failed with 404: not found", for Datasets with the address of the search |
| Run History, Timelapse | "The pipeline runner answered HTTP 404", "the layer list came back HTTP 404" |
| Raster tools, Viewshed, Flood, Solar, Surface, Satellite images, Lidar, Raw scene, Assets, Export, Indoor, Field Data, Collaborate, Model Elements | "Sign in", which leads to the login form that cannot work |
| Scenario, Travel Time, Section, Profile, Region Watch, Dashboards | Open as usual and fail or stay empty on use (use not tested) |
| Live, Share, Chat, Log in | Shown in the header, no function |

### Under `/<repo>/` (tested, and read)

Nothing starts: the scripts are requested from the root of the host and answer 404. The page stays empty, and the newer start page says that it could not be loaded. Setting `base` in Vite repairs the bundle, as the scan page shows. These addresses are written out and need the base too:

- `offline/network.ts:62` `/manifest.json`. On a 404 the viewer takes itself for offline. Tested: "You are offline, and place search needs a network connection." The basemap still loads, so the cause is hard to see.
- `offline/appShellWorker.tsx:13` `/sw.js`, and `navigateFallback` in `vite.config.js`.
- `duckdb/worker.ts:15` `/duckdb-extensions`. Without it DuckDB loads spatial from extensions.duckdb.org.
- `hooks/basemapTiles.ts:218` `/basemaps-assets`, `overlay/grids.ts:9` `/grids/`, `onboarding/FirstRunOverlay.tsx:17` `/demo/`.
- `vite.config.js:73` replaces the text `/cesium/Cesium.js`, which changes with the base.
- `index.html:7` and `start_url` in `public/manifest.json`. Its two icons do not exist in `public/`.
- Links made for others: `live/api.ts:336,356`, `projects/sharing.ts:24`, `plugins/export-map/index.tsx:147`. Only the last one matters without a server.

All pages of `<org>.github.io` are one origin, so saved data and the IndexedDB of the viewer are shared with every other page of the organisation.

### Size

| Step | Compressed |
|---|---|
| First visit, without map tiles | 4.4 MB, of it 1.8 MB CesiumJS although MapLibre is the first map |
| Service worker, in the background | 9.1 MB, 381 files. Calculated, the test had it switched off |
| First import of a project or a file with a CRS | 3.0 MB, projicio |
| First GeoPackage, Shapefile or SQL | 14.7 MB, DuckDB with spatial |
| Whole folder | 176 MB, 50 MB compressed |

GitHub Pages allows a site of 1 GB and about 100 GB of traffic a month. At 13.5 MB that is about 7,400 first visits a month, and about 3,200 when each one also imports a shapefile. Pages compresses wasm files (checked). It must not be used as a commercial service, a demo page of an open source project is a different case, and the owner decides that.

### Terms for a public page

- **OpenFreeMap** (Liberty, Bright, Positron, Dark): free, no key, no limit, credit required. It is the default and fits. Offline downloads are limited to 3,000 tiles and 50 MB each, compare that with the Offline panel's 200 MB.
- **tile.openstreetmap.org**: allowed with a visible credit and a Referer, no guarantee, may be blocked. Without a Carto key the 2D tab and the CesiumJS globe draw it for every vector basemap, so it is not only an option in a list.
- **OpenTopoMap**: CC-BY-SA, light use. It asks for a credit with OpenStreetMap, SRTM and CC-BY-SA, the viewer shows only "© OpenTopoMap".
- **Esri World Imagery**: used without a key. I could not read its terms. Leave it out of the public page until somebody has.
- **Carto**: the key is in the built JavaScript of a public page. Build without it.
- **Basemap Catalog plugin**: 30 providers, several with keys. Not checked one by one.
- **Open-Meteo** (Weather, Wind): the free address is for non-commercial use only. This also applies to the product as it is.
- **OSRM demo server**: publicly accessible use with credit, access can be withdrawn. **Overpass**: about 10,000 requests a day per user. **Nominatim** or **Photon** for place search: both allow browsers (checked). Nominatim's limit is one request a second for the whole site. Photon's terms were not read.

### What `tests/e2e/backend-absent.spec.js` covers

Four tests: the header names the four services, a layer with failing tiles has a retry button, a refused dataset commit is shown once and dropped, a chat message names the missing agent.

- It opens no server panel without a service, imports nothing, and has no test under a sub-path.
- It breaks the connection, GitHub Pages answers 404. The texts differ: 404 does not count as unreachable in `offline/backends.ts`, so visitors get raw status numbers.
- It covers `/api/v1`, `/tiles`, `/agora` and `/agent` only. `/api/geocode`, `/api/route`, `/api/transit`, `/plumb`, `/ogc` and `/speech` go to the proxy of the dev server.

### What the static build needs

1. One build setting for "no server", known at build time, and the base path.
2. Without a server: no health requests, no Live, Chat and Log in, no welcome card about accounts, no upload to the chat.
3. One field in `components/toolMenus.ts` that says which service a tool needs. The menu hides those tools, or shows them under "With your own server" with a link to the quick start. The command palette and `panel.open` read the same field.
4. Route takes typed coordinates without place search.
5. A test that opens every remaining tool from a static server under a sub-path and fails on any request to a service path.

A good address is `/viewtopia/app/`, beside the IFC and scan pages that `docs.yml` publishes. A comment in that workflow says not to deploy the app, so it has to change.

## 5. Not verified

- No crate was compiled for wasm32, and no operation was timed on one thread.
- The static test did not run the service worker, a phone, Safari or Firefox, the CesiumJS globe or a real QGIS project. The one GeoPackage I tried was read and refused with "no feature has a valid longitude and latitude", so no GeoPackage was seen on the map.
- The numbers of ranks and efforts are estimates.
- Row 18: FBX, E57 and DWG are compiled into the wasm crates, no page opens them today.
- The terms are summaries of pages read on 2026-12-31, not legal advice.
