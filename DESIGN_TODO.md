# GeoLang — Planned Work (DESIGN_TODO)

> Whole-platform backlog for the shipping plan in [DESIGN.md](DESIGN.md).
> Status keys: `[ ]` todo · `[~]` in progress · `[!]` blocked.
> **Open work only** — a completed item is deleted; durable design knowledge folds
> into DESIGN.md's current-state sections, dated history goes in per-repo changelogs.
> **An advertised feature that is not implemented is captured here as an open
> item.** Rewording the doc is the fallback, for a claim nobody intends to build.
> Ranked 2026-08-21 against the DESIGN.md goal: ship the viewer, the agent, and
> the services that make a shared map, not more surface. Pick from **Do next**.
> Do not start at a parked item.
> Last brought current: **2026-12-17**.
>
> Verify an entry against the code before working it, and do not trust the
> mechanism it names. Three items in this file were already closed when someone
> went to work on them, because the entry named a mechanism that no longer
> existed.

---

## Build day, 2026-12-23 to 2026-12-24

Owner call 2026-12-23: build functionality and close open items with many agents for a day. Items
below were parked under **Wait for demand** or listed elsewhere in this file. One worktree per track,
`.worktrees/<repo>-<track>`, one gate per repo, then a push. Tags, publishing, paid model runs and AWS
stay with the owner. An entry is deleted when its track is pushed.

First wave:

- [ ] `audit` read-only: four bug reviews of the code pushed since 2026-12-17. Confirmed bugs get a fix.

## Ease of use, owner 2026-12-31

Approved, in this order, for the release after 0.8.0. An item is done when a browser test on real files shows it.
The owner approved items 2 to 6 on 2026-12-31, after a comparison with TerriaJS.

2. [ ] **Open data portal search,** what is left: OpenDataSoft's catalogue lists many datasets that its portals no longer have, so
   it is not searched. France (`data.gouv.fr`), the UK, Australia and data.gov have other search addresses or refuse browsers.
   The files of the humanitarian portal (HDX) refuse browsers. An ArcGIS file geodatabase of a portal is not listed.
3. [ ] **Layers of a service address,** what is left: a date picker for WMTS layers with dates, WFS 1.x, ArcGIS map services
   without tiles as images (they are read as features), and WMTS in imported projects. The count of a very large WFS layer
   can take a minute before the message to zoom in.
4. [ ] **Walking on the globe,** what is left: a touch screen can stand and look but not walk. Walking on a photogrammetry mesh
   and inside a model on the globe was not tried. The public Frankfurt I3S mesh opens with no sublayers and no error.
5. [ ] **Clipping box,** what is left: vector tilesets, voxel grids and Google's 3D tiles have no box. By reading only, a switch of
   the renderer drops the box and the sections. On a tiletopia model each face of the box makes its own request for the cut.
   A real point cloud, the `/ifc` page and a touch screen were not tried.
6. [ ] **Statistics of offices,** what is left: Eurostat allows its region outlines (NUTS) for non-commercial use only, and no free
   source was found. They stay, with the notice above Add to map (owner 2026-12-31). OECD regions are not drawn. UNICEF has no stated data licence, Statistics Canada and the ECB answer in
   XML only, the World Bank allows browsers on its JSON address only. The Australian, BIS and ILO servers refused the test.
7. [ ] **Layer list in drawing order,** what is left: on the globe, services and images are always beneath features, and
   overlapping features have no order. That needs ground-clamped polygons with separate outlines. Dragging on a touch
   screen and a live map in two browsers were not tried. By reading only, a basemap change on the globe drops draped images.
9. [ ] **As much as possible in the browser alone,** owner 2026-12-31: whatever can be computed locally is computed locally, and
   the server is for what the browser cannot do, such as accounts, sharing, large files and long jobs. The list of every tool
   that needs a server, why, and the order to move them is in [docs/browser-only-plan.md](docs/browser-only-plan.md). IFC files
   are done, [docs/ifc-in-viewer-plan.md](docs/ifc-in-viewer-plan.md). Open in them: the Upload button was not tried against a real server, only its fields, nor the BCF in another program. A place changed right before a reload can be lost. File geodatabases are done. Open in them: the
   layers of a project are opened without a look at their size, so several large ones can fill the memory of the tab. Domains show codes, relationships are not
   read, the layers are no SQL tables, and Firefox, Safari and the globe were not tried. tiletopia's `/geodatabases/geopackage`
   has no caller left here. Raster files and 16 raster tools are done. Open in them: cells that are not
   square and rasters in degrees go to the server, which regrids them, table statistics do not read local rasters, and local
   layers are not saved in projects. Six of the tools use several cores. Open in that, with the measurements in
   [docs/browser-speed-plan.md](docs/browser-speed-plan.md): kriging and viewshed in several workers, WebGPU, overviews in the results,
   whose drawing now takes as long as the tool, and a limit above 4096 x 4096. Phones, Firefox and Safari were not measured. geoplumb has a second copy of the band math and gdaldem code of terrano. Terrain heights
   are done. Open in them: profiles read no finer terrain of the server, relief in MapLibre is not corrected for the Arctic, and
   heights can be off by up to 70 m where a tile mixes ArcticDEM with another source.
   Surface from points is done. Open in it: a result of the browser is not stored in the account, and Firefox, Safari and
   phones were not tried.
   LAS and LAZ scans in the main viewer are done. Open in them: slices are on the scan page only, a scan placed by hand cannot
   be moved afterwards, the Upload button was not tried against a real server, and Firefox, Safari and phones were not tried. With `pnpm dev`, here
   and on the scan page, colouring by height stops the globe and the other colours are wrong: our CesiumJS patch changes
   the files of the build only.
   The viewer without an install is at <https://geolang.github.io/viewtopia/app/>. Open in it: a try in Safari, on phones and
   with an ArcGIS project.
10. [ ] **Images for ARM,** see "Self-host preview release, follow-ups".

## Digital twin platform, owner 2026-12-31

The goal is to match the paid Terria Platform (<https://terria.com/platform/features>), not only the open source TerriaJS.
Approved in this order, after the items of "Ease of use" that are in work are merged.

The design and the owner's decisions for items 1 and 2 are in [docs/twin-page-plan.md](docs/twin-page-plan.md), built in the
order of its slices.

1. [ ] **Published catalogue.** An organisation arranges its layers, services, portals and files in folders with descriptions,
   and visitors browse them and add them to the map. Project members have it since 2026-12-31 (slice 1). Open in it: a live
   feed cannot be an entry, two entries of one source with different styles count as the same layer, and an ArcGIS layer
   added by another member of a live map is not recognised. A row of a portal does not show that it is on the map already. Not
   tried on real servers: imagery assets, WFS, WMTS and ArcGIS entries, and a dataset over 50,000 features.
2. [ ] **Public twin page**, what is left: a sample page on the website (slice 6). Many CSV files of Toronto have their positions in a `geometry`
   column with GeoJSON in it, which the CSV import does not read.
3. [ ] **CSV coloured by area**, what is left: accents of files saved as Windows-1252, `.tsv` files, the headers Breitengrad and
   Längengrad, and chart files of Destatis, whose title line becomes the header. Coordinates with exactly three decimals in
   every row, such as 48.449, are read as thousands in files with semicolons. SQL's `read_csv_auto` does not use the new
   reading. Not tried with real files: tabs, and an address lookup in a file with semicolons.
4. [ ] **Live feeds in standard formats**, what is left: feeds that refuse browsers (MBTA, King County, OVapi, TransLink
   Queensland) need a forwarding rule for each agency, keys in request headers, MultiDatastreams, route names, a chat action,
   and a colour by value where the datastream names differ per station. Not tried: the 2D map, and a live map between two
   browsers.
5. [ ] **Catalogue servers (CSW)**, what is left: a pasted address is not saved, and CSW 3.0 is not read. Germany, Wallonia,
   Norway, Sweden and Finland answered a script and were not searched in the viewer. Servers that need XML filters
   (pycsw, Esri) were tested with recorded answers only.
6. [ ] **Underground view**, what is left: a depth for points and areas, pipes with a different depth at each end, and a chat
   action. Not tried in a real browser: sections and BIM mode with see-through ground, split panes, phones. Feature labels
   are probably hidden while the camera is underground.

A hosted service with support is part of what Terria sells. The hosted preview is paused since 2026-10-01, and starting it again
is the owner's decision.

## Import of projects from other GIS programs

Built on 2026-12-31 in `src/features/gisProject/`, see "Projects of other GIS programs" in `docs/reference.md`. Open:

- [ ] ArcGIS 3D scenes: point clouds, 3D points such as trees, and local scenes are left out. The terrain of a scene is not
  saved with the map, so its buildings float above the flat globe when the map is opened again. Read the terms of use before
  one of Esri's scenes is used as a public demo.
- [ ] ArcGIS tab: private items, which need each organisation to register ViewTopia for sign-in.
- [ ] Rasters: ArcGIS classes named by a column of the raster's table (`.vat.dbf`), hillshades, contours, and rasters
  inside a GeoPackage or a geodatabase.
- [ ] Labels with rules or expressions.
- [ ] Symbol sizes in map units or by a column, QGIS SVG markers and ArcGIS proportional symbols. An imported SLD has no
  sizes, because fenestra's reader returns colours only.
- [ ] WMTS by its capabilities, vector tile styles and ArcGIS map image services.
- [ ] Not compared with a picture from QGIS or ArcGIS Pro. No `.aprx` with vector layers was found to test with.

## Audit 2026-12-17, proposed work

Nine read-only audits covered the 28 repos. Nothing was built or run. The reports, with the
trigger and fix for each finding and a list of what was not read, are in
`/home/aaron/tmp/geolang-fix/audit-2026-12-17/`. The names in brackets are the report and its
finding number.

Groups 4 and 5 were each read a second time in the code, except where an entry says
unconfirmed. Size: S is small, M is medium, L is large.

### 5. Release and CI

- [ ] **Turn on Renovate automerge** for grouped minor updates, with CI as a required check. 20 pull
  requests were open on 2026-12-23, most waiting for the minimum release age. M [deploy 12]

The low findings are only in the reports.

### 7. Owner calls, 2026-12-17

- [ ] **geolang: score the evals before the next tag.** The chat evals for `spatial_autocorrelation`
  and `plan_transit_trip` and viewer tasks 95 and 96 have never run, and the descriptions of nine
  other tools were shortened. `compare_layers` and `ptolemy_query` are offered in viewer chats, so
  also check tasks 19, 20, 21, 30 and 31, where a viewer action does the job.

## Follow-ups from the cargo-deny advisory fixes

`cargo deny check advisories` passes in all 22 repos. The survey is
`/home/aaron/tmp/geolang-fix/scratch/deny-survey.sh <log dir>`, summarized by
`scratch/deny-summary.sh <log dir>`.

## projicio follow-ups

- [ ] At the next PROJ update, pull the items in GeoLang/projicio#52.
- [ ] The licence choice is on hold.

## Follow-ups from the 2026-12-03 documentation audit

- [ ] **TileTopia imagery is pending a release.** The published
  `ghcr.io/geolang/tiletopia:latest` image accepts the example TIFF
  upload but returns 404 for `/api/v1/assets/{id}/imagery/tilejson.json`.
  The v0.4.4 tag predates the imagery router added in `6bea7f7`. Verify
  the GeoTIFF example against the first image that carries the imagery API.

## Demo hardening

Goal: a signed-up demo user cannot spend the budget, take the service from
others, or damage shared state. What is in place is DESIGN.md §2.9. Finding
numbers refer to `/home/aaron/src/GeoLang/demo-review-2026-09-24.md` (not in
any repo).

- [ ] residuals, in priority order: ptolemy's `migrate` and admin CLI
  commands run with no statement
  timeout by choice, and a slow realtime client drops chat lines past 32 unread.
- [ ] F17 and F18, once the preview runs: check a ptolemy topology create, an
  upload and chat with the new Bedrock key. Then deactivate the old Bedrock key.
- [ ] F17 leftovers, each low:
  - ptolemy `PgStore::create_dataset` still writes external columns with no
    probe. No caller passes one.
  - ptolemy's H3 and 3D routes now read external datasets on the external
    pool, untested because CI has neither extension.
  - nothing stops an operator pointing `PTOLEMY_EXTERNAL_DATABASE_URL` at
    the main role. The load workflow does exactly that.
  - the extension list in `database_secret_refresh.tf` copies ptolemy
    migration 015 and has to follow it by hand.
- [ ] not done after the F17 and F18 push:
  - the load test and the golden path have not run locally against the
    stack with the geodukt caller roots and ptolemy's external pool
    change. CI is green on all five commits, the golden path on 46ecf5a5
    included.
  - external datasets are off on the platform compose stack and the
    preview, neither sets `PTOLEMY_EXTERNAL_DATABASE_URL`. Turning them
    on needs a SELECT-only role, and on Aurora a `GRANT CONNECT` since
    PUBLIC connect on the `ptolemy` database is revoked.
  - the image does not pin pyogrio, and the `GPKG:` path prefix is tested on
    the GDAL that CI installs, not the image's. The nightly covers `GeoJSON:`.

## Geokode planet index

- [ ] rebuild the planet index from geokode 5a3b4b7 or later on hercules, so "Mont Blanc"
  finds the mountain. Then run `geokode-queries.sh` in `/home/aaron/geokode-data`.
- [ ] no OSM diff updates. The index cannot be changed in place. Keep the planet PBF on
  hercules, apply diffs with `osmium apply-changes`, then rebuild. Not tested. Today
  a refresh is a full 95 GB planet download and a
  20 minute build on a box with 40 GB RAM and 110 GB disk (a spot
  `r6i.2xlarge`, the scripts are in `/home/aaron/geokode-data/`), then a
  new `geokode_index_version` and an apply.

## Doc sweep 2026-09-23, code defects found

Every README and Pages site was checked against the code and pushed. The
defects the sweep found were fixed or deleted on 2026-09-23, see each repo's
CHANGELOG. What is left:

Rollout pending, owner-run:

- [ ] re-score the viewer eval on gpt-oss from geolang master. The 0.92
  baseline (20260922T192650) is not comparable any more: the harness sent
  false "<param> is required" follow-ups on nearly every task (fixed in
  evals/viewer_replies.py), the system prompt gained one line per hidden
  tool, and seven catalogue parameters were renamed from `name`. The
  commands are in the 2026-09-23 handoff and need the owner's security-group
  change, and the preview is paused, so it has to resume first. Sign up a
  fresh eval user per sweep, one user's outputs carried between tasks.

Decisions:

- [ ] the demo wake function URL is public and CORS stops only browsers, so a
  script posting every thirty minutes keeps the preview up at about 5.50 USD
  a day.
- [ ] a deal is invisible to agora live-link guests, who have no project.
  Covering them means a `deals` namespace in agora synced through
  `documentBridge`, about the size of the feature again.
- [ ] aavaaz refuses every tool token. The alternative is accepting one with
  an aavaaz scope, as agora does, and no such scope exists.

Found while fixing, small:

- [ ] viewtopia: with 96 busy loops on 16 cores, six render-heavy unit tests
  in raster-cog-panel and settings-panel pass the 15 s test timeout. All pass
  at 32 loops. A profile shows React and Mantine development rendering and
  `getByLabelText` walking the whole jsdom tree, no single fault.
- [ ] tiletopia: orthometric LAS heights are still off by the geoid
  undulation, no geoid grid ships (TODO in crs_detect.rs).
- [ ] collecta: `DROP TABLE IF EXISTS sync_queue` on startup has not run
  against a database that still holds the old table.
- [ ] tab-to-leaflet fails one run in three on the model itself, the catalogue
  already maps leaflet to `view.set_tab`.

Em dashes sit in Rust comments and crate docs across most repos, about 230 files.

### Claims the sweep removed or marked not built

Each was in a README or on a Pages site and the code does not do it. Build one
only when a user asks for it. Items already listed above are not repeated.

- [ ] viewtopia: recording map operations into a notebook, a Hata propagation
  model for telecom coverage (it is a radius or radio-horizon footprint plus a
  terrain viewshed), and a FEMA flood zone overlay in real estate.
- [ ] geolang: `geopandas_api` running arbitrary GeoPandas.
- [ ] ptolemy: k-means for `similarity/cluster` (it is `ntile` over cosine
  distance to the mean embedding), TopoGeometry support, edge and face
  adjacency queries, and a Helm chart that runs an in-cluster postgres.
- [ ] tiletopia: the viewer commands `set_view`, `add_marker`, `classify`,
  `add_geojson`, `set_time`, `clear_entities` and `screenshot`, which exist in
  neither geolang nor viewtopia. CityJSON tiling, which the upload route does not
  accept. Cesium for Unity compatibility, dropped as unverified.
- [ ] terravista: a configurable off-route threshold (50 m is hard-coded),
  continuous zoom interpolation, a pitch gesture and pitched drawing, a
  `_destroy` per opaque pointer (only `tv_map_destroy` and `tv_string_free`),
  `TV_GESTURE_ZOOM`, `_ROTATE` and `_PITCH` results (never returned), and the
  offline vector store and TVPK packages over FFI (Rust API only).
- [ ] jung: the full Mapbox GL expression language and drop-in style
  compatibility (a listed subset), data-driven values for any property, a
  real map projection in the Vello renderer (a linear bbox mapping), and DEM
  processing.
- [ ] panoptes: "pure Rust" (ONNX needs a system ONNX Runtime), and a CLI path
  to the ONNX detection engine (the library has it, no command reaches it).
- [ ] collecta: glob patterns in the pattern constraint. It takes one leading
  or trailing `*`, otherwise an exact match.
- [ ] interiora: full multi-floor support, reworded to what the code does.

Comparison tables removed because nobody here can source the competitor side:
itinera against OSRM, Valhalla and GraphHopper, fluvius against Kafka Streams,
Flink and GeoEvent, geogit's Kart column, and viewtopia's price, web-based and
QGIS download rows, and tiletopia's Mapbox, Google Maps, Bentley iTwin,
Trimble Clarity and Potree columns. The dropped tiletopia cells claimed Google
Maps and Bentley iTwin serve 3D Tiles point clouds, Bentley iTwin has presence,
chat and 3D annotations, and Potree is self-hosted, open source and has no REST
API.

## Doc audit 2026-09-02, findings to address

README.md and docs/index.html in every repo were compared against the code on
2026-09-02 and edited in place, uncommitted. Open items only, an item is
deleted when it is done.

## Self-host preview release, follow-ups

The 0.x preview shipped 2026-09-16: every platform repo publishes
`ghcr.io/geolang/<repo>:<tag>` on a `v*` tag, viewtopia's release carries the
`geolang.zip` bundle, and the golden path passed 35 of 35
against a stack pulled from those images alone. Pins live in
`docker-compose.release.yml` and are bumped by hand per release. Open:

- [ ] **Quick start, owner 2026-12-30: as point and click as possible.** `release-bundle/geolang.py`
      opens a setup page that installs and starts everything, and `quick-start/` on GeoLang.github.io
      has a first task for each user group. Left: try both on Windows and macOS.
- [ ] **Images for ARM.** All images are amd64 only, so Macs with Apple Silicon emulate them. Not tried.

- [ ] **Upgrade test has only run backwards.** `scripts/upgrade-test.sh
      <old_image> <new_image>` writes a dataset, branch and features through the
      old image, restarts on the new one, and checks the migration version rose
      and the reads match. Passes from a ptolemy built at v0.1.0 to master
      (2026-09-22). The next release runs it forwards on the new pins, and agora
      once it has a second tag.

## First user, 2026-12-22

Owner call 2026-12-22: nobody uses the platform yet, so the goal is one site-selection
consultant who comes back without being asked. The path: they upload candidate sites, ask
for a ranking in plain English, and get a shared map and a report. Feature work continues
in the week of 2026-12-22.

2. [ ] Resume the hosted preview, then make the F17 and F18 checks under
     **Demo hardening**.
3. [ ] Run the whole path on the preview with a real candidate list, and fix what stops it.
4. [ ] Send five of the twenty emails under **First vertical: commercial site selection**,
     each with a map of that consultant's market, and offer to run their next project free.

What happens next depends on the replies. They return unprompted: charge for hosting. They
want the maps but not the tool: sell reports or data, the first evidence for the
marketplace. No replies: try another kind of user.

## Do next

Ordered 2026-08-30, hosting excluded.

0. **Weak eval tasks, per-task transcript work.** The standing baseline is
   `cloud:openai.gpt-oss-120b` on the preview, 0.92 over 76 tasks
   (20260922T192650), and weakness is read off that profile. `evals/viewer/tasks`
   has 93 tasks, and the re-score is pending under **Doc sweep**. The 0.82
   `local:Qwen3.5-35B-A3B` baseline (20260901T004124) and the Qwen3.8 sweep
   (0.87, 20260902T000529) are comparisons only. Hercules was shut down on
   2026-09-24 and answers ssh again since 2026-11-03. Whether its resident eval
   stack and the Qwen3.5 model are still there is unverified. Still weak, cause
   read from transcripts:
   - scenario-compare-within-25-metres and find-before-flying: the task
     prompt and the `find_feature` reads fixture were fixed in geolang
     5ad6d5c (2026-09-16), unscored until the gpt-oss re-score. If either
     is still weak after it the cause is the model, not the task.
   - dataset ids: the model writes `road_network` or `ds_roads` for Road
     Network in about half the dataset runs, some after inventing a
     dataset.list result inside its own turn.
   - attach-a-remote-table and search-a-stac-collection, flaky: one run in
     three writes an ATTACH through sql_query or loops on asset_readings.

## P0 path to the intended product, 2026-08-22

P0 means a task blocks the stated product path: a team opens one hosted map,
loads real data, edits it with permission, asks the agent to analyze it, and
sees the result. Each task needs source, integration, and failure-path tests.
Numbers keep their original places, so a missing number is a closed item and
other documents citing "P0 item 5" still land on the right one.

7. **Chat-only viewer mode: a typed prompt reaches every capability that does
   not need the mouse.** Repositories: `viewtopia`, `geolang`. Owner call
   2026-08-25, plan under **Chat-only viewer mode** in the plans section.
   - [ ] File import from chat needs a URL (`data.import_url`), a local file
     has no path the chat can name.
   - [ ] `add_arcs` still has no catalogue entry, so the agent cannot reach it.
     It needs paired source and target points and no layer carries them. Owner
     call 2026-08-27: leave the handler in place unreached rather than delete
     it, because the spacetime co-travel analysis already produces paired
     entity segments and is the source it would draw from. Give it a
     layer-referencing action the day that pairing is exposed as a layer.

- [ ] Escape on a dialog also closes the tool panel under it, so half-typed text there is lost. The listener is in
  `src/components/ToolPanels.tsx`, and the login dialog opens without a click when a session ends.

- [ ] geoplumb: keep the chunks a running pull still needs in the cache. With three or more chained neighbourhood ops
  and a cache too small for them, evicted chunks are computed again. `geoplumb pyramid` has a 2 GiB cache since
  2026-12-24, the server and `geoplumb run` have 256 MiB: one served tile with six ops takes 34 s in place of 7 s on
  4 cores. Timings are in `~/tmp/geolang-fix/many-cores/`.

## Wait for demand

Parked until a real user, a real feed, or a real customer file exists. The
thesis is "a team makes and analyzes a map together in the browser". Refuse
feature-parity fights with ArcGIS, Felt, GEE, Palantir.

- [ ] **Data marketplace.** Direction from 2026-12-22: vendors and users buy, sell and host raw
      and processed data, and a self-hosted install connects to one central marketplace, as
      with the plugin registry. No sellers or buyers exist yet. Starts when someone pays for
      one Toronto data product delivered by hand. In build order:
  2. A product record: seller, price, licence, coverage, sample, version. ptolemy's STAC
     output has the licence hardcoded as `proprietary`, and tiletopia's catalogue is a
     list in `catalog.rs`.
  3. Entitlements: a purchase grants vector, raster, tiles and downloads, with an expiry
     and a version range.
  4. Payments, payouts, refunds and tax, through a provider built for marketplaces.
  5. Seller tools, with storage and bandwidth metering.
  6. Agent tools to search, sample, quote and buy. The user confirms each purchase.
- [ ] **2D blueprints to a 3D model.** Possible feature, noted 2026-12-27, not approved to build. A floor plan as DWG, DXF or
      PDF becomes an IFC with walls, doors, windows and slabs, which then works like any uploaded IFC. The user enters heights
      and corrects mistakes, since a plan has no heights.
  - It is sold already: WiseBIM's Plans2BIM writes IFC from PDF, images, DWG and DXF for 49 euros a month. None of the
    products looked at publishes a tested accuracy. None was found that puts the result on a map with terrain.
  - First step: two or three public plans with a known 3D model through Plans2BIM, then count the wrong walls, doors and windows.
  - Scans need training data of our own. CubiCasa5K, the best known set, is CC BY-NC 4.0.
  - Smaller steps that help on their own: a scan placed by several matching points with the error in metres (batch D
    of the GRASS algorithms), and flat DXF and DWG drawings as map layers.
- [ ] **Low priority: feature ideas from the deleted tiletopia modules**
      (2026-08-31 sitting). The code was facade with no callers and is deleted,
      rebuild from git history if a real user asks. Recorded because the idea
      was real even though the code was not: reports and print export (if it
      returns, build map-to-PDF in viewtopia against the live view, with
      fenestra's printing stub, not tile-side), temporal tiles behind a time
      slider (waits for a dataset with a time column in real use), flythrough
      camera paths, arvr viewing, model_zoo, prediction and onnx_inference
      (panoptes now publishes building segmentation weights, so tile-side
      inference has one model it could run), encryption at rest (needs
      a key backend, probably ops rather than app code), federation peering
      (needs a second instance), whitelabel branding, cluster raft
      scaffolding, retention policies. Not recorded:
      scripting, cloud_store, priority_queue, dynamic_raster and marketplace,
      each a duplicate of a shipped implementation (agora region watch,
      tiletopia-store, scheduler.rs, geoplumb, the plugin registry).

- [ ] **Fluvius as a rules consumer of agora's readings stream.** Thresholds,
      geofences and proximity alerts over the live asset readings (see
      DESIGN.md section 2.0). Fluvius is not in the platform stack. Its
      `--source-bind` socket binds a listener, but `ws_remote_source` already
      connects out for a remote feed and `CheckpointManager` already persists,
      so what is missing is a topology source pointed at agora's document
      websocket and a sink pointed at `/feeds/ws` with a feed token.

- [ ] **a standalone e2e for creating a dashboard and adding a widget.** A
      dashboard needs a server project, so that path is covered only against
      the platform stack.

- [ ] **collecta publish follow-ups.** `POST /api/v1/forms/{id}/publish` is
      on-demand with the caller's token. Not built:
      automatic push on every submission (needs a service credential collecta
      would hold, and a call on who owns the datasets), republishing a
      submission edited after publish (collecta has no submission
      `updated_at`), and live refresh of the published layer for other viewers
      (dataset layers are pull-based).

- [ ] **native vector-to-3D-Tiles** (owner call 2026-08-24): mago stays for
      GeoJSON/GeoPackage/KML as a subprocess, same call as tippecanoe. Build a
      native extrusion tiler only if the jar/JRE cost or a real workload
      demands it.

- [ ] **movement analytics as geolang agent tools** (owner call 2026-08-24):
      Space-Time v1 runs its analytics client-side; expose them to the agent
      only after the cube proves they are worth exposing.

- [ ] **a tile builder of our own** (owner call 2026-08-23, against): the hard
      parts are feature dropping per zoom, a tile size budget that only settles
      by encoding and re-encoding, a streaming disk sort so the input never has
      to fit in memory, and topology-preserving polygon simplification that
      does not leave slivers between neighbours. Fenestra's MVT encoder,
      topoi's Douglas-Peucker and geoplumb's pyramid walker cover none of
      those. Revisit only if running tippecanoe as a subprocess stops paying.

- [ ] **read-only warehouse sources** (weigh before building) — Felt reads
      Snowflake/BigQuery/Databricks live, enterprise-only. Ptolemy already
      does external read-only PostGIS tables; the same model could take a
      warehouse driver. Only worth it when a real user asks: it is
      enterprise-pull, and the thesis says refuse parity fights.

- [ ] **if any of this is wanted, the in-thesis version is a live layer, not a
      sensor platform**: the ingest half is built.
      Agora's `/feeds/ws` takes `Readings` frames under a feed token minted at
      feed creation, relays them to document subscribers, and viewtopia's
      `AssetRule` path colors assets by their latest reading end to end. What
      is missing is only a pusher: fluvius connecting out to `/feeds/ws` as a
      sink (its runner already connects out and checkpoints), plus feed-token
      lifecycle for it. A sensor historian stays off-thesis. Parked, no use
      case to test against.

- [ ] **viewtopia FleetPanel** — honest "no live feed" state; nothing serves
      vehicle positions. Narrower than the live-layer row now: readings ingest
      and relay exist, so this needs a position feed pushed into `/feeds/ws`
      (fluvius, same connector as above) and FleetPanel consuming position
      kinds from the `readings` frames it already receives via liveStore.

- [ ] **terravista GPU rendering** — Metal and Vulkan backends. Biggest
      advertised-vs-real gap on mobile, needs platform GPU toolchains,
      competes with the hosted flagship for attention. What is left to
      decide is whether to build the GPU backends at all.

- [ ] **the next adapter after Esri.** v0.1 covers KML/KMZ, v0.2 the Esri File
      Geodatabase. Pick the next from real customer data rather than
      guesses, and check it against GDAL's driver list before committing to it. The
      recorded order of demand puts the photogrammetry and reality-capture stacks
      next, then the CAD-adjacent platforms. Blocked on real customer data rather
      than on engineering. Full verne write-up under **Plans**.

- [ ] **geogit names the CRS file after the source table's srs id** when it
      imports a GeoPackage. Kart reads the code out of the WKT.

- [ ] **local deployment packaging (last)**: GPU detection, quantized model
      download, context config, inference-server setup. Wrap llama.cpp/ollama
      tooling rather than build. The differentiation lives in the eval harness
      proving which local model suffices, not in the installer.

- [ ] **symbology, the one piece left**: a data-defined point size does not reach
      QML. QGIS sizes a symbol in the symbol's own units and needs a
      `<data_defined_properties>` block whose exact spelling nobody here has
      verified against a real QGIS writer, so the export reports the loss rather
      than guessing. Closing it needs a `.qml` written by an actual QGIS to read
      the encoding off.

- [ ] **the offline story's remaining network reads**: DuckDB's spatial
      extension installs from `/duckdb-extensions`, the copy
      `scripts/fetch-duckdb-extensions.mjs` vendors at build time, and reaches
      extensions.duckdb.org only on a deploy that skipped the script. That copy
      is outside the service worker's `APP_SHELL_GLOBS`, so it is not precached.
      Only spatial is vendored, so a json or parquet autoload still fetches from
      extensions.duckdb.org. The story export fetches MapLibre from unpkg plus
      tiles from the tile host. The tile cache is
      capped at `TILE_CACHE_BUDGET_BYTES` with saved regions pinned and
      `clearBrowsingCache` for the rest, so the cache side is closed.

- [ ] **composite latency on dense collections**: memory is bounded (folds peak
      at one wave, median and percentile reduce in strips under a fixed 4 Mi
      value budget), and a strip reads only the items whose footprint reaches
      its own rows rather than the whole stack. What remains
      is that strips run one after another, so a stack deep enough to need N
      strips pays N passes of read latency, over the same distinct bytes since
      shared tiles come from the byte cache.

- [ ] **geoplumb breadth**: GEE ships a huge operator library and charting/reduction
      over regions. Grow by demand, not by checklist.

- [ ] **seasonal decomposition over a raster stack.** `RasterStack` in
      `terrano-core/src/timeseries.rs` computes composites and change detection,
      and `series.rs` the trend, the unusual year and the season of one cell.
      Seasonal decomposition is the gap in that set. No request behind it.

- [ ] **register external STAC items in ptolemy, plus a lazy COG copy to S3.**
      An ingest pipeline would register searched items in ptolemy's STAC
      catalog as metadata only, then download the COGs to S3 on demand.
      geoplumb searches per pulled window and reads assets over HTTP range
      requests instead, and its memory and disk caches absorb the repeats. No
      request behind it.

- [ ] **cloud-scale distributed raster processing.** Dask-style chunked tiles
      over a job queue, COG output to the S3 tile bucket, outputs registered in
      the STAC catalog. geoplumb computes windows in parallel inside one process
      and no job leaves it. `infrastructure` defines no `aws_sqs_queue`, and
      geokode's index copy is the only reader of the tiles bucket there. No
      request behind it.

- [ ] **NAIP, Planet and Maxar imagery sources.** Three sources named as worth
      supporting: NAIP (COG, US, 0.6m, free), Planet (COG, global, 3-5m, paid)
      and Maxar/WorldView (GeoTIFF, global, 0.3m, paid). geoplumb's STAC source
      reaches any collection on a STAC API, and the platform stack configures
      `cop-dem-glo-30` and `sentinel-2-l2a` only. No request behind it.

- [ ] **client packages.** No repo publishes a Python package or an npm
      package for the platform APIs. `topoi-wasm` and `projicio-wasm`
      build, and viewtopia vendors them, but none is on a registry.

- [ ] **a collecta field app.** ODK Collect is the only client, through
      collecta's OpenRosa routes. collecta has a server, a form library and an
      offline CLI, and no mobile or desktop app that renders a pulled form.

- [ ] **panoptes models beyond buildings.** Roads, landcover, vegetation and
      change detection have no published weights and read as `planned` in the
      catalogue in `panoptes/docs/reference.md`. Change detection runs as pixel differencing
      only.

- [ ] **ptolemy multi-tenancy.** `ptolemy/docs/reference.md` lists it as not built.
      Per-project roles, dataset visibility and dataset-admin delegation exist.
      Read that page's meaning of multi-tenancy before scoping this.

- [ ] **geogit metadata validation.** ISO 19115 and FGDC XML is stored as
      given, with no schema check and no search over it.

- [ ] **geoplumb CUDA output copy, waiting on ort.** ort 2.0.0-rc.15 deadlocks
      when a borrowed device tensor (`TensorRefMut::from_raw`) goes to
      `IoBinding::bind_input`. The binding clones it through an identity
      session, whose own `bind_input` takes ort's global `SESSIONS` lock a
      second time on the same thread. `OnnxModel` on CUDA uses a plain
      `session.run` instead, with the output in ort's device memory and one
      device-to-device copy into a cudarc buffer. When an ort release fixes the
      clone, bind the input and a cudarc output buffer by device pointer and
      drop the copy. Check ort's issues before filing it.

- [ ] **chat tool for parcel split and merge.** It calls ptolemy's
      `POST /api/v1/branches/{id}/parcels/split` and `/parcels/merge`, which the real estate
      plugin uses.

- [ ] **split and merge of survey parcels.** Ptolemy refuses a parcel that has saved course
      lines, since a cut course needs a new distance and the new side has no recorded one.

- [ ] **public transit routing.** `/transit/plan`, the Routing panel and the chat tool are built.
      What is open is in `itinera/docs/transit-plan.md`: the chat tool has no `wheelchair` and
      returns neither live marks nor alerts, and its natural-language eval is not written.

- [ ] **SAR imagery.** Planned in `geoplumb/docs/sar-plan.md`. Ready-made Sentinel-1 products,
      raw GRD products and `despeckle` are built, and `despeckle` has yet to be compared with OTB.
      The correction for slopes, a mask of layover and shadow, and SLC products wait for a
      request.

- [ ] **survey computation.** Planned in `projicio/docs/survey-plan.md`. Deed entry is built.
      Ground distances, saved parcels, legal descriptions and network adjustment wait for a
      request.

- [ ] **regression and spatial statistics on vector layers.** Planned in
      `nubis/docs/regression-plan.md`. The toolbox has ordinary regression, Moran's I, LISA
      and Gi*, and the chat tool is being built. Geographically weighted regression waits for
      a request.

- [ ] **a WorldView or QuickBird sensor product.** The one open part of
      `geoplumb/docs/sensor-products-plan.md`. No free product was found.

## Open decisions that are not bugs

Deliberate scope calls, each a product decision rather than a defect to fix.

- [ ] ptolemy merge is **attribute-level** for disjoint property edits.
      Same-key and both-sides-moved-geometry still conflict.

- [ ] ptolemy external-source pushdown non-goals (documented in `ptolemy/docs/reference.md`): near-global
      windows fall back to unfiltered scans; `or`/`not` CQL2 spatial ops are never pushed.
      Revisit only if a real workload hits them.

- [ ] `ci/no-raw-writes.sh` cannot see a mutating Postgres function called through
      `SELECT`. `topology.rs` does exactly that (`SELECT topology.CreateTopology`
      and `AddFace`), so those two routes are guarded only by
      being instance-admin-only in `auth.rs`. If topology is ever bound to a
      dataset, they need the ladder and the check needs to learn about them.

- [ ] `unguarded_pool()` exists because the CLI and the test fixtures are separate
      crates and could not use a crate-private accessor. Nothing in
      `ptolemy-api/src` may name it and the CI check enforces that, but the check
      is scoped to that directory, so the api crate's own integration tests do
      use it. It is a named accessor rather than a barrier. Revisit if the CLI
      ever grows a path that should be laddered.

- [ ] None of the above decides anything when auth is off, which is now
      `PTOLEMY_AUTH_DISABLED=true` rather than an empty `PLATFORM_JWT_SECRET`:
      the serve path uses the strict config, which refuses an empty secret
      outright. With auth off the permission check passes and the read
      visibility layer no-ops, but the write ladder still resolves the target
      and still refuses one that does not exist or is an external read-only
      table.

- [ ] the sweep only covers the SQL branches its fixtures reach, which is what
      query variants are for, and a handler that swallows its error is invisible
      to it. Add a variant when a route grows a second branch.
      Decided against 2026-08-13: keeping the script that generated the request-body
      table. The table is `const BODY` in `route_sweep.rs` and holds 102 entries. Its
      values are domain-tuned
      rather than derivable from struct shapes: 33 carry fixture-id markers, 11 carry
      WKB hex and 3 more carry GeoJSON, and the sweep's whole point is that the
      handler reached SQL, which needs values that pass validation. It also
      self-maintains, since adding a route that refuses `{}` fails the sweep by name.

- [ ] **ptolemy is single-CRS by code, not by schema, and whether that is right is
      a product call.** `feature_versions.geometry` is a bare untyped `geometry`
      column with no srid constraint, so PostGIS would hold mixed srids in it
      quite happily. What forces one is `ST_GeomFromWKB($4, 4326)` on insert and
      update, which stamps 4326 on whatever arrives regardless of the
      `datasets.srid` the dataset declares. (The `GEOMETRY(Type, 4326)` typmods
      elsewhere, on networks, raster bounds and LRS, are real constraints but do
      not cover features.) One srid per column is ordinary PostGIS practice and a
      database normally holds many tables in many srids, so single-CRS platform
      wide is this platform's choice rather than a PostGIS norm. It is a
      reasonable one for a web-first stack: tiles and viewers are WGS84, and any
      cross-dataset operation needs a common frame anyway.

      The cost lands on the migration story. A geodatabase is not single-CRS: each
      feature class carries its own spatial reference and a feature dataset only
      constrains its own members to a shared one. Reprojecting at extraction makes
      the data correct and renderable, and the original coordinates survive it:
      a commit operation may carry the untransformed geometry and its EPSG code
      beside the working copy, read back per feature through the native read.
      So per-dataset srid is worth supporting only if someone needs to query and
      serve in the native frame. Supporting per-dataset srid later needs no storage
      migration, since the column already accepts any srid. It means taking the
      srid from the dataset on write instead of the literal, then auditing every
      query that assumes 4326, and deciding what a cross-dataset query does when
      two datasets disagree.

- [ ] **terrain bundle limits worth knowing** (each deliberate, none blocking):
      bundles are filesystem only: `terrain_bundle.rs` reads
      `<data-dir>/terrain_bundles/` directly, and `tiletopia-store` has only
      `LocalStore`. The availability walk touches every
      tile file, so a large bundle makes the layer.json request slow unless the
      bundle ships its own `available` array.

The geoprocessing NULL panic is latent in contour alone, deliberately left
because no PostGIS build ships `ST_ContourLines`, so that route answers 501
first.

## Plans — too big to hand an agent cold

### TerraVista iOS SDK

`terravista/docs/ios-plan.md`. The library, the tests and the sample are in `terravista/ios`.

- [ ] Launch the sample artifact in the MacBook Air's iOS 16.2 simulator.
- [ ] At the next Android library rebuild: `terravista_jni.c` includes `terravista.h`, and the
  `description` fields in both `Cargo.toml` files name iOS.

### geoplumb across machines

`geoplumb/docs/distributed-plan.md`: sharded batch jobs, replicas sharing a chunk store,
then chunks routed to an owner. None of its phases is built.

### geodukt as a manifest front end over geoplumb

geodukt keeps its TOML manifest, DAG scheduler, incremental runs, lineage, `diff`,
run history, REST server and sinks. Transforms and readers that geoplumb already
has, or can run on window fragments, move onto geoplumb, and geodukt's copies are
deleted. geodukt's router (`geodukt-core/src/routing.rs`) already puts filter,
schema_map, clip and expression on a per-source geoplumb engine. A feature comes back
from the full-extent pull with its source geometry, cut by the clips it went through.

- [ ] Slice 1, reproject on the engine. Map `reproject` to geoplumb's vector
  `Reproject`. The router assumes no mappable op grows the source extent, so the
  pull window of a node under a reproject is the projected extent. Delete
  `geodukt-transforms/src/reproject.rs`. buffer.rs keeps its own aeqd projection,
  which is internal to the buffer. The source geometry of a feature under a reproject
  has to be projected too, as clip cuts it.
- [ ] Open: whole-feature ops. centroid, simplify, buffer, dissolve and spatial_join
  need whole features (buffer also a halo, spatial_join a second input), and
  geoplumb splits features at tile seams. Options: a geoplumb element that pulls the
  full upstream extent and dissolves before applying, or keep them in geodukt after
  the pull. Until decided they stay in geodukt.

### BIM, IFC first

Not promised: Revit, DGN or iModel parity. ODA SDKs and the iModel native addon are
proprietary. Customers export IFC. Revit, Navisworks and DGN files are imported for viewing only, see "Bentley iTwin,
eight of ten jobs" and "Roads and bridges" below.

- [ ] After That Open Platform launches on 2026-11-23: read its docs and platform and
  write a feature comparison against what the viewer and tiletopia do.
- [ ] Measure the IFC ingest peak at a 1 GiB task. `ifc_split::group_count` now splits
  an IFC over about 107 MB, ten bytes of task memory a source byte, and meshes past
  `JOB_BUDGET_BYTES` are written in batches. `tiletopia/docs/reference.md` still says
  the job fails past the budget. The factor comes from these two models, read and tiled
  whole on tiletopia 6bea7f7:

  | | balconies-a2 | restage-demonstrator |
  | - | - | - |
  | meshes | 26,545 | 3,827 |
  | vertices | 17.9 M | 4.5 M |
  | peak after read | 1.59 GB | 1.70 GB |
  | peak after tiling | 2.42 GB | 1.85 GB |
  | peak bytes a vertex | 135 | 410 |
  | peak over IFC size | 9.2 | 9.7 |

  Two models are too few to fix the factor, measure the proof models in `models.tsv`.
- CesiumJS is the BIM viewer. Property editing and measurement snapping are in it.
  Both sides ran on hercules (RTX
  2080 Ti, headless Chromium on ANGLE OpenGL ES, 1280 by 800, the camera at 2.2
  bounding radii). CesiumJS from `benchmark.sh` run `welded-identity-sse24-quiet` on
  2026-11-06, with `TASK_MEMORY_BYTES` raised to 48 GiB, `maximumScreenSpaceError` 24
  and a load average under 3. The served tileset is the mirrored files compressed with
  brotli -q 5, the server's setting. That Open from `@thatopen/fragments` 3.6.0
  `IfcImporter` in node and `FragmentsModels` with three.js 0.187 in the page:

  | | balconies-a2 | restage-demonstrator |
  | - | - | - |
  | IFC size | 262 MB | 190 MB |
  | CesiumJS tiling job | 37.7 s | 12.6 s |
  | That Open conversion | 34.4 s | 20.6 s |
  | CesiumJS server peak resident | 2.11 GB | 1.71 GB |
  | That Open conversion peak resident | 1.36 GB | 1.61 GB |
  | elements without geometry, CesiumJS | 110, failed opening cuts | 14, no triangles |
  | CesiumJS tileset, served | 208 files, 31.2 MB | 59 files, 6.9 MB |
  | That Open fragments file | 18.9 MB | 15.0 MB |
  | CesiumJS first visible tile | 0.31 s | 0.31 s |
  | That Open first visible tile | 5.7 s | 4.4 s |
  | CesiumJS first view | 0.57 s, 2.3 MB, 0.69 M triangles | 0.55 s, 3.0 MB, 0.70 M triangles |
  | That Open first view | 6.2 s, 18.9 MB, 2.4 M triangles | 4.9 s, 15.0 MB, 0.76 M triangles |
  | CesiumJS geometry held at first view | 18 MB | 17 MB |
  | CesiumJS frame rate | 916 fps, 95th percentile 1.4 ms | 975 fps, 95th percentile 1.3 ms |
  | That Open frame rate | 256 fps, 95th percentile 5.1 ms | 1,864 fps, 95th percentile 0.7 ms |

  That Open fetches the whole fragments file before it draws, so its first visible
  tile waits for the worker to build meshes from it. The scripts are
  `~/tmp/geolang-fix/bim/thatopen-bench/{convert.mjs,bench.mjs,page.js}`.
- [!] Compare placement and properties against Ion with the BIM proof's
  `ion-compare.sh`. Needs a `CESIUM_ION_TOKEN`.

- [ ] IFC glazing. Check glass close up, then split glass from frame inside one window
  through ifc-lite's per-submesh producer. Tiles carry one colour per element today.
  The target look is That Open's "beautiful house" screenshot, glazing first.
- [ ] Match or beat That Open on the rows of the benchmark table above where CesiumJS
  still loses: frame rate on `restage-demonstrator`, served tileset size and tiling time
  on `balconies-a2`, and server peak resident on both. Repeated geometry is shared
  within a tile, not across tiles. On `restage-demonstrator` the CesiumJS scene costs
  more per frame than the tiles. `probe-frame-rate.mjs` measured an empty scene at
  1,377 fps with the globe and 2,892 fps without it. With the tiles, hiding globe, sky,
  sun and moon gives 1,437 fps, adding `orderIndependentTranslucency: false` gives
  1,645, and adding fog off gives 1,753, all at MSAA 4 like That Open's
  `antialias: true`. The face-shading shader costs 5% and FXAA is already off. Turning
  off order-independent translucency changes how glazing blends. That Open's methods, from engine_fragment v3.6.0:
  geometry deduplicated by a content hash, coplanar triangles stored as polygons and
  triangulated with earcut on load, no stored normals, pako deflate on the whole file,
  and a per-element drop under about 4 pixels on screen. Source in
  `~/tmp/geolang-fix/bim/thatopen-src/`.
- [ ] Check the IFC page in Safari. `src/ifcPage/` is the page, and `docs.yml` publishes it at
  https://geolang.github.io/viewtopia/ifc/.
- [ ] Walk, orbit and storey views on a real IFC interior, by hand, in a headed
  Chromium with a GPU.
- [ ] Run geolang viewer eval tasks 86, 87 and 88 (`query_elements`) at `--repeat 3`.
- [ ] Check the red paint of IDS failures in a browser on a real IFC. The other viewer
  tools are checked by `~/tmp/geolang-fix/bim/browser-test/{planes,tools,edits,fills}.mjs`.
  bSDD and the parametric rebar, steel and building samples stay out. That Open Platform is still the 2026-11-23 read above.

Wait for demand: bSDD.

### Bentley iTwin, eight of ten jobs

Owner call 2026-12-25: clash detection and 4D schedules are in. A job counts when a script proves it on
real input. In this order:

- [~] Quantities, the Power BI try is left. Owner call 2026-12-26: consultants upload their carbon factors and
  none ship with the product, and share link guests see the totals. Editing needs an account, the CSV link an account or
  an API key.
  - [ ] The CSV in Power BI: one try in Power BI Desktop and one scheduled refresh, by the owner.
  - [ ] An import of ÖKOBAUDAT carbon factors waits until its full terms are read.
- [~] Photos to a mesh through a real NodeODM. Recorded on 2026-12-26 with NodeODM 3.6.2 and the 77 photos of
  `odm_data_aukerman` (CC0), `default` preset: 13.9 minutes, 153 textured tiles under the photos' GPS positions, all of them
  read with the asset's key. In a second run the server's memory without cached files was at most 188 MB, sampled five times a
  second. The scripts are in `~/tmp/geolang-fix/odm-run`.
  - [ ] Compare the holes under trees and roof edges with the mesh NodeODM wrote.
- Owner call 2026-12-30: the `.rvt`, `.nwc`, `.nwd` and `.dgn` imports are released without a lawyer's review. rvt-rs's
  `CLEANROOM.md` says that code until 0.29.0 cited an analysis of the Open Design Alliance's loader and was written again on 2026-12-21.
- Left out of the `.rvt` import: linked Revit files, the site position stored in the file, families, writing `.rvt`.
- [~] Import `.nwc` and `.nwd` for viewing, owner call 2026-12-29, through NwcIO (MIT, .NET). Built. With BIMcollab's example, six
  models whose IFC is the same export keep their ids, storeys and shapes, 2,990 elements in all.
  - [ ] Update NwcIO when IOExtend/NwcIO#404 is released: BIMcollab's MEP file and its combined `.nwd` are refused until then. In
    IOExtend/NwcIO#310 a user lists 13 customer files that did not open with 0.19.0, some are fixed since.
  - [ ] Clash tests: the shapes were exact in the example. Quantities need closed shapes, which has not been checked.
  - [ ] Files over 50 MB wait for a real one, no public one was found. The limit is `MOST_NAVISWORKS_BYTES` in tiletopia, and below it the
    server's memory: 60 bytes a source byte, 17 MB on a default server. Generated files of up to 219 MB were converted at 0.22 s,
    50 MB of memory and 10 MB of IFC for each MB, and an IFC can have 2 GB. Tiling an IFC of 1.06 GB took 44 s and 1 GB.
  - [ ] Less memory for the conversion, owner call 2026-12-29: also waits for a real file. Reading the shapes through NwcIO's
    `OnBorrowedMeshPlacement` and `PlacementScratchDirectory` took 1.35 GB in place of 2.2 GB for 41 MB, without writing the IFC. The
    converter then has to place the shapes itself, because `NwcSceneReader` takes them from the document.
  - [ ] Sections, redlines and comments of saved viewpoints wait for a real file. None of 21 sample files has one, and NwcIO reads
    only the name and the camera. The zoom of an orthographic view is 1.0 in Autodesk's sample exports, so the viewer fits the model.
  - [ ] Try a `.nwd` with a Revit model inside. Its levels and classes are tested with a generated file only.
  - Left out: clash results and TimeLiner tasks in the file, `.nwf`, writing Navisworks files.

Left out: finding cracks in site photos, which needs a trained detector. For schedules: editing them, critical path, costs and `.mpp`.

### Bevy viewer

Owner call 2026-12-29: a Bevy plugin that opens tiletopia's tiles, in place of a trial with Unreal, and a small desktop
viewer as its first user. It is built on our fork of `bevy_3d_tiles` (MIT or Apache-2.0), `GeoLang/bevy_3d_tiles`, branch
`geolang`. Our changes go upstream one topic at a time: quantized positions (#24), flat normals (#25) and element ids (#26)
are open there.

The viewer is the repository `bevy-viewer`, one program for Linux, with Wayland, and Windows. It takes tile URLs with their
keys, so it needs no account. Its panel is made with `bevy_egui` (MIT). In this order, each step with a script that proves it on real models:

- [~] Open and fly: one or more tile URLs on the command line, all placed by their own position. Built, and proved with pictures of
  DigitalHub's two models together and of the drone mesh. The offset between the two models matches their IFC files to a millimetre.
  - [ ] Try the window and the mouse on Windows. On a Wayland desktop they work.
- [~] Click, hide, isolate and search. A click highlights the element and lists its class, name and properties, the panel hides or
  isolates it, and a search over all open models selects a result and moves the camera to it. Proved on DigitalHub's two models: the
  panel has the rows of the element route, and the clicked points are at most 1.2 mm from the element in the IFC file.
  - [ ] Select several elements, to hide or isolate them together.
- [ ] Find what limits the frame rate. With balconies-a2 (262 MB) at 1280 by 800 on an RTX 2080 Ti, Bevy draws 289 frames a second and
  CesiumJS 1010 without its globe, at the same detail of 24. The graphics card is 35 to 40% busy with Bevy and 99% with
  CesiumJS, so the CPU side is the first place to look. Bevy also uses 997 MiB of graphics memory, CesiumJS 500 MiB.
  Bevy is ahead in time to the first picture, 0.54 s after the start of the program or browser against 0.68 s. Main memory is
  about equal, 903 and 937 MiB.
- [ ] Read what our tiles have and the crate lacks, when a real model shows the gap: repeated geometry in
  `EXT_mesh_gpu_instancing`, CAD edges in `EXT_mesh_primitive_edge_visibility`, and Draco outside a browser.
- [ ] Gaussian splats: the crate draws `KHR_gaussian_splatting` with its feature `splats`, but not the SPZ compression that all
  splat tiles of tiletopia have.
- [ ] VR through Monado, tried with a Valve Index, on the Bevy 0.20 branch of `bevy_mod_openxr` (awtterpip/bevy_oxr#212).

Left out of the first version: signing in, combined models by their id, terrain, imagery, editing and the live map.

### Roads and bridges

Owner call 2026-12-26: after the building workflow, which is quantities and the NodeODM run above.
Files come in as IFC 4.3. Plants stay out. tiletopia already reads IFC 4.3 and answers alignments at
`/v1/assets/{id}/alignments`. The test model is the Chesapeake Bay bridge-tunnel, with a road, a bridge and two
alignments.

- [ ] Cross-sections of the model along an alignment, at a chosen station. "Cut a cross-section here" in the Model
  Section panel already cuts at the slider's position. Whether more is needed is not decided.
- [ ] Earthworks on a real road model with its existing ground. None was found yet, tests use shapes worked out by hand.
- [ ] Alignments from LandXML, so that a file without an IFC has volumes per station. The Finnish road M3 in
  `~/tmp/geolang-fix/landxml/files` has one (CC BY 4.0).
- [ ] LandXML earthworks not tried yet: a real file in feet, and a real LandXML against a real terrain or IFC. OpenRoads files of Ohio
  DOT are public with no licence stated, not downloaded.
- [ ] Geoid grids, owner call 2026-12-27. With a compound crs whose grid the server lacks, heights stay above the ellipsoid, 45.6 m off
  on the Civil 3D file, and a note on the upload names the grid. Left: the common grids in the image or downloaded when needed, after a
  check of sizes and licences.
- [~] Import `.dgn` for viewing, owner call 2026-12-29. Built. The house, the campus building and the road below open in the
  viewer. Our copy of OpenAEC's `microstation-dll` is GeoLang/microstation-dll, branch `geolang`, `main` is upstream's. Its
  clean-room rules apply: whoever writes reader code there has not read the source of another DGN reader. No public DGN with an IFC
  export of the same model was found, so shapes are not checked against a reference.
  - [ ] Surfaces of revolution, 312 in the house, are drawn as outlines by the reader, so the tiles do not have them.
  - [ ] Element properties, then the terrain of OpenRoads (extended elements, type 106) and the road data. Both wait for more sample files
    than the two we have.
  - Two OpenRoads 2025 files (`ORD-Test.zip` on community.safe.com, no licence stated) were read by record type. The corridor
    model has 8 meshes, type 105. The terrain and the utilities are extended elements, type 106. The road data is in auxiliary records
    as `Bentley_Civil` schemas, with names such as `MeshSurfaceEntity_StartStation`.
  - Three readers were built and run on 2026-12-26 on both OpenRoads files, Bentley's sample house (28 MB, 331 solids, 310
    surfaces, 23 meshes in the main model) and its Exton campus building. No reader failed on a file.
  - `microstation-dll` (LGPL-3.0, allowed by the owner on 2026-12-26) is the only one with solids. By eye the house, the campus building
    and the road body are right, with their levels. Sizes are plausible, not checked against a reference. It leaves out 37 dimensions of
    the house and counts what it leaves out. It calls itself pre-alpha.
  - `ezdgn-core` 0.4.0 (MIT) reads the 8 road meshes and no solids. `cadkit-dgn` 0.5.8 reads neither.
  - Not looked at: element properties, and the road data in the auxiliary records.
  - Scripts are in `~/tmp/geolang-fix/dgn-trial/scripts`, outputs in `out`, pictures in `look`.

### Algorithms from GRASS

Goal, owner call 2026-12-27: as much of GRASS as possible, so that a GeoLang user has no need for GRASS.

Owner calls 2026-12-28: complete batch A and the five items below, then move to areas other than GRASS. Every other open item of
this section is paused, and stays approved.

- [ ] Every algorithm we have can be reached from the viewer or the chat. A layer file, a command line or a server route without a caller does not count.

Owner calls 2026-12-28, further work of batch A:

- [ ] Buildings from aerial photos as polygons, with our published weights only. The licence of the weights and of their
  training data is checked first. ONNX Runtime and the model add about 80 MB to the image.

Landsat images come from Planetary Computer.

`docs/grass-gap-plan.md` lists all 536 GRASS modules with what we have, what is missing and what is left out.

Owner call 2026-12-26: bring the main value of the large open source geospatial projects into GeoLang, GRASS first. The
algorithms are written by us from the papers. The GRASS source may be read, never copied. GRASS runs only in proof
scripts and is never shipped. Kernels go into terrano, elements and layer file ops into geoplumb.

One agent per track. Unpushed work is in `.worktrees/terrano-grass-<track>` and
`.worktrees/geoplumb-grass-<track>`, rules in `~/tmp/geolang-fix/grass/rules.md`, reports in `~/tmp/geolang-fix/grass/reports/`.
An item is deleted when its track is pushed.

- [ ] `spline`, `idw` and `grid` read points from CSV and GeoJSON. Today they read LAS and COPC.
- Owner call 2026-12-26: each track is pushed once its audits and the full gate pass. A part an auditor holds back stays out.
- Owner calls for Raster tools: an account with the editor role is needed, API keys have no terrain analysis, and results stay until the
  user deletes them. One request never holds up other users.
- [ ] WhiteboxTools (MIT), approved on 2026-12-26, starts once that batch is pushed. First compare its tools with ours and
  list the ones worth having. Its code may be reused with its copyright notice.
- Owner call 2026-12-30: no new algorithms are started. The rest of the batches and the three items after them are paused.
- Batches after WhiteboxTools, approved on 2026-12-27, in this order, tracks listed in `docs/grass-gap-plan.md`. Same rules, audits and gates.
  - [ ] B, water reports: storm erosion.
  - [ ] D, roads, plans and CAD: cross sections every x metres, DXF export, networks.
  - [ ] E, environmental reports: links between habitats.
- Later, owner call 2026-12-30:
  - [ ] Suitability: a form with one row for each criterion, holding its raster, kind of score and weight. Today a raster is named by
    its band number. It needs changes in geoplumb, the viewer and the chat.
  - [ ] Plant water use for one place: a small form in the viewer and the chat that takes weather values. Today it needs rasters.
  - [ ] `horizon_report` reads the terrain past the chosen area by itself, as far as a mountain could block the sun.
  - Wildfire has no default table from land cover to fuel models. There is no published one, and a wrong guess can make a fire too slow.
- Faults in raster tools that are on master, found on 2026-12-30:
  - [ ] Class rasters with GDAL's default COG overviews lose classes when they are read zoomed out. A refusal for large files
    recommends the command that makes such overviews.
  - [ ] The shadow search lets some sun through a wall one cell thick that is oblique to the grid. `solar_energy` uses it too.
  - [ ] The memory estimates of `focal` and `most_common_class` are too low.
  - [ ] `basin_report`, `ls_factor` and maybe other ops accept World Mercator, where distances are 1.45 times too long at 46.5
    degrees. `check_ground_scale` in geoplumb refuses it, one line for each op.
  - [ ] The memory estimates of `smooth_terrain` and `slope` are too low at 16000 x 16000 cells, 547 MiB for 724 and 421 for 462.
  - [ ] 28 of 10,000 damaged LAZ files make the `laz` crate panic, which answers 500 or fails the job.
  - [ ] `outflow_weights` in terrano sends the water of a missing neighbour to the others, so flow is too high in the first rows
    inside the edge. `ls_factor`, `flow_accumulation`, the wetness map and the landslide map use it.
  - [ ] `flow_direction` keeps the DEM's nodata value, so 0 or 4 gives wrong streams. GeoTIFFs are not affected.

### One MCP server for the platform

Owner call 2026-12-27, after batch A of the GRASS plan and the storage limit per user. Two servers exist and are extended, no third
one is built: geolang at `/agent/mcp` with the chat's tools, and tiletopia at `/mcp` with 23 tools for assets, tiling jobs and IFC elements.

- [ ] One address and one token: geolang lists tiletopia's tools beside its own and passes the calls on.
- [ ] Results for an agent without the viewer: a link to the map and to the file, where a tool answers with a viewer command today.
- [ ] Sign-in with OAuth in place of a pasted token. First check which AI clients require it.
- [ ] Tools that are missing: `run_workflow` needs an approval in the viewer and is left out, and ptolemy can only be read.
- Few tools that each cover many jobs, as `raster_op` does, and not one for every route.

### Cesium Ion, what is left

Owner call 2026-11-13: RVT and DGN stay out except for viewing, and so do bSDD and the IFC ingest-budget rewrite. Owner call 2026-12-23: build as many of ion's features as we can.
Each item is one track in tiletopia, worktree `.worktrees/tiletopia-ion-<track>`, rules in
`~/tmp/geolang-fix/ion-wave-rules.md`, reports in `~/tmp/geolang-fix/build-day-reports/ion-<track>.md`.
An item is deleted when its track is pushed.

- [ ] Tiles in object storage.
- [ ] 3D Tiles 2.0, once OGC adopts it.

- [ ] Points in vector tiles stay at sea level, since CesiumJS drapes only lines and polygons. In a tilted view over
  mountains they are off their place. tiletopia could write terrain heights into the point tiles.

- [ ] Use the vertical CRS a DEM names by default, as ion does. Today it is ignored unless `heightReference` is set.

Not planned: iModel import, and content ion licenses from others (Bing, Google, Vexcel).

Placement against a real Ion asset is the blocked `ion-compare.sh` item above, which needs
`CESIUM_ION_TOKEN`.

### Open world imagery from Sentinel-2

tiletopia has only a tile URL to configure. Bing Maps, the default imagery of Cesium apps, ends on
2028-06-30 at the latest. Not started, work in geoplumb.

- Source: Copernicus publishes a cloudless mosaic every quarter, 10 m, as COGs in UTM tiles. STAC collection
  `sentinel-2-global-mosaics` at `https://stac.dataspace.copernicus.eu/v1`, files under `s3://eodata`.
- Measured from the catalogue on 2026-12-23: 2025 Q3 has 29,513 tiles, 12.7 TB for B02, B03 and B04.
- EOX's ready mosaic is no way around it: its recent versions are non-commercial.

- [ ] Read the Copernicus legal notice for commercial use and the credit line, and check the download quota,
  which seems to be 12 TB in 30 days.
- [ ] JPEG or WebP tiles in `geoplumb pyramid`, which writes PNG only.
- [ ] Sample: Toronto and southern Ontario at zoom 14. Settles colour, seams, haze, tile size and speed.
- [ ] World at zoom 12, about 38 m. From the files' overviews if they go that far, near 0.8 TB of downloads.
  Summer of each hemisphere, gaps filled from other quarters, one PMTiles file. hercules and spark1 have
  250 to 300 GB free, so go region by region and delete the source files.
- [ ] The default background in tiletopia and ViewTopia, and where the file is hosted.
- [ ] Zoom 14 only where someone needs it. The whole world is a guess of 0.5 to 1 TB of tiles.

### Chat-only viewer mode

DESIGN.md 2.4 and 2.6 describe what is built. Upload still needs the mouse.
What is left is the weak eval tasks in **Do next** and a layer-referencing
`add_arcs` the day spacetime pairing is a layer (P0 item 7).

The eval fixtures are copies of `tests/unit/fixtures/action-catalogue.json`
and `tests/unit/fixtures/viewer-snapshot.json`. Refresh them from viewtopia
when an action or the snapshot changes. See `geolang/evals/viewer/README.md`.

### Public demo on the hosted preview

The preview is paused: `service_defaults.desired_count` is 0 in `preview.tfvars`.
DESIGN.md §2.9 has its shape and limits. It costs about 1.10 USD a day paused and
about 5.50 up. Owner calls 2026-09-19: no domain yet, share links keep granting
edit to guests. The plan, in payoff order:

- [ ] **Spend caps across accounts.** sibyl refuses model calls past
      `SIBYL_MONTHLY_SPEND_LIMIT_USD` (`src/spend.rs`) and caps runs and tokens
      per user per day and tokens per user per month (`src/daily_limits.rs`).
      geolang-api caps tool runs and uploads per caller per day. The preview
      pins sibyl v0.1.3 and geolang v0.1.12, which both carry these. Open
      tiletopia signup still lets one person hold several accounts, so the
      monthly spend limit is the real ceiling.
- [ ] **Let Aurora pause while the tasks are up.** Built on ptolemy and agora
      master: pollers tick every 30 minutes after 10 quiet minutes, pools hold no
      idle connection past 60 seconds. No tag carries it, so the preview's
      ptolemy v0.2.6 and agora v0.1.1 do not have it, and it is untested on
      Aurora. A resume after 24 paused hours can take over 30 s, which exceeds
      sqlx's `acquire_timeout`, so the first query after one may fail.
- [ ] **When the AWS credits end,** the nine services fit the self-host
      compose bundle on one small VPS at about a tenth of the monthly cost.
      The caps above carry over unchanged, wake on demand does not apply.

### First vertical: commercial site selection

Owner direction 2026-09-19: pick one vertical workflow before the horizontal
platform. `docs/verticals.md` names seven and calls every one partial: the
panels read configured or demo datasets and no vertical has a live feed.
Commercial site selection is the pick, because it runs on public data
(parcels, zoning, census, roads, points of interest, terrain, flood risk)
and needs nothing new to demo. Residential brokerage is out: MLS listings
are licensed and closed. The buyers are retail and franchise expansion
managers, site selection consultants, small developers and commercial
brokers, who today pay per seat for Esri Business Analyst or Placer.ai or
work in spreadsheets and Google Maps.

What exists: the real-estate plugin's parcel and comparable-sales panels
over the two seeded demo datasets (`docs/verticals-setup.md`),
`score_sites` with population, amenities, transport, flood risk, green space
and competition criteria, `calculate_isochrones`, `download_population_grid`,
`download_osm_data` for competitors and anchors, `aggregate_by_region`,
`assess_environmental_risk`, terrain, 3D buildings, share links, comments,
dashboards, image and PDF overlays. None of it touches real data yet.

Product, in order. Items 1 and 2 are the product, about three to four weeks
for one region. Ship those, put them in front of two site selectors, and let
their reaction order the rest.

- [ ] **Real data connectors for one region.** Parcels and zoning from one
      municipal or county open-data portal, census demographics from
      StatCan or the US Census API, public sales records where a county
      publishes them. Each connector maps its source onto the property keys
      the panels already read. One region first, Ontario or one US state:
      parcel schemas differ per jurisdiction and one working region is a
      sellable product.
- [ ] **Run the site selection evals against a live model.** The prompts are in
      `geolang/tests/test_nl_evals.py` and have no score yet.

Marketing, mostly distribution of the demo. The pitch: ask for sites in
plain English, get a shared map and a report, self-host free or pay a flat
fee for hosting. Pricing follows the GitLab model already decided: AGPL
self-host free, hosted per organisation at a flat monthly fee plus agent
usage, never per seat, which is the complaint about the incumbents.

- [ ] **Make the demo the ad.** A public example map on the preview that
      opens in one click, seeded with the region's parcels and census data,
      a prompt already typed and a sample report beside it. Needs the preview
      resumed, see **Public demo on the hosted preview**.
- [ ] **One case study per region, written as an answer.** "Every vacant
      commercial parcel within ten minutes of a Toronto subway station,
      ranked", with the map embedded and the prompt shown. Post where site
      selectors read (LinkedIn, the ICSC community, r/commercialrealestate)
      and where GIS people read (r/gis, the GIS newsletters, the Mastodon
      and Bluesky GIS crowds). A Show HN post carries the open-source angle
      to the developers at those firms.
- [ ] **Twenty cold emails that are maps.** Twenty expansion managers or
      consultants, each sent a shared map of their brand's actual market
      with three candidate sites scored and two sentences. Ten minutes each
      once the region's data is loaded, and the cheapest test of whether the
      workflow lands. No replies means the workflow is wrong, not the
      channel.
- [ ] **Economic development offices as a channel.** Host a public
      "available sites" map for one municipality for free. Every retailer
      that looks at that city sees the product, and public-sector buyers
      are the ones who ask for OGC conformance (a free TEAM Engine run of
      ptolemy against the OGC API Features suite is the cheap credibility
      step, an OGC code sprint the next).
- [ ] **The open-source channels for credibility.** A README with a
      thirty-second GIF, the awesome-gis lists, a FOSS4G talk. These bring
      contributors and GIS-literate users, not buyers, and they are what a
      buyer's GIS analyst checks before saying yes.

Measure three numbers: signups on the preview, maps shared from it, and
replies to the twenty emails.

Competitors, researched 2026-09-20 with sources in the session, not
re-verified since. Every serious competitor sells proprietary data first
and software second at quote-only prices: Esri Business Analyst (the only
published prices, 700 or 5,200 USD per user per year on its AWS
Marketplace listing, plus expiring credits), Placer.ai (property-level
foot traffic, no published price, the circulating figures trace to no
primary source), Buxton (Audiense since July 2025, consulting-built
models), Kalibrate (2.9 million traffic counts, also resold by Esri),
SiteZeus (rebuilt as Atlas with an "Ask Zeus" assistant, May 2026), CARTO
(quote-only, one 89,000 USD a year listing, self-hosting on Enterprise),
Regrid (parcels under an EULA that allows rendering to customers and
forbids redistribution), Felt (no site selection product, no published
prices, AI on Enterprise only). The AI-native entrants matter more:
GrowthFactor at 200 USD a month plus a 5,000 USD discovery fee with foot
traffic bundled and MCP access, Gini by MyTraffic at 249 EUR a month in
Europe. Nobody in the field is open source, self-hosted, or flat-priced.
Buyer complaints match this product line for line: no published prices,
per-seat plus credit metering, a skills barrier, data gaps fixed by
ticket, models that stay with the vendor's consultants. No site-selection
market report exists, only location intelligence at 21 to 25 billion USD
for 2025 with no SMB split; the SMB denominator is about 9,000 US franchise
brands, 1,100 Canadian, and a few thousand actively expanding.

Chance of success, the call made 2026-09-20: as a pure retail site
selection product, low, because the moat is foot traffic, traffic counts
and spend data that are not public, and GrowthFactor already holds the
cheap plain-English slot with that data bundled. As a wedge, good: sell to
site selection consultancies and brokers who bring their own data,
economic development offices publishing available sites, and teams outside
the US where the foot-traffic panels are thin. Do not promise foot
traffic. On that path the niche revenue bar is plausible over years.

Rechecked 2026-11-04, the call stands: the twenty cold emails above are the test.
Evidence then: viewtopia had 5 views and 4 visitors in 14 days, the org has 2 stars,
the hosted preview is paused, every migration found goes to desktop QGIS, and no
buyer evidence exists for browser collaboration plus an agent. A QGIS plugin, a
consultant PDF report, reviewable agent branches, an Esri exit report and a change
watch wait until that test gets replies.

POC build. Owner calls: Toronto is the region, and the wedge is consultancies and
brokers who bring their own candidate sites and points of interest. The code is
geolang's `trade_area` and `score_sites`, viewtopia's `uploadToAgent.ts` and
`scripts/load-toronto.py`. Open:

- [ ] whether Toronto keeps `PARCELID` stable across daily rebuilds.
- [ ] the NL eval tests that upload a candidate sites CSV have not run against a
      live model.
- [ ] the hosted preview has no Toronto data. Run `scripts/load-toronto.py` against it.

Foot traffic, if it is ever wanted, in this order:

- [ ] **Bring the customer's own licence.** No visit-level vendor allows
      resale (Placer's terms forbid providing its data to third parties)
      and none publishes an OEM tier, but Placer Feeds and Advan deliver
      CSV or Parquet to the customer, Placer into the customer's own
      Snowflake. A connector that reads those files into a ptolemy dataset
      under the customer's licence is about a week and matches the
      own-your-data positioning.
- [ ] **Free exposure proxies, labelled as such.** Nothing free measures
      visits to a store. State DOT AADT and Toronto intersection counts for
      street traffic, transit faregate entries for station catchments (MTA
      hourly is open, TTC's station series stopped in 2017), LEHD LODES and
      StatCan commuting flows for daytime population, Overture places for
      POIs under CDLA-Permissive with no share-alike. Google Popular Times
      is off limits (not in the Places API, scraping and caching forbidden)
      and Strava Metro bars resale and model training.
- [ ] **An embedded licence only when a paying customer needs it.** Advan
      Research first (the old SafeGraph Patterns lineage, visits per POI,
      US and Canada, terms negotiated), SafeGraph for places and card
      spend with usage rights priced into the contract, dataplor's
      own-your-data claim unverified, Environics MobileScapes or TELUS
      Insights for Canada (carrier-modelled since April 2026, so numbers
      will not compare with a US panel). Expect an annual contract in the
      tens of thousands and the FTC obligations flowing down: five orders
      since 2024 require consent at collection, a sensitive-location
      blocklist, supplier audits and retention limits; Maryland, Oregon and
      Virginia ban the sale of precise geolocation; Canada is PIPEDA with
      Bill C-36 at first reading. No order defines a safe aggregation
      threshold.

### Region watch

agora's README and DESIGN.md 2.0 describe what is built. Open:

- [ ] **Three webhook queues and retry loops** (`agora-server/src/webhooks.rs`,
      `ptolemy-api/src/delivery.rs`, tiletopia `webhooks.rs`). The URL check,
      address pinning and signature are shared in `platform-webhook`. Move the
      queue there too if a second agora event ever needs delivery.
- [ ] Later, not now: sensors as a second source (fluvius over WebSocket into
      agora, its runner now connects out and checkpoints), a time-series
      watch over `/zonal/{layer}/series`, OGC SensorThings.

Note on `viewtopia/docs/verticals.md`: it is a planning doc for proposed
verticals, not a description of what exists.

### terravista v0.3

See **Wait for demand**. Android fetches and draws on Canvas, including MVT.
Metal/Vulkan is unstarted.

### geoplumb against GDAL

The open work is section 10 of `geoplumb/docs/gdal-gap-plan.md`. Section 8 is done but
for this follow-up of 8.10:

- [ ] copc-reader drops the WKT CRS record upstream. geoplumb takes
  copc-core, copc-reader and copc-writer from the GeoLang/copc-rust fork,
  branch `wkt-crs` (d315727), until roteiro-gis/copc-rust#57 is released.
  Then move geoplumb back to crates.io, bump geodukt and panoptes, and
  delete the fork.

### verne, the next adapter

Rationale: lock-in, not features, is what stops an org moving off an incumbent
platform. Vendor-neutral by design: a common core (connect, inventory, report
fidelity, extract) with a thin adapter per source. A new repo rather than
geodukt, because the dependency surface and the risk profile (it holds customer
credentials) should not land on every geodukt user. It emits GeoPackage/Parquet
plus a semantics sidecar; geodukt and ptolemy consume that through the source
interface they already have.

Rust (owner decision 2026-07-29). verne has read geodatabases through geoplumb, with no
GDAL, since 2026-12-12. Only the test fixtures are written with GDAL.

- [ ] **verne: the rest of the hosted Esri story.**
      - the version tree. verne reads one named version per extraction and
        diffs it, but carries no tree. Carrying it means the
        VersionManagementServer resource: its `differences`
        needs the `features:user:edit` privilege, a read-session lock
        (`startReading`/`stopReading`, blocking editors on 11.5 and older) and
        at 11.2+ an Advanced Editing license. That needs an enterprise
        deployment verne may exercise.
      - legacy generateToken (username/password) is deliberately not taken:
        holding a password is worse than holding a client secret, and OAuth
        client_credentials covers the hosted case.
- [ ] **v0.2 gaps.** Rasters in a `.gdb` are detected and routed to terrano but
      have no fixture, because OpenFileGDB refuses to create them. Field subtypes,
      dataset-level metadata and glob domains are unexercised. Subtype, annotation
      and topology fixtures are hand-written catalog XML, since GDAL cannot create
      those either: the read path is real, the blob is not.
- [ ] **more real data, and from another vendor domain.** One public geodatabase
      found two bugs an afternoon, and it was hydrography: no attachments, no
      annotation, no utility network, so those paths are still exercised only by
      fixtures verne builds itself. A utilities, parcels or emergency-services
      file would hit them. Public sources with attachments are hard to find, so
      this may need a customer file.
- [ ] **what the Esri report cannot land, by category.** The losses stand. Each GDAL
      limit below predates geoplumb's reader, so check that reader before quoting one:
      - domains lose their field binding (ptolemy binds a domain to a field only
        through a subtype), their description, non-default split/merge policies and
        bound inclusivity.
      - relationship classes lose the origin's own primary key (the origin
        foreign key is carried), aggregation as distinct from composition
        (`is_composite` now travels end to end, so the vocabulary is two-valued
        and a partial-ownership class cannot be stated), and the many-to-many
        mapping table's own attributes. GDAL models no relationship rules or
        notification at all.
      - annotation and dimension graphics are unsupported: GDAL reads no class
        extension, and jung places labels from text and an anchor rather than
        storing a placed graphic.
      - topology rules, geometric/network/utility networks, parcel fabrics,
        terrains, mosaic datasets, attribute rules and contingent values have no
        GDAL model: named in the report and nothing more.
      - versioning and archiving are enterprise-only Esri features, so a `.gdb`
        reports them not applicable. The branching-beats-edit-history advantage
        only applies to enterprise sources, which lands in v0.3, not here.
- [ ] **fidelity gaps verne named that are still open.** Each is a real loss the
      report prints today, listed so the report stays a work list:
      - KML folder nesting flattens to a path attribute, because nothing holds a
        layer tree. Needs a grouping concept or an accepted loss.
      - `GroundOverlay` rotation and `gx:LatLonQuad`: terrano's GeoTIFF carries an
        origin and a pixel scale with no rotation terms, so a rotated or warped
        overlay has to be resampled north-up.
      - A `Model` (COLLADA mesh) has no home. interiora holds indoor and building
        models, not arbitrary meshes. Product question, not a small fix.
      - A `gx:Track` lands as a trajectory now, but with no `feature_id` the
        placemark's attributes, style and folder path stay on a separate feature
        with nothing joining the two, and altitude, per-sample angles and
        `gx:SimpleArrayData` columns have nowhere to go.
      - Viewer chrome stays unsupported by design: `BalloonStyle`, `ListStyle`,
        `ScreenOverlay`, `LookAt`/`Camera`, `NetworkLink` refresh.
      - `LabelStyle` scale multiplies an unstated base size, so text size is
        approximate either way. Probably not fixable.
- [ ] **the semantics with no target** (the actual work; geometry and attributes
      are the easy fifth and GDAL does most of that). The specifics differ per
      vendor but the categories repeat: attribute domains and subtypes, typed
      relationships with cardinality, validation and topology rules, cartographic
      text as features, network and utility models, styling and print layouts,
      attachments, metadata, and edit history. Schema concerns like domains and
      subtypes belong in ptolemy, not in a store verne invents. Versioned edit
      history maps onto ptolemy's branching better than onto anything else this
      platform could migrate to, which is where the real fidelity advantage is.
- [ ] **licence boundaries, needs a human to read each vendor's current terms.**
      The line is the same everywhere: the customer's own data in formats they
      hold, and their own hosted content through documented APIs with their own
      credentials, is clean. Vendor-supplied licensed content (basemaps,
      geocoders, demographic and imagery datasets) is not theirs to move, and
      neither is content they can merely see. Prefer open-source readers over
      vendor SDKs, several of which carry terms that do not sit with AGPL
      linking. "With permission" must be a mechanism, not a promise: explicit
      operator credentials and a log of what was extracted, nothing that sniffs
      or crawls.

- [ ] Read ArcGIS Pro's mobile geodatabase (`.geodatabase`) as a source. Parked
      on 2026-09-16: GDAL 3.11.5 opens the file and hands back no geometry, so
      there is nothing to give a verdict on short of decoding Esri's blobs
      ourselves.

      What happens. `ogrinfo` opens the file with the SQLite driver and lists
      the feature tables with their attributes and feature counts, but every
      layer reports `Geometry: None`, the `Shape` column comes through as
      `Binary`, and the layer SRS is `(unknown)`. The geometry is an Esri
      ST_Geometry blob registered in Esri's own `st_geometry_columns` table,
      not in `geometry_columns`, and the open prints `no such module: VSRS` and
      `no such module: VTSpindex` for the Esri SQLite extensions the file
      expects. `ogr2ogr -f GPKG` writes the attributes and drops the geometry.

      Drivers tried, against `LA_Trails.geodatabase` (ArcGIS Online item
      `cb1b20748a9f4d128dad8a87244e3e37`) and `ContingentValuesBirdNests.geodatabase`
      (item `e12b54ea799f4606a2712157cf9f6e41`), both downloaded from
      `https://www.arcgis.com/sharing/rest/content/items/<id>/data`:
      - SQLite, the driver GDAL picks by itself. Opens, attributes only.
      - OpenFileGDB, forced with `-if OpenFileGDB`: `ERROR 4: not recognized as
        being in a supported file format`.
      - FileGDB, Esri's own SDK driver, is not built into this GDAL and is
        ruled out anyway.

      GDAL 3.11.5 docs. `doc/source/drivers/vector/openfilegdb.rst`: "The
      OpenFileGDB driver provides read, write and update access to vector
      layers of File Geodatabases (.gdb directories) created by ArcGIS 10 and
      above", and "The dataset name must be the directory/folder name, and it
      must end with the .gdb extension."
      `doc/source/drivers/vector/sqlite.rst`: "The driver looks for a
      geometry_columns table laid out as defined loosely according to OGC
      Simple Features standards", and "If geometry_columns is not found, each
      table is treated as a layer. Layers with a WKT_GEOMETRY field will be
      treated as spatial tables, and the WKT_GEOMETRY column will be read as
      Well Known Text geometry." Neither page names `.geodatabase`,
      ST_Geometry or the mobile geodatabase.

      Two ways out, neither one takeable now: load Esri's closed ST_Geometry
      SQLite extension through `OGR_SQLITE_LOAD_EXTENSIONS`, which cannot be
      shipped with verne, or decode the ST_Geometry blob, which Esri does not
      document. Recheck when GDAL grows a driver that names the format.
