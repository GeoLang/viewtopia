# Published catalogue and public twin page

Design for items 1 and 2 of "Digital twin platform" in `DESIGN_TODO.md`. Slices 1 to 5 are built.
Service code was read at `origin/HEAD` on 2026-12-31, because the local checkouts are up to 153 commits behind: ptolemy `14d0a4f`,
tiletopia `c697258`, agora `6ff3a80`, fenestra `ddc86da`, geolang `1754d23`, geoplumb `3507dfe`. ViewTopia is `aedd9e67`.

## What the paid Terria Platform has

From [features](https://terria.com/platform/features), [FAQ](https://terria.com/faq), [pricing](https://terria.com/pricing) and the [user guide](https://userguide.terria.io/map-navigation-and-display):

- A catalogue of groups and sub-groups, arranged by hand, read live from WMS, WFS, WMTS, ArcGIS, CKAN, CSW and Socrata servers, or both. A visitor adds an entry to the map.
- A project is public (anyone with the link), private (signed-in users) or for named members with the roles owner, editor and viewer.
- Data stories. An organisation's logo beside "powered by Terria", or full rebranding with a custom domain, both on the Custom plan only.

Not known: the screens of its catalogue editor and project settings. No public page describes them and app.terria.io needs an account.

## What exists here

| Need | Existing part |
|---|---|
| Roles, one place per customer project | ptolemy `workspaces`, `projects`, `project_members`: owner, editor, viewer |
| Saving a draft | ptolemy `project_state(project_id, key, value)`, editors write, 5 MB per value (`project_state.rs`) |
| Logo and files | ptolemy `attachments.project_id`, members only (`attachments.rs:342`) |
| Public or private data | `datasets.visibility`, private by default (migration 051), and `public` on tiletopia `assets` |
| Description, licence, credit | ptolemy `dataset_metadata`, shown by `src/features/listings/` |
| Adding layers | `drawDatasetBranch`, `addOgcService`, `tiles3dLayers.putLayer`, `src/features/openData/`, `gisProject/portalSearch.ts` |
| Layer style as JSON | `LiveLayerStyleOverrides` in `src/live/types.ts` |
| Page without editing | `useMapVisitor` (`src/live/visitor.ts`), `viewOnlyPanels.ts`, `?embed=1` |
| Stories in ViewTopia | Camera steps in the browser's localStorage only (`src/lib/storyPresenter.ts`) |
| Stories in tiletopia | Slides with images, shared by token or iframe, for tiletopia assets only |

tiletopia's `organizations` table covers accounts, sign-in and who inherits uploads. Its members do not see each other's assets, so it is no base for a catalogue.

## What a visitor without an account can read today

| Source | Readable without an account | What keeps private data closed |
|---|---|---|
| ptolemy dataset | Everything under a `public` dataset | `visibility_middleware` (`visibility.rs:151`) answers 404 for a private one. Lists are filtered by `visible_datasets_sql` (`permission.rs:104`). GET is open by default (`auth.rs:363`), so this check is the only one |
| fenestra WMS, WFS, WMTS, tiles | The same public datasets | It has no credential and forwards the caller's (`caller.rs`), ptolemy decides |
| fenestra WCS | Every GeoTIFF in `COVERAGE_DIR` | Nothing. The operator fills the folder |
| tiletopia asset: 3D Tiles, imagery, documents | If `public`, or with its `tile_key` | `require_tile_access` (`asset_tiles.rs:198`), else 404 |
| tiletopia IFC elements | The same rule | `linked_element_read` (`auth.rs:297`) |
| tiletopia vector tileset (`/martin`) | With its `tile_key` only, there is no public switch | `is_keyed_tileset_read` (`auth.rs:680`). Only deleting the tileset ends the key |
| geoplumb layers | Every layer in the operator's layer file, a PostGIS source included | Nothing, by design (`geoplumb-server/src/lib.rs:2426`) |
| Terrain, OSM buildings, geocoding, routing | Yes | Shared data, nothing private |
| agora map and attachments | With a share link or an attachment token | 128 and 256 bit tokens. An attachment is deleted 7 days after the map stops naming it |
| geolang results | `/live-data/{token}` with the token (`server.py:922`), all others need an account | `platform_auth` on each route |
| interiora, collecta | No | A platform token on every data route |
| External service or portal | Whatever that server answers | That server. The visitor's browser asks it directly |

Six ways this can go wrong:

1. **The public switch opens more than the layer.** A public dataset opens all branches, drafts included, the full history with the user id of each author, all columns and all attached files. A public IFC opens element properties, quantities, clash tests and the schedule (`auth.rs:297`). A layer filter hides nothing.
2. **Keys in addresses.** `assetUrlWithTileKey` puts the editor's `tile_key` into saved layers. A catalogue copied from map layers would publish it, and the key works until it is replaced.
3. **Copied features.** Small datasets are held in the saved map as features. Copying that layer into a catalogue publishes private rows, whatever the dataset's visibility.
4. **A signed-in editor sees more than a visitor.** The page looks complete to the editor and empty to everyone else.
5. **Names.** The title of an entry stays readable after its data is made private.
6. **Auth switched off.** With `PTOLEMY_AUTH_DISABLED=true` visibility is not checked at all.

## Data model

ptolemy stores it, because roles, dataset visibility and files are there. One project has one twin page.

**Draft:** the `project_state` value with the key `twin`. No server code. Every editor of the project can change it.

**Published copy:** one new table and three routes.

```sql
CREATE TABLE twin_pages (
    project_id UUID PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    address TEXT NOT NULL UNIQUE,
    content JSONB,              -- null after the page is taken down
    published_by TEXT NOT NULL,
    published_at TIMESTAMPTZ NOT NULL
);
```

- `PUT /api/v1/projects/{id}/twin-page` with `{address, draft_updated_at}` checks the draft and copies it. A draft changed since the editor checked it answers 409.
- `DELETE /api/v1/projects/{id}/twin-page` takes the page down. The address stays with the project, so nobody else can take over links that are already in use.
- `GET /api/v1/twin-pages/{address}` is open. So is `GET .../files/{file_id}`.

The content, with typed fields in Rust and unknown fields refused:

- `organisation`, `title`, `introduction`, `logo` (a file id), `start` (renderer, built-in basemap, camera, entries switched on).
- `catalogue`: a tree of folders `{name, description, children}` and entries `{id, name, description, credit, licence, style, source}`.
- `stories`: `{title, steps: [{title, text, camera, entries}]}`.
- `source` is one of: `dataset {dataset_id}`, `asset {asset_id, form}`, `live_raster {layer}`, `service {type, url, layer}`, `portal {type, url, query}`, `file {file_id}`.

A platform source has an id and never a URL. The viewer builds the address from it, so there is no place for a key. `style` is the existing `LiveLayerStyleOverrides`. Limits: 1 MB, 500 entries, 5 levels of folders.

Differences in slice 1, see `src/features/twinPage/content.ts`: folders have an `id`, the tag of a source is `kind`, a service has
`layer` for `wms` and `wfs` only and can have `bounds` and `tile_zooms`, an asset has the forms `tiles3d` and `imagery`, `style` has no
`resultUrl`, `licence` is Markdown, and `logo`, `stories`, `portal` and `file` are refused until their slices.

Differences in slice 2: `GET /api/v1/projects/{id}/twin-page` answers editors with the address and the time of publishing, and
`GET /api/v1/datasets/{id}/contents` counts what a public dataset opens. The address cannot be changed after the first publishing. Every
text is refused when it has a parameter whose name ends in `key`, `token`, `sig`, `signature`, `secret` or `password`, in drafts too. The introduction is a card at the top of the
catalogue. A page that a server admin removed can be published again by its owner.

Differences in slice 3: a whole service is a portal of the type `map_service`, and its `query` is the filter of the layer list. The other
types are `ckan`, `socrata`, `csw` and `arcgis`. Layers that cannot be drawn are not listed to visitors. An ArcGIS portal is limited to
the organisation of its address. A portal cannot be in the start view.

Differences in slice 4: `file` has a `format`, which is `geojson`, `csv` or `pdf`, so the page shows **Add to map** or **Download PDF** without
a request for the file. ptolemy compares it with the first bytes. A request of 32 MB has room for a file of 24 MB. The editor's check does not
ask for files, because they are closed until the page is published. A file is replaced by one of the same format. Everything drawn with the
Draw tool is one file. A PDF is downloaded and not shown on the page.

Differences in slice 5: stories and steps have an `id`, and a step has a `renderer`, because a tilted camera is another view on the globe
than on the map. `notes` is accepted in a draft and dropped when it is read, so no published copy has it. A story has at least one step.
Portals and PDF files are refused in a step. Steps are moved with two buttons, and stories keep the order in which they were made.

## The editor's screens

1. The Project menu gets **Public page**. It opens a panel with four tabs: Page, Catalogue, Stories, Publish. Editors can fill it in, only owners see the Publish button enabled.
2. **Page:** organisation, title, introduction, logo, and "Use the current view as the start view".
3. **Catalogue:** folders and entries as a tree, moved by dragging or with the keyboard. **Add** offers the layers on the map, published datasets, assets, a service address, a portal and a file. Each entry has a name, a description, a credit and a licence, filled in from the dataset's metadata where there is one.
4. A layer from the map is added by its source: the dataset or asset id, the service address without a key, its style. A layer with no source, such as a drawing or a result of the chat, is offered as a file, with the words "Everyone can download all features and columns of this layer."
5. **Stories:** steps as in the Stories panel today, plus which entries are on. Speaker notes stay in the draft and are left out of the published copy.
6. **Publish:** the address, `https://<server>/twin/<address>`, and a check. The browser asks for every entry without the account's token and lists those a visitor cannot open. For a private dataset or asset there is a button **Make public**. Its question names the data and lists what else opens: "all 4 branches, 212 past versions with their authors, 38 attached files, 17 columns".
7. After publishing: Copy link, embed code, Publish changes, Take down.

A private entry may stay in the draft. Publishing with entries that visitors cannot open is refused until they are made public or removed.

## The visitor's screens

1. The page opens the map at the start view. The logo, organisation and title are at the top. The introduction is a card that closes.
2. **Catalogue** is open at the left, a bottom sheet on a phone. It has a search box over names and descriptions, and folders that open in place.
3. A click on an entry shows its description, credit, licence and an **Add to map** button. Nothing is requested from the entry's server before that, except for entries switched on at the start.
4. A portal opens like a folder. Its content is read from the portal at that moment, 20 rows at a time.
5. Layers and Legend work as on a view link today: show, hide, order, remove, click a feature for its attributes. Nothing the visitor does is saved.
6. **Stories** are played on the same map with Next and Back.
7. `?embed=1` shows the same page without the header.

## Address, caching, removal, missing sources

- `/twin/<address>`: 3 to 40 lowercase letters, digits and hyphens. nginx already serves `index.html` for it and routes `/api/` to ptolemy. The proxy file of the hosted stack was not read.
- The page and its files answer `Cache-Control: public, max-age=60`. A taken-down page is gone after a minute at most.
- Data already in a browser stays longer: ptolemy tiles 5 minutes (`routes.rs:583`), tiletopia imagery up to a day.
- **Dataset made private or deleted:** `GET` compares the dataset ids with `datasets` and leaves those entries out, name included. This needs no new publishing.
- **Asset, service or portal gone:** ptolemy cannot know. The entry stays, and Add to map says "This layer is not available at the moment.", and an opened portal "This list is not available at the moment." The name of an asset made private therefore stays visible until the page is published again. The editor's check lists all of these.
- **Project deleted:** the page goes with it.

## Security

- **Publishing** needs the project's owner role. Making a dataset public needs admin on it, and making an asset public needs its owner, as today. The page never changes access by itself.
- **The server repeats the checks,** the browser's check is only for convenience. In ptolemy: every dataset is public, every file belongs to the project, service addresses are `https`, have no user name or password and no `tile_key`, `access_token` or `token` parameter. Assets are checked by the browser only, but an id without a key opens nothing private.
- With auth off there is no verified user, so publishing answers 401.
- **On `/twin/` the viewer uses no session.** The account store starts without a token there (`src/features/auth/store.ts`), so a signed-in person gets the same answers as a visitor and no project map is opened or saved (`src/projects/mapSync.ts`). Two things need a test: the account stays signed in on other tabs, and the start view does not overwrite the person's saved renderer and basemap (`src/store/app.ts:287`).
- **What a visitor's browser may request:** this server's open routes, built from ids, and the external servers named in entries, on click. An external server sees the visitor's IP address. No proxy is added, so a server without CORS cannot be listed, and the check says so.
- **Descriptions** are Markdown through `react-markdown`, which is already in use: paragraphs, bold, lists and `http`/`https` links (`src/lib/webLink.ts`). HTML and images are not drawn. Names are plain text.
- **Logos:** PNG, JPEG or WebP, up to 1 MB, never SVG. The browser redraws the image to PNG before the upload, which drops its metadata. ptolemy reads the type from the file's first bytes, not from the upload, and sends `nosniff`. Other files are sent as downloads.
- Only files named in the published content are open. `/api/v1/twin-pages/` goes into `UNCHECKED_ROUTES` (`visibility.rs:64`), so the handler is the only check and gets a test for a file of another project.
- A server admin removes a page with a new command, `ptolemy twin-page remove <address>`.
- **Load:** WMS from fenestra reads the features again for every picture and has no cache, so entries use ptolemy's tiles. Those are drawn from zoom 13 and in MapLibre only. The check says this for datasets too large to be copied to the browser. ptolemy has no limit per visitor.

## Slices, in order

Each has a script against a real stack with auth on, a browser test, a changelog line and a part of `docs/reference.md`.

1. **Catalogue for project members** (viewtopia). The draft, the Page and Catalogue tabs, the visitor's catalogue panel, sources `dataset`, `asset`, `live_raster` and `service`. *Proof:* Toronto parcels, an IFC, a geoplumb layer and a public WMS in two folders. A second member adds all four to the map. A search of the saved draft finds no `tile_key`.
2. **Public page** (ptolemy, viewtopia). Table, routes, logo, address, check, take down. *Proof:* a browser with no account opens the page and draws each layer. The script then makes the dataset private and expects the entry gone, takes the page down and expects 404 after a minute, and expects a refusal for: an editor publishing, a private dataset, a key in an address, an SVG, a file of another project.
3. **Portals and whole services** (viewtopia). After "Layers of a service address" and CSW are merged, with their search code. *Proof:* one real CKAN, ArcGIS, WMS and CSW address each.
4. **Files** (ptolemy, viewtopia). Built. GeoJSON, CSV and PDF up to the existing 32 MB request limit. *Proof:* a CSV from Toronto's portal, added by a visitor.
5. **Stories** (ptolemy, viewtopia). Built. *Proof:* a story of three steps that switches layers, played without an account. The published content has no speaker notes.
6. **Website and quick start** (GeoLang.github.io). A sample twin page in the sample data and a page per user group, after the owner has read the wording.

## Decisions, owner 2026-12-31

1. One project has exactly one public page, and only an owner of the project can publish it.
2. The existing public switch is used for data in a catalogue, with a warning that lists everything it opens. A third visibility that
   opens only `main` waits until a customer needs it. Until then a dataset with drafts can be published as a separate copy.
3. An entry whose dataset was made private vanishes from the public page without a message. Editors see the reason.
4. Stories on the page are ViewTopia's camera steps with layers. tiletopia's slide stories are only linked from a description.
5. Every project owner may publish without the approval of a server admin, who can remove a page afterwards.
6. Every public page shows a small "Made with GeoLang" beside the organisation's logo.

## Left out

- **Pages for signed-in users only.** Project members have the catalogue from slice 1.
- **Custom domains, colours and fonts.** Terria sells them on its Custom plan only.
- **An agora live map as the store.** It needs a socket per visitor, limits a value to 64 KB and has no folders.
- **Vector tilesets from `/martin`.** Their key is the only way in and cannot be replaced. They need a public switch in tiletopia first.
- **Live sensors.** They are read through a live map's session. They come with item 4 of the platform list.
- **fenestra WCS, indoor maps and field forms.** They are not layers that a visitor can add today.
- **Visitor counts, link previews, search engines, several languages.** No request for them yet.
