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

## Audit 2026-12-17, proposed work

Nine read-only audits covered the 28 repos. Nothing was built or run. The reports, with the
trigger and fix for each finding and a list of what was not read, are in
`/home/aaron/tmp/geolang-fix/audit-2026-12-17/`. The names in brackets are the report and its
finding number.

Groups 4 and 5 were each read a second time in the code, except where an entry says
unconfirmed. Size: S is small, M is medium, L is large.

### 4. Features that do not work

- [ ] **sibyl, unconfirmed: Stop during a tool call may leave a session that cannot be used.** The
  stored call has no result (`run.rs:350`). Check whether Bedrock refuses that history. S
  [geolang 12]

### 5. Release and CI

- [ ] **Tag a release.** Commits since the last tag: viewtopia 280, geoplumb 227, tiletopia 63. The
  published self-host bundle is v0.2.0 from 2026-09-17 and pins September images. Add a job that
  starts the release overlay. M [deploy 14]
- [ ] **Clear the Renovate queue.** 93 pull requests are open because nothing merges them, and
  twelve repos are at the limit of five. About 72 have no failing check. Merge those, then turn on
  automerge for grouped minor updates with CI as a required check. M [deploy 12]

### 6. Left from group 6

- [ ] **geodukt writes features without their ids.** topoi features have no id field, so the fix
  starts in topoi. Decide first whether string ids are kept or only integer ids. M
- [ ] **itinera snaps to the nearest node, never to a point along a road.** A start in the middle of
  a long road begins at one of its ends. L [services 13]
- [ ] **fenestra draws no SLD dashes, mark shapes or mark rotation.** All three are parsed. M
  [services 19]
- [ ] **tiletopia refuses section, drawing, DXF, alignment, volume and edit requests on an IFC
  past the mesh memory budget** with 422 `MODEL_TOO_LARGE`. Stream batches through those routes, as
  the tiling job does. M [tiletopia 13]

The low findings are only in the reports.

### 7. Owner calls, 2026-12-17

- [ ] **geolang: offer `compare_layers` and `ptolemy_query` in viewer chats again.** Remove their
  `TOOL_SUPERSEDED_BY` lines and change `test_a_hidden_tool_is_named_with_the_actions_that_replace_it`,
  which asserts both are hidden. `viewer_state.py` says a model given a tool and a viewer action
  takes the tool, so each description has to say when to use it: `compare_layers` for two layers,
  `scenario.compare` for two branches, `ptolemy_query` for a file another tool reads,
  `dataset.draw_branch` to draw. Fix the 1,000 feature cap in `ptolemy_query` first, then score
  the viewer evals. `calculate_isochrones` stays hidden. S [geolang 33]

## Follow-ups from the cargo-deny advisory fixes

`cargo deny check advisories` passes in all 22 repos. The survey is
`/home/aaron/tmp/geolang-fix/scratch/deny-survey.sh <log dir>`, summarized by
`scratch/deny-summary.sh <log dir>`.

- [ ] tiletopia's plugin registry routes store and enable plugin manifests, but nothing
  runs a plugin: `PluginRegistry::load_dylib` in tiletopia-core plugin.rs has no caller.
  README's route table says plugin routes are admin-only "because a plugin runs
  server-wide". Wire a runner or delete the routes and the `plugin-dylib` feature.
- [ ] tiletopia-server lists nubis-core as a dependency and uses none of it.
  tiletopia-ingest's `thin_voxel`, `remove_outliers` and `ground_filter` have no callers.
- [ ] fenestra's GPU path draws a black dot of radius 5 under every labelled point and a
  1 px black stroke under every labelled line, since a `TextSymbolizer` layer sets no
  fill or stroke and jung-vello defaults both to black.
- [ ] collecta-server requires quick-xml 0.41 and calamine 0.39 requires 0.42, so the
  lock holds both, a `cargo deny` bans warning. Moving collecta-server to 0.42 means
  porting the OpenRosa xform and instance code to 0.42's `str` names.
- [ ] itinera's `main` returns `Box<dyn Error>`, so loading a pre-postcard graph prints
  `UnknownFormat { magic: "itinera-graph-v3", rebuild_command: "itinera import" }` where
  the `Display` text says to rebuild it.

## projicio follow-ups

- [ ] The build without the `registry` feature probably still embeds `esri_names.tsv`
  (1.3 MB).
- [ ] Saved transforms repeat each CRS in every operation, 81 KB for EPSG:4326 to
  EPSG:32618.
- [ ] A BoundCRS with a geographic base and a geocentric hub ignores its transformation.
- [ ] `StepParameter` records parameter reads through `Arc<AtomicBool>`. Step setup could
  return the set of keys it read instead.
- [ ] Approximation grid lookup speed has not been measured against `convert`.
- [ ] `candidate_operations_batch` parses `@` epochs itself.
- [ ] `tools/proj-bench` repeats the timing loop of `projicio_run`.
- [ ] At the next PROJ update, pull the items in GeoLang/projicio#52.
- [ ] The licence choice is on hold.

## Open bugs from the 2026-11 audit

- [ ] hosted stack, before Ion uploads go live: `complete_multipart_upload` joins
  parts before it answers, and on EFS a large upload may outlast the CloudFront
  origin and ALB timeouts. Set `origin_read_timeout` and `idle_timeout`, or answer
  before the join. Unmeasured.
- [ ] tiletopia `deploy/terraform`: its CloudFront forwards only `Authorization`
  and `Origin`, so Ion upload signatures covering `Host` fail through that origin.
  `ion_base_url` also has no value on a first apply when it is the CloudFront
  domain. From reading the config, not tested.
- [ ] tiletopia Ion zips: keys with subdirectories answer 403 at PUT, several models
  in one upload are refused where Ion merges them, and the 100 to 1 unpack limit
  refuses mostly-nodata rasters that compress further.
- [ ] tiletopia Dockerfile builds Grok with `-DGRK_BUILD_MERCURY=OFF`, since its `grok`
  stage has no cargo, while the CI `jp2` job builds the mercury codec. CI tests a
  different Grok build from the one the image ships.
- [ ] tiletopia jp2: `read_layout` takes GML only from `header.asocs`, so a GML
  document in a plain XML box is refused as having no georeferencing. Check against
  real GDAL and Kakadu files.
- [ ] platform-auth `check_signing_secret` has no caller, and each service checks its
  secret differently. collecta, geodukt, sibyl, fenestra, geokode and itinera accept a
  secret under 32 bytes. geodukt, fenestra, geokode and itinera start with auth off
  when it is unset. A blank secret lets nobody in, since `decode_token` refuses it. The
  table per service is in the audit report `ptolemy-agora.md`.
- [ ] twin rows from the element store insert and delete only. An element whose name,
  storey or position changed keeps its old row.
- [ ] natural earth through `run_workflow`, from reading the code and not yet run:
  geodukt `--caller-root` refuses those paths, neither deployment mounts natural
  earth on geodukt, and the failure is reported as missing credentials.

## Follow-ups from the 2026-12-03 documentation audit

- [ ] **Ptolemy standalone Compose doubles the executable.** In
  `ptolemy/docker-compose.yml` and `ptolemy/docker-compose.neon.yml`,
  the service's `command` starts with
  `ptolemy` even though the Dockerfile's `ENTRYPOINT` is already
  `["ptolemy"]`. The command also places `--database-url` after
  `serve`, although the flag belongs to the top-level CLI. Found by
  reading both Compose files. As a control, the published v0.2.6 image
  started with its default command and `DATABASE_URL` in the environment,
  then imported and exported the demo roads dataset.
- [ ] **Itinera CLI isochrone output mixes logs and GeoJSON on stdout.**
  In `itinera/crates/itinera-cli/src/main.rs`, the `Isochrone` arm prints
  timing and counts to stdout before the GeoJSON Feature. Running
  `itinera isochrone --center 43.7345,7.4203 --max-seconds 600 --graph graph.bin | jq .`
  on the Monaco graph reproducibly fails at the heading. Keep stdout
  machine-readable if the CLI is intended for piping or redirection.
- [ ] **TileTopia imagery is pending a release.** The published
  `ghcr.io/geolang/tiletopia:latest` image accepts the example TIFF
  upload but returns 404 for `/api/v1/assets/{id}/imagery/tilejson.json`.
  The v0.4.4 tag predates the imagery router added in `6bea7f7`. Verify
  the GeoTIFF example against the first image that carries the imagery API.
- [ ] **GeoPlumb's Dockerfile still describes Projicio as using proj4rs.**
  The comment above the runtime package installation predates the native
  Projicio registry and the retirement of the GeoLang fork. The image has no
  proj-data either, so `search_proj_directories` finds no grid in the container
  and one layer file can give different positions there and on a host with grids.

## Demo hardening

Goal: a signed-up demo user cannot spend the budget, take the service from
others, or damage shared state. What is in place is DESIGN.md §2.9. Finding
numbers refer to `/home/aaron/src/GeoLang/demo-review-2026-09-24.md` (not in
any repo).

- [ ] residuals, in priority order: ptolemy's `migrate` and admin CLI
  commands run with no statement
  timeout by choice, and a slow realtime client drops chat lines past 32 unread.
- [ ] F17 and F18 rollout, owner-run. The code is on master: geodukt
  d1d7606, ptolemy c452f35, geolang 294f692, infrastructure dc1fc28,
  viewtopia 46ecf5a5.
  1. tagged 2026-10-04 and pinned in `docker-compose.release.yml` and
     `preview.tfvars`: geodukt v0.2.1, geolang v0.1.12, ptolemy v0.2.6.
  2. apply with ptolemy at 0 tasks, then invoke
     `geolang-prod-database-secret-refresh` once. Expect ptolemy
     `changed: true`, agora `false`.
  3. as master, `SELECT datname, pg_get_userbyid(datdba) FROM pg_database`.
     ptolemy must be owned by `ptolemy_app` and agora by `agora`. The old
     `REASSIGN OWNED` gave agora every database the master owned, so hand
     any other database back with `ALTER DATABASE <name> OWNER TO ptolemy`.
  4. rotate the master password, then scale up and check a ptolemy topology
     create and an upload.
  Unverified until then: the Data API accepting the multi-line `DO` block,
  and master creating all 13 extensions on Aurora (`pg_partman` in doubt).
- [ ] F17 leftovers, each low:
  - geodukt `project.incremental` and `project.lineage` write
    `.geodukt/*.json` in the working directory every caller shares.
  - ptolemy `PgStore::create_dataset` still writes external columns with no
    probe. No caller passes one.
  - ptolemy's H3 and 3D routes now read external datasets on the external
    pool, untested because CI has neither extension.
  - nothing stops an operator pointing `PTOLEMY_EXTERNAL_DATABASE_URL` at
    the main role. The load workflow does exactly that.
  - the extension list in `database_secret_refresh.tf` copies ptolemy
    migration 015 and has to follow it by hand.
  - the Lambda's master-credential path (`role_name = ""`) has no caller.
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
- [ ] later: sibyl message retention.

## Geokode planet index

- [ ] no OSM diff updates: a refresh is a full 95 GB planet download and a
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

- [ ] rotate `PLATFORM_JWT_SECRET` and the provider keys before the preview
  resumes, see F18.
- [ ] geolang `/upload`: a zip whose CRC does not match passes the pre-check,
  `extractall` raises, the client gets 500, and the raw zip plus an empty
  entry stay in `user_data` with the daily budget charged. Unzipping into a
  temporary sibling folder fixes it but changes how a re-upload with the same
  stem merges with the old files, which needs a decision.
- [ ] the demo wake function URL is public and CORS stops only browsers, so a
  script posting every thirty minutes keeps the preview up at about 5.50 USD
  a day. The landing prompt names Toronto parcels that are not loaded on the
  preview, and the page copies it to the clipboard. `queuePrompt` in
  `src/store/chat.ts` fills the prompt already, only a URL parameter that
  calls it is missing.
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
- [ ] itinera steps carry no location, so RoutingPanel cannot fly to one, and
  slight turns along one road stay separate rows.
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
- [ ] geolang: `geopandas_api` running arbitrary GeoPandas, and `pyqgis_api`
  running arbitrary PyQGIS. `pyqgis_api` passes an algorithm only `uri` and
  `layer_name`, so one that needs an `INPUT` cannot run.
- [ ] ptolemy: k-means for `similarity/cluster` (it is `ntile` over cosine
  distance to the mean embedding), TopoGeometry support, edge and face
  adjacency queries, and a Helm chart that runs an in-cluster postgres.
- [ ] tiletopia: the viewer commands `set_view`, `add_marker`, `classify`,
  `add_geojson`, `set_time`, `clear_entities` and `screenshot`, which exist in
  neither geolang nor viewtopia. `POST /api/v1/catalog/{id}/add` queues a URL
  the job queue cannot read. CityJSON tiling, which the upload route does not
  accept. Cesium for Unreal and Unity compatibility, dropped as unverified.
- [ ] terravista: a configurable off-route threshold (50 m is hard-coded),
  continuous zoom interpolation, a pitch gesture and pitched drawing,
  zoom-interpolated widths and opacity (only colours interpolate), a
  `_destroy` per opaque pointer (only `tv_map_destroy` and `tv_string_free`),
  `TV_GESTURE_ZOOM`, `_ROTATE` and `_PITCH` results (never returned), and the
  offline vector store and TVPK packages over FFI (Rust API only).
- [ ] jung: the full Mapbox GL expression language and drop-in style
  compatibility (a listed subset), a style layer matching its `source`, `type`
  or `filter` (every layer draws every feature), data-driven values for any
  property, a real map projection in the Vello renderer (a linear bbox
  mapping), DEM processing, and polygon fill opacity (only the stroke takes
  `line-opacity`).
- [ ] nubis: fitting the exponential and gaussian variogram models (only
  `fit_spherical` exists).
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
`geolang-platform-<tag>.tar.gz` bundle, and the golden path passed 35 of 35
against a stack pulled from those images alone. Pins live in
`docker-compose.release.yml` and are bumped by hand per release. Open:

- [ ] **Upgrade test has only run backwards.** `scripts/upgrade-test.sh
      <old_image> <new_image>` writes a dataset, branch and features through the
      old image, restarts on the new one, and checks the migration version rose
      and the reads match. Passes from a ptolemy built at v0.1.0 to master
      (2026-09-22). The next release runs it forwards on the new pins, and agora
      once it has a second tag.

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

## Wait for demand

Parked until a real user, a real feed, or a real customer file exists. The
thesis is "a team makes and analyzes a map together in the browser". Refuse
feature-parity fights with ArcGIS, Felt, GEE, Palantir.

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

- [ ] **tiletopia API keys on write routes** (owner call 2026-08-24): keys stay
      read-only until a machine writer exists. Feeding keys into
      `require_editor` changes that middleware's contract.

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

- [ ] **terravista has no iOS or macOS anything.** No `.swift`, `.h`, `.modulemap`,
      `Package.swift` or podspec, no cbindgen config, no generated C header, no
      iOS CI job, and "macOS" appears nowhere in the codebase. The README's
      roadmap keeps a Metal backend and Swift Package Manager distribution as
      planned, and Metal needs the iOS binding first.

- [ ] **terravista's style engine is unreachable and does not parse Mapbox GL
      JSON.** The structs are snake_case serde derives with no renames, while real
      styles use `type`, `minzoom`, `paint["fill-color"]` and stop functions. No
      `tv_` FFI symbol touches the style module, so no host can supply one, and
      the renderer uses its own hardcoded style keyed by layer name.

- [ ] **the next adapter after Esri.** v0.1 covers KML/KMZ, v0.2 the Esri File
      Geodatabase. Pick the next from real customer data rather than
      guesses, and check it against GDAL's driver list before committing to it. The
      recorded order of demand puts the photogrammetry and reality-capture stacks
      next, then the CAD-adjacent platforms. Blocked on real customer data rather
      than on engineering. Full verne write-up under **Plans**.

- [ ] **geogit has no feature-aware merge.** `cmd_merge` calls `repo.merge`,
      which merges one MessagePack blob per feature through plain `git merge`, so
      two edits to one feature become a binary conflict. `ggt resolve` takes one
      side whole, or an edited feature through `--with-file`. The stored encoding is Kart v3 since geogit cd5b44f,
      proven against two blobs from Kart's own test repos, and a custom CRS
      gets Kart's hashed srs id in the working copy. Left on that side: the
      GeoPackage importer names the CRS file after the source table's local
      srs id, where Kart reads the code out of the WKT.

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
      `terrano-core/src/timeseries.rs` computes composites, a per-pixel linear
      trend, change detection, a z-score anomaly and phenology metrics.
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

- [ ] **fenestra service gaps.** WMS answers GetMap and GetCapabilities with no
      GetFeatureInfo. WCS 2.0.1 serves one float64 band with no reprojection or
      scaling. Its OGC API Features has no CQL2 or datetime filter, and neither
      does ptolemy's.

- [ ] **client packages.** No repo publishes a Python package or an npm
      package for the platform APIs. `topoi-wasm`, terrano's WASM build and
      `projicio-wasm` build, and viewtopia vendors them, but none is on a
      registry.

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

- [ ] **nubis LAZ and LAS output.** nubis has no LAZ code, so it reads
      uncompressed LAS only. It writes LAS 1.2 point format 0 only.

- [ ] **geoplumb CUDA output copy, waiting on ort.** ort 2.0.0-rc.15 deadlocks
      when a borrowed device tensor (`TensorRefMut::from_raw`) goes to
      `IoBinding::bind_input`. The binding clones it through an identity
      session, whose own `bind_input` takes ort's global `SESSIONS` lock a
      second time on the same thread. `OnnxModel` on CUDA uses a plain
      `session.run` instead, with the output in ort's device memory and one
      device-to-device copy into a cudarc buffer. When an ort release fixes the
      clone, bind the input and a cudarc output buffer by device pointer and
      drop the copy. Check ort's issues before filing it.

- [ ] **public transit routing.** itinera routes road networks only, and no repo reads GTFS.

- [ ] **SAR imagery.** The "After OTB lite" milestone in `geoplumb/docs/otb-lite-plan.md`:
      a Sentinel-1 reader, `SARCalibration` with thermal noise removal, `Despeckle` with
      `lee`, `frost`, `gammamap` and `kuan`, orthorectification through a SAR sensor model,
      then SLC deburst. No request behind it.

- [ ] **survey and GNSS.** No repo reads RINEX, computes precise positions, adjusts a
      survey network by least squares or does coordinate geometry (COGO). No request
      behind it.

- [ ] **geographically weighted regression.** nubis computes Moran's I, and ptolemy and
      geoplumb cluster, but no repo has GWR. No request behind it.

- [ ] **a WorldView or QuickBird sensor product.** The one open part of
      `geoplumb/docs/sensor-products-plan.md`. No free product was found.

## Open decisions that are not bugs

Deliberate scope calls, each a product decision rather than a defect to fix.

- [ ] tiletopia serves every asset's tiles and `tileset.json` publicly
      (`is_public_read`), even for private assets: anyone holding the asset id
      can read them. The asset listing is no longer public, it filters to what
      the caller may see, so the tile payload is the open part. The
      aggressive CloudFront TTLs on tile paths depend on tiles staying
      public. If private assets ever need gated tiles, decide together:
      per-asset visibility check in the tile path AND a CDN redesign
      (authenticated tiles cannot keep the shared long-TTL cache). The remaining
      post-MVP question is hosting tiles on a separate host (`tiles.<domain>`)
      so authenticated API paths and public tiles do not share a prefix, if
      private-asset tile gating ever ships. Asset metadata, annotations and jobs
      answer 404 to anyone but the owner or an admin (`viewable_asset`), which
      differs from the 2026-08-31 decision that any valid token may read them.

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

### Ptolemy data rules

`ptolemy/docs/data-rules-plan.md`, in five stages. Stage 1 is in ptolemy 2a04fef: every
write checks the schema, domains, subtypes and geometry type, and `/api/v1/checks` runs edits
through the checks without writing them.

- [ ] Stage 1 tests. The plan's stage 1 "Tests" list is unticked, and nobody has checked which
  boxes the stage 1 tests cover. `resolve_and_merge`, `create_incident` and the CLI writes
  have no test.
- [ ] Stage 2, topology rules refused on commit and merge.
- [ ] Stage 3, the `ptolemy-arcade` crate, with calculation and constraint rules over one
  feature.
- [ ] Stage 4, Arcade FeatureSet functions, which read other features and other datasets.
- [ ] Stage 5, validation rules and the error store.

### Verne, ArcGIS rules into Ptolemy

`verne/docs/rules-transfer-plan.md`. Verne carries attribute rules and geodatabase topology
rules out of file geodatabases and feature services into Ptolemy. It starts once Ptolemy runs
those rules on commits (stages 2 to 4 above). None of its parts is built.

### topoi sketch tools

`topoi/docs/sketch-tools-plan.md`. Reshape, orthogonalize, extend and trim, and snapping go
in `topoi-core`, are bound in `topoi-wasm`, and replace the disabled tools in ViewTopia's
Advanced Sketching plugin (`UNIMPLEMENTED` in `src/plugins/sketching/index.tsx`). It does not
depend on Ptolemy. None of its parts is built.

### TerraVista iOS SDK

`terravista/docs/ios-plan.md`. A UIKit `MapView` drawing the `terravista-ffi` output with
Core Graphics, a SwiftUI wrapper, the Kotlin API names, and a Swift package whose binary
target is an XCFramework zip on each GitHub release. GitHub's macOS runners build and test
it. Local runs need the Apple silicon MacBook. None of its parts is built.

### geoplumb across machines

`geoplumb/docs/distributed-plan.md`: sharded batch jobs, replicas sharing a chunk store,
then chunks routed to an owner. None of its phases is built.

### geodukt as a manifest front end over geoplumb

geodukt keeps its TOML manifest, DAG scheduler, incremental runs, lineage, `diff`,
run history, REST server and sinks. Transforms and readers that geoplumb already
has, or can run on window fragments, move onto geoplumb, and geodukt's copies are
deleted. geodukt's router (`geodukt-core/src/routing.rs`) already puts filter,
schema_map and clip on a per-source geoplumb engine and dissolves the fragments of a
full-extent pull back into features.

- [ ] Slice 1, reproject on the engine. Map `reproject` to geoplumb's vector
  `Reproject`. The router assumes no mappable op grows the source extent, so the
  pull window of a node under a reproject is the projected extent. Delete
  `geodukt-transforms/src/reproject.rs`. buffer.rs keeps its own aeqd projection,
  which is internal to the buffer.
- [ ] Slice 3, readers. geodukt-io's GeoJSON and GeoPackage readers go through the
  readers geoplumb's `geojson` and `gpkg` sources use, as Shapefile and CSV already
  do. geodukt keeps only its writers that geoplumb lacks.
- [ ] Open: whole-feature ops. centroid, simplify, buffer, dissolve and spatial_join
  need whole features (buffer also a halo, spatial_join a second input), and
  geoplumb splits features at tile seams. Options: a geoplumb element that pulls the
  full upstream extent and dissolves before applying, or keep them in geodukt after
  the pull. Until decided they stay in geodukt.

### BIM, IFC first

Not promised: Revit, DWG, DGN or iModel parity. DGN V8 and iModel have no open route,
ODA SDKs and the iModel native addon are proprietary. Customers export IFC.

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
  4D schedules, clash detection, bSDD, and the parametric rebar, steel and building
  samples stay out. That Open Platform is still the 2026-11-23 read above.

Wait for demand: 4D schedules, clash detection, bSDD, and `rvt-rs` as a Revit preview
(bounding boxes outside 2024 and 2025 files, no built-in parameter names).

### Cesium Ion, what is left

Owner call 2026-11-13. RVT, DWG and DGN stay out.
4D schedules, clash detection, bSDD and the IFC ingest-budget rewrite stay out.
Placement against a real Ion asset is the blocked `ion-compare.sh` item above,
which needs `CESIUM_ION_TOKEN`.

- [ ] **Coarse DEM for global terrain levels 0 to 6.** The route samples
  `TILETOPIA_GLOBAL_TERRAIN_COARSE_URL` there. The worldwide file is not built.
  No vertex normals and no water mask. Roadmap 2.2.
- [ ] **Global buildings, failed tiles.** A tile answers 503 when overpass-api.de fails
  twice, and CesiumJS never refetches a failed tile.
- [ ] **Gaussian splats still short of Ion.** No CesiumJS run has drawn a tiled
  splat. `tiletopia/docs/reference.md` says a splat re-tile loses its placement, and
  `submit_retile_job` copies it from the latest job. `tiletopia tile` reads a splat
  PLY as a point cloud and writes the centres as black points. Roadmap 2.6,
  and the README rows Splat re-tile and Splat CLI.
- [ ] **Catalog add.** `POST /api/v1/catalog/{id}/add` queues a job whose input
  is the dataset URL. The job queue reads local files, so the job fails. A
  re-tile of that asset answers 404 naming the missing input.
- [ ] **Ion upload leftovers.** A source is one zip, or the single file whose
  extension the source type takes, so several models in one asset are refused
  where Ion merges them. Object keys with subdirectories answer 403.
  `DATA_ERROR` is never reported. `access_token` on the query string stays
  unread. Roadmap section 2's Need line for the Ion contract.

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
edit to guests. Resuming follows the F17 and F18 rollout under **Demo hardening**
and the secret rotation under **Doc sweep**. The plan, in payoff order:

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
- [ ] `scripts/load-toronto.py` has run on a downtown bbox only (3,951 parcels, 89
      areas, 102 s). The full city is an estimate of 4 to 6 minutes, and the hosted
      preview has not been loaded.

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
- [ ] **Nothing caps watches per document.** `MAX_WATCH_RUNS_PER_TICK` bounds
      the work and the oldest-first order keeps it fair, so a document with
      thousands of watches slows every other document's ticks. Same posture
      the README takes on feeds. Add a per-document cap when a real deployment
      shows the need.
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
