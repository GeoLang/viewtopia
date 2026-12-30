# GeoLang: Shipping Plan & Design Notes

> Living document. **This file + [DESIGN_TODO.md](DESIGN_TODO.md) are the single source of
> truth for whole-platform status.** DESIGN.md = state, architecture, what's shipped.
> DESIGN_TODO.md = the actionable backlog. Dated history goes in the per-repo changelogs,
> never here: this file states how things are, not how they got that way.
>
> Owner goal: **ship a usable product**. That means the ViewTopia viewer, the AI agent and
> the backend service stack, not more breadth.

---

## 1. State of the suite

The [GeoLang organization](https://github.com/orgs/GeoLang/repositories) hosts the
product modules, shared crates, infrastructure, and documentation. Every module
uses AGPL-3.0-or-later, and `projicio-core` declares
`AGPL-3.0-or-later AND Apache-2.0 AND BSD-3-Clause AND MIT`. The Rust projects use
shared CI workflows where applicable. GeoLang runs Ruff and pytest in CI.

The three big structural bets are **settled**:
1. **Golden path proven and gated.** The full stack comes up from one compose file and a
   Playwright suite (35 tests, 0 skips) locks the viewer → backends → agent round-trip
   against the live services, in CI, without stubbing geolang.
2. **ViewTopia is one stack.** React (`main.tsx`) is the only front-end. There is no
   vanilla `.js` shell.
3. **The backbone has real tests.** ptolemy carries 722 test functions including conflict-depth,
   write-path and visibility coverage.

Maturity from source-level test declarations (Rust `#[test]`/`#[tokio::test]` attributes,
`def test_` for geolang). The viewtopia number is what `vitest run` reports, since `it.each`
expands at run time:

| Repo | Role | Tests | Read |
|------|------|-------|------|
| tiletopia | 3D tiles / terrain / COG | 1554 | Mature ✅ |
| ptolemy | versioned PostGIS backbone | 773 | Hardened ✅ |
| jung | cartographic rendering library | 357 | Labels render on the default path (style text properties, priority collision, curved along lines, caller-supplied TTF), in the browser via the wasm `Renderer.add_font`, and `{token}` labels read real GeoJSON properties; viewtopia does not use the wasm crate |
| verne | foreign-format inventory + extractor (§2.7) | 237 | ✅ live-load CI against ptolemy |
| agora | live shared map documents (§2.0) | 248 | ✅ documents, presence, feeds and region watches in the platform stack |
| geodukt / fluvius | ETL+workflow / spatial streams | 308 / 235 | geodukt consumed; fluvius not deployed |
| nubis / topoi | point cloud / geometry | 166 / 288 | nubis via geoplumb; topoi as viewer wasm |
| geoplumb | pull-based windowed compute engine (§2.0) | 965 | COG, STAC, GeoJSON and LAS layers served as XYZ tiles; agora region watches reduce over its layers |
| terravista | mobile SDK | 138 Rust | Android fetches and draws (Canvas), including MVT; the core has no GPU backend ⚠️ |
| collecta | field collection | 186 | OpenRosa + attachments + Field Data panel, which publishes a form into a ptolemy dataset |
| projicio / sibyl | CRS / agent loop (§2.4) | 1069 / 186 | ✅ |
| terrano / fenestra | raster / OGC gateway (WMS/WFS/WMTS/WCS/OGC API) | 208 / 182 | ✅ |
| geokode / geogit / itinera | geocode / geo VCS / routing | 124 / 150 / 180 | geogit is CLI-only, not in the viewer |
| interiora | indoor | 88 | ✅ |
| panoptes | imagery ML | 65 | ONNX path real; building segmentation weights published, other models have none |
| viewtopia | flagship viewer | 3,207 Vitest tests + 35 platform E2E | registry panels + plugin panels (§2.6) |
| geolang | NL→GIS agent | 927 pytest functions | wired to ptolemy/itinera/geokode/geodukt (§2.4) |
| infrastructure | Terraform for the AWS deployment (§2.9) | none | `terraform.yml` is its only CI workflow |
| renovate-config | shared Renovate policy | none | active code repos opt in through `renovate.json` |
| GeoLang.github.io | website and developer documentation | none | static site, no CI workflow |

**Current headline risks:**
- **terravista has no GPU backend.** The Android library fetches tiles over HTTP and draws
  on Canvas, including MVT. The Rust core only describes the frame: nothing in it uses
  Metal, Vulkan or wgpu. `android/gradle.properties` declares `VERSION_NAME=0.4.0`, the
  newest git tag is `v0.4.0`, and JitPack reports a passing build of `0.4.0`, so
  `com.github.GeoLang:terravista:0.4.0` resolves. Biggest remaining advertised-vs-real gap
  on mobile.
- **panoptes ships weights for buildings only.** `panoptes-buildings-v1.onnx` is attached
  to the `weights-buildings-v1` release and `--model buildings` reads it from the working
  directory. Roads, landcover, vegetation and change have no weights, so those need a
  user-supplied ONNX file.
- **ptolemy's raw-write CI check has a blind spot.** `ci/no-raw-writes.sh` cannot see a
  mutating Postgres function called through `SELECT`, which `topology.rs` does. Those routes
  are admin-only for that reason.
- **CDN config is validated, not applied.** The CloudFront catalog path forwards Authorization
  and Origin, allows the full method set (the origin 405s what it lacks) and sets TTL 0 so an
  authorized response is never replayed cross-token or post-expiry. Realtime behaviors forward
  `Sec-WebSocket-Protocol`. Tile cache behaviors match `/tiles/v1/assets/*/…` and
  `/tiles/v1/terrain/*`. The Terraform passes `validate` but has not been applied to live
  infrastructure, so the remaining risk is the untested live path.
- **nginx splits tiletopia.** `/tiles/` rewrites to tiletopia `/api/`. `/api/v1/auth/`,
  `/api/v1/realtime/`, `/api/v1/assets` and `/api/v1/terrain/` are special
  locations to tiletopia, and `/v1/assets` and `/v2/tokens` reach it unchanged. Everything else
  under `/api/` is ptolemy. Asset, export, organization, user and token usage calls from the
  viewer must use `/tiles/v1`.

---

## 2. Current architecture (as built)

### 2.0 Live shared map documents (agora)

agora is the live multiplayer service behind `/agora/`: a Rust axum websocket
service owning composition documents in its own Postgres database on the shared
instance. A document is the map composition, not the feature data: the layer
list (order as base62 fractional indexes, visibility, opacity, style overrides,
layers referenced by id, with a `source` for data that must travel: inline
GeoJSON under the op cap, a URL peers fetch (a larger layer goes up as an
agora `application/geo+json` attachment and travels as its url), for an image overlay its four
corners plus an agora attachment url holding the bitmap, for an OGC service
the handle every member requests for themselves, or for a 3D model the
tileset.json url every member loads), annotations, camera
bookmarks,
metadata and members. Concurrency is server-ordered ops with last-writer-wins
per key, no CRDT: the server assigns a monotonic sequence per document,
persists every op, folds them into a checkpoint every 256 ops and keeps a
4096-op reconnect tail, so a join gets a snapshot (carrying the caller's own
actor id and role) and a reconnect replays from `since` or falls back to a
snapshot. Presence (cursor, selection, viewport) relays with a server-stamped
actor, never to its sender, never persisted. Members authenticate with the
shared platform JWT, share links carry a view or edit role and resolve to
short-lived session tokens (`aud: "agora-session"`, so neither token kind can
stand in for the other), the link row decides the role so revocation bites on
the next connect, and the websocket handshake offers the token as the
`["bearer", jwt]` subprotocol, the tiletopia realtime contract, so tokens stay
out of access logs. Everything from the wire is capped by named constants and
rate limited without dropping the connection. The viewtopia client
(`src/live/`) applies ops optimistically, reconciles on ack, bridges the
`useAppStore` layer registry, the annotation store, the OGC layers and camera
bookmarks both ways, draws peer cursors on MapLibre, and re-offers unacked ops
after a reconnect. WMS, WMTS, XYZ and remote PMTiles travel as the service
handle alone; a WFS layer does not, because its features are already published
from the agent layers, and neither does a dropped archive, which is a browser
File nobody else can read. Joining publishes none of the layers already on screen: their ids are
in `unsharedLayerIds` until the layer's share button is pressed, and a layer added afterwards is
published. Starting a document publishes everything on screen. Clicking a peer avatar in the header follows that peer, putting the
local camera on each presence viewport it reports until a local camera gesture
takes it back, told apart from the client's own `jumpTo` by MapLibre only
setting `originalEvent` on a real gesture. Undo is per-user inverse ops. Feature co-editing is phase two: new
op types on the same session routed to ptolemy, which stays the feature
authority.

A document also carries live asset readings. An editor creates a feed on the
document (`POST /agora/documents/{id}/feeds`, a name and an expected interval)
and gets a token back once; a producer opens `/agora/feeds/ws` with that token
as the bearer subprotocol and sends `readings` frames of `{asset, kind, value,
at}`. Agora writes them to a readings table and fans each one out over the map
document's websocket, so every member sees the same values, and marks an asset
offline after three missed intervals with a `liveness` frame. A join gets an
`assets` frame of current state after the snapshot, so a member who just opened
the map needs no replay, and `GET /documents/{id}/assets/at?t=` answers for a
past moment. The readings never enter the document: the client holds them in
`src/live/assetState.ts` and only the threshold rule is document state, one
`assets/rule` op naming a layer, a reading kind, breakpoints with a colour each,
and a default and offline colour. `useAssetColorsMapLibre` turns that rule and
the store into one `match` expression on the feature's `asset_id` and sets it as
the layer's colour paint, leaving the agent layer's own features and colour
alone, and the inspector shows the picked asset's latest value per kind. A rule
naming a 3D tileset layer instead becomes a `Cesium3DTileStyle` over the same
asset ids, `useAssetColorsCesium` applying it to the tileset the layer store
holds, and a picked tile feature shows the matching ptolemy feature's attributes
beside its own. The bottom bar `src/live/AssetTimeBar.tsx` asks `assets/at` for
one past moment, and the store holds that answer beside the live map so both
renderers and the inspector paint the past until Live is pressed, while the feed
keeps updating what Live goes back to.

An alert on a reading is agora's, not document state. `src/live/ReadingAlerts.tsx` in the share dialog creates and
deletes them over `/documents/{id}/reading-alerts`, agora checks each reading as it is stored, and a `readingAlert`
frame becomes a message that stays until it is closed. The bell lists alerts beside mentions.

**Model elements.** A ready IFC asset on the globe is browsed through tiletopia's element API at
`/v1/assets/{id}/`. `TiletopiaElementService` in `src/features/elements/elementService.ts` subclasses
CesiumJS's experimental `ElementService` over a Cesium `Resource` that sends the platform token as an
`Authorization` header, built fresh for each request so a renewed token is used. The `tile_key` of the
model's layer url goes with every request, which opens the elements to a guest of a share link.
Search, group-by and filter resolution are plain functions beside it. The Model Elements panel loads the spatial tree
through `tree/children` one node at a time, draws 200 children of a node and offers the rest behind
Show more, and reads properties through `getElement`, grouped by the text before the first dot of each
key. An editor sends `PUT elements/{elementId}/properties` with a key and a value, and a re-tile reads that value from the IFC. A pick in the scene opens the tree to that element through `tree/parents`. Tiletopia's `/jobs`
is read for a tiling warning when the panel opens a model, when a row's Tiling report is pressed, and when an upload of
the current session finishes. Rows of type model and pointcloud have that button, and the note of a finished job, such as a
missing geoid grid, is shown in the row. Tiletopia marks an asset as ready before it writes the job's note, so an upload is
polled until its job is done.
Elements live in one SQLite file with FTS5 per asset in tiletopia, not in ptolemy, because ptolemy
needs geometry on every insert, caps imports at 50,000 features and has no index on properties.

Choosing an element ends in the ids of elements with a mesh, because only those are in the tiles.
Ids from the chat are checked with `@id` `$in`, 100 to a request, and the result text gives how many
were not found or have no mesh. An id with no mesh of its own acts on what is inside it. A storey
resolves through a `@storey` filter unless another storey has the same name, and every other
container, or a same-named storey, walks `tree/children`. A choice with no mesh in it is refused and
leaves the selection alone. A tileset whose loaded tiles have no `asset_id` property is refused too,
read from `content.hasProperty` on the loaded tiles, since tileset.json lists no feature columns.

`tileset.style` has one writer, `setTilesetStyleInputs` in `src/viewer/tilesetStyle.ts`, which composes
three inputs per tileset: the base style from `src/viewer/tileStyles.ts`, the asset rule from
`useAssetColorsCesium` and the element sets from `useElementStyleCesium`. The rule takes the colour
over the base, and falls back to the base's colour when that is a plain expression. A selected element
takes the highlight colour over both, and hidden and isolated elements are not drawn. The element sets
are `Set`s read by custom `show` and `color` objects on the `Cesium3DTileStyle`, because the 3D Tiles
expression language has no set lookup, so each feature costs one lookup on `asset_id` whatever the set
size and every tile an element appears in is covered. A feature with no `asset_id` still takes
`picked.color`. `src/features/elements/store.ts` refuses a set over 100,000 ids and a filter matching
more, with a message and without truncating. A search chooses at most 1,000 elements.

The Model Section panel and `tileset.section` cut one tileset with one axis plane through its
`clippingPlanes`. Extra planes, from a click on a face or an alignment cross-section, are kept beside
that axis plane, and each can be deleted. The held section is the state the collection is written from,
so a cut stays when the panel closes. Cesium
measures the plane in `root.computedTransform`, multiplied by an east-north-up frame at the root's
centre when the root's untransformed centre is above -100 km, so the axes are the model's own.
Project files and project maps, at schema version 2, save the 3D model layers as `tiles3dLayers`, and
`modelStatesByAsset` holds, per tiletopia asset id, the selected, hidden and isolated element GlobalIds,
the model section with its outline, any extra face planes, and BIM mode with its navigation and the GlobalId and scope of the
shown storey. Only the model open in the element store has element sets. A storey view saves the
isolation from before it, since showing the storey again isolates its elements. `restoreModelStates`
checks the shape of every saved entry, since a project map from the server reaches `applyProject`
without `parseProject`. A malformed entry is refused with a note naming the model and the field, and the
other models are restored. Opening a project waits, with no time limit, until each model's tileset
loads, its layer is removed, or `useLayerLoadErrorStore` has an error for the layer, which gets a note.
It then checks the saved ids with `readElementsById`, leaves out the ones tiletopia no
longer has, and says how many in a notification. Saved empty sets clear the live sets when the model is
the open one. It applies the section,
then enters BIM mode and shows the storey directly when a Cesium globe is on screen. A save while a
tileset is still loading writes the state from the file. A version 1 file reads as version 2 with no
saved model state. The panel's controls show what `readTilesetSection` answers and write through
`applyTilesetSection`, and re-render on `subscribeTilesetSections`, so a cut made elsewhere moves them. The
panel's outline switch sets `edgeWidth`, which paints fragments next to the plane.
`ClippingPlaneCollection` has no cap fill, so `SectionCapsOnGlobe`, mounted by `ViewerArea` on the Cesium
globe, re-renders on `subscribeTilesetSections` and, for each enabled axis plane and each face plane of a
tiletopia model, reads the cut polygons from `GET /v1/assets/{id}/section` 300 ms after the plane stops
moving. An axis cut sends `axis` and `position`. A face plane sends `nx`, `ny`, `nz` and `offset`. Each
plane is drawn as one `Primitive` of `CoplanarPolygonGeometry` fills and one `Primitive` of
`PolylineGeometry` outlines, and a ring is clipped against the removed side of every other plane. The fill and the outline width come from the element's IFC class on that response: curtain, plate and member, window, door, column, slab, roof, wall, and grey for any other class.
Each instance uses the tileset's `root.computedTransform` as its `modelMatrix` and is moved 1 cm towards the
removed side. The panel's axis and position go to tiletopia unchanged, because with the root's
untransformed centre below -100 km, as for tiletopia's models in local metres, the section frame is
`root.computedTransform` itself, the frame `root.transform` maps to ECEF. An earth-fixed model's section
frame is east-north-up at its centre, which is not axis-aligned in the tileset frame, so it gets no caps and
the panel says so. A newer plane aborts the request in flight and drops its answer. The request state of
each model is in a zustand store, which the panel reads for its note and error. A cap of a selected
element takes `tileHighlightColor`, the colour the tile style gives selected features, and a selection
change redraws the caps from the answer already held. Clicking a cap selects its element as a tile pick
does. Caps go when the cut turns off or the model leaves the globe. A cut from the panel,
`tileset.section`, a BCF viewpoint, a project file or a BIM storey cut gets caps the same way, with the
panel open or closed.

**Combined models.** tiletopia saves a combined model as a name and a list of base asset ids, and answers the newest
tiled version of each. `openCombinedModel` in `src/features/combinedModels` puts one 3D layer per model on the globe and
removes layers of their older versions, so a live map shares them like any layer. The files are not merged into one
model, because each has its own versions and two exports of one project can use the same element id. For the same reason
the element store has the selected, hidden and isolated sets of each model apart while `showsAllModels` is on: the open
model's sets are the ones the other tabs read, and `setsOfOtherModels` has the rest by layer id.
A grouping of a combined model is saved on it in tiletopia, which measures each model on its own with it. `quantitiesOfAll`
adds the answers up in the browser. Carbon factors stay with each model.
The schedule is saved on it too, and tiletopia answers the linked elements per model. A clash test is saved on its first
model. Colours and elements that are not built yet are set per layer with `setAppearances`: `colorById` and `notBuilt` are
those of the open model, and `appearanceOfOtherModels` has the rest.

**Issues, versions and IDS checks.** The Model Elements panel has Elements, Issues, Versions and IDS
tabs, and the last three call tiletopia's coordination routes through `src/features/coordination/api.ts` with `fetch` and the
platform token as an `Authorization` header. BCF topics belong to the model, so every version reads the
same ones. `restoreViewpoint` in `src/features/coordination/viewpoint.ts` maps BCF coordinates through
`tileset.root.computedTransform`, sets the camera with `camera.setView` and an identity `endTransform`,
checks the selection and visibility exceptions with `resolveElementIds` and puts them in the element
store, and turns one clipping plane square to an axis of the section frame into the model section. Several
planes, or one plane that is not square to an axis, are kept as face planes. A plane with no direction is
dropped, and a viewpoint with no plane turns the section off. Agora holds the
viewer's annotations. A pin placed on the Cesium globe has a height in metres above the ellipsoid, and a pin placed on a 2D map has none. An annotation has no element id. A BCF viewpoint includes the selected element ids. BCF topics stay in tiletopia. A change report is polled every two seconds
until it is complete or has failed. When the open version is one of the two compared, `useChangesInScene`
colours its elements by kind of change through `setColorById`, with unchanged elements see-through. Elements
only the other version has are drawn from that version's tileset, isolated to their ids. That tileset is a
primitive outside the layer store, so it is not saved with a project or sent to a live map, and it follows
the open version's section without caps. Uploading a version posts to `/tiles/v1/assets` with
`base_asset_id`, and the panel shows no upload progress. The Versions tab exports the open version as
DXF. With a cut height, the request includes `cutHeight` and the file is 3D faces at or below that height.
With a section position, the request includes `axis` and `position` and no `cutHeight`, and the file is the
cut's closed outlines as 2D polylines in the plane. The role is not known in the viewer, so writes
are offered to everyone and a 403 is shown as a role refusal.

Topic writes go through `PUT /v1/assets/{id}/bcf/topics/{guid}`, which replaces the whole topic except its
attached files. Those change only through `POST` and `DELETE` on the topic's `documents` route. An edit
or a new comment reads the topic again first and changes only its own fields on that copy, so a comment
another user added in between stays, and the last writer still wins a race between the read and the
write. The topic's author is the signed-in user's email, or their name when there is none. Saving a topic
can add a viewpoint from `captureViewpoint`, the reverse of `restoreViewpoint`: the camera through the
inverse of `root.computedTransform` with the vertical field of view, the selected set, the hidden set or
the isolated set as visibility exceptions, the enabled model section, and each face plane. A
captured viewpoint has no snapshot, since tiletopia has no snapshot upload. Snapshots of imported
viewpoints are read with `fetch` and the bearer header and shown from an object URL, because an `img`
request sends no `Authorization` header. A change report row resolves its GlobalId in the open version
with `resolveElementIds`, selects the result and flies to it. An element the open version lacks, such as
one removed in it, gets a note instead.

An IFC upload can include an `.ids` file in the multipart field `ids`, and the check starts when the asset is ready. A new version with no file is checked against the newest earlier version's stored IDS file. The IDS tab still posts a different file to `POST /v1/assets/{id}/ids` and polls `GET /v1/assets/{id}/ids` every
two seconds while its status is `running`. The `report` field is the output of IfcOpenShell ifctester's
JSON reporter, and the tab reads only fields that `reporter.Json` writes on both the `v0.8.0` and the
`master` branch of IfcOpenShell: the totals, and per specification and requirement the status, counts,
`description` and `failed_entities`. A failed element is selected by its `global_id` the same way as a
change report row, through `useShowElementInScene` in `src/features/coordination/showElementInScene.ts`.
The same ids are painted red on the model. A selection stays the yellow highlight, and opening another
model clears the paint.
A 503 from tiletopia with a JSON message is shown with a hint about `TILETOPIA_IDS_CHECK_URL`, and a 503
with no JSON message is shown as tiletopia being unreachable, because nginx answers that one. Only a 409
with the code `IDS_CHECK_RUNNING` shows the running check. A 409 `ASSET_NOT_READY` or `ASSET_NOT_IFC`
shows tiletopia's message as an error. The tab shows only when the model's name passes `isIfcFileName`,
the test the Assets panel uses.

**BIM mode.** `enterBimMode` in `src/features/bim/bimMode.ts` records the settings it changes and
`leaveBimMode` writes them back: `frustum.near` to 0.1 m, `logarithmicDepthBuffer` on,
`depthTestAgainstTerrain` off, `enableCollisionDetection` off, `minimumZoomDistance` to 0.1 m and spin and
zoom inertia to zero. The camera stays where it is on leaving. A session ends when its viewer is
destroyed or its model is removed or replaced in the Model Elements panel. `useBimNavigationCesium` binds
input while a session runs, and `BimModeBadge` over the viewer shows the controls and a Leave button with
every panel closed.

Orbit calls `camera.lookAtTransform` with an east-north-up frame at a double-clicked point, and Cesium's
controller then turns about that point. Its zoom stops one metre from whatever is at the centre of the
screen. Walk turns off the controller's inputs, takes the floor height from `scene.pickPosition` on a
clicked model pixel and keeps the camera 1.6 m above the floor. A click sets a floor only when the normal
from two neighbouring `pickPosition` samples is within 20 degrees of up. Each step casts
`scene.drillPickFromRay`, which the 1.147 typings leave out as private, along the direction of travel at
0.5 and 1.3 m. Each cast takes up to three hits, nearest first, and Cesium draws the scene once per hit,
so a step costs at most fifteen ray pick draws. A hit closer than 0.3 m after the step stops it, or a third cast 20 degrees to the left gives
the wall line, the step slides along it and a fourth cast checks the slide path. A cast down from 1.8 m
above the floor at the new position sets the next floor, refuses a surface more than 0.3 m up, and
refuses a step with no model below. That is three casts on a free step and five on a slide. A cast
takes the nearest hit on the open tileset whose `class` feature property is not `IfcDoor` or
`IfcDoorStandardCase`. tiletopia tiles doors as closed leaves, so skipping them lets the user walk through
a doorway. The globe, other layers, measurement points, labels and pins never block, and a wall behind
one of them still does. Each ray
pick renders the scene through a 0.1 m wide orthographic view, where features the element style hides
have no geometry, so hidden and isolated-out elements do not block. Tiles that are not loaded are not hit. Left clicks in walk do not select elements.

Storeys come from walking `tree/children` through `subject` nodes. A storey view puts the mesh ids from
`meshedContentsOf` in the element store's isolated set, so the tile style reaches every fragment of each
element in every tile. A choice with storeys below reads every storey of the same parent and compares the
median of their elements' `location.center.height`. A storey's top is the `baseHeight` of the next
higher storey under the same parent, which tiletopia derives from the storey's placement, or from its IFC
Elevation when it has no placement, as metres above the ellipsoid. The cut at the top is a z section of the model section frame at that height
above the frame's origin, and is offered only when the frame's z axis is within about 0.1 degrees of
vertical. With no elevation on the storey or none above it, the panel says why and offers no cut. A floor
plan looks straight down in an orthographic view and, when the storey top is known, cuts there. An
elevation looks north, east, south or west and leaves the section as it is. Back to 3D restores the
perspective field of view. The 3D storey view still isolates that storey.

The Model Section panel projects a tiletopia model to visible and hidden lines. A cut that is on adds
the section as visible lines. Length and angle dimensions are measured on that sheet, and the sheet
downloads as DXF in metres. The Versions tab still exports the section cut alone.

An IFC alignment is read from `GET /v1/assets/{id}/alignments`. The panel scrubs a station along it and
can cut a plane across the tangent. Stations include the height of the vertical profile. An alignment
with no curve geometry in the file has no stations, and the panel shows the reason.
Named stations of the file are on the map and can be searched. When one of them has a station value, the
panel numbers the whole alignment from it, `12+400.0` in kilometres and metres, or in hundreds of feet when
the file's length unit is the foot, and jumps to a typed number (`src/features/scene/stationNumbers.ts`). A
later station value starts a new count, as at a station equation, and a number that occurs twice goes to the
first place.

Under the alignment, `GET /v1/assets/{id}/earthworks` compares a new survey or design with an old survey or
existing ground. The new one is chosen elements of the model, an uploaded terrain or a surface of an uploaded LandXML
file. The old one is a terrain or such a surface. The panel lists cut, fill and net, which is fill minus cut, per
interval when the design is elements. It shows the area of each that the other does not cover, tiletopia's warning when only one of the two
names a vertical CRS, and drapes the answer's image
on the globe's terrain, red for cut and blue for fill (`src/features/scene/EarthworksControls.tsx`). A LandXML
model has no alignment, so there the fields are directly under the section controls and list the total alone. An
asset is a LandXML when its name ends in `.xml` or `.landxml`. The Construction panel starts with the same fields and needs
no model on the globe, so two drone surveys are compared there (`src/components/tools/ConstructionPanel.tsx`).
The Volume panel measures the globe's terrain in a drawn polygon against a base height, with the same sign of net
(`src/components/tools/VolumePanel.tsx`).

An editor can move or yaw an element in its parent placement, replace its mesh, or add and delete an
element or a containment or aggregate relation. The write goes into the IFC through
`POST /v1/assets/{id}/edits` and this view draws the new mesh until a re-tile. Deleting an element hides
its tile copy. A relation does not change the mesh. Volume, from
`GET /v1/assets/{id}/elements/{elementId}/volume`, is the absolute volume of that element's mesh.

CAD edges set `tileset.edgeDisplayMode` to `SURFACES_AND_EDGES`. The switch shows only when the glb of one
loaded tile has `EXT_mesh_primitive_edge_visibility` on a primitive, since tile content has no public way
to the `Model` that records this. Cesium's scene keeps its edge framebuffer once a frame has requested it,
and has no public way to drop it. Repeated elements are in that primitive too: tiletopia writes them as
ordinary triangles when the tile carries edges, because CesiumJS 1.147 draws instanced edges without the
instance transforms.

A measurement click on the Cesium globe snaps to a model edge in the default 25 pixel region, then to a
model surface in that region. A snapped point keeps its height in metres above the ellipsoid. A click with no
model in the region lands on the ellipsoid with no height. Distance is the straight line between the points,
and area is the area of that polygon. When no point has a height, including every point placed on the 2D map,
the measurement keeps the ground distance, the geodesic area and a ground-clamped line.
While a measurement is armed, a marker follows the snap under the pointer, cyan on an edge and yellow on a
surface. The marker is removed from the scene during the snap so it cannot cover the model.
"Snap to" in the panel offers an exact edge, corner or centre once a tiletopia model is on the globe. Each
click then sends one `POST /v1/assets/{id}/elements/{elementId}/snap`, answered from the element's stored
geometry (`src/viewer/exactSnap.ts`). A click with no such place within 25 pixels adds no point and says so.

Pieces of an asset are cut in the Export panel (`src/features/modelCuts/`): a model or scan, or a terrain
with an image, along a drawn area or a layer with one area. They are `CLIP_POLYGON` archives of `/v1/archives`,
listed until the user deletes them. The outline button in Assets runs `/v1/assets/clipping-polygon` and adds
the result as a vector layer. The outline is an asset of its own too.

A document also carries region watches, which are agora's own schedule rather
than anything a producer sends. An editor draws a polygon, names a geoplumb
raster layer, a reducer and an interval, and optionally a threshold and a webhook
(`POST /agora/documents/{id}/watches`); agora reduces that region over the layer
on its interval and relays each run as a `watchReading` frame, after sending
every watch as a `watches` frame on join. The frames carry no webhook url and no
webhook secret, so a share link guest on the same socket sees what a watch
measures and not where its alerts go. Watches never enter the document either:
`src/live/watchState.ts` holds them keyed by id with a bounded ring of recent
readings each, the reading frame moves the watch's run time on and drops the
error it answered past, and `src/components/tools/RegionWatchPanel.tsx` reads
that store, lists the readings agora kept over the readings route when a watch
is picked, and creates one from a polygon in the draw store. The region itself
is a MapLibre source and two layers built from the same store
(`useWatchRegionsMapLibre`), for the same reason peer cursors are: it is state
the socket carries and no member should be writing it back into the document.

### 2.1 Platform topology

The shipping unit is `docker-compose.platform.yml`, all fronted by ViewTopia's nginx on
`:5174` so the SPA talks to every backend same-origin via relative paths (`/api/*`,
`/tiles/*`, `/martin/*`, `/agent/*`, `/jupyter/*`, `/ogc/*`, `/agora/*`, `/collecta/*`,
`/plumb/*`, `/api/indoor/*`, `/speech/*`). The nginx config is
`deploy/nginx-platform.conf`, reached through a stub include
(`deploy/nginx-platform-include.conf`) plus a `deploy/` directory mount, so config edits
take effect with `nginx -s reload` instead of a force-recreate.

```
                    Browser (ViewTopia SPA, :5174, nginx)
                                   │  same-origin proxy
   ┌──────────┬──────────┬─────────┼─────────┬──────────┬──────────┬─────────┐
 /api/*    /tiles/*  /api/geocode /api/route /agent/*  /jupyter/*   /ogc/*
   │          │          │          │          │          │          │
┌──────┐ ┌─────────┐ ┌───────┐ ┌────────┐ ┌─────────┐ ┌────────┐ ┌────────┐
│ptolemy│ │tiletopia│ │geokode│ │itinera │ │geolang- │ │jupyter │ │fenestra│
│feature│ │3D tiles/│ │geocode│ │routing/│ │api +    │ │(python │ │OGC WMS/│
│store +│ │terrain/ │ │(OSM   │ │isochr. │ │tools    │ │cells)  │ │WFS/WMTS│
│geoproc│ │COG/asset│ │ pbf)  │ │(graph) │ │executor │ │        │ │WCS/API │
└──┬───┘  └─────────┘ └───────┘ └────────┘ └────┬────┘ └────────┘ └────────┘
   │                                            │            fenestra reads its
┌──┴────┐                                  ┌────┴─────┐      features from
│PostGIS│                                  │  sibyl   │      ptolemy's REST API
│ :5432 │                                  └──────────┘      (PTOLEMY_URL)
└───────┘                                 (agent loop)
```

- A variable `proxy_pass` that names no URI passes the request URI as the client sent it, query
  string included. After a `rewrite … break` it passes the normalized URI and the query string.
- Compose gates nginx on tiletopia's healthcheck, so a cold bring-up never exposes the
  window between the container starting and the process serving requests.
- fenestra sits behind `/ogc/` with the prefix stripped, so WMS/WFS/WMTS/WCS are `/ogc/wms`
  etc, and fenestra's own `/ogc`-prefixed OGC API Features lands on `/ogc/ogc/*`. Its
  capabilities documents build absolute URLs, and without an override they build them from
  the bind address (`http://0.0.0.0:8080/...`), which is unusable direct and bounces clients
  off the proxy. Compose sets `FENESTRA_PUBLIC_URL=<origin>/ogc`. The `:3003` publish stays
  for dev and is reachable in the loadtest via `LOADTEST_FENESTRA_URL`.
- tiletopia's WMTS and TMS documents, Ion answers and Ion upload location start with
  `TILETOPIA_ION_BASE_URL`, the viewer's origin. nginx sends their paths (`/api/v1/assets`,
  `/api/v1/terrain/`, `/v1/assets`, `/tiletopia_ion_uploads/`) to tiletopia through
  `$request_uri` with no rewrite. `/tiletopia_ion_uploads/` also passes `$http_host`, because
  S3 Signature V4 covers the path and the `Host` header with its port.
- **The agent calls the same backend REST APIs the viewer does.** `geolang-api` is configured
  with `PTOLEMY_URL`/`TILETOPIA_URL`/`GEOKODE_URL`/`ITINERA_URL` plus geodukt. Agent runs
  execute on the `sibyl` service, which calls back into geolang-api's `/tools` endpoints for
  in-process tool execution.
- Backends are independent Rust services except `geolang-api` (Python), `aavaaz` (Python,
  `speech` profile) and `jupyter` (scipy-notebook for python notebook cells). Two services
  reach the shared Postgres instance and each owns its own database there, `ptolemy` and
  `agora`. fenestra goes through ptolemy's REST API. collecta, geoplumb and interiora keep
  their state in their own volumes.
- The panels and loadtest CI jobs bring up a stack without geolang, so viewtopia carries no
  `depends_on` for it (nginx resolves `/agent/` at request time) and compose marks geolang's
  `env_file` `required: false`.

### 2.2 Service responsibilities

| Service | Lang | Role | State |
|---------|------|------|-------|
| ptolemy | Rust | Versioned PostGIS feature store + geoprocessing, git-like branch/diff/merge, industry vertical endpoints (`/api/v1/*`) | PostGIS |
| tiletopia | Rust | 3D Tiles / terrain / COG / asset server + analysis endpoints + collaboration WS, JWT auth + portal | volume |
| geokode | Rust | Forward/reverse/autocomplete geocoding from an OSM `.pbf` | `data/region.osm.pbf` |
| itinera | Rust | Routing + isochrones + delivery optimization over a prebuilt graph | `data/graph.bin` |
| fenestra | Rust | OGC gateway WMS/WFS/WMTS/OGC-API/WCS over ptolemy + a GeoTIFF coverage dir | reads ptolemy, `COVERAGE_DIR` |
| agora | Rust | live shared map documents, presence, feeds and region watches over websockets (§2.0) | `agora` database on the shared Postgres |
| collecta | Rust | field forms, OpenRosa submissions and attachments, publish into a ptolemy dataset | `collecta-data` volume |
| geoplumb | Rust | pull-based windowed compute, COG/STAC/GeoJSON/LAS layers served as XYZ tiles and zonal reductions | `geoplumb-cache` volume |
| interiora | Rust | indoor venue maps and indoor routing | `interiora-data` volume |
| geodukt | Rust | ETL workflow executor, validates and runs TOML manifests (internal `:8100`) | bind-mounted workspace |
| geolang-api | Python | NL→GIS agent tools + `/tools` manifest and executor, drives the viewer + calls the backends | cache |
| geolang-executor | Python | runs the tool code, holds no platform secret, no published port | `geolang-outputs` volume |
| sibyl | Rust | agent loop, LLM calls, sessions | sqlite volume |
| aavaaz | Python | speech to text for dictation, behind the `speech` compose profile | none |
| jupyter | n/a | python notebook kernels for viewtopia notebook cells | scipy-notebook |
| viewtopia | JS/TS | The SPA (this repo) | nginx |

- geodukt's container runs as uid 999 against a host-owned bind mount, so compose pins
  `user:` or every pipeline sink fails.
- fenestra pins `terrano-core` at tag `v0.2.0` and calls only the single-band
  `read_geotiff` and `write_geotiff`. terrano master is 0.3.0 with no tag. Its code
  since `v0.2.0` changes COG range reads, which fenestra does not call.
  tiletopia tracks terrano's master branch: its terrain analysis (slope, aspect,
  hillshade, hydrology, viewshed) and elevation reads come from there, so terrano
  pushes before tiletopia builds.
- tiletopia picks a tiler by file extension. Meshes (glTF, glb, obj, FBX, IFC, GML) go through
  this repository's own readers and mesh tiler, and only GeoJSON, GeoPackage and KML reach
  mago-3d-tiler, a jar named by `TILETOPIA_MAGO_JAR`, because the native readers take no vector
  input. A source whose own coordinates are z-up rotates the written glTF, since the tileset's
  frame is the ENU one the root transform names.
- tiletopia builds a PMTiles archive by running `tippecanoe` as a subprocess with a memory
  limit, a timeout, a work-directory quota and its stderr captured into the job record, which is
  the only place it reports progress or explains a refusal. Linking it is not an option: it
  builds no library, its entry point takes `sqlite3 *` and STL types across what would be the
  ABI, it calls `exit()` throughout, and its configuration is global mutable state. ptolemy's own
  MVT path stays live from PostGIS, because an archive is stale the moment someone commits and
  editable data is what tippecanoe cannot serve at all.

### 2.3 Authorization model

One HS256 secret signs `{sub, exp, role}` tokens every service accepts, so a user is one
subject across the platform. The tenancy unit is that subject and the resources it owns or was
granted: there is no org boundary above it. The organizations, org_members and
`datasets.org_id` that `008_tenancy.sql` created are dropped again by migration 028, because
nothing enforcing ever read them and the `org_members` fallback in the informational `/check`
routes could answer allowed where the write ladder refuses.

ptolemy enforces that ownership in two middleware layers over the same id resolution, read
visibility and the write gate.

**Visibility (read side).** Datasets have per-dataset visibility. A private dataset answers
404, not 403, and is filtered out of every listing. The resolver maps every dataset-owned id
kind a path can name (features, rasters, pointclouds, STAC collections, attachments) back
to its dataset, so `/rasters/{id}`, `/pointclouds/{id}`, `/stac/collections/{id}` and
`GET /attachments/{id}` all 404 on private data, and `/stac/search` filters by visible
datasets. Pointcloud query/profile are classified as reads so anonymous callers reach public
data, with the visibility middleware as their only gate. Terrain reads are anonymous.
MapLibre draws a 404 tile as an empty one and raises no error, so ViewTopia compares the
`datasetId` of each branch layer with one `GET /datasets` to find the layers the user cannot read
(`features/datasetAccess/`). The live map and project sharing dialogs use the same listing to name
the layers of private datasets.

**Write ladder (write side).** Every mutating route is gated on `ensure_branch_writable` /
`ensure_dataset_writable`: a write-permission ladder with creator auto-grant, dataset-admin
delegation and revoke-lockout protection. The editor role alone is not enough, because
without the ladder an editor could write to any public dataset they hold no grant on. The
ladder fails closed: a dataset with no grant rows denies every enforced writer rather than
falling back to the role gate, and migration 027 backfills an admin grant for each such
dataset's `created_by`. A dataset whose `created_by` is blank or a machine label is skipped
and stays instance-admin-only until an admin grants, so a deployment needs at least one
instance admin, and a service account writing to datasets it did not create needs a grant. Three
routes check in-handler because their target arrives in the request body. The three topology
routes are admin-only because they issue schema DDL and discard the dataset id, leaving
nothing to ladder. The four `/permissions` routes are deliberately exempt: `require_dataset_admin`
is the stricter gate there, and running the ladder as well would lock a dataset admin out of
the case they need it for.

**Every path-based policy decision keys on axum's matched route template, never the raw
request path.** A free-text trailing segment is caller-controlled, so a raw-path exemption
list let `DELETE /datasets/{id}/tags/trace` read as an exempt compute endpoint and delete
rows past the gate. A template comes from this crate's own route tables, which ends the class
rather than the instance. The convention the gate rests on is the first `{param}` of the
template, not the first uuid-shaped path segment. The tests drive the live router, walk the
real mounted route table and plant policy keywords in every free-text terminal segment.

**Unguarded writes fail to compile.** Raw write statements live in `ptolemy-storage` behind
`WriteGrant`, a struct with a private field that only the ladder can mint, and each guarded
write takes the id it writes under *from the grant* rather than from its own arguments, so a
grant cannot be aimed at a target that was never checked. `Writer` and `WriteGrant` stay
separate on purpose: one is the input to the check and must stay freely constructible for the
CLI, the other is the output and is worth nothing unless it is unforgeable. `pool()` is split
into `read_pool()` and `unguarded_pool()`, the latter banned by name inside `ptolemy-api` by
`ci/no-raw-writes.sh`. That script's own header records its limit: it cannot see a mutating
Postgres function called through `SELECT`.

**Every mounted route is swept against a migrated database.** `tests/route_sweep.rs` derives
the route list from the router itself, by parsing axum's `Debug` output for the internal path
table, so a new route is covered without anyone remembering it. It calls each one with fixture
data and fails on SQLSTATE 42703 and 42P01, which is the class where a handler names a column
or table the migrations never create. The SQLSTATE cannot come from the response, since a
handler flattens the error to `internal error` and the ArcGIS facade answers 200 with the
failure in the body, so every database error goes through `errors::log_db_error` and the test
reads the logged code. An extractor rejection also fails the sweep, because then the handler
never ran and the sweep proved nothing. Coverage is only as deep as the SQL branches the
fixtures reach, which is what per-route query variants are for. Routes needing an absent
extension answer 501 rather than 500: MobilityDB for the five trajectory analytics routes,
pgvector for the four similarity routes.

**Workspaces, projects and roles.** ptolemy holds workspace and project names, descriptions,
memberships, owner/editor/viewer roles and invitation records. ViewTopia reads and mutates them
over authenticated `/api/v1` calls and keeps none of that metadata in IndexedDB. Any signed-in
user creates a workspace and becomes its owner, a workspace editor creates projects and becomes
their direct owner, project access is inherited from the workspace or granted directly, and the
effective role is the highest of the two. Owners manage direct members, pending invite links and
deletion, editors update metadata, viewers read and switch. An invite link is stored as a token hash
alone, grants editor or viewer and never owner, and carries the expiry its creator names, which
ViewTopia sets seven days out (`SHARE_LINK_EXPIRY_DAYS`). Owners also add a known user by JWT
subject, since there is no user directory. ptolemy emails the link when `SMTP_URL`, `SMTP_FROM`
and `PUBLIC_BASE_URL` are set, and the share dialog offers the email field only when the server
reports email configured. A project's shared state is `project_state(project_id, key, value jsonb,
updated_at, updated_by)` behind `GET/PUT /api/v1/projects/{id}/state/{key}`, viewers reading and
editors writing, capped at 5 MB per value: ViewTopia keeps its map snapshot under `map` and its
dashboards under `dashboards`. The value is opaque to the server, so a snapshot shape change
needs no migration. A project is also a third attachment owner beside a dataset and a feature,
in the same one-owner CHECK, which is what carries overlay bitmaps.

**Project roles reach datasets and documents.** A ptolemy dataset carries a nullable
`project_id`. Attaching one needs dataset admin plus project editor or owner and makes the
dataset private, detaching never makes it public again, and the read, write and admin checks take
the max of the explicit grants and the project role, mapping viewer to read, editor to write and
owner to admin. ViewTopia's Project menu offers Manage Datasets to editors and owners, listing
every readable dataset with Attach on the ones in no project and Detach on the ones in this one.
An agora document carries the same nullable `project_id`, set at creation or by a
document editor, and access to a project-linked document is the max of its members row and the
project role, mapping viewer to view and both editor and owner to edit. agora resolves that role
by calling ptolemy `GET /api/v1/projects/{id}` with the caller's own bearer, cached 30 seconds per
document and user, so a revoked membership can still reach the document for that long. ptolemy
unreachable, refusing, or unconfigured (`PTOLEMY_URL` unset) falls back to the members row alone.
`GET /documents` folds the role in with one call to ptolemy's `/api/v1/projects` for the whole
listing, so the Live picker offers a project editor the documents their role reaches, and
ViewTopia sends the active project id when it creates a live document.

**Invariants:**
- An external dataset is read-only. Writes answer 409, attachment uploads included. Exempting
  attachments would mean threading a flag through the ladder for a workflow nobody has, and
  "external means read-only" is the simpler invariant.
- A write to a missing dataset answers 404, not 500.
- tiletopia: assets have an owner, destructive writes are owner-or-admin, `/v1` and native
  writes are editor-gated. Roles are managed in-service with argon2id hashing. Annotations are
  asset content, so writing one is editor-gated plus owner-or-admin on the target asset, and a
  delete is scoped in SQL to the asset in the path. Plugin-registry mutations are admin-only.
  The asset listing shows the caller's own assets plus ownerless legacy rows, admins all.
  Tiles stay public by asset id, which the CDN cache TTLs depend on, so the boundary protects
  metadata and writes rather than tile bytes.
- tiletopia access tokens follow Ion's `/v2/tokens`. Any account makes them, with scopes, chosen
  assets, allowed page URLs and an expiry. The value is shown once and stored as its SHA-256. A
  token never does more than its account may at the time of the request, writes included, and it
  ends with the account. The viewer signs in with an account only, an access token is for other
  apps.
- A tiletopia sign-in is a row in its `sessions` table, and every request to tiletopia looks it up,
  so a log out, demotion or removal works there at once. The other services check only the
  signature and accept the token until it expires, up to 24 hours.
- tiletopia's STAC search and collection list proxy `TILETOPIA_STAC_API`. Absent data answers
  4xx/503, never an invented payload.
- tiletopia webhooks deliver for real: subscriptions in SQLite with mint-once `whsec_`
  secrets, HMAC-SHA256 signed posts with bounded exponential backoff from a worker
  started with the server, and the advertised event set equals what the code emits
  (job.completed, job.failed, asset.deleted). The signature covers the body only, so
  replay protection is the receiver's, deduped on the stable delivery id header.
- tiletopia's scheduler runs real jobs: interval, one-shot and five-field UTC cron
  schedules persisted in SQLite, a worker claiming due jobs each tick, and only
  actions with real entry points behind them (re-tile an asset, prune export files,
  prune settled job rows). Three consecutive failures disable a job.
- tiletopia audits from one middleware inside `auth_middleware`, so a request with no token or
  a bad one never reaches it. Only the routes listed in `AUDITED_ROUTES` are recorded and only
  when they answered 2xx, because recording refusals would let a caller fill the table by being
  refused in a loop and recording every mutating method would bury the data writes under this
  server's many compute-only POSTs. A row is id, timestamp, user (`unidentified` when auth is
  off), action, resource type and id, details, success, and optional ip and org. The resource id
  is the last template parameter's value, which is empty for a create. An audit write that fails
  is logged and dropped, since the mutation has already happened. Reading the log is
  instance-admin only, capped at 1000 rows a read, and an hourly batched sweep drops rows past
  `TILETOPIA_AUDIT_RETENTION_DAYS` (default 30, 0 keeps everything).
- ptolemy audits every mutating route from one middleware inside the write gate
  (actor, method plus matched template, resource type, target id; refusals and reads
  are not recorded, an audit failure never fails the user's write). Webhooks are an
  outbox: delivery rows are inserted in the same transaction as the change (commit,
  merge, branch create, schema change), claimed with SKIP LOCKED, HMAC-signed, five
  attempts with capped exponential backoff, dead letters kept with their error.
  Webhook management is instance-admin: a subscription redirects dataset content to
  a caller-chosen URL. The delivery worker retires settled deliveries and the events
  nothing pending references, hourly in LIMIT-batched deletes
  (`PTOLEMY_EVENTS_RETENTION_DAYS`, default 30, 0 keeps everything). ptolemy has no
  SSE, websocket or job routes, no rate limiter and no lock enforcement. Nothing reads
  or writes the `feature_locks` table from migration 006.
- collecta: forms carry a creator. Creating a form or submitting needs editor or admin, reading
  submissions is creator-or-admin, and form definitions are instance-readable so collectors can
  discover them. A form id cannot be taken over: the upsert carries the ownership test in the
  same statement.
- geolang: executing a tool needs a valid platform JWT when `PLATFORM_JWT_SECRET` is set. The
  manifest stays open because sibyl fetches it before anyone signs in. Unset means no gate,
  which is the standalone dev flow, the test suite and the evals.
- An unknown role string grants nothing anywhere. Every service parses the claim into a closed
  enum rather than comparing strings, so a typo or a future role fails closed.
- ptolemy config reads and metrics are admin-gated, and audit identity comes from the JWT.

### 2.4 Agent stack

**sibyl** (Rust: axum, rusqlite, its own OpenAI chat-completions client) owns the agent loop,
sessions and summarize-on-overflow history. The client speaks OpenAI chat completions to any
named provider: `SIBYL_CLOUD_API_BASE` defaults to `https://api.x.ai/v1` with
`grok-4-1-fast-reasoning`, and providers stored through `PUT /model/providers` in sqlite
override the environment. `geolang-api` serves a `/tools` manifest plus an executor,
where tools run in-process with no sandbox and no source shipping, and proxies runs as NDJSON
behind the `agent_event_stream` seam, so the viewer's AG-UI contract is untouched. **AG-UI is
the viewer's agent channel.**

**The viewer sends its own state and its own catalogue.** Every run's AG-UI `state` is
`{ viewer, actions }`: a compact snapshot of what the map is showing and the viewer's action
catalogue, one entry per capability with its description and typed parameters. geolang's
`src/api/viewer_state.py` renders both into the system turn, so the model reads the layers,
camera, project and live document instead of guessing, and it acts through one open command,
`viewer_control(action='run', name, args)`, which reaches the viewer as a
`__VIEWER_CMD__` marker carrying `{action: 'run', params: {name, args}}`. A capability added
to the viewer's registry needs no geolang change. `run` is the only action geolang knows:
the action names belong to the viewer's catalogue, and the 93-task set in
`evals/viewer/` is what scores the model against it. Contract details in geolang's
`docs/api_reference.md`.

**External agents come in over MCP.** geolang-api serves 40 tools to sibyl over HTTP and 38
of them to outside agents as stateless
streamable HTTP at `/agent/mcp`, behind the same platform JWT gate. The MCP manifest drops
`sql_query`, which declares `TOOL_RUNS_CALLER_CODE`, and `run_workflow`, which declares
`TOOL_NEEDS_USER_APPROVAL`. A request carrying an
`X-Agora-Document` header (document id or share link token) lands its map effects in that
live document: `__UI_SPEC__` layers become `layers/` ops (inline under 48KiB, published to
an open-read URL otherwise), camera commands become presence, and the agent joins as
`agent:<caller sub>` granted edit through the caller's own token. Live layer entries carry
the publisher's colour in `styleOverrides.color`. Contract details in geolang's
`docs/api_reference.md`.

**Plans are geodukt manifests.** The agent composes a geodukt TOML manifest as its execution
plan: `plan_workflow` validates it, the viewer renders the steps with a validated badge, and
approving posts the manifest verbatim twice, to `/agent/workflow/approve` and then to
`run_workflow` with `notify` so the model's session learns the run happened. The first post is
the only record geolang has that a person agreed, and `run_workflow` refuses a manifest
without one, so a model that calls it on its own gets an error instead of a run. A refused
approval shows its reason in the panel and runs nothing. The manifest downloads with a copyable `geodukt run <file>.toml`,
which reproduces the run exactly through the same executor, so no generated script can drift
from what ran. A failed run still records its steps: `execute` returns progress alongside the
error, so the record shows the steps that finished, the one that died with its own message,
and the ones never reached. Every plan step carries `runs_caller_code`, read from the tool
module's own `TOOL_RUNS_CALLER_CODE` declaration, which only `sql_query` sets, and the plan panel
labels such a step before approval rather than gating it.

**Identity flows end to end.** The viewer sends its platform JWT to `/chat/agui`, sibyl
carries it per run (in memory only, never persisted or logged), geolang's tool executor puts
it in a ContextVar, and its ptolemy/tiletopia/geodukt clients attach it. `PTOLEMY_API_TOKEN`
survives only as the headless fallback. geodukt validates the same secret, takes either an
editor-or-admin platform token or a role-free tool token carrying the exact `geodukt:run` scope
on `POST /run` and on every `/gp/*` route, and records the caller's `sub` on the run. The run
history routes `/runs` and `/runs/{id}` are behind their own check. `/validate`, `/operations`
and `/health` stay open so headless planning and the evals still work.

**The manifest format is flat.** A step's parameters sit directly under the transform, so a
nested `[transform.params]` table is read as one parameter literally named `params`. This
bites anyone writing a manifest by hand.

**Manifest validation is strict.** Required parameters are enforced once in the registry and
checked identically on `/validate`, `/run` and both CLI paths: `distance`, `epsilon`,
`to_crs`, filter's `field` and `equals`, clip's four edges, expression's expressions.
`schema_map` must do at least one of rename, drop or add, and `/gp/clip` has no whole-world
default, so a buffer with no distance is refused rather than silently run at 1 metre. Most
transforms take one input, but `spatial_join` takes a second: its required `join` parameter
names the earlier step whose features to join against, so it can appear in a manifest.
Known limit: `check_parameters` catches a missing required parameter but does not reject an
unknown one, so a misspelled parameter sitting beside a valid one still validates.

**Evals** (`geolang/evals/`) score NL-to-manifest against the expected pipeline graph, never
prose. `--repeat` exists because scoring one sample per task let a flaky task report a clean
sheet. A rejected manifest is not counted as the model's answer. The newest recorded run of
the 10-task workflow set scores 0.96 aggregate for the local Qwen3.5-35B-A3B model at three
runs per task, with three tasks flaky. `evals/viewer/` is the separate 93-task set that
scores the viewer action catalogue.

**Tool behaviour worth knowing:**
- `assess_environmental_risk` is deterministic: stable geocode pick, rounded grid, batch retries.
- `download_population_grid` computes `pop_total` as a GHS-POP zonal sum inside the dissolved
  clip polygon, for clipped and unclipped runs alike. WorldPop is the fallback and speaks the
  real async contract (geojson param, task polling, pyramid sum).
- Area and buffer geometry is computed in UTM, not 3857: Mercator inflated the reported areas
  ~2.7x and shrank the rendered buffers ~40%.
- `query_elements` reads a BIM model's elements through tiletopia's element API with the
  caller's bearer token, and reports units and cut-off pages in its answer.

### 2.5 ptolemy data model

- Versioned feature store with git-like branch/diff/merge and a fork-aware `features` view.
- **The features view must be branch-scoped by every consumer.** Walking all branches' chains
  is the difference between 5.7s flat filters and 3-48ms branch-scoped ones.
- A dataset may declare the geometry type `geometry`, so a mixed-geometry container does not
  have to split. `geometry_type` is free text with no CHECK constraint.
- An attachment belongs to a dataset *or* a feature, enforced by a one-owner CHECK, so a
  style's icon has a carrier without inventing a feature.
- A feature version carries a half-open `[valid_from, valid_to)` valid range, exposed through
  the `features` view and filtered by `?valid_at`. Valid time reaches `DiffOp` because that is
  the only path into `feature_versions`, and an `Update` with both fields null inherits the
  previous version's range, so a properties-only patch cannot silently erase it.
- `FieldDef` carries `alias: Option<String>`, defaulted and omitted when absent so existing
  schemas are untouched. The API deserialises schemas into typed `FieldDef`, so a field the
  type does not name is dropped even though the column is JSONB. ViewTopia mirrors that shape
  in `src/lib/datasetSchema.ts` and displays the alias (§2.6).
- Trajectories pick a JSONB fallback path per request so they work on the stock PostGIS that
  CI and the compose stack run. The five trajectory analytics routes stay MobilityDB-only.
- External sources push predicates down (3-15x, and plain GiST indexing suffices).
- The `DataStore` trait is implemented by `ptolemy-geopackage`, `ptolemy-mongodb` and
  `ptolemy-elasticsearch` only. `PgStore` does not implement it and no binary links those three
  crates, so the deployed API talks to Postgres directly.
- ptolemy publishes `ghcr.io/geolang/ptolemy` from `.github/workflows/docker.yml`. No OpenAPI spec.

### 2.6 ViewTopia internals (this repo)

**Shell layout.** The header is a ribbon: brand, project switcher and the live map's name left, the tabs of the
tool groups (Map, Actions, Analysis, Simulate, Tools, Data, Plugins) in the middle, people, comments, Share, chat,
settings, preferences and the account right, and under them the labelled tools of the open tab,
in one 54px row. Tools that do not fit are in a More menu at its end, and the Map tab scrolls sideways instead. Folded, it is one 48px row, and the open tab is in localStorage. The Map tab has measure, inspect, 2D/3D and fly-to. `Header` measures
the three groups, and the tabs move to a second row when they are wider than the window. Theme, tour, plugin
manager and chat-only mode are in the preferences menu. The chat sidebar starts closed and the
chat panel owns session management. The renderer and basemap selects live in a popover behind a
map-corner button, not in the ribbon. The minimap is opt-in via Settings.
Layers and the legend are tabs of one card at the top left of the map (`MapCard`), drawn beside whatever tool
panel is open. It folds to a button, and the fold and the open tab are in `viewtopia-app` in localStorage. With no
layers it is open and 101px high. `setActivePanel` and `togglePanel` with `layers` or `legend` open the card at that
tab, except on phones and in chat-only mode, which have no card and open them as a tool panel. While the card is
open, `--map-card-space` in `global.css` moves left and centre panels right of it. When the map is too narrow for the
card and the open panels, the card shows as its button, and clicking it closes those panels. Ctrl+. (metaKey maps
to the same combo, so Cmd+. on mac) collapses header, aside, panels and map widgets for a
map-only view, as does Map only in the ribbon, and a button on the map brings them back. On phones the toolbar is its own compact row under the header (tabs, fly-to,
Layers and Inspect one tap away, everything else folded into one "All tools" menu) and chat is
a bottom sheet with a floating toggle. Not chased from the Felt audit: their canvas annotation
renderer and per-frame cursor rotation, still below the visible waterline.

**Renderers.** Two globe renderers, not three: CesiumJS (3D globe) and MapLibre GL (vector
globe) with the deck.gl data-viz layers interleaved into MapLibre through `MapLibreOverlay`
(`@deck.gl/maplibre`, `interleaved: true`), so analysis/agent/panel layers draw in the same view
as the vector globe, terrain relief and OGC rasters. There is no standalone deck.gl renderer.
The overlay keeps its Deck private, so the registry holds the overlay itself, registered from
its `onLoad` because picking throws before that, and mirrors the pushed layer array to
`window.__viewtopiaDeckLayers` for e2e assertions. MapLibre 6 ships as ES modules only: the
app sets `setWorkerUrl` because maplibre resolves its worker beside its own module URL, and
the exported standalone pages (story, export-map plugin) load it with a module script from
unpkg.
Persisted state and share links that say `deckgl` fall back to maplibre. Leaflet is the 2D
map, plus a synced split view. Picking/draw/measure/agent-layers survive renderer switches.

- Feature picking goes through one map click handler that asks the overlay first
  (`deck.pickObject`), because `queryRenderedFeatures` never returns deck's custom layers.
- deck's screen-space aggregation layers (HeatmapLayer, ScreenGridLayer) cannot draw on the
  MapLibre globe projection. Heatmaps therefore use MapLibre's native
  `heatmap` layer type: `src/lib/mapHeatmap.ts` owns the spec store and the
  radius/intensity/weight → `heatmap-*` paint mapping, `useHeatmapsMapLibre` re-adds the layers
  after a basemap swap, and both the Heatmap panel and `add_heatmap` go through it. There is no
  screen-grid command: `add_hexbin` covers density aggregation and draws on the globe.
- Split view panes are a list of `{renderer, basemap, hiddenLayerIds}` entries, the viewer itself being pane 0
  in the app store, each pane with its own basemap picker, all driven by one shared-camera hub
  with a re-entrancy guard and a subscribe-time snap, with clean teardown so the WebGL context
  limit holds. The layout is two panes across or a 2x2 grid, derived from how many panes there
  are rather than stored, and the viewer is the top left one. A swipe compare overlays two
  panes under a clip path, so it is two panes only. Compare panes may also draw with Leaflet,
  on the raster approximation of a vector basemap. Clicking a pane makes it the active one,
  which is what the map-corner basemap and renderer pickers style and what the 3D and 2D tabs
  switch: the viewer pane goes through the app tab and shows Leaflet in its own quadrant, a
  compare pane swaps its renderer to Leaflet and back to the globe it left (`globeRenderer`),
  and the split never collapses. The viewer's renderer field stays a globe because the tool
  bindings assume one. Only the UI keeps Cesium to one pane: the
  option is closed wherever another pane holds it. A pane's `hiddenLayerIds` is
  what lets two panes draw different things: every agent-layer hook skips a layer
  its own pane hides, which is how the Scenario panel puts a base branch on one
  side and a scenario branch on the other.
- Agent layers reach a pane by subscription, not by effect ordering: `useLeaflet`, `useMapLibre`
  and `useCesium` publish the instance they build as state, and the three `useAgentLayers*`
  hooks key every effect on that instance rather than on the app-level renderer and tab. A pane
  switching renderer after mount builds a new map, and the hooks re-add against it because they
  saw it appear.
- All navigation, bookmarks included, goes through the shared fly-to pipeline, which is what
  makes it work on the 2D renderers and for bookmarks that carry no camera.
- The 2D map tab disables the renderer select and the vector basemap options.
- A `.pmtiles` file picked from disk in the basemap popover becomes the basemap
  itself: a vector archive through the Protomaps layer set with the app's own glyphs and
  sprites, a raster one as a single raster source, both over `pmtiles://<file name>`. Only
  MapLibre reads it, so Cesium, Leaflet and the minimap draw no basemap while one is
  selected rather than substituting a hosted raster. The archive is a browser File, so a
  reload and a project file both come back naming it and asking for the file again.
- A server tileset (a large vector file built into PMTiles by tiletopia, served under
  `/martin`) is an `ogcLayers` entry drawn by MapLibre only, the same rule as the local
  PMTiles basemap: Cesium filters the type out and the layer UI says so. The import path
  offers the server route for supported files and requires it over 50 MB
  (`BROWSER_IMPORT_LIMIT_BYTES` in `src/features/tilesets/api.ts`).

**3D Tiles layers.** `useTilesets3dCesium` draws every entry of `src/store/tiles3dLayers.ts`: an asset from the
Assets panel, a URL from the chat, a project's layers and a live map's. Its `extensionsUsed` in tileset.json says
which of three kinds a tileset is, so a layer entry has no kind of its own:

- `3DTILES_content_voxels`: a `VoxelPrimitive`, because `Cesium3DTileset` refuses the extension. It is in
  `loadedVoxels` instead of `loaded`, and `layersWithFeatures` leaves it out wherever a model is needed: the
  `tileset.*` actions and the asset rule. The layer's `voxelStyle` (variable, minimum, maximum, ramp) is written once
  someone changes it, and is part of the project file and of the live entry's `styleOverrides.voxels`. The shader is
  generated from it, so `voxelShaderText` refuses a variable that is not in the grid, a range that is not two numbers
  and an unknown ramp: a project file or a peer can send any text. A grid that reaches below height 0 is drawn
  without a depth test, since the globe would cover it. `patches/cesium@1.148.1.patch` rounds the values CesiumJS
  reads from its octree texture: on an NVIDIA GPU they were one too low, and every ray hit the same cell. It also applies
  styles to glTF points per point, as CesiumJS does for `.pnts`, because the scan page colours points by height and
  intensity. pnpm
  refuses to install another CesiumJS version until the patch is made again or deleted.
- `3DTILES_content_gltf_vector`: a `Cesium3DTileset` with `heightReference: CLAMP_TO_TERRAIN`, orange until it is
  styled. A style is always set, because CesiumJS 1.148 fails when a vector tileset's style is removed. Its picked
  features are `Cesium3DTileVectorFeature`, which CesiumJS leaves out of its type declarations
  (`src/types/cesium.d.ts`). CesiumJS drapes lines and polygons and leaves points on the ellipsoid.
- any other: a `Cesium3DTileset` at its own heights.

The Assets panel polls a tiling job until the asset is `ready`, or is `error` with the job's error text. A
`cancelled` job ends the same way and is shown as cancelled. The tiling report skips cancelled jobs, since
tiletopia serves the tiles of the job before.

**Editing a branch feature.** The Dataset Editor edits properties, redraws a whole geometry
through the draw tool, and moves one vertex at a time by dragging handles the map draws over
the open feature, with every released drag queued as one update against the version the row
was opened at. Its WKB codec reads Z, M and GeometryCollection geometries, keeping Z and
dropping M, so a feature ptolemy holds in any of those forms is still selectable and editable.

**Which service answers for a layer.** Every layer type in the viewer is served by one
service, reached at one prefix (§2.2 says what each service is):

| Layer or panel data | Service | Route |
|---|---|---|
| datasets, branches, features, projects, workspaces | ptolemy | `/api/v1/*` |
| server tilesets and their `/martin` vector tiles, PMTiles exports, terrain bundles, 3D Tiles assets | tiletopia | `/tiles/v1/*`, `/martin/*` |
| live documents, comments, presence | agora | `/agora/*`, the `/agora/ws` socket |
| agent layers and tool outputs | geolang | `/agent/geojson/*` |
| the layer list a region watch reduces over, and its raster tiles | geoplumb | `/plumb/*` (`src/lib/geoplumb.ts`) |
| field forms, submissions and attachments | collecta | `/collecta/api/v1/*` (`src/lib/collecta.ts`) |
| indoor venues, levels and indoor routes | interiora | `/api/indoor/*` (`src/lib/indoorMaps.ts`) |
| geocoding and routing when the platform serves them | geokode, itinera | `/api/geocode/*`, `/api/route`, `/api/isochrone` |
| WMS, WFS and WMTS the platform serves | fenestra | `/ogc/*`, which the viewer asks itself only for SLD conversion (`/ogc/sld/symbology`) |
| a WMS, WFS, WMTS, XYZ or PMTiles URL the user typed | whichever host that URL names | as typed |
| basemaps | the configured tile host (`src/hooks/basemapTiles.ts`) | as configured |
| elevation profiles and cross sections | tiletopia | `/tiles/v1/elevation/profile`, with an account |

A layer that cannot load says which of those failed. Every client names the service on
status 0, 502, 503 and 504 ("<service> is unreachable"), a layer that failed carries the
reason and a Retry on its own row in the Layers, Data Sources and tileset lists, a commit
the server refuses is dropped from the sync queue and shown once rather than retried, and
the header lists the services that answered no health probe. A sync that got no response, a
429 or a 5xx runs again after 2 s, doubling, five attempts in all, and the delay starts over
after a sync with none of those.

**Agent UI.** Chat panel plus a registered viewer command protocol. The agent emits commands
(flyTo, addLayer, measure, deck layers, style-by-*, ~20 tool commands) that execute
client-side, and the agent side is geolang's `viewer_control` tool. Chat replay and markers
work on all three renderers. The plan panel shows one line per step with its operation,
parameters, input and outcome, the failing step's reason in a tooltip rather than inline, and
written outputs as download links (the serving route is not a `:path` route, so links use the
basename). Agent-supplied strings reach the renderers as data, never markup: Leaflet
tooltips take an element with `textContent` because a string tooltip is parsed as HTML,
MapLibre marker colours are assigned to `style.background` rather than interpolated into
`cssText` so a value carrying a second declaration is dropped, and Cesium labels are WebGL
glyphs that never touch the DOM.

**Named actions.** `src/actions/` is the one list of capabilities a typed prompt can reach:
63 entries, each a name, a description, typed parameters, a `reads` flag and a `destructive`
flag, registered by its domain module and run through `runAction`, which coerces the arguments,
checks the enums and the required ones, drops unknown keys and throws naming every problem.
The panel offering a capability calls the same function the action does, which is why the
Scenario panel's compare logic sits in `src/features/scenario/compare.ts`, the asset rule write
in `src/live/assetRule.ts`, the scrubber's fetch in `src/live/assetHistory.ts`, viewshed,
flood and the profile sampling in `src/features/terrain/`, shadows, clipping and model sections in
`src/features/scene/`, the element selection in `src/features/elements/`, travel time and the spatial stats grid in `src/features/analysis/`,
and the import, OGC service, SQL workspace and STAC asset paths in
`src/features/dataSources/` and `src/features/stac/`. The analysis results draw straight on
the renderer as the `viewshed-result` and `flood-result` sources rather than as layers the
`layers.*` actions can reach. A layer,
project, document, feed, dataset or branch argument is an id or a name
(`src/actions/resolve.ts`): exact id, then exact name, then a unique case-insensitive
substring, and an ambiguous or missing name throws naming the candidates. `layerIndex.ts` is
the one list of every layer across the app, agent, raster, OGC and 3D tiles stores, each id
once. `snapshot.ts` builds what the model is told the viewer shows, `dispatch.ts` is the `run`
command handler, and every result or error is posted as a system message in the chat. A
destructive action is held in `confirm.ts` and the chat asks for a confirming reply, where yes,
y, ok, confirm or do it runs it without reaching the model and anything else cancels and goes
on to the agent as a normal prompt. A read action's text is sent back as a follow-up turn shown
only as a system line, at most `MAXIMUM_FOLLOW_UPS` per user prompt. The catalogue is kept in
the `tests/unit/fixtures/action-catalogue.json` golden fixture, which is what geolang's
`evals/viewer/catalogue.json` is copied from.

**Chat-only mode.** `?mode=chat`, "Chat-only mode" in the preferences menu and the palette's
"Chat-only Mode" entry all set the same unpersisted `chatMode` flag, and the URL is rewritten
on toggle so a reload stays in the mode. The header, panel dock, toolbars, Space-Time panel,
overlay corner handles and the first-run and tour overlays are not rendered, the chat aside is
open, a floating "Exit chat mode" button sits over the map, and the panel and measure shortcuts
are off. Entering posts one system message naming what still needs the mouse: drawing and
annotation placement, measuring with the cursor, picking a feature by click, vertex drag, image
overlay corner drag, the swipe handle, the context menu. A viewer command that only opens a
panel says which panel it would have opened rather than opening it. The actions themselves run
the same in both modes.

**Dictation.** A mic button beside the send button toggles it. `src/speech/` opens
`ws://<host>/speech/` (nginx to the Aavaaz WhisperLive socket, Upgrade forwarded, the
platform JWT offered as `['bearer', token]` subprotocols, which Aavaaz verifies on the
handshake with `AAVAAZ_JWT_SECRET`, set from `PLATFORM_JWT_SECRET` in compose, the same HS256,
`exp` and `sub` required, any `aud` refused, and answers `bearer` on the 101), sends the
WhisperLive handshake (`language: 'en'`, `task: 'transcribe'`,
`use_vad: true`, float32), then on `SERVER_READY` opens the microphone through an
`AudioContext` at 16 kHz and an AudioWorklet that posts quarter-second float32 frames. The
server resends its last ten segments with revisions, so `mergeSegments` keeps only completed
segments from before a window's first start and takes the window as the rest, and the text
lands after whatever was typed before the mic went on. Stopping sends a binary
`END_OF_AUDIO`, keeps the socket for the final window, then closes. The service is the
`aavaaz` compose service behind the `speech` profile (NVIDIA GPU, checkout at
`../../Aavaaz/aavaaz`), no host port, no API key, and the button is offered only when
`/speech/health` answers, so a stack without it shows nothing.

**Tool panels.** 64 registry panels in `src/components/toolMenus.ts`, spread over the Actions,
Analysis, Simulate, Tools, Data and More menus, plus 20 plugin panels (measure,
feature-picker, geojson/style editors, geocoding, routing via itinera, terrain profile,
cross-section, heatmap, spatial stats, weather/wind, shadows/lighting, raster/COG,
space-time, notebooks, the industry verticals wired via plugins to ptolemy `/api/v1/*`).
Every registry panel is always shown, and there are no dead buttons in the default UI.

- Signed-out and keyless states replace failed requests. Terrain/Flood/Solar and Viewshed
  read the session before POSTing, disabling Run behind a sign-in hint. The basemap-catalog panel
  previews and selects Jawg tiles only once its access-token setting is filled in, and
  street-view needs a Google Maps API key for the embed. Neither keyed host is contacted
  before its key is set.
- Analysis panels read the shown renderer's view and draw results on it (`viewBounds.ts`).
- **External services.** Geocoding is geokode only (`/api/geocode/forward`). Its planet
  index holds named objects (places, admin boundaries, named POIs, named streets) plus house
  addresses for loaded regions, and a miss is a miss: nothing on the platform falls back to
  Nominatim, and geolang's download_osm_data takes the OSM id from geokode and the outline
  from Overpass. Routing prefers itinera (`/api/route`) with the public OSRM as the fallback
  for a stack without it. Both go through the offline API cache, so a query asked before
  still answers with no network, and offline the OSRM fallback is not attempted at all:
  `services/geocode.ts` and `services/route.ts` raise instead, so the panel says the user is
  offline rather than reporting an empty result. Open-elevation, open-meteo and Overpass are
  online only, because every one of them is keyed by a fresh line, view or camera bbox that no
  second call repeats, and they refuse through `requireOnline()` with the same message rather
  than through whatever the browser's failed fetch throws.
- The terrain panel defaults to the platform service with a graceful no-source state. tiletopia
  serves quantized mesh for Cesium and a terrain-RGB endpoint (mercator XYZ, mapbox encoding,
  anonymous) for MapLibre relief. It also serves prebuilt quantized-mesh bundles, listed
  anonymously at `/tiles/v1/terrain/bundles`, and the panel offers one provider option per name
  it finds there. A stack without tiletopia answers 404 and a tiletopia with nothing on disk
  answers `[]`, so the panel shows the bundle group only when there is a bundle to pick.
- The layer panel lists agent-drawn layers as well as plugin-host layers, with working opacity,
  remove and download. One id can sit in the layer list and in the store the renderers draw
  from, so the panel shows one row per layer, the row whose controls reach what is drawn, and
  visibility is written to every store holding the id through `setLayerVisible` in
  `store/layerControls.ts`.
- A layer or marker colour from the agent or a file is parsed or dropped (`lib/color.ts`).
  Beyond injection, Cesium's `Color.fromCssColorString` answers undefined where its typing
  promises a `Color`, so one unreadable colour would stop the draw of every layer behind it.
- An image overlay dragged out of square renders warped on MapLibre and Cesium. Leaflet drapes
  onto a rectangle only and shows the envelope, which stands: it has no native quad warp and a
  plugin dependency is not worth one renderer's edge case.
- Choropleth bakes the class colour into each feature as simplestyle properties, which Cesium
  already honours per feature, so MapLibre and Leaflet need only a few lines each. It is offered
  only for a numeric field with more than one distinct value.
- The Space-Time panel draws tracks as a cube, time on the vertical axis, with a sweep plane,
  ground shadows and a trail window over the entities the map holds. An import is capped at
  `MAX_TRACK_POINTS` (100k) points and strided down past it. Eight analyses run in a worker off
  the main thread: colocation, co-travel, geofence crossings, pattern of life, network
  metrics (nodes on each entity's last fix, a line per link), clustering, prediction and
  data quality. The deliberate line is that this is a movement cube and not an
  intelligence platform: no ontology, no CDR import, no classification markings, no per-record
  access control, no entity resolution and no case management.
- A project carries its map, and the map lives on the server: the snapshot goes to ptolemy under
  the project's `map` state key, debounced behind any change except a camera move, and is read back
  on project switch and on sign-in. Only owners and editors save it. `projectMaps` in IndexedDB is the
  offline cache, with the server version each map was read from. The PUT sends that version's
  `updated_at` as `expected_updated_at`, and on a 409 `mergeProjectMaps` does a three-way merge per
  layer, marker, overlay, model state and deal field, with this browser's version where both sides
  changed one, then saves again. A save the network refused goes out again on the next change, the
  next project switch, or the browser's `online` event. Overlay bitmaps go up as ptolemy project
  attachments and the snapshot names them, with `overlayImages` as the local cache, so a member who
  has never seen a picture still draws the overlay. An overlay whose bitmap has not arrived is in
  `missingOverlays`, which every save includes. A project with no stored map keeps what is on screen,
  so creating one forks the current map rather than clearing it. At sign-in `restoreProjectMap`
  decides what happens to the map on screen. If it is the same project, changes made after the session
  ended are merged with the server's map like any other local change. If it is work saved in no project,
  the user is asked to add it to the project or drop it, and a viewer is offered a file instead. When
  a different user signs in, `watchAccount` in `projects/accountChange.ts` leaves any live map and
  clears every store with map or session content before a project opens. Annotations, bookmarks, chat
  sessions and favorite STAC catalogs exist only in this browser, so they are set aside under the
  leaving user's id and come back at that user's next sign-in. Notebooks, DuckDB
  tables and settings belong to the browser and stay as they are. `projectMaps` entries and queued
  dataset edits have a user id, and only the signed in user's are sent. While a live document is
  joined the project map is neither drawn nor saved, and leaving the document reads it from the server again.
  Switching projects inside a live document imports the project into it, because the outbound sync
  watches the stores `applyProject` writes. Dashboards sit in the same store under
  the project's `dashboards` state key rather than in localStorage, so they follow the project
  rather than the browser. A project holds at most one deal, the snapshot's optional `deal`
  field: a name, a status, a shortlist of parcel feature ids each with a label, and the ids of
  the live map comment threads behind it. `DEAL_STATUSES` in `features/deals/deal.ts` lists the
  five statuses and the moves each allows, so a closed deal stays closed and a dropped one only
  reopens into prospecting. The comments stay in agora and the deal holds only their ids, so
  their text shows only while a live map holding them is joined.
- The account dialogs are in `features/auth`, one Modal for the `dialog` of
  `useAccountDialogStore`. The sign-in dialog shows what `GET /api/v1/auth/methods` offers:
  password, new account, forgotten password and single sign-on. `main.tsx` takes `#sso_code`,
  `#sso_error`, `#password_reset` and `#invitation` out of the address bar before the app loads.
  Single sign-on leaves the page, so `startSingleSignOn` keeps the PKCE verifier and the page's
  query in sessionStorage and the map in IndexedDB (`mapsBeforeSignOn`): layers, camera,
  drawings, measurements and which project was open. They are put back when the page loads again,
  also when the user comes back without signing on. A `.pmtiles` file opened from disk has to be
  picked again. A sign-on whose email has a password account ends in a password login and an
  offer to connect the two.
- A 401 to a signed call, or close code 4401 on the collaboration socket, ends the session here and
  opens the sign-in dialog over the map, which stays. The socket is not opened again. If another tab
  stored a newer token, that one is used instead. During a password change 401 and 4401 are ignored,
  because tiletopia ends the old session before it answers with the new token.
- The account screen has three tabs. Account: password, single sign-on and log out, here or
  everywhere. Organization: members see the list and may leave, owners and server admins also set
  roles, remove a member and choose who gets the assets, make and withdraw invitation links,
  rename it and require single sign-on. Access tokens: make, change, renew and delete, and use
  per day. Users, storage and the audit trail are in tiletopia's dashboard.
- Imported points with a timestamp property and GPX tracks with `coordTimes` also become playable
  CZML with availability, beside the ordinary layer, so Timeline Fit-to-Data works through the UI.
- SQL exports go through `COPY (...) TO '<temp>'` and `copyFileToBuffer`, then drop the temp file.
  In the browser that file lives in the wasm filesystem, under the node bundle used by the tests it
  lands in the process working directory instead.
- A loaded raster is written back out as a Cloud Optimized GeoTIFF by the same terrano wasm
  module the analysis ops run in, one band or one analysis result per file, tiled with
  overviews and deflated. The band goes out in the sample type it was read as, which
  `RasterMetadata.sampleFormats` carries from the typed array geotiff decoded it into, so an
  8-bit image stays 8-bit rather than costing eight times its size as f64. An analysis result
  is f32. Pixel size comes from the bbox and the size actually read, because a large raster is
  read downsampled and the resolution tag describes the file. An integer COG has no NaN, so
  nodata is the source's own value when the format can hold it and otherwise a sample the band
  never uses, counted in from the bottom of a signed range or the top of an unsigned one.
- Binary vector imports read registered buffers through DuckDB spatial. Zips are unpacked with
  fflate because `/vsizip/` cannot see a registered buffer, the geometry column and its CRS both
  come from `DESCRIBE` (`GEOMETRY('EPSG:3857')`, or PROJJSON when no code matches), and `ST_Transform` needs `always_xy` or EPSG:4326
  comes back as lat/lon.
- A ptolemy dataset's field aliases are displayed wherever a column name is. `lib/datasetSchema.ts`
  is the one mirror of ptolemy's `FieldDef` JSON, and the vector-tiles panel loads a dataset's
  fields into `store/datasetSchemas.ts` beside its style. Lookup is by column name across every
  loaded dataset, because the attribute table, the feature-info panel and the symbology and
  toolbox selects all work off property keys and none of them carries a dataset id. The alias is
  a label only: every select's value, every sort and every property lookup stays the column name.
- An expression renderer colours, and optionally sizes points, by arithmetic over a feature's
  own columns rather than by a class lookup. `features/symbology/expression.ts` holds the whole
  language: column names, numbers, brackets and `+ - * /`, parsed to a three-node tree and
  evaluated over one property bag. It is deliberately the intersection of QGIS expressions,
  Mapbox expressions and OGC filter arithmetic, so it exports to all three with nothing to drop,
  and it is total, so a malformed expression is a message under the input rather than a throw in
  the render loop. The rule renderer's condition evaluator is not reused because it answers
  true or false about one comparison where this has to produce a number. A ramp over the value
  is the colour, so the legend samples the ramp rather than listing classes.
- A filter changes what an agent layer's `geojson` has, so a tool that reads `geojson` needs no filter
  code. `sourceGeojson` has every feature, unstyled, and `withDrawnFeatures` in
  `features/symbology/symbology.ts` builds `geojson` from it. Colour classes are computed from
  `sourceGeojson`, so a filter does not change colours. Code that writes features back starts from
  `completeFeatures`, or the hidden ones are lost. Projects and live maps save `sourceGeojson` and the
  filter. Site ranking ignores conditions on `rank` and `total_score`, which it writes itself.
- A layer's symbology exchanges with three foreign style formats, all per layer from the
  symbology editor. SLD import posts the document to fenestra's `/sld/symbology`; SLD export,
  Mapbox style JSON both ways and QGIS `.qml` both ways are client-side in
  `features/symbology/`. QML is the only one of the three that carries the single colour, the
  layer opacity and the zoom range, because it is the only one whose format has a place for
  them: SLD export writes the classes alone and its button is disabled without symbology.
  A symbology holds colour per class and nothing else, so every importer reports what it could
  not carry in the same `unsupported` shape fenestra answers with, and the panel lists it.
  Exports report the same way, because an expression renderer is continuous and only a Mapbox
  style has an interpolate to hold that: SLD and QML take it as five classes and say so, and
  the point sizes reach SLD as a per-class graphic size but reach QML not at all. Only SLD
  import is blind to all this, since it is fenestra's conversion rather than this viewer's.
- WMTS (REST template) and WFS (GeoJSON → agent layers) are verified against fenestra.
- `lib/platformToken.ts` decides which layer requests carry the platform token: only `/martin/`,
  `/ogc/` and ptolemy's branch tiles, `/api/v1/branches/{id}/tiles/`, on the viewer's own origin, with
  no encoded dot, slash or backslash in the path. fenestra on its published `:3003` port gets none, so
  private datasets need the `/ogc/` address. Fetches of features refuse a redirect. MapLibre and
  Cesium cannot refuse one for a tile, and there the browser drops the header when a redirect leaves
  the origin (measured in Chromium 161, listed for Firefox 111 and Safari 16.1).
- The building-data toggle self-disables on styles with native 3D buildings and re-enables on
  raster styles at `style.load`.

**Collaboration client.** tiletopia mounts the room WebSocket, which carries chat and the
online roster only: peer cursors and camera-follow belong to a live document's agora presence, so
a room without a live session has neither. The JWT travels in the WebSocket subprotocol and query
tokens are rejected, sender identity is server-stamped from the JWT `sub`, and SRTM fetches are
bounded per terrain request. The viewer takes its token from the session, opens no socket when
signed out, and keys identity off the JWT `sub` because a presence roster has no self marker and
names are spoofable. The socket URL is built from an absolute `tiletopiaUrl` (http → ws,
https → wss, root-relative unchanged). Server-side: presence is refcounted per connection so two
tabs of one account survive one closing, rooms are reclaimed when empty. An account creates at
most 8 rooms and holds at most 16 connections, a room takes at most 23 connections so its
roster fits one 16 KiB message, and a `sub` over 255 JSON bytes is refused with 400. Every other
refusal closes as 4029 with a reason per limit, which the client shows as its own message
without reconnecting into the same refusal.

**`src/` module groups:** `components/` + `features/`, `features/spacetime/` (21 space-time
modules), `plugins/` (file-discovered + built-ins), `notebooks/`, `raster/`, `offline/`
(IndexedDB local-first, op queue, and a vite-plugin-pwa service worker that precaches the built
shell and nothing else, so API responses and tiles stay with `offlineFetch` and the tile cache),
`projects/`, `store/` (Zustand),
`duckdb/` (in-browser analytics). ~465 TypeScript source files.

**Test surface.** A vitest unit suite of 2,516 tests, a 35-test platform E2E suite against the
live stack with a strict console-error tripwire and zero 5xx tolerance, a registry-derived panel
sweep over the 54 panels of the Analysis, Simulate, Tools, Data and More menus, each opened
through its real menu path with an empty fixme list, and a plugin sweep that enumerates the
plugins the loaded app reports rather than a fixed list. The panels and sweep
stacks run without an agent, so `openApp` in `tests/e2e/panel-helpers.js` stubs the
`/agent/health` probe with a 2xx (the only answer chrome does not log as a console error). The
header status dot is the only thing that reads it. Lint is Biome (`lint`/`lint:fix`, formatter
off) with the noisy rules downgraded.

Two things to know before believing a red panels run: the suite is scheduled rather than
per-push, so a passing push run and a failing nightly can legitimately disagree about the same
tree, and WebGL context timeouts flake and pass on retry.

### 2.7 verne (foreign-format inventory and migration)

verne is a read-only inventory and extractor for foreign GIS sources: `verne-core` (model plus
verdicts), `verne-kml`, `verne-gdb` (Esri file geodatabases through geoplumb's file geodatabase
reader), `verne-arcgis` (hosted ArcGIS feature and map services over REST), `verne-load` and
`verne-cli`. Public AGPL. It lists a portal's feature services (`verne services`,
`sharing/rest/search`), reads KML/KMZ, `.gdb`, FeatureServer and MapServer URLs (whole or scoped
to one layer id, the shape portal item URLs come in). A map service's group layers become
hierarchy rows, its rasters are named for terrano, and per-layer versioning reaches the report.
`--gdb-version` reads a named geodatabase version, one per extraction. verne reports what a
migration into GeoLang would keep and lose, and can extract a geodatabase or a feature or map
service into a sidecar that `verne load` posts into a running ptolemy. A geodatabase extraction
also writes `features.gpkg` with geoplumb's GeoPackage writer. A REST extraction writes no
GeoPackage, so its feature files and sidecar are the whole output. On the REST path the service
itself reprojects to 4326 (`outSR`). The untransformed original is fetched in a second per-page
pass keyed by object id and rides on each insert as an EPSG code or WKT. The token comes from
`VERNE_ARCGIS_TOKEN` in the `X-Esri-Authorization` header, never an argument, or verne mints one
itself from `VERNE_ARCGIS_CLIENT_ID`/`_SECRET` via OAuth client_credentials against the portal in
`VERNE_ARCGIS_PORTAL`.

**The report is the product, so a loss it names is a work item, not a footnote.** Each row is
faithful, approximated or unsupported, and `Losses` cannot be constructed empty, so an
approximated verdict that names nothing lost cannot be written down. Where a source format has
no equivalent concept at all, the verdict is "not applicable" rather than "unsupported": a file
geodatabase has no versioning or archiving (both are enterprise-only Esri features), so
branching-beats-SDE-history is an advantage only over enterprise sources.

A truncated source must be detected explicitly: quick_xml reaches Eof without objecting to
elements left open, so an unchecked read reports a truncated file as a clean one.

- **Licence position holds in code, not prose.** `verne-gdb` opens a `.gdb` with geoplumb's
  `Geodatabase::open`, which parses the tables directly, so Esri's FileGDB SDK is never loaded.
- geoplumb's reader returns the two hardest semantic layers: coded and range domains
  (`Geodatabase::domains`) and relationship classes with cardinality and the composite flag
  (`Geodatabase::relationships`). geoplumb does not model Esri subtypes, so they are parsed out
  of each layer's definition XML in the geodatabase catalog (`verne-gdb/src/definition.rs`).
- Written GeoPackage layers are paired to source tables **by name**. `write_filegdb_geopackage`
  returns each layer under its source table's name, and writes tables with rows before empty
  ones, so its output order differs from the order of the tables passed in. Pairing by position
  puts one table's feature count and losses on another. In a product whose value is an honest
  account of losses, a fabricated loss is the worst failure available.
- The extraction sidecar's structs mirror ptolemy's request bodies field for field, so loading is
  a POST of each struct rather than a translation that can drift. Four fields cannot mirror. Two
  because ptolemy wants the id of a row that does not exist until the load runs: a subtype's
  `domain_assignments` names its domains and a relationship class names its two datasets, so both
  are typed as names and the loader swaps them. The other two because the sidecar holds a
  different shape than the request: an attachment names a file beside the sidecar and the loader
  reads it and base64s it into `data`, and a dataset carries an ArcGIS layer's whole
  `drawingInfo`, which the loader wraps in a format tag and posts as one symbology rule.
- A feature-service extraction can be incremental. `verne extract --since <earlier extraction
  directory>` writes insert, update and delete operations that `verne load` commits onto the
  datasets the first load created. When the earlier extraction recorded generations in
  `server-gens.json`, the service's `extractChanges` names what changed. Otherwise the whole
  service is read again and paired with the earlier feature files by object id. A delta on the
  `extractChanges` path writes `object-ids` and `attachment-ids`, so it can be the basis of the
  next `--since`. A geodatabase is always extracted whole, so `--since` against one is refused.
- The extraction log records every report row as carried, carried-with-losses or skipped, decided
  from the verdict rather than from the caller, so the report and the log cannot give different
  accounts of the same thing. Operator and timestamp are required, because the licence position
  is that "with permission" must be a mechanism with a record of what was taken.
- **The loader's live tests run in CI** (`live-load` against `ghcr.io/geolang/ptolemy:master`).
- The measured comparison in verne's `docs/reference.md` is the clearest statement of why the
  project exists: for the same conversion, GDAL's GeoPackage keeps 18 of 62 domains, none of the
  10 relationship classes and no subtypes at all. Most of those domains are reachable only
  through subtypes, which GDAL does not model, so it never sees them used and never carries them.

**What the platform carries because of the report.** jung's `StyleRule` carries min/max zoom and
ptolemy's `symbology_rules` table carries min/max scale. `SpriteAtlas::insert` takes any icon, so jung symbolises
from outside its own library. jung symbol placement carries an icon anchor, a pixel offset and a
clockwise rotation, so KML `hotSpot` and IconStyle `heading` survive (`blit_icon` remains the
default-placement wrapper). terrano's `BandedRaster`, 8-bit samples and multi-band GeoTIFF
writer/reader keep an RGB or RGBA overlay's colour. `gx:Track` is inventoried one row per
placemark against ptolemy's trajectory model, with losses computed from what each track actually
holds (altitude, per-sample angles, `gx:SimpleArrayData` columns, year-precision timestamps).

**Honest mismatches that remain.** A KML `TimeStamp` is an instant and a valid range is not. KML
permits year precision and `timestamptz` does not. Overlay rotation has no rotation terms to land
in, though an axis-aligned `LatLonBox` in EPSG:4326 maps exactly onto an origin and a pixel scale,
so nothing is resampled. A column type ptolemy's six field types cannot name is approximated to
the nearest, with both the report and the log naming the column and the type it had. A KML
`SimpleField` width collapses to a JSON number in `properties`. A null geometry records a
deletion, so an attribute-only placemark needs its own convention.

### 2.8 Data prerequisites (runtime)

| Service | Needs | Provided by |
|---------|-------|-------------|
| geokode + itinera | `data/region.osm.pbf` (OSM extract, Monaco for the demo) | `scripts/platform-up.sh` fetches it |
| itinera | `data/graph.bin` (built from the `.pbf`) | built by `platform-up.sh` |
| geokode | an index directory, built by the one-shot `geokode-index` service into the `geokode-index` volume from one `--pbf` and any number of `--addresses` inputs (`.pbf`, `.csv`, `.geojson`, `.json`) | the platform file passes `data/region.osm.pbf` as both |
| geolang | LLM key (`SIBYL_CLOUD_API_KEY`) and optional local model pair. Settings can switch local/cloud and paste a replacement cloud key, which sibyl stores in sqlite | `geolang/.env` via `env_file`, or Settings → AI Model |
| aavaaz (optional, `speech` profile) | NVIDIA GPU + nvidia container runtime, checkout at `../../Aavaaz/aavaaz` | sibling repo beside GeoLang, `platform-up.sh` opts in when both are present |
| fenestra WCS | `COVERAGE_DIR` of `.tif`/`.tiff` (optional) | operator-supplied |

One-command bring-up: `scripts/platform-up.sh`, then open `http://localhost:5174`. It writes
`.env.platform` on first run, fetches the data, seeds the demo, and also covers regional
bring-up for a chosen extract. Every later compose command needs that file: compose stops
without `TILETOPIA_ION_BASE_URL`, and ptolemy and tiletopia refuse to start without the
secret. `docker compose --env-file .env.platform -f docker-compose.platform.yml up -d --build`.

A read-only external dataset mode exists as an entry point over plain PostGIS, for pointing
the platform at a database it does not own.

`loadtest/` holds the load-test harness (nightly in CI) with a published baseline. Its
tiletopia scenario measures a harness-owned seeded tileset so it is idempotent and skips
honestly after teardown. Its fenestra scenario measures the proxy route by default.

### 2.9 Hosted preview (AWS)

The public demo runs the platform layout on AWS from the `infrastructure` repo, profile
`profiles/preview.tfvars` (its README has the detail): ten Fargate Spot services (the Caddy
proxy, viewtopia, ptolemy, tiletopia, agora, geolang-api, the tool executor, sibyl, geodukt,
geokode) behind an ALB and a CloudFront distribution with no domain, one Aurora Serverless v2
PostgreSQL cluster (min 0 ACU, auto-pause, ptolemy and agora as two databases on it), EFS for
the shared data mounts, and no NAT gateway, tasks have public IPs. The Rust and Python
services run ghcr images, the proxy and viewtopia are ECR builds. Sibyl calls Bedrock through
the mantle endpoint, locked to `openai.gpt-oss-120b` (viewer eval 0.92 over the 76 tasks
in report 20260922T192650, the set has 93, the Qwen models Bedrock offers score lower and it
has no Qwen3.5 or 3.8). A static landing page in a private S3 bucket sits behind the same distribution with a public wake Lambda URL
(reserved concurrency 1) that scales the stack up. A nightly scale-down at 23:00 Toronto, a
morning scale-up at 08:00 and a scale-down after 30 minutes without chat activity keep cost
at about 5.50 USD a day up and 1.10 scaled to zero. Never roll services near 23:00 Toronto,
the scale-down cuts a rollout in half. The preview is paused: `service_defaults.desired_count`
is 0, so the morning schedule and the wake URL start nothing, and setting it back to 1 and
applying resumes it on geolang v0.1.12, ptolemy v0.2.6 and tiletopia v0.4.4.

Isolation and edge: an EFS policy denies any mount without an access point and TLS, every
task mounts through IAM with its own access points, the executor mounts `natural_earth`
read-only, each untrusted service has its own task role, and geokode serves the planet index
copied from S3 to task-local disk at start. CloudFront sends a secret origin header the ALB
listener rule requires and the ALB default action is a 403, so the proxy is reachable only
through the distribution. A CloudFront WAF blocks an address past 3000 requests, or 20 under
any `/v1/auth/` path, in five minutes. The CloudFront to ALB hop stays plain HTTP until a
domain gives the ALB a certificate.

Spend and abuse limits, values in `preview.tfvars`: sibyl refuses model calls past 50 USD a
month (one global counter, the budget ceiling), a 100 USD AWS budget alarms at 80 percent
and denies `bedrock:*` at 100, every run is locked to gpt-oss, and each account gets daily
run and token caps plus a monthly token allowance in sibyl (admins are exempt from the
monthly one), daily tool run, output and upload caps in geolang-api with the global daily
caps at per-caller times the user limit, attachment and membership quotas in ptolemy, and in
tiletopia a user limit, a global and a per-address signup rate, and a login lockout per
account and per client address. The client address is the X-Forwarded-For entry
`TILETOPIA_TRUSTED_PROXY_HOPS` places from the right, 3 on the preview because CloudFront,
the ALB and the proxy each append one. Every tool run happens in a pre-warmed worker with a
memory limit, a timeout and two shared slots on an 8 GiB executor task. Request bodies,
websocket messages, resume replays, export limits and statement timeouts are bounded per
service, see each service's README.

The viewer response carries `X-Content-Type-Options: nosniff`, a
`strict-origin-when-cross-origin` referrer policy and a Content-Security-Policy
(`content_security_policy_enforced` chooses enforced or report-only): `script-src 'self'
'unsafe-eval' 'wasm-unsafe-eval' blob:` (`unsafe-eval` because Cesium's bundled Knockout
evaluates a string at load, `blob:` for verified plugin bundles, `wasm-unsafe-eval` for
DuckDB), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors
'none'`, and image, connect, media and worker sources open because users add their own tile
hosts.

Accepted as is: no domain, share links grant edit to guests, the Bedrock key is a long-term
key rotated by hand (expiry noted in the infrastructure README), the refresh Lambda has no
reserved concurrency (the account quota is 10 and an overlapping run is a no-op), a script
hitting the wake URL costs at most the always-up rate and the budget alarm catches it, and
the global daily counters in geolang-api are in memory so a restart resets them.

### 2.10 projicio (CRS engine)

Projicio is pure Rust. Its algorithms are ported from PROJ 9.9.0 and its embedded registry
comes from PROJ 9.9.0's proj.db. Its
target is cs2cs's answer within 1 cm, height included, or a refusal where PROJ refuses, for
every current EPSG CRS and operation in proj.db. `projicio/tools/proj-agreement` measures
it from EPSG:4326 (EPSG:4979 for 3D and compound targets) to every CRS, and for every
operation from its source CRS to its target CRS, with a coordinate epoch for dynamic CRSs.

- **Model.** ISO 19111 as PROJ 6+, WKT2 and PROJJSON have it. A geographic CRS is a datum
  or datum ensemble (name, ellipsoid, prime meridian), axes and units. A projected CRS is a
  base geographic or geocentric CRS, a conversion (method and parameters with units) and
  axes. Two datums are equivalent as in PROJ: their names match, directly or through
  proj.db's datum aliases, and so do their ellipsoids and prime meridians. So NAD83 is never
  WGS 84. Geocentric, vertical, compound, engineering, bound, temporal and parametric CRSs
  and the derived CRSs are in the model.
- **Input.** `Crs::from_user_input` reads what PROJ's `createFromUserInput` reads: authority
  codes from the embedded registry (EPSG, ESRI, IGNF, IAU_2015, OGC and others), CRS names
  from the registry, OGC URNs and CRS URLs, WMS AUTO codes, WKT1 GDAL and ESRI, WKT2 2015
  and 2019, PROJJSON and PROJ strings. A PROJ string is legacy input: `+datum=` maps to the
  EPSG datum and `+towgs84` becomes a BoundCRS to WGS 84. `Crs::from_cf_grid_mapping` and
  `Crs::from_geokeys` read CF grid mappings and GeoTIFF geokeys as GDAL reads them.
  PROJJSON is the canonical text form.
- **Registry.** `tools/gen-epsg-registry` generates it from PROJ 9.9.0's proj.db (EPSG
  v13.102). The generator's `--check` verifies reproducibility. It holds every EPSG CRS and
  every EPSG operation, deprecated ones included, the PROJ and NKG operations between EPSG
  CRSs, and proj.db's ESRI, IGNF, IAU_2015 and OGC CRSs with the ESRI, IGNF and NRCAN
  operations. The wasm build embeds it.
- **Ported, not rewritten.** The object model, `io.cpp`'s readers and writers,
  `factory.cpp`, `coordinateoperationfactory.cpp`'s candidate search, pivots and
  `SortFunction`, `crs_to_crs.cpp`'s per-point selection, the projections in
  `src/projections`, keyed by EPSG method code with no PROJ string between or by `+proj=`
  name where the method has no EPSG code, and the grid readers: NTv2, NTv1, CTable2, GTX,
  GeoTIFF through geotiff-reader, TIN JSON and GeoPackage, velocity grids and deformation
  model master files. The CF grid mapping and GeoTIFF geokey readers and writers are ported
  from GDAL. Each ported file has a notice naming its source file and licence.
- **`Transform`.** `convert(Coord3d) -> Coord3d` and `convert_batch(&[Coord3d])` for every
  CRS kind, and a 2D point passes z 0. `convert` answers as `proj_trans` on a
  `proj_create_crs_to_crs` object with PROJ's shipped proj.ini: operations whose grid is
  not registered are left out, ballpark operations are candidates, and up to three
  operations are tried. The strict modes are opt-in through `CrsToCrsOptions`: `allow_ballpark: false`
  (cs2cs `--no-ballpark`) and `only_best: true` (cs2cs `--only-best`).
- **PROJ.4 init rules.** `+init=epsg:` and `+init=IGNF:` read only through
  `Crs::from_proj_string_with_proj4_init_rules`, `Crs::from_user_input_with_proj4_init_rules`,
  `ProjPipeline::new_with_proj4_init_rules` or `CrsToCrsOptions { proj4_init_rules: true }`.
  The library never reads `PROJ_USE_PROJ4_INIT_RULES`. projicio-cli reads it, and turns the
  rules on when it is unset, as cs2cs does.
- **Epochs.** Time-dependent operations are candidates with or without an epoch, as in
  PROJ. Without one, the time-dependent and time-specific Helmerts run at their reference
  epoch, and an operation that needs a coordinate epoch raises at each point, so the next
  candidate runs. `Transform::at_epoch` gives the epoch. `Transform::between_epochs` and
  `CandidateOperations::between_epochs` run a CRS at one epoch to a CRS at another, as
  cs2cs does with `EPSG:a@epoch`: point motion operations carry the epoch change, and every
  other operation runs at the source epoch. Inside a datum pivot, the point motion operation
  of the source pivot CRS, or else of the target pivot CRS, carries the epoch change, and the
  steps after it run at the target epoch.
- **Grids.** The caller registers grids by name, through `horizontal_shift_grid::register_file`
  or `register_bytes`, or `register_grid` in the wasm build. viewtopia fetches each name
  `missing_grids_at` lists from `/grids/` and registers it with `register_grid`. geoplumb
  calls `horizontal_shift_grid::search_proj_directories()` at startup, so grids in PROJ's
  search directories count as registered. projicio fetches nothing.
- **Known divergences.** The "Differences from PROJ" table in `projicio/docs/guide.md`
  lists each case where projicio answers differently from PROJ 9.9.0. An example is
  EPSG:4979 to the Kumul 34 height (7651): PROJ refuses with "Mismatched units between step
  4 and 5" because its geogoffset step runs after the coordinates are back in degrees, and
  projicio answers. The compared cases are listed in `tools/proj-agreement/known_divergences.tsv`
  and `deliberate_differences.tsv`. The proofs count them as passing, and the agreement run
  reports them apart from failures.
- **Out of scope.** A CRS at a coordinate epoch, such as `EPSG:9000@2025`, which PROJ reads
  as a CoordinateMetadata. `Crs::from_user_input` refuses it, and `Transform::at_epoch` and
  `Transform::between_epochs` take the epoch instead.
- **Tests.** projinfo, cs2cs and cct output is the oracle. PROJ's `test/gie` and the IOGP
  GIGS files run through a runner with a manifest of passing cases that must not regress.

---

## 3. Roadmap: phases

Detailed task state lives in [DESIGN_TODO.md](DESIGN_TODO.md). The one phase still open:

- **Phase 3, mobile and ML breadth.** terravista's Rust core has no GPU backend, and
  panoptes has published weights for buildings only. Off the core viewer+agent path.

**Explicitly not being invested in until the core ships:** breadth for its own sake. The
platform is already wide, and the work is depth on the golden path.
