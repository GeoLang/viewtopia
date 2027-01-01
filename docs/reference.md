# ViewTopia reference

[Project overview](../README.md)

ViewTopia is the GeoLang web viewer: a Cesium globe, MapLibre and Leaflet maps, a chat agent that drives the map, and analysis tools that run in the browser.

[![CI](https://github.com/GeoLang/viewtopia/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/viewtopia/actions)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](../LICENSE)

---

## Status

This reference describes the current source checkout. The Compose files in a
[release archive](https://github.com/GeoLang/viewtopia/releases) specify the
versions provided by that release.

The viewer, local raster and geometry tools, DuckDB SQL, notebooks, 20 built-in
plugins, IndexedDB stores, and live maps on agora are implemented.
Project and workspace metadata is server-backed through authenticated `/api/v1`
calls. Several surfaces are local-only or depend on configured services:

- Ptolemy stores workspace and project names, descriptions, memberships, roles,
  and expiring invitation records. ViewTopia does not write this metadata or
  invitations to IndexedDB.
- Dashboard definitions belong to the active project and are stored on the server.
- Only feature property and geometry edits from the Dataset Editor go through
  the offline operation queue. No other resource is queued.
- The Space-Time Analysis tab has a Geofence Crossings analysis, but no menu,
  palette entry or action opens `GeofencePanel`, the only code that adds a fence.
  The fence list stays empty, so that analysis finds no crossings.
- Vertical plugins read configured service datasets. They do not provide those
  datasets.
- Notebook SQL, Python and Markdown cells work. JavaScript and map action cells
  do not, see [Notebooks](#notebooks).

## Features

### Viewers
| Feature | Description |
|---------|-------------|
| **CesiumJS 3D Globe** | Full 3D globe with terrain, 3D Tiles, and imagery |
| **MapLibre GL** | GPU-accelerated 2D vector maps |
| **deck.gl** | Data visualization layers drawn into MapLibre through `@deck.gl/maplibre`. There is no standalone deck renderer to pick |
| **Leaflet** | The Map tab: 2D map with drawing and marker clustering. The globe area itself switches between Cesium and MapLibre |
| **Split View** | Two panes across or a four-pane grid, with synced cameras. Each pane picks its own renderer |

Logged out, a tool that needs an account has a lock in the menus and the command palette. A click
opens the login, and the tool opens after it, except when the login goes through single sign-on.
`needsAccount` in `src/components/toolMenus.ts` marks these tools.

### AI Agent
| Feature | Description |
|---------|-------------|
| **Natural language queries** | "Fly to London and switch to the satellite basemap" |
| **Session persistence** | Chat history saved and replayable |
| **GeoLang agent** | sibyl runs the agent loop and geolang serves the tools, among them `sql_query`, `ptolemy_query`, `list_tilesets`, `compute_route` and `viewer_control` |
| **Typed actions** | The [viewer action catalogue](../tests/unit/fixtures/action-catalogue.json) lists the validated actions, including camera, map layers, tileset elements, analysis, projects and live maps. The model receives the catalogue and a map snapshot with each message, including the attributes of the feature you last clicked. Destructive actions ask for confirmation. URL arguments accept absolute `http` or `https` URLs. Tile actions can also accept paths under `/tiles/` on the viewer's origin. |
| **Markdown replies** | Replies render as GitHub-flavoured Markdown, tables and lists included |
| **File hand-off** | A dropped GeoJSON, JSON, GeoPackage, zip or CSV file is drawn in the browser and, when you are signed in, also posted to `/agent/upload` so the agent's tools can read it |
| **Chat-only mode** | `?mode=chat`, the preferences menu or the command palette hides the header, dock and toolbars and leaves the chat as the only control. Drawing, measuring with the cursor and picking by click still need the mouse |

### Analysis Tools
| Feature | Description |
|---------|-------------|
| **Measurement** | Distance, area, and elevation measurement |
| **Terrain Profile** | Cross-section elevation profiles, see [Terrain heights](#terrain-heights) |
| **Model Section** | Cuts a 3D layer on the Cesium globe with a plane along an axis, planes set on clicked faces and a clipping box, alone or together. The box is drawn in yellow, and only what is inside it is shown. While the panel is open, an orange dot moves a face and the blue dot moves the box: along the ground when seen from above, and also up and down when seen from the side. The panel also turns the box, sets it around the whole layer or puts it in the middle of the view. Cuts are saved in projects, and a BCF viewpoint stores the box as six planes. It works on 3D Tiles, point clouds and Esri scene layers. Vector tilesets, voxel grids and the Google 3D tiles panel have no cuts |
| **Underground** | Analysis tab, on the Cesium globe. Makes the ground see-through, everywhere or within a distance of the camera, and lets the camera go below it. Below the ground, a badge has the depth of the camera and a button to return to the surface. The basemap, images and services on the ground become see-through with it, a rotated image overlay does not. Walk stays on the floor of a tunnel when you click that floor. Like shadows and terrain, the setting is not saved with a project |
| **Shadow Analysis** | Cesium shadow display with time controls. This is not a sun-position analysis engine |
| **Routing** | itinera point-to-point directions by car (public OSRM demo fallback), and trips by bus, tram, train and ferry when itinera has a GTFS feed, leaving at or arriving by a chosen time. With Leave at, a trip that arrives over an hour after the earliest one is left out. Later departures adds an hour of departures at a time, and in those hours a trip is left out when one that leaves with it or after it arrives over an hour earlier. With Arrive by, a trip that leaves over an hour before the latest one is left out. The panel says how many were left out. Wheelchair plans step-free trips and lists how many trips, stops and station entrances have no accessibility information. When itinera reads live feeds, a ride with a live time is marked Live, and the agency's alerts for its route and stops are shown under it. Alerts for a whole agency, like a strike, are shown once above the trips, also when no trip is found. All are as of the search |
| **Travel Time** | itinera service-area bands from a point by road or by public transit at a given time, and OD matrices between two point layers |
| **Networks** | Trace, shortest path, reach within a distance and separate parts of a network made from a line layer, km positions on roads, and the nearest facility by road from itinera. Public roads has the roads of the loaded extract that the most fastest trips use, and the groups of roads that no other road joins to the rest. Networks and roads are saved as private ptolemy datasets, up to 50,000 lines between junctions, 500 roads or 60 MB, in one request that saves everything or nothing. Whoever made a network or owns its project can delete it in the panel, with its scenarios. The answers are computed in the browser, because ptolemy's own network routes need pgRouting or the editor role. Reach gives lines, not an area |
| **Charts** | Bar or histogram, line, and pie over a layer's attributes |
| **Simulate** | Weather and wind from Open-Meteo, whose free service is for non-commercial use only, lighting, and traffic tiles from your own provider key or a labelled demo mode |

### Space-Time Intelligence
The panel tracks entities and their positions over time.

| Feature | Description |
|---------|-------------|
| **Entity Management** | Create, list and select entities (person/vehicle/device) |
| **CSV ingest** | Drop or browse a CSV with name, lat, lng, timestamp columns. Imports above 100k points are strided down and the count is reported |
| **Track Visualization** | Time scrubber and play/pause over imported positions, with a trailing time window |
| **Space-time cube** | Toggle a pitched camera where height is time, with a sweep plane at the playhead and ground shadows under each track |
| **Manual Linking** | Dialog for analyst-created entity relationships |

The Analysis tab runs eight analyses in a worker and draws each result on the map and in the cube: colocation (meeting markers), co-travel (paired track segments over a sustained window), geofence crossings (an entry or exit point per crossing), pattern-of-life (dwell rings and off-pattern events), network metrics (ranked entity list), behavioral clustering (tracks recolored by cluster), predictive location (ghost marker and projected path), and data quality (issues marked at their events).

The Geofence Crossings analysis reads the fence list in the Space-Time store. Only
`GeofencePanel` adds to that list and nothing opens that panel, so the analysis
finds no crossings. `GeofencePanel` stores a polygon fence with no vertices, and no
renderer draws a fence.

Not implemented: ontology, CDR import, entity resolution, case management, and
classification/RBAC.

### Plugin System
| Feature | Description |
|---------|-------------|
| **Auto-discovery** | Build-time discovery of folders in `src/plugins/`, followed by runtime loading |
| **Plugin SDK** | Map control, store access, API proxy and per-plugin settings, see [Plugin Context API](#plugin-context-api) |
| **Settings UI** | Each plugin declares settings schema, rendered in Settings panel |
| **20 built-in plugins** | Seven industry verticals, ten QGIS-equivalent tools, Panoramax street-level imagery, Survey, and one example plugin (see below) |
| **Runtime install** | More, Plugin Manager installs a plugin from a registry document, checked against a mandatory sha-256. A runtime plugin can never claim a built-in id |
| **Hot reload** | Vite HMR during development |

### Dashboards
| Feature | Description |
|---------|-------------|
| **Dashboard Builder** | Configurable widget-based dashboards (map, chart, indicator, gauge, list, rich text) |
| **Dashboard Grid** | CSS grid layout with per-widget positioning |
| **Save/Load** | A dashboard belongs to the active project and is stored under its `dashboards` state key in Ptolemy, so every member sees the same ones. Dashboards left in this browser's old `viewtopia_dashboards` key move into the first project that opens |

### Industry Verticals (Plugins)
| Plugin | Description |
|--------|-------------|
| **Real Estate** | Parcel search (APN/address/owner), comparable sales, split/merge editing, a deal per project, site weights that re-rank scored sites, a PDF site report |
| **Logistics** | Multi-stop delivery ordering. The fleet tab has no vehicle feed and shows an empty state |
| **Environmental** | Sensor inventory from a configured sensors dataset, server-reported status, filter by type, fly to a sensor |
| **Construction** | Cut and fill between two uploaded drone surveys, or a survey and a design, survey list, milestone tracking |
| **Agriculture** | NDVI field health, soil moisture, crop status |
| **Telecom** | Tower inventory, a coverage footprint from each tower's radius or radio horizon, terrain viewshed from a candidate site, and the signal at a distance in a city by the Hata and COST 231 formulas |
| **Emergency** | Incident dispatch, evacuation routing, affected area analysis |

None of these draw anything until the dataset they look for exists.
[docs/verticals-setup.md](../docs/verticals-setup.md) lists the dataset name each
one discovers, the properties its panel reads, and every settings key.

### QGIS Plugin Equivalents (Plugins)
Ten widely used QGIS plugins have an equivalent here:

| Plugin | QGIS Equivalent | What it does |
|--------|-----------------|--------------|
| **Basemap Catalog** | QuickMapServices | 30 tile providers, category filter |
| **OSM Downloader** | QuickOSM | Overpass API, 12 presets, custom Overpass QL |
| **Raster Classification** | Semi-Auto Classification | K-means in the browser. The ISODATA option runs the same k-means with twice the iterations, it has no split or merge step |
| **Coordinate Tools** | Lat Lon Tools | DD, DMS, DDM, UTM and Geohash, WKT and GeoJSON output |
| **Terrain Profile** | Profile tool | Heights from public terrain tiles, without an account, SVG chart |
| **Export Map** | qgis2web | PNG, JPEG or standalone HTML, plus embed code |
| **Street View** | Street View | Google Street View and Mapillary |
| **KML Tools** | KML Tools | Import KML, KMZ and GPX, export KML |
| **Shape Tools** | Shape Tools | Geodesic circles, ellipses, sectors, arcs, lines of bearing, stars, regular polygons |
| **Advanced Sketching** | Sketching Tools | Split, merge, offset, smooth, densify, simplify. Reshape, orthogonalize and extend/trim replace the drawn feature, with undo. Snapping to endpoints, vertices, intersections and edges while drawing or dragging a vertex |

Terrain and extruded buildings, which Qgis2threejs covers in QGIS, are the
Terrain and Buildings panels here rather than a plugin. The vector geoprocessing
ops are the Geoprocessing panel, described under
[Geoprocessing](#geoprocessing).

Panoramax shows open street-level imagery from the federated catalog at
api.panoramax.xyz, no API key, with each picture's author and CC-BY-SA licence
shown.

Survey plots a deed from its courses. Pick the deed's unit, type a projected CRS
such as `EPSG:26850`, and type the start point or pick it on the map. A course is
a line, a tangent curve or a curve with a chord direction:

- **Directions** are quadrant bearings (`S 0°16'00" W`, `N45-30-40W`) or azimuths
  (`123-40-28`, `123.6744`, `137.4160g`). A switch reads `45.3040` as 45°30'40".
- **Curves** need two of radius, central angle, arc, chord, tangent and degree of
  curve. Further ones are checked, and a value that disagrees by more than its last
  written digit is an error with both numbers.

The panel shows the misclosure, closure ratio, perimeter and area, and draws the
closing gap in red. The compass and transit rules spread the misclosure over the
courses. A boundary that crosses itself has no area, and the panel says which courses
cross. Add to map makes the parcel a drawn feature. The computation is
projicio's, in the browser.

- **Ground distances** are multiplied by the grid scale and the elevation factor of each
  course, or by one project factor. The heights are the height above sea level and the
  geoid height, which is negative in the conterminous United States. The misclosure,
  perimeter and area stay those of the deed. The CRS must be conformal, as UTM and the
  state plane CRSs are.
- **Rotate bearings right** turns every bearing, for a deed whose north is not grid north.
- **Legal description** fills the table from pasted English text. A clause that was not
  read, such as a new curve without its radius or turn, has its text and the reason in
  the table, and the deed does not plot until it is filled in or removed. Text that is
  not a course is listed under Not plotted. Copy
  description writes the table as text, in whole seconds and hundredths, with the closure
  of the rounded courses. Take drawn polygon fills the table from the last polygon drawn.
- **Intersect** finds where two directions, two distances or one of each meet.
- **Saved parcels** are in the open project, in the datasets `Survey parcels` and
  `Survey parcel lines`, each followed by the project id, which the first save makes.
  When two members make their first save together there are two of each, and all are read.
  Each course is a line with ArcGIS's `Direction`, `Distance`, `Radius`, `ArcLength` and `Radius2`, plus `is_ground`, `scale`
  and `rotation`. Lengths are in the CRS's unit, and a negative radius curves left. The
  CRS needs an EPSG code. The parcel's `entered_deed` is the form as it was typed, and Open
  deed fills the table from it. If a saved measurement or setting was changed in another
  program since, the table is filled from the lines, in degrees, minutes and seconds.
  A parcel and its lines are saved together through ptolemy's `POST /api/v1/commits`.
  Project owners and editors get Save changes on an opened parcel. It replaces the polygon
  and its lines, and keeps the parcel's id and its other attributes. If someone changed the
  parcel after it was opened, nothing is saved and the panel says so.

### Data & Layers
| Feature | Description |
|---------|-------------|
| **Asset Catalogue** | Upload files for TileTopia to tile, browse the results, and add one to the globe as a layer with a row of its own. In a live map every member loads it too. **File formats** in the panel lists what an upload can be. A row shows how far its tiling job is, and its stop button cancels the job |
| **Vector tilesets** | An uploaded Shapefile, file geodatabase, GeoPackage, KML, KMZ or GeoJSON becomes 3D Tiles whose lines and polygons are draped over the globe's terrain, and a click lists a feature's attributes. Points are drawn at sea level, so over high ground they are off their place in a tilted view |
| **Voxel grids** | A netCDF upload is drawn as voxels on the Cesium globe. Its layer row picks the variable, the value range and the palette, cells outside the range are hidden, and the Legend tab shows the colours. With Inspect on, a click shows the values of a cell. The choice is saved in projects and shared in live maps |
| **Hosted KML and GeoJSON** | An upload can also be kept as it is, and is then opened on the Cesium globe from the Assets panel. It is not a layer of a project or a live map |
| **BIM mode** | Entered from the Model Elements panel of an IFC model on the Cesium globe. Orbit turns about a double-clicked point. Walk stands 1.6 m above a clicked floor and moves with W A S D or the arrow keys, with drag to look. It stops 0.3 m from walls or slides along them, steps up to 0.3 m, drops to lower floors, and passes through hidden elements. A click on a wall does not set a floor |
| **Line heights** | An expanded layer row sets the height of its lines on the Cesium globe: as in the file, metres below the ground from a column, or a height from a column. A depth is measured from the terrain at each point of the line, and from zero without terrain. A height is measured from the WGS84 ellipsoid, as terrain is, so heights above sea level need the geoid height of the place under **Metres to add**, about 43 m in the Netherlands. Each line has one value, so a sloping pipe is drawn level or parallel to the ground. Lines without a number are drawn as in the file. The choice is saved in projects and shared in live maps |
| **Cesium Ion** | Connect your Ion account and load assets |
| **Map services** | Paste the address of a WMS, WFS, WMTS or ArcGIS Server under Data Sources > Services to list its layers, filter them and add them (see [Layers of a map service](#layers-of-a-map-service)) |
| **Open data** | Search the open data portals of governments by words under Data Sources > Open data (see [Open data portals](#open-data-portals)) |
| **Statistics** | Under Data Sources > Open data, choose Eurostat or OECD as the portal and search their tables by words. Choose opens a table: pick the areas, the measure, groups and unit, and a year, and Add to map draws the areas in five colours with a legend. Eurostat has countries and the European regions NUTS 1 to 3, OECD has countries. The status lists areas without an outline. Region outlines are read from Eurostat, which allows non-commercial use only, country outlines are from Natural Earth, in the public domain. OECD limits the number of requests per hour |
| **Live feeds** | Under Data Sources > Live, paste the address of a GTFS-Realtime feed of vehicle positions or of an OGC SensorThings service, or press one of the examples. See [Live feeds](#live-feeds) |
| **Image Overlay** | Drop a site plan image or PDF, place it by world file + `.prj` (projicio wasm) or two clicks, keep it as a layer |
| **Drag & Drop** | Drop GeoJSON, GPX, KML, CSV, GeoPackage, Shapefile (loose or zipped), FlatGeobuf and GeoParquet files to import, or an ArcGIS file geodatabase (see [File geodatabases](#file-geodatabases)). LAS and LAZ scans are drawn on the globe (see [Scans on your computer](#scans-on-your-computer)). GeoPackage, Shapefile, FlatGeobuf and GeoParquet are read by DuckDB spatial and stay queryable as tables in SQL |
| **CSV by area** | A CSV without coordinates or addresses opens a dialog that colours areas by one of its columns. It finds the column with codes or names of countries, US states and counties, or the European regions NUTS 1 to 3, and shows how many rows matched and which did not. The column, the kind of area, the values and the year can be changed. A table with several rows for an area, such as one for each sex, asks which one to draw. For other areas, such as postcodes, add a polygon layer first and choose it with its column of codes. Leading zeros that a spreadsheet removed do not matter. Country outlines are from Natural Earth and US outlines from the Census Bureau, both in the public domain. Region outlines are read from Eurostat, which allows non-commercial use only. State and county numbers in two columns are joined. Columns can be separated by commas, semicolons or tabs, numbers can have decimal commas, and titles above the header are left out, as in downloads of the World Bank. If the file does not show whether 1,234 is a thousand or a decimal, the dialog says how it was read and lets you change it. Columns of small numbers are suggested as US states or countries only when their header has a word like state, FIPS, country or code. The chat does not get these files |
| **QGIS and ArcGIS projects** | Drop a project with its data files, or their folder or zip (see [Projects of other GIS programs](#projects-of-other-gis-programs)) |
| **PMTiles** | Drop a `.pmtiles` archive and it is registered on the pmtiles protocol as a tile layer, MapLibre only |
| **STAC Browser** | Search a STAC catalog by bbox and date, then add an item's asset as a layer. Earth Search, Microsoft Planetary Computer and CEDA are offered before you type a URL |
| **Convert** | Write a loaded vector layer back out as GeoParquet, FlatGeobuf, PMTiles or GeoJSON, in the browser |
| **Server Tilesets** | A GeoJSON, FlatGeobuf or CSV over 50 MB is built into a vector tileset by TileTopia and drawn as tiles, MapLibre only. A gzipped GeoJSON goes to the builder whatever its size, since nothing in the browser reads one |
| **GPX/KML Import** | Track and waypoint rendering. Put on roads gives the roads a track was driven on and the kilometres of each, from itinera. The track is not stored there, and the result is left out of saved projects, live maps and what the chat model reads |
| **SQL** | Run DuckDB SQL over imported files and attached Parquet or CSV URLs, draw the result on the map, export CSV or GeoParquet |
| **Layers and legend** | One card at the top left of the map, with a tab for each. Toggle visibility, set opacity and shading, remove, and see the colour classes of each layer. An expanded layer row sets the point radius and the line width in pixels, for the layer and for each class, and the Legend shows them. It also has a filter, a label column and the columns a click shows. A filter applies to every tool that takes the layer, but it is not access control: a shared map still sends every feature and column. It folds to a button and stays available beside any open tool panel. On phones each opens as a panel from the toolbar |
| **Drawing order** | The top layer of the map is the first in the list. Drag a layer by its handle, or press the up and down arrow keys on it. Services, images and features share one order in the MapLibre map and the 2D map, saved with the project and shared in a live map. The Cesium globe draws services and images beneath features, and features that overlap have no order there. 3D layers are drawn by their height and are listed first |
| **GeoJSON Editor** | Edit the properties of shapes drawn in this browser |
| **Datasets** | Search the datasets published in Ptolemy by words and by map view, with the licence, version and size of each. Selecting one draws its coverage rectangle and lists ten sample rows. One with over 50,000 features is drawn as tiles, from zoom 13 and in MapLibre only |
| **Layer credits** | The attribution of every visible Ptolemy layer is at the bottom left of the map, and in PDF, PNG and JPEG exports and flythrough videos, which have the basemap's credit too. That includes Ptolemy data added by hand through Fenestra's `/ogc/` addresses or the Vector Tiles panel. Another service's credit comes from its WMS capabilities, or from the TileJSON at a tile template without its `/{z}/{x}/{y}`. When the request fails, the panel shows the reason and the layer is added without a credit |
| **Dataset Editor** | Pick a Ptolemy dataset and branch, edit a feature's properties, redraw its geometry or drag single vertices, and commit to the branch. The Check tab lists overlaps, gaps, areas outside a boundary, loose ends, broken shapes and values against the dataset's rules, and shows them on the map. It repairs broken shapes in the saved branch, and runs the attribute rules of a migrated ArcGIS dataset |
| **Scenario** | Draw a base branch and a scenario branch one per split-view pane, with each side's buffered coverage area and the difference between them. Merge the scenario into the base branch: a preview layer shows what is added, changed and deleted, and each feature changed on both sides gets a choice |

### Layers of a map service

Data Sources > Services takes the address of a service, such as `https://ows.terrestris.de/osm/service`. The type is read from the address or from the answer.

| Address | Result |
|---|---|
| WMS, WFS 2.0 or WMTS, with or without its `GetCapabilities` parameters | The list of its layers |
| ArcGIS `/rest/services`, one of its folders, a MapServer or FeatureServer, or one layer | Folders and services to open, then their layers |
| With its layer in it: `?layers=`, `?typeNames=`, `{z}/{x}/{y}`, `{TileMatrix}/{TileRow}/{TileCol}` or `.pmtiles` | One layer, under the name you type |

- Layers the map cannot draw are last in the list, with the reason. WMS and WMTS layers need web Mercator (EPSG:3857), WMTS layers need image tiles, and a WFS has to answer in GeoJSON.
- At most 50,000 features of a WFS or ArcGIS layer are drawn. Of a larger layer only the features inside the map view are added, and a message has both numbers.
- A WMTS layer with dates is added with the default date of the service, which stays the same in a saved map.
- A cached ArcGIS map service has a row for the whole map as images. Other map services are read layer by layer, as features.
- The server has to let other websites read it (CORS).
- Not read: ArcGIS image, scene and vector tile services, and services with a login.

### Open data portals

Data Sources > Open data searches one portal, or All portals at once. A search lists only datasets the map can draw, and Add uses the first file or service of a dataset unless another one is chosen.

| Portals | What is listed |
|---|---|
| Eurostat and OECD | Tables of statistics, see Statistics above |
| Cities and states of the US and Canada (Socrata) | Datasets with places, and the dataset behind a map |
| Canada, Ontario, Toronto, Quebec, British Columbia, California, Boston, Switzerland, Germany and Italy (CKAN) | GeoJSON, GeoPackage, Shapefile and KML files, and ArcGIS layers |
| Catalogue servers (CSW) of Switzerland, Germany, France, the Netherlands, Wallonia, Scotland, Norway, Sweden and Finland, or the address of another one | WMS, WMTS, WFS and ArcGIS services, GeoJSON, KML and GeoPackage files, and zipped GeoPackages and Shapefiles |

- At most 50,000 rows or features of a dataset are drawn. Of a larger Socrata dataset, WFS or ArcGIS layer only those inside the map view are added, and a message has both numbers. Files over 50 MB are not read.
- Toronto is read through the viewer's web server (`/open-data/` in `deploy/nginx-platform.conf`), and so is Canada when the viewer is not on https. Every other portal is read by the browser, so it has to let other websites read it (CORS), and so do the servers of its files.
- Catalogue servers are searched one at a time and are not part of All portals. "Only in the map view" lists datasets whose area touches the view.
- Another catalogue server needs CSW 2.0.2 and has to answer searches in a web address. Its address is not saved.
- When a catalogue dataset does not name its layer, its service opens in the Services tab, and the layer is chosen there.
- The layer keeps the publisher, the use limits (the first 200 characters) and the link of the catalogue dataset as its credit.

### Live feeds

Data Sources > Live takes the address of a feed and draws it as a layer that is read again while it is on screen.

| Kind | Address | Read | Not live when |
|------|---------|------|---------------|
| GTFS-Realtime | A `VehiclePositions` feed. Agencies publish trip updates and alerts at other addresses, and those are refused | Every 15 seconds | The feed was written over 5 minutes ago |
| OGC SensorThings | The service, such as `https://iot.hamburg.de/v1.1`, or its `/Things?$filter=...` | Every minute | No sensor has a reading from the last 24 hours |

- A longer `Cache-Control: max-age` of the server is followed. Failed reads are repeated ever less often, up to
  5 minutes apart, or at once with Retry on the layer row.
- Nothing is read while the layer is hidden, the browser tab is in the background, or after the layer is removed.
- The layer row and the legend have the time of the newest reading, "live" or "not live", and why a read failed.
- Vehicles with a position older than 5 minutes are taken off the map. Sensors without a reading in the last 24 hours
  are grey, and their old values are left out of the columns, so a colour by value has recent readings only.
- With Inspect on, a click on a sensor lists the newest reading of each datastream with its unit and time. A click on
  a name draws its last 50 readings.
- At most 500 sensors are drawn. A larger service without a filter is limited to the map view at the time it is added,
  and the layer row says how many of the matching sensors are drawn.
- Projects and live maps have the address and the style, not the readings. Every member's browser reads the feed.
  A key in the address is saved and shared with it.

The browser reads the feed itself, so the server has to allow other sites (`Access-Control-Allow-Origin`). Metro Transit
in Minneapolis and the French national proxy `proxy.transport.data.gouv.fr` do. The TTC in Toronto does not, and is read
through the viewer's web server at `/live-feeds/ttc/vehicles`. MBTA, King County, OVapi and TransLink Queensland did not
on 2026-12-31. For one of those, add a forwarding rule with a fixed host to
`deploy/nginx-platform.conf` like `/live-feeds/ttc/vehicles`, and paste its path as the address. Feeds that need a key in a
request header cannot be read.

### Raster files on your computer

Drop a GeoTIFF on the map or pick it under Data Sources > Files. It is drawn from the file on MapLibre, the Cesium globe and the 2D map, needs no account and is not uploaded.

- A file with tiles and overviews, such as a Cloud Optimized GeoTIFF, can have any size, and only the parts in view are read. Other files can have up to 256 MB of cells, which is 8192 x 8192 heights of 32 bits. For a larger file the panel offers an upload.
- The file has to name its coordinate system by its EPSG code. Else add its `.prj` file, and for a file without a position its world file, such as `.tfw`.
- Heights and other single bands are grey from the lowest to the highest value. Files with a palette or three colour bands have their own colours.
- With Inspect on, a click shows the cells of the file.
- The layer is gone after a reload, and projects and live maps leave it out. Upload in its row in the Layers panel stores the file under Assets and keeps its place in the list.

### IFC files on your computer

Drop an `.ifc` file on the map or pick it under Data Sources > Files. The browser reads it, without an account or an upload, and draws it on the CesiumJS globe as a 3D layer. Several can be open at once.

- A file with map coordinates (`IfcMapConversion`) or with a longitude and latitude on its site stands there. For a file without coordinates, or with ones that cannot be used, click the map where the middle of the model belongs.
- The middle of the model is placed exactly and the rest rigidly. On a building of 600 m the ends are 0.16 m off, on a bridge of 25 km 16.5 m.
- Heights in an IFC are usually above sea level and those of the globe above the ellipsoid, so a model can stand too low or too high. Put on the ground, in the Tree tab of Model Elements, moves its lowest point to the ground. Change the place sets longitude, latitude, height and rotation, or picks another place on the map.
- Model Elements has the tabs Tree, Find, Count, Check, Issues and Compare for it, and a click on an element shows its properties. BIM mode, storeys, floor plans and Model Section with filled cuts work as for a model from Assets.
- Edit properties, below a clicked element, changes values in the file. Undo edit takes back the last one, and Download the changed IFC saves the file.
- Check compares the model with the rules of an IDS file, or lists the elements without one property. Failed rules can become issues.
- Issues keep a view, the selection, hidden elements and cuts. They are saved and downloaded as BCF in the coordinates of the IFC, so a view still fits after the model is moved. Opening an issue turns BIM mode on.
- Compare draws an older version of the file at the place of the open one and lists what was added, removed and changed.
- Upload in its row in the Layers panel stores the file with its edits under Assets, and the layer from there replaces it when the tiles are ready. The server keeps the place, height and rotation you chose. Issues are not uploaded.
- The file, its edits, issues and the chosen place stay in this browser. After a reload, open it again from the list under Data Sources > Files, which it shares with the IFC page.
- Projects and live maps leave the layer out. Undo does not bring back a removed one, open it from the list instead.

### Scans on your computer

Drop `.las` or `.laz` files on the map or pick them under Data Sources > Files. The browser reads them, without an account or an upload, and draws them on the CesiumJS globe as one 3D layer. Files dropped later open as another scan.

- At most 100 million points are drawn, 20 million on a phone, and half as many each time the memory of the tab runs out. A scan with more is thinned evenly, and the Scan panel says "1 in every N".
- Files in another coordinate system than the first one are left out and named.
- For files without a coordinate system, move the map to where the scan was made, click there and choose one of the coordinate systems that put the scan near the click, or type an EPSG code.
- The ground of the scan, which is the height that 1% of its points are below, stands on the lowest terrain under the scan. Without terrain it stands on the flat globe. The heights in the file are not used for this, because most are above sea level and the globe measures from the ellipsoid, up to 100 m apart. A scan that has no ground, such as one of a roof, therefore stands too low.
- The Scan panel colours the points by their own colour, height, class or intensity. A click on a point shows its height, position, class and intensity as in the file. Colours and points in the row in the Layers panel opens it again.
- Model Section cuts a scan like other 3D layers.
- Upload in the row stores each file under Assets, with the coordinate system you chose. The layers from there replace this one when the tiles are ready, and are drawn at the heights in the file.
- The layer is gone after a reload, and projects and live maps leave it out. Undo does not bring back a removed one.
- Slices, distances between points and a download as 3D Tiles are on the scan page only.

### File geodatabases

Drop the `.gdb` folder of an ArcGIS file geodatabase, or a zip of it, on the map or pick it under Data Sources > Files. The browser reads it, without an account or an upload, and draws each feature class as a layer.

- When the layers have over 50 MB together, a dialog lists them with their sizes, and only the chosen ones are opened. Layers of a project are opened without the dialog.
- A feature class can have up to 160 MB in its `.gdbtable` file. 300,000 detailed wetland areas have 151 MB, take 17 seconds and need 8 GB of memory. For a larger one, export a part of it.
- Coordinates are converted from the coordinate system of the layer. Heights stay in the unit of the file.
- Curves are drawn as segments of 4 degrees. Multipatches are drawn as flat polygons with their heights, without textures.
- Attributes have the stored values: a field with a domain shows its code, not the description. Dates are ISO 8601 text, in UTC when the layer says so. Binary fields are left out.
- Tables without geometry, attachments and empty layers are named in a notice and left out. Relationships are not read.
- Layers in Esri's compressed formats and rasters inside a geodatabase are not read.
- The layers are not tables in SQL, and the chat cannot read the file.

### Projects of other GIS programs

Drop the project on the map or pick it under Data Sources > Files, together with its data files, as one folder or as one zip.

| Program | Files |
|---|---|
| QGIS | `.qgz`, `.qgs`, `.qlr` |
| ArcGIS Pro | `.mapx`, `.lyrx`, and `.aprx` saved in version 3 |
| ArcGIS Online and Enterprise | Search the public web maps, web scenes and layers under Data Sources > ArcGIS, or paste the link of one. The JSON of a web map saved as `.json` is read too |

- A report lists every layer with what was not carried over. A project has only the paths of its data, so a layer whose file is missing names it, and Add files takes it later. An export with the layer's name does too.
- Layers have their name, order, visibility, colour, classes, labels of one column, zoom range and opacity, and the map opens at the saved view. Symbol shapes and outline colours are dropped. A filter is applied to ArcGIS services only, and the report shows it for other layers.
- Point sizes, line widths and outline widths come over in screen pixels, for the layer and for each class. The report lists sizes in map units and sizes that follow a column, which are dropped.
- Read: the vector files under Drag & Drop, XYZ tiles, WMS, WFS, ArcGIS feature layers of up to 50,000 features and ArcGIS tiled map services.
- A file geodatabase is read in the browser. Drop its `.gdb` folder or a zip of it, see [File geodatabases](#file-geodatabases).
- Files in a dropped folder are on the map only, the chat cannot read them. Files without a reader are skipped.
- Without an account, GeoTIFF, JPEG, PNG, Arc/Info ASCII grid (`.asc`) and `.flt` rasters are drawn from the file, see [Raster files on your computer](#raster-files-on-your-computer). With an account every raster of a project is uploaded to Assets, where it stays and counts towards your storage. JPEG 2000 and Erdas Imagine (`.img`) are read on the server only. A raster inside a geodatabase or a GeoPackage has to be saved as a GeoTIFF with the same name.
- Rasters are drawn in the colours of the project: grey and colour stretches, ramps, classes and palettes, with the hidden values left out. ArcGIS classes named by a column of the raster's table, hillshades and contours are not read, and the raster has the colours of its file then. Percent and histogram stretches of ArcGIS run from the lowest value to the highest.
- Web scenes and 3D layers open on the Cesium globe with their camera and terrain. Buildings and other meshes of global scenes are read, point clouds, 3D points and local scenes are not. The browser reads them from the ArcGIS server, so no GeoLang service is needed. The terrain is not saved with a project.
- Not read: database tables, WMTS, vector tile layers, map image services, joins, layouts, labels with rules or expressions, and connections with a login.

### Visualization
| Feature | Description |
|---------|-------------|
| **Heatmaps** | MapLibre native heatmap layer |
| **Hex Bins** | Hexagonal aggregation. Asked for in the chat, no panel offers it |
| **Arc Diagrams** | Origin-destination arcs. The `add_arcs` viewer command has no catalogue action, so the agent cannot reach it, and no panel offers it |
| **Scatter Plots** | Point-based scatter, from the chat or the Wind and Space-Time panels |
| **Density Grid** | Square aggregation grid in the Spatial Stats panel |
| **Style Editor** | Color by property/height/classification. Reads SLD, QGIS `.qml` and Mapbox styles in the browser and lists what it could not take over. From an SLD it takes the colours of the first style, from rules that compare one column with one value, and ranges when every rule is a range of the same column |
| **Feature info** | Click a feature to list its attributes, each label above its value |
| **Annotations** | Click-to-annotate with pins |
| **Bookmarks** | Save & restore camera positions |

### UX
| Feature | Description |
|---------|-------------|
| **Walk** | Tools tab, on the Cesium globe. Click where to stand, then move at 1.6 m above the terrain or the 3D tiles with W A S D or the arrow keys, at 2 m/s, or 6 m/s with Shift. Drag to look, click to stand somewhere else. Surfaces below eye height are climbed, walls do not stop you. Escape, Leave or another tool returns to the view from before. On a touch screen a tap stands and a drag looks, without keys to walk |
| **Keyboard Shortcuts** | one-letter draw and measure tools, see [Keyboard Shortcuts](#keyboard-shortcuts) |
| **Dark/Light Theme** | Toggle with persistence |
| **Geocoding** | Place search through geokode |
| **Coordinate Readout** | Live lat/lon/height under cursor |
| **Right-Click Menu** | Context actions at any location |
| **Minimap** | Overview map with viewport rectangle |
| **Export PNG** | Actions tab: the map as it is on screen, the 2D tab included |
| **Export Map** | PNG or JPEG of the 3D tab's view with an optional title, scale bar and north arrow (the Export Map plugin). The map keeps its shape inside the chosen width and height |
| **Print Layout** | Compose a page at a chosen size and margin with a title, scale bar, north arrow and layer legend, and save it as PDF. PNG and JPEG export the map image alone, in its own shape inside the chosen size. Atlas mode writes one PDF page per feature of a coverage layer |
| **Tour** | 7-step onboarding walkthrough |
| **Stories** | Guided fly-through presentations, with a second presenter window |
| **Collaboration** | Room-based presence and chat over tiletopia's relay |
| **Responsive** | Mobile-friendly layout with collapsible panels |
| **PWA** | Installable web app manifest, plus a service worker that precaches the app shell and the whole Cesium runtime so the viewer boots with the origin down |

### Offline-First
| Feature | Description |
|---------|-------------|
| **Local-first storage** | Offline browser state uses IndexedDB and localStorage. Not all data is available without network |
| **Operation queue** | A Dataset Editor feature edit queues locally and commits to its Ptolemy branch on sync, only while the user who made it is signed in. Other resources have no server path and are not queued |
| **Auto-sync** | Attempts to push queued operations when the browser reconnects. A sync that got no response, a 429 or a 5xx runs again after 2 seconds, doubling, five attempts in all |
| **API response cache** | GET responses cached with TTL for offline fallback |
| **Offline areas** | The Offline panel downloads basemap tiles for the current view, from the current zoom a few levels deeper. Tiles are capped at 200 MB, and only tiles outside a saved area are dropped to get under it. Basemaps drawn from `tile.openstreetmap.org` cannot be downloaded, because its [usage policy](https://operations.osmfoundation.org/policies/tiles/) forbids it. Without a Carto key that includes Dark, Liberty, Bright, Positron and Self-hosted |
| **Sync indicator** | Real-time UI showing pending/synced/offline status |
| **Three-way merge** | On sync the branch head is read and merged against what the branch held when the feature was opened, then committed as one `update` operation |
| **Column-level resolution** | Changes to different properties merge without asking. Same-property changes on both sides open the resolver from the sync indicator, where you pick a side per property or in bulk |

### Accounts
| Feature | Description |
|---------|-------------|
| **Log in** | Password, or single sign-on through OpenID Connect when TileTopia has a provider. The map on screen is kept through both |
| **Password** | Change it under Your account. A forgotten one is reset through a mailed link when TileTopia has a mail server |
| **Log out** | Ends the session on TileTopia, here or everywhere. Other services accept the token until it expires, up to 24 hours |
| **Organization** | Owners invite by link, set roles, remove a member and choose who gets their assets, and can require single sign-on |
| **Access tokens** | Tokens for CesiumJS and other apps, with scopes, chosen assets, allowed pages and a last day, and their use per day. The value is shown once |

### Projects & Workspaces
| Feature | Description |
|---------|-------------|
| **Workspaces** | Server-backed names, descriptions, memberships, and roles for groups of projects |
| **Projects** | Server-backed names, descriptions, roles, and map snapshots, so every member opens the same map |
| **Share by user** | Owners add known users by JWT subject with direct member roles. The members list has display names from tiletopia, and the user id of a member with no name there |
| **Share by link** | Owners create expiring invite links for editor or viewer access. Links expire after seven days and store only token hashes server-side. When ptolemy has SMTP configured, the dialog can also email the link |
| **Role-based access** | Workspace access is inherited by projects. Direct project membership can grant project-only access, and the highest effective role is returned |
| **Catalogue** | Layers in folders that editors choose and every member adds to the map with one click, see [Catalogue of a project](#catalogue-of-a-project) |
| **Project datasets** | Attach a Ptolemy dataset to a project, and the project's viewers read it, editors write it and owners administer it. |
| **Project live maps** | For a document linked to a project, Agora uses the wider of the project role and any direct document grant when `PTOLEMY_URL` is configured. Project viewers can read. Project editors and owners can edit. |
| **Project switcher** | Header dropdown to create/switch/manage projects |
| **Offline scope** | Map snapshots and overlay bitmaps cache in the browser and sync to the server. Feature-level project data sync is not implemented |
| **Cross-device** | Project and workspace metadata, map snapshots, overlay bitmaps, and dashboards are server-backed |

### Catalogue of a project

Editors fill it in under **Public page** in the project menu. Members open it under Data > Catalogue, search names and descriptions, and add entries to the map. Everyone else sees it after an owner publishes it as a [public page](#public-page-of-a-project).

| Tab | Contents |
|---|---|
| Page | Organisation, title, introduction, logo, and the start view: renderer, built-in basemap, camera and the catalogue entries on the map |
| Catalogue | Folders and entries. Each entry has a name, a description, a credit and a licence |
| Stories | Steps with a title, a text, speaker notes, a view and the catalogue layers that are on, see [Stories of a catalogue](#stories-of-a-catalogue) |
| Publish | The address of the public page and the check of what visitors can open |

- Entries come from the layers on the map, published datasets, assets, the live layers of the server, the address of a WMS, WFS, WMTS, ArcGIS or tile service, an open data portal, or a file. Select a folder first to add into it.
- **A portal or a whole service as one entry** opens like a folder, see [Portals in a catalogue](#portals-in-a-catalogue).
- **Files, drawings and results** are stored in the project, see [Files in a catalogue](#files-in-a-catalogue).
- Drag an item by its handle, or press the arrow keys on it: up and down in the folder, right into the folder above, left out of it.
- An entry has the id of a dataset or asset, or the address of the service, with the style of the layer. Live feeds, GPS tracks matched to roads, rasters and IFC files of this browser cannot be added, nor a service whose address is `http`, is on this server, or has a password or a parameter whose name ends in `key`, `token`, `sig`, `signature`, `secret` or `password`, such as `apikey` or `X-Amz-Signature`.
- An entry gives nobody access. A private dataset has to be attached to the project, and a private asset has to be made public in the Assets panel. The editor marks the entries that other members cannot open.
- A dataset is drawn from its `main` branch. An added entry is a layer like any other. Two entries of the same source, or another branch of the dataset, count as the same layer.
- When two editors save at the same time, both changes are kept and a message says so. A text that both changed is not saved until the second editor confirms it.
- Descriptions, the introduction and licences take Markdown: paragraphs, bold, lists and `http` or `https` links. HTML and images are not drawn.
- A logo is a PNG, JPEG or WebP image. The browser draws it again as a PNG of at most 512 pixels a side, which leaves out its metadata.
- Limits: 500 entries, 5 levels of folders, 1 MB.

#### Portals in a catalogue

An editor adds one under Add entries, and it is saved with its address and search words only. Its rows are read from the portal each time somebody opens it, 20 at a time.

| Add from | What is listed |
|---|---|
| Open data portal or catalogue server: CKAN, Socrata, CSW 2.0.2 | The datasets that [Open data](#open-data-portals) lists for the same words. A Socrata address lists its own domain |
| Open data portal or catalogue server: ArcGIS Online or Enterprise | Public web maps, web scenes, feature layers and 3D layers. The address of an organisation, such as `https://city.maps.arcgis.com`, lists only its items |
| Address of a map service, then **Add this list as a folder** | The layers of a WMS, WFS, WMTS or ArcGIS service, or the folders of an ArcGIS server. Words in the filter stay with the entry |

- The address follows the rules for services above, and the search words cannot have a key in them either. The server has to let other websites read it (CORS).
- Layers that the map cannot draw are not listed.
- The credit of a whole service replaces the one of its layers. Datasets of the other portals keep their publisher as credit.
- Portal entries cannot be part of the start view, and a row does not show that it is on the map already.

#### Files in a catalogue

| Add from | What is stored |
|---|---|
| File from this computer | A GeoJSON file, a CSV with a longitude and a latitude column, or a PDF, up to 24 MB |
| Layers on the map | A layer without a source, such as a result of the chat, or everything drawn with the Draw tool, as a GeoJSON file with its style |

- Everyone can download the whole file after the page is published, also features that a filter hides and columns that a click does not show. Before that, only members of the project can read it.
- A GeoJSON or CSV is added to the map like any other file, and a PDF is downloaded.
- **Replace file** in the form of an entry takes a file of the same format. A file that was replaced or removed is open until the page is published again, and a minute longer in the cache.
- A layer is copied when it is added. Later changes on the map are not in the file.
- Drawn circles are saved as polygons, and all drawn shapes get the colour and width of the first one.
- Publishing deletes uploaded files and logos that the page does not use any more. Those uploaded less than ten minutes before the last change are kept until the next publishing.

#### Stories of a catalogue

Visitors of the public page play them with **Next** and **Back**.

1. Turn on layers of the catalogue and move the map or the globe to the view you want.
2. Under **Public page** > Stories, press **New story**. Its first step is the current view.
3. Open the step for its title, text, speaker notes and layers, and press **Add a step with the current view** for each further one.

- A step has the renderer, the camera and the catalogue layers that were on. **Use the current view** replaces all three, and the list of layers can be changed by hand.
- **Show on the map** draws the step for you as visitors get it.
- **Copy from the Stories panel** makes a story from the steps of Tools > Stories in this browser, with the layers that are on now.
- Speaker notes are saved in the project only. ptolemy leaves them out when the page is published.
- Portals and PDF files cannot be part of a step. A layer that is removed from the catalogue leaves the steps too, and a dataset that is made private leaves the published ones.
- A step turns its layers on and the other layers of the catalogue off. Layers from a portal keep their state. A step with a 3D model is drawn on the globe.
- The camera flies to a step, and jumps when the step has another renderer.
- A layer that is not available is named in the step, and the story goes on.

### Public page of a project

An owner of a project publishes its catalogue at `/twin/<address>`, where everyone opens it without an account.

1. Under **Public page** > Publish, type an address of 3 to 40 lowercase letters, digits and hyphens. It cannot be changed later.
2. Every entry is requested without your account, and the tab lists the ones that visitors cannot open. **Make public** opens a private dataset or asset after a question that counts the branches, saved versions, attached files and columns that everyone can then read.
3. **Publish** is enabled when visitors can open every entry. The tab then has the link and an embed code. Later changes stay in the project until **Publish changes**.

- **Take down** ends the page within a minute. The address stays with the project. Data that was made public stays public.
- The checks are repeated in ptolemy when a page is published, except the ones for assets and outside servers. Files are checked only there: each one has to belong to the project and have the content of its format.
- An entry whose dataset is made private or deleted leaves the public page within a minute. An entry whose asset, service or portal is gone stays, and says that it is not available when it is added or opened.
- The page does not use the session, settings or annotations of a person who is signed in, and stores nothing in the browser.
- Stories are listed above the catalogue. A story takes the place of the catalogue until it is closed, also on a phone and with `?embed=1`.
- `?embed=1` shows the page without its header. Every page has the link "Made with GeoLang".
- An entry's server gets no request before a visitor adds the entry or opens the portal, unless it is on the map at the start. That server then sees the visitor's IP address.
- A server administrator takes a page down with `ptolemy twin-page remove <address>`. An owner can publish it again.

### Terrain heights
Profile, Section, the Terrain Profile plugin and the chat read heights in the browser from the public terrain tiles of the
`elevation-tiles-prod` bucket on Amazon S3. They need internet, no account and no server.

- All heights of a line come from these tiles, never from the server's terrain. A line takes at most 40 tiles, so a short line
  has cells of 5 m or less and a line of 3,000 km cells of 400 m.
- Heights are metres above sea level. Tiles with ArcticDEM have heights above the ellipsoid, which are corrected with EGM96.
  In a tile that mixes ArcticDEM with another source, the heights of the other source are then wrong by up to 70 m.
- Over the sea a height is the depth of the sea floor, or 0 where the source has none. A few islands on the 180th meridian,
  such as part of Taveuni, are 0 too.
- A long line over the ice of Greenland or Antarctica is refused, because coarse tiles have the rock below the ice.
- Data > Terrain draws the server's terrain when it answers, else these tiles. On the CesiumJS globe they are raised from sea
  level to the ellipsoid with `src/features/terrain/egm96-half-degree-centimetres.tif`, every second point of
  `us_nga_egm96_15.tif` of cdn.proj.org, which is in the public domain. Against that file the error is 0.13 m (root mean square) and 4 m at most.

### Raster tools
The Raster tools panel runs over 90 tools on a raster at full size, such as slope, contours, visible ground, flood depth, streams,
the basin above a point, runoff, cheapest path, band math and the change between two surveys. tiletopia runs them as jobs and
stores each result in the account.

Sixteen of them also run in the browser, on a GeoTIFF that stays on your computer: slope, aspect, hillshade, contour lines,
neighbourhood statistics, band math, reclassify, outlines of classes, shapes to raster, statistics for each class, visible
ground, flood depth, remove depressions, flow direction, contributing area and drainage basins.

- They need no account. Open a GeoTIFF in the panel, or pick a raster file that is on the map. With an account a file on your
  computer is computed in the browser too, and a raster under Assets on the server.
- They compute at full size, up to 4096 x 4096 cells at once, counted over all bands that the tool reads. Of a larger raster
  compute the current view.
- Slope, aspect, hillshade, neighbourhood statistics, band math and reclassify use up to 8 processor cores, 2 on a phone. On a fast
  computer they take about a second for 4096 x 4096 heights. Flow direction and contributing area take 11 to 14 seconds, and visible
  ground from a high place more than 20. A run takes up to 1.1 GB of memory.
- The values are those of the server. The cells have to be square, and tools that measure in metres need a coordinate system in
  metres, such as a UTM zone. The server also takes other rasters.
- Shapes to raster takes areas only, and Statistics for each class needs both rasters on the same cells.
- A result is a layer like any other raster file: download it as a GeoTIFF, upload it, or use it in the next tool. It is gone
  after a reload.

The rest of this section is about the server's tools.

- The raster is the server's terrain, a raster under Assets, a file you upload, or one from a web address. The terrain is computed
  for the current view only. A GeoTIFF of the STAC Browser opens here with its address filled in, and the whole file is loaded.
- Viewshed, Flood and Solar in the menus open this panel on the terrain with that tool picked.
- Band math writes the formula of a vegetation, water, burn, moisture or built-up index for you, from the numbers of the bands.
- Reclassify makes classes of equal width between a lowest and a highest value.
- A result with one band can be drawn in one of 12 colour scales.
- A place, such as an observer, is picked with a click on the map.
- Some tools read a second raster, picked from the same list. The result has the cells of the raster at the top.
- An outline, or shapes with a number, are a layer on the map or what you drew.
- "Change between two surveys" subtracts older heights from newer ones and lists cut, fill and net volume. Both have to be
  above the same level. A change under the error limit counts as none.
- "Groundwater level" and "Spread of a pollutant in groundwater" take rivers, lakes, wells and polluted places as layers with a
  number, such as the water level or the concentration. They are first estimates, and the notes under a result say where a clean
  well cannot be trusted. Run the spread with a small and a large dispersivity.
- "Land cover from examples" learns a map of classes from places on the map: a layer with a column of classes, or points and
  areas you draw and give a class in the panel. Ten places of each class in different parts of the image are a good start. The
  result says how often it was right on examples it had not seen. Names and colours are in the Legend.
- "Accuracy of a class map" compares such a map with places you know: error table, share that is right, kappa, precision and
  recall. Cells that were examples of the map are left out. The table can be saved as CSV.
- "Objects of an image" cuts an image into fields, roofs and other even areas as polygons, with a class each when examples are given.
- A raster result is a layer in the Layers panel and a GeoTIFF, with its area per class or its lowest, mean and highest value.
  A result of lines or polygons is a layer and a GeoJSON.
- "Basin above a point" and "Runoff from land cover" give a report: area, slope, longest flow path, time of concentration,
  height curve and runoff volume. It is a table in the panel and a CSV file. The notes above it say when the basin is cut by the
  edge of the heights. The report button on the layer's row opens it again, also for a guest of a shared map. On a view link
  with one report it opens by itself.
- "Buildings of an aerial photo" draws the outlines of buildings from a photo with cells of 0.3 m or less, up to 25 km². It is a
  draft to correct by hand: about half of the buildings are found, houses that stand close together are joined, and sheds and
  dark roofs are often missed. It is in the list when the server has the model.
- When a run needs too much memory or time, the refusal has the finest cell size that fits, and a button that uses it.
- The server's tools need an account with the editor or admin role. A new account is a viewer.

### Raster values
| Feature | Description |
|---------|-------------|
| **Columns from rasters** | Rasters in the Data Table adds the values of your uploaded rasters, of raster results and of the server's terrain to a layer. A point gets the cell it is in. A polygon gets the count, mean, minimum, maximum, sum, standard deviation, median or most common value of the cells whose centre is inside it. The result is a new layer with all attributes |
| **Values under a click** | With Inspect on, a click on MapLibre or the Cesium globe shows the values of your visible rasters and the terrain height there, with a chart from three bands on. Raster files on your computer need no account for this |
| **Values over time** | Values at a place in Timelapse reads the clicked place on the 12 dates up to B, one after the other. A month of the `ndvi` layer takes 6 to 8 seconds |
| **Download** | The Data Table saves a layer as GeoJSON or CSV |

Values are the stored cells at full resolution, and only the owner of a raster can read them. Large layers are sent in
parts of up to 10,000 points or 1,000 polygons. One polygon can cover 134 million cells, or 44 million with the median,
divided by the number of bands. The limits are in tiletopia's reference under Raster values.

### Satellite images
The panel is under Analysis and needs an account with the editor role. It computes from Sentinel-2, Landsat or Sentinel-1 radar images of the current view, without clouds. For a trend of your own rasters, use Trend over time in Raster tools on a raster with one band for each date. TileTopia's [reference](https://github.com/GeoLang/tiletopia/blob/master/docs/reference.md#satellite-images-of-a-period) has the formulas, bands, sources and limits.

| Feature | Description |
|---------|-------------|
| **What it shows** | Vegetation, open water, burned land, moisture, built-up land, ground temperature (Landsat), radar echo through clouds (Sentinel-1), or one band |
| **Statistic** | Median, mean, lowest, highest, latest, standard deviation or number of the clear images between two days |
| **Trend** | One value for the same days of each year, and the change per year. Only significant trends are drawn, brown for a fall and green for a rise. The other bands have every cell and the chance that there is no trend |
| **Unusual years** | How far a period is from the mean of the same days in earlier years, in standard deviations |
| **One day, gaps filled** | The values on one day, estimated under clouds from the clear images before and after |
| **Growing season** | The days of start, peak and end |
| **Change** | The period minus an earlier one, with the area that fell and rose. Land that burned falls by 0.27 or more |
| **Result** | A map layer and a GeoTIFF, stored under Assets. Raster tools can read it, for example Reclassify for areas per class |
| **Images used** | Their number and days, how many were too cloudy, and the area without a clear image, which stays empty |

### Lidar
The Lidar panel makes rasters and new scans from LAS or LAZ files, stored in the account.

- Results: a terrain model, a surface model, the height of trees and buildings above the ground, a statistic per cell, a cleaned
  scan, or a cut or joined scan. A raster result is an input for the Raster tools panel.
- A cleaned scan has stray points removed, the ground found, only the classes you pick, fewer points, or the colours of a photo.
  It is drawn on the CesiumJS globe and downloads as LAZ.
- A cut scan has the points inside or outside the areas of a map layer or of your drawing, with all their values. Up to 49 other
  scans can be joined with it into one LAZ file. They need the same coordinate system and unit of height, and points that are in
  two scans stay twice. The summary has notes about what to check, for example black points of a scan without colours.
- If the file has no coordinate system, type its EPSG code before the upload.
- It needs an account with the editor or admin role.

### Surface from points
The Surface from points panel turns one number column of a point layer into a raster of the values in between, as a layer and
a GeoTIFF. The browser computes it without an account, and the points stay on the computer. The raster tools can run on it.

- The methods are kriging, the variance of kriging, inverse distance and a smooth spline.
- Between the points the spline can go below the lowest value or above the highest, so a concentration can come out negative.
- Every result has a leave-one-out error in the unit of the column: each point is left out in turn and estimated from the others.
  Kriging also shows its variogram, the points and the fitted model.
- Rows without a number are left out and counted. That includes texts such as `<0.5`. Points at the same place are averaged.
- In the browser kriging takes 10 to 2,000 points, its variance 10 to 1,500, the others 3 to 10,000. A surface has at most
  4096 x 4096 cells, and fewer when they would take more than a minute. The default of about 500 cells across always fits.
- A run over these limits goes to tiletopia when you are signed in with the editor or admin role. Only the coordinates and the
  column are sent. tiletopia computes it on all processors, takes 2,000 points for the variance too, and stores the result in
  the account. Without that the panel names the limit, and a button sets the finest cell size that fits.
- In the chat, `analysis.surface` takes the layer, the column and the method, with the same limits.

### Raw satellite scene
The Raw satellite scene panel puts an image as the satellite saw it where it belongs on the ground, as a layer and a GeoTIFF.
tiletopia computes it as a job and stores it in the account, so the raster tools can run on it.

- It takes Pleiades, SPOT 6 and 7 and WorldView deliveries, and any GeoTIFF with RPC numbers in it or in a file beside it.
- It also takes Sentinel-1 radar, which sees through clouds: the GRD product as one zip, as the Copernicus Data Space gives it,
  from March 2018 or later. The result is the radar echo in dB with the noise removed. Take VV and VH together, or one of them
  at 10 m. Slopes that face the radar are bright, and steep ones fold over or lie in shadow. The ready Sentinel-1 images of
  Satellite images are corrected for that, so take your own product when you need another pass or another terrain.
- Upload the whole delivery as one zip of up to 4 GB. A GeoTIFF and its RPC file can be picked together without a zip.
- A delivery mostly has a sharp black and white image and a colour one. Each can be set onto the terrain without another upload.
- The terrain is the one of the server or a raster of yours. When the file of your terrain does not say whether its heights are
  above sea level or above the ellipsoid, choose it. A wrong choice moves the scene by up to 50 m.
- A large scene takes some minutes. The panel can be closed meanwhile.
- The upload is deleted 48 hours after its last use. The layers stay.
- It needs an account with the editor or admin role. The chat cannot upload a scene.

### Geoprocessing
| Feature | Description |
|---------|-------------|
| **Geometry** | Buffer, simplify, centroid, convex hull, concave hull, explode, collect |
| **Lines** | Points along lines at a distance, pieces of a line by length, parallel lines, closed lines to areas, areas to lines |
| **Overlay** | Intersection, difference, symmetric difference, clip to a layer or to an extent |
| **Aggregate** | Dissolve by field, union of several layers |
| **Generate** | Voronoi cells, triangles between points, square and hex grids |
| **Join** | Spatial join by intersects, within or nearest. Distances between the features of a layer or of two layers on the ellipsoid, up to 20,000 pairs. Between lines or areas over 10,000 km apart it can be 0.1 % too long |
| **Quality** | Validity report per feature, make valid, repair lines, repair areas |
| **Statistics** | Linear regression (OLS) with its diagnostics, Moran's I, clusters and outliers (LISA), hot spots (Getis-Ord Gi*) |
| **Batch** | Chain steps, each reading a layer or the previous step's output |

Runs topoi compiled to WASM in a worker. Every distance, tolerance and cell
size is metres: ops compute in a local equirectangular frame centred on their
inputs.

Repair lines joins each line end to the nearest end or line within the snap
distance, cuts lines where they cross, removes duplicates and removes loose ends
shorter than a length. Repair areas repairs crossed outlines, removes
duplicates, joins neighbouring borders within the snap distance, closes enclosed
gaps narrower than it and fills holes up to an area. Both list how many places
each step changed. A cut line becomes one feature per piece, with the columns of
the line. Of two duplicates the first one stays.

The chat runs the line tools, the skeleton, symmetric difference, cut areas,
triangles between points, the concave hull and both repair tools with the action
`toolbox.run`. The other tools have no action.

The statistics run nubis compiled to WASM in the same worker, on up to 20,000
features. Distances are great circle distances between points, or between the
centroids of lines and polygons. A feature with a missing value is left out
and drawn gray, and so is one that is not significant.

### Field Data, Indoor and Pipelines
| Feature | Description |
|---------|-------------|
| **Field Data** | Pick a collecta form and draw its submissions as a layer, geometry taken from the form's first geo field and falling back to the device location. Attachments show inline, and publishing copies the submissions into a Ptolemy dataset, only the new ones on a repeat call. After a publish it lists the submissions Ptolemy refused, how many were not tried yet, and the fields whose new type the dataset could not take |
| **Indoor** | Load an interiora venue, switch floors, and upload an indoor map document with the editor or admin role |
| **Run History** | Every geodukt pipeline run the platform kept, not only this session's, with each run's steps, their outcomes and the manifest it ran |
| **Workflow plans** | The agent's `plan_workflow` tool streams a geodukt manifest as a plan for you to read before anything runs. Approving posts the manifest back to the approval route and then to `run_workflow`, which refuses a manifest with no approval |

### Notebooks
| Feature | Description |
|---------|-------------|
| **SQL cells** | DuckDB in the browser, with a Show on map button when the result has geometry |
| **Python cells** | Run on the stack's Jupyter service, the `scipy-notebook` image with numpy, pandas and matplotlib |
| **JavaScript and map action cells** | Not working: nothing hands the notebook its map runtime, so these cells answer "No runtime available", and nothing records map operations into a map action cell |
| **Markdown cells** | Notes inline |
| **Run All / Run Up To** | Execute notebook sequentially or partially |
| **Outputs** | Text, JSON, images, tables and errors below each cell |
| **Offline** | Notebooks are stored in IndexedDB in this browser. Python cells still need Jupyter |

### Collaboration
| Feature | Description |
|---------|-------------|
| **Rooms** | Join a named room, see who else is in it, and chat. Runs over tiletopia's `/api/v1/realtime/{room}` relay, which stores nothing |
| **Live maps** | The share button starts a live map on agora. Every member loads the same layers and tilesets, sees peer cursors, and can follow a peer's camera by clicking their avatar in the header. A share link carries view or edit access. It has no end date. The share dialog lists the links that work, and the bin turns one off and disconnects whoever came through it |
| **Undo** | In a live map an editor's `Ctrl+Z` and `Ctrl+Shift+Z` take back or restore their own last edit. Outside live maps they do the same for a layer that was removed, moved or restyled, as do the two arrows in the header. Opening a project, and joining or leaving a live map, clears the steps |
| **Comments** | Comment threads pinned to a point on a live map, with `@` mentions, resolving, and CSV or GeoJSON export. A bell in the header lists mentions of you |
| **Region watch** | Watch a drawn region over a geoplumb raster layer on a schedule, with an optional threshold that notifies the map's members and posts a webhook |

An uploaded asset is private, and its layer url holds the asset's tile key. That
is how a guest of a live map, or anyone who opens a saved project file, sees the
layer, and can read the element tree, properties, quantities and clashes of an IFC model: click an
element, then **Model tree and properties** in Feature Info. Issues, versions and
IDS checks need an account. In the Assets panel the lock makes an asset public or
private, and the key button replaces the key. Every map already shared or saved with the old key then
stops showing the asset, and only the map open in that browser gets the new one.
A vector tileset travels with its key too. Deleting it is the only way to end
that link.

A building often comes as several files, such as architecture, structure and
services. With two or more models on the map, the Model list of the Model Elements
panel has **All models**: one tree and one search over all of them, with elements
selected, hidden and isolated across them. **Combine the models on the map** saves
them under a name, and the Combined model list then opens each at its newest
version. An open combined model has a Quantities tab: one grouping for all its
models, a table with their sum, the total of each model, and one CSV with a
column for the model. The CSV link for Power BI follows the newest version of
every model. A model that cannot be measured, such as one from Revit, is named
and left out of the sum. Its Clashes tab lists the clash tests of all its models, and
a new test takes its first and second set from any two of them. Its Schedule tab
takes one schedule, links its tasks to elements of every model, and plays the
whole building by date. Issues and versions are still per model, and an issue made
from a clash is saved on the first model of the test.
A guest of a live map sees the models that are on it, at the versions they were
opened with. When every model of a combined model is on the map, the guest can open it
too and gets its Quantities, Clashes and Schedule tabs, to read and not to change, without
the CSV. If a model is added to the combined model later, guests can open it again
once that model is on the shared map. A new version reaches the map when the
combined model is opened again.

The Quantities tab of the Model Elements panel shows how many elements an IFC
model has per group, and their volume in cubic metres. An editor groups them by
class, storey, type, material or any other property, and each version of the
model has the same groupings. The volume is computed from the shape with its
openings cut out. An element with an open shape has none, and the tab says how
many those are. A model tiled by tiletopia 0.9.0 or older has to be tiled again.
With an account the tab also has a CSV with one row per element and material, to
download or to open by link. The download is of the open version, and the link
follows the newest tiled one. Power BI and Excel need an access token from the
account screen for the link, one that may load assets.

For carbon, an editor presses **Download carbon factors**, fills in kg CO₂e per
cubic metre for each material and uploads the CSV. No factors ship with the
product. The table and the CSV then have the carbon, for guests of a shared map
too, and the tab says how much of the volume it covers. The factors apply to
every version of the model, and an upload replaces all of them.

A Revit file (`.rvt`) of up to 50 MB, saved by Revit 2018 to 2027, can be uploaded
for viewing, with the longitude and latitude of the model. Its tree, properties,
issues, versions and share links work as for an IFC. Some walls and doors can be
tens of centimetres off, so the Model Elements panel says that the model was converted
from Revit, and quantities, clash tests, IDS checks, DXF, drawings and edits are
not available. For those, upload Revit's IFC export as a new version in the
Versions tab. Issues stay on their elements, because both have Revit's ids.

A MicroStation file (`.dgn`) of up to 50 MB can be uploaded for viewing, with its solids,
surfaces and meshes, their levels and colours. Give the longitude and latitude when the
file has coordinates of its own, or the CRS when it has those of a map. Lines, texts and
dimensions, files attached to the DGN, and the terrain of OpenRoads are left out, and the
job says how much. Quantities, clash tests, IDS checks, DXF, drawings and edits need an IFC
of the model as a new version.

A new version of a model, IFC and Navisworks included, is placed at the longitude and latitude
given for the earlier one. When none were given, it is placed by the position in its file.

A Navisworks file (`.nwc` or `.nwd`) of up to 50 MB can be uploaded for viewing too,
with its elements, storeys, properties and colours. A `.nwc` made from an IFC does not
name its length unit, so the upload form has a Units field. Give the longitude and
latitude when the file has no site position. Quantities, clash tests, IDS checks, DXF,
drawings and edits need an IFC of the model as a new version. The Viewpoints tab lists the
views saved in the file. A perspective view opens at its camera, and an orthographic one
shows the whole model from its direction. Sections, redlines and comments of a view, clash
results and TimeLiner tasks are not read, and some files cannot be read at all. The upload
then says why. By default the server takes files of up to 17 MB, and a larger
`TILETOPIA_MEMORY_LIMIT_MIB` in tiletopia raises that to 50 MB.

The Clashes tab lists the elements of an IFC model that overlap or lie too close
together. An editor saves a test: a first and a second set of elements, each
picked by class, storey, type, material or any other property, how deep an overlap may be, 10 mm to
start with, and optionally the smallest allowed gap. The second set can come from
another IFC model on the globe. The two are compared in the coordinates of their
files, and a run on models that lie apart ends in an error. Elements that only
touch, less than 1 mm apart, are left out of the gaps until **Include elements
that only touch** is ticked, so a pipe lying against a beam is not listed. A
click on a clash moves the 3D view to it and colours the two elements. **Create
issue** saves the pair in the Issues tab, and **Accept** takes it off the open
list, on later versions of the model too. Press **Run** again after uploading a
new version. Saving a test again deletes its results and keeps the accepted
pairs. A guest on a share link can read the tests and their clashes, with the
names of the elements in the second model.

The Schedule tab plays the build of an IFC or Revit model by date. An editor uploads
a Microsoft Project XML or a Primavera XER, an `.mpp` has to be saved as XML first.
**Link elements** picks the property that has the task code, or links the elements with
a class, type or other property value, on one storey or all, to one task. Elements not started on the
chosen date are hidden, those being built are orange, and red when they are past their
planned finish. Actual dates replace the planned ones where the file has them. A task
that has started without a finish date is expected to take as long as planned. An
element in several tasks is finished with the last one, and elements without a task
are always shown. A new upload keeps the links, and all versions of a model share
them. A guest on a share link can play it.

The Region Watch panel watches part of the map over time. Draw a polygon, pick
a geoplumb raster layer and a reducer, say how often to run and optionally a threshold
and a webhook, and agora reduces that region on its own schedule. The panel
lists each watch with its last value, the time it ran and whatever failed last,
marks the run that crossed the threshold, and shows a watch's recent readings
when you click it. Every region is outlined on the MapLibre globe for everyone
holding the map, a share link guest included.

The Live panel, reached from the share button of a live map, also manages the
map's sensor feeds and its asset rule. Creating a feed gives you a token, shown
once, that a producer sends readings with. The asset rule names the layer, the
reading kind and a colour per threshold, and every member's map recolours the
matching features as readings arrive. The layer can be a 3D tileset, in which
case the tile features carrying the same `asset_id` take the colour. Inspect
shows the clicked asset's latest value per kind and whether it is still
reporting, and a picked tile feature also shows the attributes of the ptolemy
asset it stands for. The bar along the bottom of a live map with a rule scrubs
back: pick a window, drag the slider or type a time, and every asset takes the
colour and values it had then until you press Live.

---

## Requirements

**Web app only:**

- The current Node.js 22 release used by CI and pnpm, pinned in
  `packageManager`, so `corepack enable` picks the right version
- A browser with WebGL2 for the 3D tab, which shows a message when the browser cannot draw it. The 2D tab works without it

**Full platform, built from source:**

- Docker Engine with Compose v2.
- The sibling repos, cloned as peers of `viewtopia/`, since the compose file
  builds each backend from its checkout:
  ```bash
  scripts/clone-geolang.sh ~/src/GeoLang
  ```
  It clones every GeoLang repo the compose file builds, over SSH by default.
  `--https` clones over HTTPS and `--pull` updates repos that are already there.
- A `../geolang/.env` file. `scripts/platform-up.sh` stops without one, but it
  can be empty. sibyl reads `SIBYL_CLOUD_API_KEY` and the rest of the
  `SIBYL_CLOUD_*` and `SIBYL_LOCAL_*` model settings from it, see
  `geolang/.env.example`. Without a key, add a model later under Settings, AI
  Model: an xAI or Anthropic key, any OpenAI-compatible base, or a local
  OpenAI-compatible server.
- Several GB of disk for the images and the
  OSM extract.
- bash for `scripts/`.

No GPU is needed, except for dictation.

**Build-time variables** (Vite reads them when the bundle is built):

| Variable | What it does |
|----------|--------------|
| `VITE_CARTO_API_KEY` | Key for the Carto raster basemaps. The Cesium globe and the Leaflet Map tab draw Carto rasters in place of the Dark, Liberty, Bright and Positron vector styles, and the Basemap Catalog lists three Carto entries. Without a key OpenStreetMap is drawn instead and the catalog has no Carto entries, because keyless Carto tiles have an "API KEY REQUIRED" watermark from about zoom 13. Request one at [carto.com/basemaps/apikey](https://carto.com/basemaps/apikey). Put it in `viewtopia/.env` for `pnpm run dev` and in `.env.platform` for the compose build |
| `VITE_PLUGIN_REGISTRY_URL` | Default registry document for More, Plugin Manager, see [docs/plugins.md](../docs/plugins.md#runtime-plugins) |

## Developing on Windows

The frontend runs natively on Windows and the backends run as Linux containers
under Docker Desktop. No WSL distro is needed.

### 1. Install the prerequisites

```powershell
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install Docker.DockerDesktop
corepack enable
```

Docker Desktop's engine runs inside a logged-in Windows desktop session, and its
first launch may ask to enable virtualization and reboot. You can drive `docker`
over SSH, but only while Docker Desktop is running in a desktop session. A Linux
host with native Docker has no such requirement, see
[On Linux (Fedora)](#on-linux-fedora).

### 2. Clone the platform repos

From Git Bash:

```bash
scripts/clone-geolang.sh /c/src/GeoLang
```

`scripts/clone-geolang.ps1` clones the same repos from PowerShell.
Then create `C:\src\GeoLang\geolang\.env`, see [Requirements](#requirements).

### 3a. Frontend only

```powershell
cd C:\src\GeoLang\viewtopia
pnpm install
pnpm run dev          # http://localhost:5173
```

### 3b. Full platform

With Docker Desktop running, from Git Bash:

```bash
cd /c/src/GeoLang/viewtopia
bash scripts/platform-up.sh   # http://localhost:5174
```

The Rust services also build natively with [rustup](https://rustup.rs).
geolang needs Python 3.11 and the packages of its two requirements files.

### Caveats

- Share the drive that holds the repos with Docker Desktop (Settings, Resources,
  File Sharing) so the bind mounts of `../geolang`, `./data` and `./deploy` work.
- Run `git config --global core.autocrlf input` so shell scripts and config
  files keep LF line endings.
- Docker Desktop ignores the `:z` SELinux labels in the compose file.

## Quick Start

```bash
git clone https://github.com/GeoLang/viewtopia.git
cd viewtopia
pnpm install
pnpm run dev
# http://localhost:5173, which proxies /agent, /agora, /api, /ogc, /plumb,
# /tiles, /jupyter and /speech to a platform stack on 5174
```

The viewer loads with no stack behind it. It probes each backend's health route
on load and again when the network comes back.

### Self-hosting from published images

To run the platform rather than develop on it, you need none of the checkouts
below. Every tagged release has a `geolang.zip` on the
[releases page](https://github.com/GeoLang/viewtopia/releases). Its `geolang.py` opens a setup page
that starts the whole stack from `ghcr.io/geolang/*` images, makes an admin account and adds sample
data. It needs Docker with Compose v2 and Python 3.9. The
[README of the zip](../release-bundle/README.md) has the server install, updates and removal.
`scripts/package-release-bundle.sh` makes the zip from a checkout.

The AWS deployment is a Terraform stack in
[infrastructure](https://github.com/GeoLang/infrastructure). Its README covers
the first deploy, scaling the stack up and down, and redeploying a service
after a change.

### Full platform from source

The platform compose file builds each backend from its sibling repository.
Clone them with `scripts/clone-geolang.sh` (see [Requirements](#requirements)),
or clone every repo the compose file has a build context for as a peer of
`viewtopia/`:

```
src/GeoLang/
├── agora/        # Live maps, presence, region watches
├── collecta/     # Field data collection
├── fenestra/     # OGC gateway
├── geodukt/      # Pipeline runs
├── geokode/      # Geocoding
├── geolang/      # Agent tools and API (Python)
├── geoplumb/     # Windowed raster and vector compute
├── interiora/    # Indoor maps
├── itinera/      # Routing
├── ptolemy/      # Versioned geodatabase
├── sibyl/        # Agent loop (Rust)
├── tiletopia/    # 3D Tiles, terrain, auth
└── viewtopia/
```

One script brings up the whole stack for any region. Pass a
[Geofabrik](https://download.geofabrik.de) extract URL, Monaco is the default:

```bash
bash scripts/platform-up.sh \
  https://download.geofabrik.de/north-america/us/district-of-columbia-latest.osm.pbf
# http://localhost:5174
```

`platform-up.sh` writes `PLATFORM_JWT_SECRET`, `GEOLANG_EXECUTOR_SECRET` and
`TILETOPIA_ION_BASE_URL=http://localhost:5174` into `.env.platform` on first run
and reuses them after, fetches the extract to
`data/region.osm.pbf`, builds, waits for geokode and itinera to answer (itinera
builds its routing graph on first start), and seeds the real-estate demo.

`platform-up.sh` downloads the Monaco bus timetable with the Monaco extract. For
another region, set `GTFS_URLS` to one or more GTFS feeds separated by spaces, see
[data/README.md](../data/README.md#public-transit). Without a feed the Routing panel
offers driving only, and the Travel Time panel has no transit profile.

Run it again with a different extract URL and it downloads the new pbf, deletes
`data/graph.bin` so itinera rebuilds it, rebuilds the geokode index, and moves
the demo parcels to the new region. The same URL again skips the download, the
graph build and the parcel move. The geokode index is rebuilt on every run. A city or state extract keeps the download and graph build
short, a country or continent takes much longer.

Every later compose command needs that file. Compose stops without
`TILETOPIA_ION_BASE_URL`, and ptolemy and tiletopia refuse to start without the
secret:

```bash
docker compose --env-file .env.platform -f docker-compose.platform.yml up -d --build
```

**Dictation** (optional): the chat's mic button needs the `aavaaz` speech
service, built from an [Aavaaz](https://github.com/boxerab/aavaaz) checkout at
`../../Aavaaz` and an NVIDIA GPU with the nvidia container runtime. It sits
behind the `speech` compose profile, so a plain `up` skips it. `platform-up.sh`
turns it on when the checkout and a working `nvidia-smi` are both there. By
hand:

```bash
docker compose --env-file .env.platform -f docker-compose.platform.yml --profile speech up -d --build aavaaz
```

`SPEECH_MODEL` picks the whisper model (default `large-v3-turbo`). The mic
button appears once `/speech/health` answers.

#### On Linux (Fedora)

Native Docker Engine runs as a systemd service, so the stack works over plain
SSH with no desktop session.

```bash
sudo dnf install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"   # log out and in once to drop sudo
bash scripts/platform-up.sh       # from the viewtopia/ checkout
```

`docker-ce` comes from Docker's own dnf repository. Fedora's `moby-engine` and
`docker-compose` packages work too.

**Services:**

| Service | Host port | Notes |
|---------|-----------|-------|
| PostGIS | 5432, localhost only | PostgreSQL + PostGIS |
| Ptolemy | 3000 | Versioned feature store |
| Geokode | 3001 | Geocoder, serves the index that the one-shot `geokode-index` builds from `data/region.osm.pbf` |
| Itinera | 3002 | Router, isochrones and public transit, builds `data/graph.bin` from `data/region.osm.pbf` and loads the timetables in `data/gtfs/` |
| Fenestra | 3003 | WMS, WFS, WMTS and WCS gateway |
| TileTopia | 3100, localhost only | 3D Tiles, terrain, assets, auth, portal, terrain analysis, realtime rooms |
| GeoLang API | 8080 | Agent API. Tool code runs in `geolang-executor`, which has no host port |
| Sibyl | 8090 | Agent loop |
| ViewTopia | 5174 | Web app and the nginx proxy in front of everything |
| Agora | none | Live maps, presence, sensor feeds and region watches |
| GeoPlumb | none | Windowed raster and vector compute |
| Interiora | none | Indoor maps |
| Collecta | none | Field data collection over OpenRosa |
| GeoDukt | none | Pipeline runner and run history |
| Jupyter | none | Python notebook kernels |
| aavaaz | none | Speech to text, `speech` profile only |

The app only talks to nginx on 5174, same-origin. Routes:

| Path | Service |
|------|---------|
| `/api/` | Ptolemy |
| `/api/v1/auth/`, `/api/v1/realtime/` | TileTopia |
| `/tiles/`, `/martin/` | TileTopia |
| `/api/v1/assets`, `/api/v1/terrain/`, `/v1/assets`, `/v2/tokens`, `/tiletopia_ion_uploads/` | TileTopia, path unchanged |
| `/api/route`, `/api/transit/`, `/api/isochrone`, `/api/network/`, `/api/match`, `/api/delivery/` | Itinera |
| `/api/geocode/` | Geokode |
| `/agent/` | GeoLang API |
| `/api/pipeline/runs` | GeoDukt run history. Its `/run` is not proxied |
| `/agora/` | Agora |
| `/plumb/` | GeoPlumb |
| `/collecta/` | Collecta |
| `/api/indoor/` | Interiora |
| `/speech/` | aavaaz |
| `/jupyter/` | Jupyter |
| `/ogc/` | Fenestra. WMS is `/ogc/wms` and OGC API Features is `/ogc/ogc/collections`, since fenestra adds its own prefix |

A Fenestra layer name is the id of a Ptolemy dataset, and a WFS type name is
`dataset-` with the id after it. The capabilities documents have the dataset's name as
the title.

Fenestra's WMTS and OGC API responses carry absolute URLs, so serving the stack
anywhere but `localhost:5174` needs `FENESTRA_PUBLIC_URL=<origin>/ogc`.

A private dataset draws as a WMS, WMTS or WFS layer for a signed-in user who may
read it, when the layer's address is `/ogc/` on the viewer's origin. The viewer
sends its token to no other OGC address, the published `:3003` port included.
A branch layer of a private dataset draws on MapLibre for the same users. Anyone
else, a guest of a shared map included, gets the layer's name in the list with
"You do not have access to this dataset, or it was deleted."

The dialogs that share a live map or a project name the layers of private
datasets: those that are empty for people without access, and those whose
features are copied into the map, which everyone it is shared with can read. That
includes files a chat tool made from a private dataset.

TileTopia's WMTS and TMS documents, Ion answers and Ion upload location carry
absolute URLs too, so set `TILETOPIA_ION_BASE_URL=<origin>` in `.env.platform`,
with no trailing slash. It has no default and compose stops on an empty value.
`platform-up.sh` writes `http://localhost:5174` when the file has no value, so
change that line on any other host. A proxy in front of nginx must pass the `Host`
header unchanged, because an Ion upload's signature covers it.

TileTopia locks an account after ten wrong passwords from one client address, and
reads that address from the `X-Forwarded-For` entry nginx appends. With one more
proxy in front of nginx, set `TILETOPIA_TRUSTED_PROXY_HOPS=2` in `.env.platform`,
have that proxy append to `X-Forwarded-For`, and block direct access to 5174.

TileTopia plans its tiling jobs for 2048 MiB of memory, which leaves room for a second
user's job while one runs. `TILETOPIA_MEMORY_LIMIT_MIB` in `.env.platform` changes it, 1024 at
least. Compose sets no limit on the container, so the host needs that much free for it.

Each account stores 10 GiB of files and results at most, admins included.
`TILETOPIA_STORAGE_LIMIT_GIB` in `.env.platform` sets another number of GiB for all of them. The
Assets panel shows how much is used, and an upload or a run that does not fit is refused.

Single sign-on and mailed password links are off until `.env.platform` configures them:

- `TILETOPIA_ACCOUNT_PAGES`: the viewer's address, such as `https://maps.example.com/`.
  Single sign-on, password links and invitation links return there. Required for the two below
- `TILETOPIA_OIDC_ISSUER`, `TILETOPIA_OIDC_CLIENT_ID`, `TILETOPIA_OIDC_CLIENT_SECRET`: the
  OpenID Connect provider. Set `TILETOPIA_OIDC_REDIRECT_URL` to
  `<origin>/api/v1/auth/sso/callback` and register it at the provider
- `TILETOPIA_SMTP_HOST`, `TILETOPIA_SMTP_FROM`: the mail server

TileTopia's reference has the rest of the `TILETOPIA_OIDC_*` and `TILETOPIA_SMTP_*` names, and
`TILETOPIA_SSO_ONLY`. Browsers allow single sign-on only over https or on localhost.

The population tools take totals from the WorldPop API until the stack has a raster.
Running the `geolang-population-init` service once downloads the global 1 km GHS-POP
raster, 322 MB, into the `geolang-population` volume:

```bash
docker compose -f docker-compose.platform.yml --env-file .env.platform run --rm geolang-population-init
```

The `geolang-osm-init` service turns `data/region.osm.pbf` into a file the tools read
shops, stops, parks and roads from, in 20 seconds and 280 MB for Toronto. It runs again
when the extract is newer. Outside the extract, and for building footprints, the tools
ask the public Overpass server, which can take minutes or refuse.

Global terrain is optional. `/tiles/v1/terrain/global/` answers 503 and the Global
Terrain panel shows the message until `.env.platform` sets these three:

- `TILETOPIA_GLOBAL_TERRAIN_DEM_URL`: root of the Copernicus GLO-30 COGs,
  `https://copernicus-dem-30m.s3.amazonaws.com` for the AWS Open Data bucket.
- `TILETOPIA_GLOBAL_TERRAIN_GEOID_URL`: a geoid COG, `https://cdn.proj.org/us_nga_egm96_15.tif`
  for EGM96.
- `TILETOPIA_GLOBAL_TERRAIN_CACHE_DIR`: where tiles are written, `/data/global-terrain` to
  keep them on the `tiletopia-data` volume.

`TILETOPIA_GLOBAL_TERRAIN_COARSE_URL` names one global DEM for levels 0 to 6.
`TILETOPIA_GLOBAL_TERRAIN_CACHE_MB` caps that directory, 1024 by default.
`TILETOPIA_GLOBAL_TERRAIN_ION_ASSET_ID` names an Ion asset id that resolves to this layer.

Global buildings are optional too. `/tiles/v1/buildings/osm/tileset.json` answers
503 until `.env.platform` sets these two:

- `TILETOPIA_OSM_BUILDINGS_OVERPASS_URL`: an Overpass interpreter,
  `https://overpass-api.de/api/interpreter` for the public one.
- `TILETOPIA_OSM_BUILDINGS_CACHE_DIR`: where tiles are written, `/data/osm-buildings`
  to keep them on the `tiletopia-data` volume.

`TILETOPIA_OSM_BUILDINGS_CACHE_MB` caps that directory, 1024 by default.
`TILETOPIA_OSM_BUILDINGS_ION_ASSET_ID` names an Ion asset id that resolves to the tileset,
96188 for `Cesium.createOsmBuildingsAsync()`.

The IDS tab of the Model Elements panel checks an IFC model against an `.ids`
file. An IFC upload can include an `.ids` file, and the check starts when tiling
finishes. A new version with no IDS file is checked against the newest earlier
version's stored IDS file. tiletopia runs the check in the `ids-check` service, built from
`../tiletopia/sidecars/ids-check`, which reads the stored models from the
`tiletopia-data` volume. The compose file sets
`TILETOPIA_IDS_CHECK_URL=http://ids-check:8000` on tiletopia. Without that
variable, posting an IDS file from the tab answers 503, and a check started
from an upload is stored failed with the same message. The tab shows it.

**Data by hand.** `platform-up.sh` does all of this. To change the region
yourself:

```bash
scripts/fetch-osm-extract.sh https://download.geofabrik.de/europe/monaco-260101.osm.pbf data/region.osm.pbf
rm -f data/graph.bin   # itinera only rebuilds a missing graph
docker compose --env-file .env.platform -f docker-compose.platform.yml stop geokode
docker compose --env-file .env.platform -f docker-compose.platform.yml up -d geokode
docker compose --env-file .env.platform -f docker-compose.platform.yml restart itinera
```

Starting geokode reruns `geokode-index`, which rebuilds the index from the new
extract. Stop geokode first, since the build rewrites the files it is serving.

Seed data, each against a running stack:

```bash
node scripts/seed-parcels.mjs   # demo parcels and sales, anchored on the region's geocoded addresses
node scripts/seed-twin.mjs      # digital twin demo: twelve assets, a live map with a temperature rule, a feed token
uv run scripts/load-toronto.py  # City of Toronto parcels and 2021 census areas, see docs/real-estate.md
```

To build the digital twin from an IFC model instead of the twelve demo assets,
upload the model to tiletopia, wait for its tiling job to finish, and pass the
asset id:

```bash
node scripts/seed-twin.mjs --from-asset <tiletopia asset id>
node scripts/seed-twin.mjs --from-asset <tiletopia asset id> --class IfcPump --class IfcFan
```

Every element of the model with a location becomes an asset row in the ptolemy
dataset `twin-assets-<asset id>`. The row's `asset_id` is the element's
GlobalId, which is the `asset_id` the tiles carry, so readings sent for that id
colour the tile feature. The row also has the element's name, IFC class and
storey. `--class` keeps only elements of the given classes. Running it again
inserts rows for new elements, deletes rows for elements no longer in the
model or no longer matching `--class`, and updates rows whose element changed
name, class, storey or position by more than 1e-7 degrees. The printed
`dataset` counts the rows inserted, updated, deleted and left unchanged. Each
run makes a new live map with the model, the asset points, the temperature
rule and a feed token. The elements are read from `TILETOPIA_URL`, default `http://localhost:5174`.

The geokode index also takes an OpenAddresses CSV (`LON,LAT,NUMBER,STREET,CITY,REGION,POSTCODE`)
through another `--addresses` entry in the `geokode-index` command.

**Troubleshooting:**

```bash
# "failed to set up container networking ... network not found": a stopped
# container from another compose project still points at a deleted network.
# platform-up.sh already runs the down.
docker compose --env-file .env.platform -f docker-compose.platform.yml down --remove-orphans
docker network prune -f
docker container prune -f
docker compose --env-file .env.platform -f docker-compose.platform.yml up -d --build

# after editing deploy/nginx-platform.conf, no recreate needed
docker compose --env-file .env.platform -f docker-compose.platform.yml exec viewtopia nginx -s reload
```

---

## Architecture

[DESIGN.md](../DESIGN.md) covers the platform topology, what each service does,
ViewTopia's internals and the source module map. Start at
[Current architecture](../DESIGN.md#2-current-architecture-as-built).

---

## Collaboration Guide

A room carries presence and chat over tiletopia's relay, which stores nothing.
Peer cursors and camera-follow belong to a live map instead, where a peer
avatar in the header is the follow control.

On the platform stack rooms need no setup: the tiletopia URL in Settings
defaults to `/api/v1`, which nginx routes to tiletopia. Point it at another
origin, for example `https://tiletopia.example.com/api/v1`, to use a tiletopia
elsewhere.

Open Tools, Collaborate, enter a display name and any room id, and click Join
Room. Everyone in the same room shows in the user list and sees the chat.

### Protocol

The room relay is at `{tiletopiaUrl}/realtime/{room}` (WebSocket). The session JWT
rides in the subprotocol, `['bearer', jwt]`, and the server stamps `user_id` from
the JWT `sub` on every frame it relays. The frames this client sends and reads:

```jsonc
{ "type": "Join",     "user_id": "u1", "asset_id": "room-1", "user_name": "Alice" }
{ "type": "Chat",     "user_id": "u1", "user_name": "Alice", "message": "Look here" }
{ "type": "Leave",    "user_id": "u1", "asset_id": "room-1" }
{ "type": "Presence", "users": [{ "user_id": "u1", "user_name": "Alice", "color": "#a78bfa" }] }
```

---

## Static viewer

`pnpm build:static` builds the viewer without a server into `dist-static/`. Any file server can
serve that folder, under any path. It opens files, QGIS and ArcGIS projects and services on other
hosts, and saves the map as a project file.

- `src/lib/deployment.ts` has the switch, `HAS_SERVER`. It is false in Vite's `static` mode.
- `service` of a tool in `src/components/toolMenus.ts` names the service the tool needs, and
  `PLUGIN_SERVICES` there does the same for plugins. The static viewer leaves these out of the
  menus, the command palette and `panel.open`.
- There are no health requests, chat, live maps, accounts, server projects, place search or uploads.
  Fly to place and Route take a latitude and a longitude. Route asks the public OSRM server.
- The basemaps are OpenFreeMap, OpenStreetMap and OpenTopoMap. A Carto key in the environment is
  not put into the build.
- File geodatabases, raster files, IFC models, LAS and LAZ scans and SLD styles are read in the browser. IFC and scan layers have no Upload. Raster tools has the tools that the browser computes.
- Surface from points has all its methods, within the limits of the browser.
- `pnpm test:e2e:static` serves `dist-static/` under `/viewtopia/app/`, opens every tool, and fails
  on a request that leaves this path.

---

## Embedding

`?embed=1` renders the viewer with no app chrome, just the map, a legend that
folds, and a badge linking back to the full app. A click on a layer's feature
shows its attributes, here and on a view link. Pair it with a view-role share link (live map)
or a `#cam=` hash (static view). The share dialog copies a ready iframe
snippet for view links.

`?mode=chat` is the other chrome-free URL: the map fills the window and the
chat is the only control. The header icon and the command palette set the same
mode, and toggling either way rewrites the URL, so a reload stays where it was.

The rest of the URL scheme: `?live=TOKEN` opens a live map from a share link,
`#password_reset=TOKEN` and `#invitation=TOKEN` open the links tiletopia mails or an organization
owner copies, and leave the address bar before anything else loads.
`?invite=TOKEN` joins the project the invite names once you are signed in, and
`?presenter=1` is the second window Stories opens for the presenter view.
`?prompt=TEXT` opens the chat with the text in the message box. The user has to
send it. Whitespace is collapsed, the text is cut at 500 characters, and the
parameter is removed from the address bar on load. It is ignored with `embed`,
`live` or `doc`, where the chat can be hidden.
`#cam=lng,lat,height,heading,pitch&renderer=...` lands a reader at a fixed view.

The iframe offers its host page a postMessage API. Messages the embed accepts
(parent window only):

```jsonc
{ "type": "viewtopia:flyTo", "lng": 7.42, "lat": 43.73, "zoom": 12 }   // zoom optional
{ "type": "viewtopia:getCamera", "requestId": "r1" }                   // requestId echoed back
{ "type": "viewtopia:listLayers", "requestId": "r2" }
{ "type": "viewtopia:setLayerVisibility", "layerId": "roads", "visible": false }
```

Messages the embed posts to its parent:

```jsonc
{ "type": "viewtopia:ready" }                                          // once, on boot
{ "type": "viewtopia:camera", "camera": { "longitude": 7.42, "latitude": 43.73, "zoom": 12, "bearing": 0, "pitch": 0 }, "requestId": "r1" }
// ^ as the getCamera reply, and throttled on every camera move (no requestId then)
{ "type": "viewtopia:layers", "layers": [{ "id": "roads", "name": "Roads", "type": "geojson", "visible": true }], "requestId": "r2" }
{ "type": "viewtopia:click", "lng": 7.43, "lat": 43.74 }
```

Minimal host page:

```html
<iframe id="map" src="https://viewer.example.com/?live=TOKEN&embed=1" width="800" height="450"></iframe>
<script>
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'viewtopia:ready') {
      document.getElementById('map').contentWindow.postMessage(
        { type: 'viewtopia:flyTo', lng: 7.42, lat: 43.73, zoom: 12 }, '*')
    }
  })
</script>
```

---

## Datum Shift Grids

No grid data ships with the app. The overlay converts `.prj` corners with no ballpark
operation first, as `cs2cs --no-ballpark` does with the grids registered so far. A `.prj`
naming a datum like NAD27 converts with no grid through the Helmert operation, which
proj.db rates at 7 to 10 m in the lower 48 states.

When that raises, the viewer asks projicio for the grids of the operations whose area of
use holds a corner, and fetches `/grids/<name>` for each name PROJ accepts for them, in
operation order. NAD27(76) in Ontario lists `ca_nrc_MAY76V20.tif` and `MAY76V20.gsb`. The
first grid that loads is registered for the life of the page and the transform runs again.
If none loads, the overlay is not placed and the panel names the grids it tried. Where no
grid is listed, the corners convert as `cs2cs` does, ballpark operation included.

Put the files where that path resolves:

```bash
public/grids/MAY76V20.gsb     # local dev, served by vite
```

The compose files mount the host's `/usr/share/proj` into the viewer and nginx serves it at
`/grids/`. A grid absent from that directory is a 404. Fedora's `proj-data-north-america`
package installs the North American grids there, and any one grid downloads from
`https://cdn.proj.org/<name>`.

The image overlay panel also takes a `.gsb` dropped alongside the image and its `.prj`,
registered before the transform runs. Its file name must be one PROJ accepts for the
grid, such as `ntv2_0.gsb`.

---

## Plugin Development

Plugins are discovered at build time: a folder in `src/plugins/` with an
`index.tsx` that default-exports a `PluginDefinition` shows up in the toolbar.

### Creating a Plugin

```bash
mkdir src/plugins/my-plugin
```

```tsx
// src/plugins/my-plugin/index.tsx
import type { PluginDefinition, PluginContext } from '../sdk'

function MyPanel({ ctx }: { ctx: PluginContext }) {
  return (
    <div>
      <button onClick={() => ctx.map.flyTo(-73.9, 40.7, 14)}>Fly to NYC</button>
    </div>
  )
}

export default {
  id: 'my-plugin',
  name: 'My Plugin',
  version: '1.0.0',
  Panel: MyPanel,
  settings: [
    { key: 'apiKey', label: 'API Key', type: 'text', defaultValue: '' },
  ],
} satisfies PluginDefinition
```

### Plugin Context API

| Property | Description |
|----------|-------------|
| `ctx.map.flyTo(lng, lat, zoom?)` | Fly the camera to coordinates |
| `ctx.map.addGeoJsonLayer(id, geojson, options?)` | Add a data layer |
| `ctx.map.removeLayer(id)` | Remove a layer |
| `ctx.map.fitBounds([west, south, east, north])` | Fit view to bounding box |
| `ctx.map.getCursorCoords()` | Cursor lat, lng and elevation |
| `ctx.map.onMapClick(cb)` | Subscribe to map clicks, returns an unsubscribe |
| `ctx.store.getLayers()` | Current layer list |
| `ctx.store.getActivePanel()` | Id of the open panel |
| `ctx.store.getBasemap()` | Current basemap id |
| `ctx.store.setCustomBasemap({url, attr})` | Switch the viewers to custom raster tiles |
| `ctx.store.getRenderer()` | Current renderer, `cesium` or `maplibre` |
| `ctx.store.getSettings()` | App settings |
| `ctx.api.fetch(path, options?)` | Proxied fetch to the platform API |
| `ctx.api.baseUrl` | The platform API base URL |
| `ctx.settings.get(key, default?)` | Read a plugin setting |
| `ctx.settings.set(key, value)` | Write a plugin setting to localStorage |
| `ctx.settings.getAll()` | Every setting of this plugin |
| `ctx.close()` | Close the plugin panel |

See [docs/plugins.md](../docs/plugins.md) for the full guide, including runtime
plugins installed from a registry.

---

## Scripts

```bash
pnpm run dev                 # dev server on 5173
pnpm run build               # production build, fetches the DuckDB spatial extension first
pnpm run build:static        # the viewer without a server, see Static viewer
pnpm run preview             # serve the build
pnpm run lint                # biome
pnpm run lint:fix            # biome, applying safe fixes
pnpm test                    # unit tests (vitest)
pnpm run test:watch          # vitest in watch mode
pnpm run test:e2e            # Playwright against a Vite server on 5174
pnpm run test:e2e:react      # React suites on a Vite server on 5175
pnpm run test:e2e:platform   # against the live platform stack on 5174, golden path included
pnpm run test:e2e:sweep      # panel and plugin sweeps
pnpm run test:e2e:panels     # per-panel suites
pnpm run test:e2e:static     # the build of build:static on a plain file server
pnpm run test:all            # unit, then E2E
```

`test:e2e:platform` runs against a live platform stack, so bring it up with
`scripts/platform-up.sh` first. The same suite is the CI gate in
`.github/workflows/platform-e2e.yml`, on master pushes that touch more than
Markdown, weekly, and on manual dispatch. It builds the backends from their
public repos and needs no secrets.

`.github/workflows/release-bundle.yml` unpacks the self-host bundle, starts it
from the published images and waits for every service to be healthy. It runs
before each release, weekly, on manual dispatch, and on master pushes that change
`docker-compose.platform.yml`, `deploy/`, `release-bundle/` or the packaging script.

Shell and Node scripts in `scripts/`:

```bash
scripts/platform-up.sh [GEOFABRIK_URL]          # full stack, data and demo seed
scripts/clone-geolang.sh [--pull] [--https] [DIR]   # clone every GeoLang repo, default ./GeoLang
scripts/fetch-osm-extract.sh URL DEST           # Geofabrik download checked against its md5
scripts/upgrade-test.sh OLD_IMAGE NEW_IMAGE     # write a dataset with one ptolemy image, start the other on the same database, check the features survive
scripts/fetch-basemap-assets.sh                 # refresh the vendored protomaps glyphs and sprites in public/basemaps-assets
node scripts/seed-parcels.mjs                   # real-estate demo data only
node scripts/seed-twin.mjs                      # digital twin demo
node scripts/seed-twin.mjs --from-asset ID      # digital twin from the elements of a tiletopia IFC asset
uv run scripts/load-toronto.py                  # Toronto parcels and census areas
```

`upgrade-test.sh` needs docker, jq and openssl. The two Node seed scripts reach
ptolemy at `PTOLEMY_URL` (default `http://localhost:3000`), and
`load-toronto.py` takes `--ptolemy-url`. All three sign their requests with
`PLATFORM_JWT_SECRET`, from the environment or from `.env.platform`.

---

## Keyboard Shortcuts

Bare letters open the tool's panel and arm that mode. The same letter again
disarms it. None of them fire while a text field has focus. Embeds have no
shortcuts, chat mode and Walk keep only `Ctrl+.`, and view-only links drop the draw
keys and `Ctrl+B`. A view-only link also has no chat and imports no dropped file.

| Key | Action |
|-----|--------|
| `P` | Draw point |
| `L` | Draw line |
| `G` | Draw polygon |
| `C` | Draw circle |
| `R` | Draw rectangle |
| `M` | Measure distance |
| `A` | Measure area |
| `T` | Space-time panel |
| `Ctrl+B` | Show or hide the chat |
| `Ctrl+.` | Hide the chrome, map only |

---

## Stack

- **Frontend:** Vite, React + Mantine UI, CesiumJS, deck.gl, MapLibre GL, Leaflet, DuckDB-WASM, Apache Arrow
- **Backend:** [tiletopia](https://github.com/GeoLang/tiletopia), [ptolemy](https://github.com/GeoLang/ptolemy), [agora](https://github.com/GeoLang/agora), [itinera](https://github.com/GeoLang/itinera), [geokode](https://github.com/GeoLang/geokode), [fenestra](https://github.com/GeoLang/fenestra), [geoplumb](https://github.com/GeoLang/geoplumb), [interiora](https://github.com/GeoLang/interiora), [collecta](https://github.com/GeoLang/collecta), [geodukt](https://github.com/GeoLang/geodukt) (Rust) + [geolang](https://github.com/GeoLang/geolang) (Python)
- **AI:** [sibyl](https://github.com/GeoLang/sibyl) agent loop (Rust), geolang's tools, and the viewer's 67 actions
- **In the browser:** topoi, projicio and geoplumb's geodatabase reader compiled to WASM (vendored under `src/toolbox/wasm`, `src/overlay/wasm` and `src/features/geodatabase/wasm`)
- **Deploy:** Docker Compose here. The Terraform for AWS is in [infrastructure](https://github.com/GeoLang/infrastructure)

---

## Build Status

Default-branch checks for the projects listed below. The infrastructure badge
tracks Terraform validation.

| Repo | Build |
|------|-------|
| [agora](https://github.com/GeoLang/agora) | [![agora](https://github.com/GeoLang/agora/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/agora/actions/workflows/ci.yml) |
| [collecta](https://github.com/GeoLang/collecta) | [![collecta](https://github.com/GeoLang/collecta/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/collecta/actions/workflows/ci.yml) |
| [fenestra](https://github.com/GeoLang/fenestra) | [![fenestra](https://github.com/GeoLang/fenestra/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/fenestra/actions/workflows/ci.yml) |
| [fluvius](https://github.com/GeoLang/fluvius) | [![fluvius](https://github.com/GeoLang/fluvius/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/fluvius/actions/workflows/ci.yml) |
| [geodukt](https://github.com/GeoLang/geodukt) | [![geodukt](https://github.com/GeoLang/geodukt/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/geodukt/actions/workflows/ci.yml) |
| [geogit](https://github.com/GeoLang/geogit) | [![geogit](https://github.com/GeoLang/geogit/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/geogit/actions/workflows/ci.yml) |
| [geokode](https://github.com/GeoLang/geokode) | [![geokode](https://github.com/GeoLang/geokode/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/geokode/actions/workflows/ci.yml) |
| [geolang](https://github.com/GeoLang/geolang) | [![geolang](https://github.com/GeoLang/geolang/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/geolang/actions/workflows/ci.yml) |
| [geoplumb](https://github.com/GeoLang/geoplumb) | [![geoplumb](https://github.com/GeoLang/geoplumb/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/geoplumb/actions/workflows/ci.yml) |
| [infrastructure](https://github.com/GeoLang/infrastructure) | [![infrastructure](https://github.com/GeoLang/infrastructure/actions/workflows/terraform.yml/badge.svg)](https://github.com/GeoLang/infrastructure/actions/workflows/terraform.yml) |
| [interiora](https://github.com/GeoLang/interiora) | [![interiora](https://github.com/GeoLang/interiora/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/interiora/actions/workflows/ci.yml) |
| [itinera](https://github.com/GeoLang/itinera) | [![itinera](https://github.com/GeoLang/itinera/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/itinera/actions/workflows/ci.yml) |
| [jung](https://github.com/GeoLang/jung) | [![jung](https://github.com/GeoLang/jung/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/jung/actions/workflows/ci.yml) |
| [nubis](https://github.com/GeoLang/nubis) | [![nubis](https://github.com/GeoLang/nubis/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/nubis/actions/workflows/ci.yml) |
| [panoptes](https://github.com/GeoLang/panoptes) | [![panoptes](https://github.com/GeoLang/panoptes/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/panoptes/actions/workflows/ci.yml) |
| [projicio](https://github.com/GeoLang/projicio) | [![projicio](https://github.com/GeoLang/projicio/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/projicio/actions/workflows/ci.yml) |
| [ptolemy](https://github.com/GeoLang/ptolemy) | [![ptolemy](https://github.com/GeoLang/ptolemy/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/ptolemy/actions/workflows/ci.yml) |
| [sibyl](https://github.com/GeoLang/sibyl) | [![sibyl](https://github.com/GeoLang/sibyl/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/sibyl/actions/workflows/ci.yml) |
| [terrano](https://github.com/GeoLang/terrano) | [![terrano](https://github.com/GeoLang/terrano/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/terrano/actions/workflows/ci.yml) |
| [terravista](https://github.com/GeoLang/terravista) | [![terravista](https://github.com/GeoLang/terravista/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/terravista/actions/workflows/ci.yml) |
| [tiletopia](https://github.com/GeoLang/tiletopia) | [![tiletopia](https://github.com/GeoLang/tiletopia/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/tiletopia/actions/workflows/ci.yml) |
| [topoi](https://github.com/GeoLang/topoi) | [![topoi](https://github.com/GeoLang/topoi/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/topoi/actions/workflows/ci.yml) |
| [verne](https://github.com/GeoLang/verne) | [![verne](https://github.com/GeoLang/verne/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/verne/actions/workflows/ci.yml) |
| [viewtopia](https://github.com/GeoLang/viewtopia) | [![viewtopia](https://github.com/GeoLang/viewtopia/actions/workflows/ci.yml/badge.svg)](https://github.com/GeoLang/viewtopia/actions/workflows/ci.yml) |

---

## License

AGPL-3.0-or-later, see [LICENSE](../LICENSE).

Copyright (C) 2026 Grok Image Compression Inc.
