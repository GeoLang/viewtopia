# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Added

- 2027-01-01: **A basemap image that never arrives no longer keeps the globe drawing.** A basemap image without an answer after 10 s counts as failed, or comes from the offline copy. The download of an area for offline use skips such an image. CesiumJS asks for at most 18 basemap images at a time, where it asked for over 1000.
- 2027-01-01: **Less work for the graphics card while 3D tiles load.** CesiumJS draws a still view 30 times a second until its tiles are there. A view that moves is drawn at full speed. The report of an opened ArcGIS scene says that its 3D layers are drawn in CesiumJS only.
- 2027-01-01: **Locks on tools that need an account.** Logged out, twelve tools such as Assets, Lidar and Satellite images have a lock. A click opens the login, and the tool opens after it. Assets, Export, Indoor, Field Data and Collaborate have a login button when the session ends. The viewer says "Log in" everywhere, no longer "Sign in".
- 2027-01-01: **Viewshed and kriging on several processor cores.** In the browser a viewshed over 1500 cells takes 5 s where it took 22 s, and kriging from 200 points onto 2048 x 2048 cells 5 s where it took 37 s, with the same cells. Kriging and inverse distance take finer cells before they need the server.
- 2027-01-01: **Less work for the graphics card on a still globe.** CesiumJS draws a new picture only when the view or the map changes. Before, it drew all the time.
- 2027-01-01: **Raster tools on several processor cores.** In the browser slope, aspect, hillshade, neighbourhood statistics, band math and reclassify are 2.6 to 5.6 times as fast on 4096 x 4096 cells with 8 cores, with the same result.
- 2026-12-31: **Stories on the public page.** An editor makes steps with a text, a view and the catalogue layers that are on, and visitors play them with Next and Back, also on a phone and in an embedded page. Speaker notes are not published. Publishing a story needs a ptolemy that accepts stories. The presenter window has Back instead of Previous.
- 2026-12-31: **Lidar scans on the globe without an account.** Drop `.las` or `.laz` files on the map. The browser reads them as one scan and draws it at its coordinates, or where you place it, on the terrain when that is on. It can be coloured by its own colours, height, class or intensity, and a click reads a point. Upload stores the files under Assets. The viewer without a server has all of it except the upload.
- 2026-12-31: **Files in the catalogue.** An editor adds a GeoJSON, CSV or PDF file of up to 24 MB, a drawing, or a result of the chat. Visitors of the public page add it to the map or download the PDF. Publishing such a page needs a ptolemy that accepts files.
- 2026-12-31: **Surface from points without an account.** Kriging, its variance, inverse distance and the spline are computed in the browser, also in the viewer without a server. Runs with more points or cells than the browser takes go to the server when you are signed in.
- 2026-12-31: **SLD styles without an account.** Style Editor > Import SLD reads the file in the browser, also in the viewer without a server.
- 2026-12-31: **Portals and whole services in the catalogue.** An editor adds a CKAN, Socrata, CSW or ArcGIS portal, or all layers of a map service, as one entry. It opens like a folder, and its rows are read from the portal at that moment. Publishing such a page needs a ptolemy that accepts portals.
- 2026-12-31: **IFC files on the globe without an account.** Drop an `.ifc` on the map. The browser reads it and draws it at its coordinates, or where you click, with its tree, search, counts, properties, storeys and sections. The place can be changed and is kept in the browser with the file. It can be checked against an IDS, edited, compared with an older version, given BCF issues and uploaded to Assets. The viewer without a server has all of it except the upload.
- 2026-12-31: **Public page of a project.** An owner publishes the project's catalogue at `/twin/<address>`, with a logo, an introduction and an embed code. Everyone opens it without an account and adds its layers to the map. Publishing lists the private entries first, and Take down ends the page within a minute. It needs a ptolemy with public pages.
- 2026-12-31: **ArcGIS file geodatabases without an account.** A `.gdb` folder or a zip of it, dropped or in a project, is read in the browser, up to 160 MB per layer. When its layers have over 50 MB together, a list with their sizes asks which ones to open.
- 2026-12-31: **Raster files and 16 raster tools without an account.** GeoTIFFs and the rasters of QGIS and ArcGIS projects are drawn from the file. Slope, hillshade, contour lines, viewshed, flood depth, drainage basins, band math and more are computed on them in the browser.
- 2026-12-31: **The viewer without a server.** `pnpm build:static` builds it for any file server, for files, QGIS and ArcGIS projects, open data and map services. Tools that need a server are left out.
- 2026-12-31: **Profiles, sections and 3D relief without an account or a server.** Heights come from public terrain tiles. Data > Terrain still draws the server's terrain where there is one.
- 2026-12-31: **Catalogue for project members.** Editors arrange datasets, assets, live layers and map services in folders under Public page in the project menu. Every member searches them under Data > Catalogue and adds them to the map.
- 2026-12-31: **Live feeds as layers.** Data Sources > Live draws vehicle positions (GTFS-Realtime) and sensors (OGC SensorThings) and reads them again while they are on screen. A click on a sensor lists its newest readings and their history.
- 2026-12-31: **Catalogue servers (CSW) in the Open data tab.** Nine national catalogues, or the address of another one, are searched by words and by map view, and the services and files of their datasets are added to the map.
- 2026-12-31: **CSV coloured by area.** A CSV with codes or names of countries, US states, US counties or European regions becomes a coloured map. Rows for other areas, such as postcodes, can be joined to a polygon layer.
- 2026-12-31: CSV files with semicolons, tabs, decimal commas, lines above the header, or separate state and county columns are read.
- 2026-12-31: **Underground view on the Cesium globe.** Analysis > Underground makes the ground see-through and lets the camera go below it. An expanded line layer can be drawn at a depth or height from a column.
- 2026-12-31: **Point sizes and line widths.** Imported QGIS and ArcGIS projects keep them, also by class, and both can be set in the layer's style. The legend, the PDF legend, live maps and style exports have them.
- 2026-12-31: **The layer list is in drawing order.** Services, images and features are one list with the top layer first, and any of them can be dragged. Saved projects and live maps keep the order.
- 2026-12-31: Removing, moving and restyling a layer can be undone with Ctrl+Z or the arrows in the header.
- 2026-12-31: **Clipping box for 3D layers.** The Model Section panel cuts a layer on the globe to a box. Its faces can be dragged, the box can be moved and turned, and it is saved with the project.
- 2026-12-31: **Layers of a map service.** Data Sources > Services lists the layers of a WMS, WFS, WMTS or ArcGIS Server address, with a filter, and adds them by name.
- 2026-12-31: **Statistics on the map.** The Open data tab searches the tables of Eurostat and OECD and colours countries, or European regions, by a chosen value and year.
- 2026-12-31: **Walk on the Cesium globe.** Tools > Walk stands at eye height on the terrain, a floor or a roof and walks with W A S D or the arrow keys. Escape returns to the view from before.
- 2026-12-31: **Open data tab in Data Sources.** One search covers the open data portals of US and Canadian cities and states, Canada, Ontario, Toronto, Quebec, British Columbia, California, Boston, Switzerland, Germany and Italy, and lists only datasets the map can show. City datasets with more than 50,000 rows are added for the current map view. Canada and Toronto need the viewer's web server.
- 2026-12-31: **ArcGIS tab in Data Sources.** Search the public maps, 3D scenes and layers of ArcGIS Online or of an ArcGIS Enterprise portal and add them, or paste a link. The buildings of 3D scenes are drawn on the Cesium globe with the scene's camera, terrain and credit.
- 2026-12-31: A folder can be dropped on the map or picked with **Choose folder**. A project in it opens with the data in its subfolders, and a `.gdb` folder needs no zip.

### Fixed

- 2027-01-01: **Plugin panels on a phone.** Survey, Street View, Coordinate Tools and the other plugins fit the width of the screen and no longer cover the toolbar. They have a close button at every screen size. Space-Time no longer covers the toolbar either, and the line list of Terrain Profile can be read.
- 2026-12-31: The viewer starts offline again. A few pictures it needs at the start were not kept in the browser.
- 2026-12-31: Fly to place, Route and Search take typed coordinates without the place search, and a missing service is named as missing instead of with a number.
- 2026-12-31: The Weather and Wind panels credit Open-Meteo and say that its free service is for non-commercial use only.
- 2026-12-31: The page is dark with a spinner while the viewer loads, and says when it could not be loaded. It was white and empty.
- 2026-12-31: A zipped shapefile with the index and description files of ArcGIS no longer shows an error for each of them.

## [0.8.0] - 2026-12-31

### Added

- 2026-12-31: **Projects of QGIS and ArcGIS open in the viewer.** Drop a `.qgz`, `.qgs`, `.qlr`, `.aprx` (ArcGIS Pro 3), `.mapx` or `.lyrx` file or the JSON of an ArcGIS web map, with its data files or as one zip. Layers have their order, visibility, colours, classes, one-column labels, zoom range and opacity. A report lists what is not carried over and takes missing files later. Raster files are uploaded to Assets and drawn in the colours of the project. File geodatabases and rasters need an account and tiletopia 0.11.0.

### Fixed

- 2026-12-31: A GeoPackage with gaps in its feature ids can be imported. Deleting a feature in QGIS was enough to make the import fail.
- 2026-12-31: A shapefile with Latin-1 text and no `.cpg` can be imported, and GeoJSON with the `NaN` that Python writes.
- 2026-12-31: Plugin panels such as Real Estate no longer cover the map's zoom buttons, and fit the width of a phone.
- 2026-12-31: Raster tools can clear a layer or raster that a tool does not need.

## [0.7.0] - 2026-12-30

### Changed

- 2026-12-30: The self-hosted release is `geolang.zip`. Its `geolang.py` opens a setup page that starts all services in Docker, makes an admin account and adds sample data, on Linux, Windows and macOS. Only port 5174 is published, to this computer unless an address is given, and services start again with Docker. IDS checks work, and notebooks need the `notebooks` profile. It replaces `geolang-platform-<tag>.tar.gz`.
- 2026-12-30: The Assets panel's globe buttons work from every map. They switch to the Cesium globe first.
- 2026-12-30: Raster tools has 35 more tools of the server. Water: streams as lines and their basins, the path of a raindrop, hollows that hold water, wet ground, rain that starts a slide, the level of the groundwater and the spread of a pollutant in it. Terrain: heights from contour lines, the accuracy of heights at survey points, culverts and streams cut into the ground, roads that dam a stream, dikes and walls, flat valley floors, slope position, smoother terrain, the horizon and the sun around a point, solar energy over a year. Land: the spread of a surface fire, patches of land cover, the breakup of forest, the diversity of classes, open water in satellite images, the water plants use, suitability maps and the best areas in them.
- 2026-12-30: The Lidar panel cuts a scan to an outline and joins scans into one LAZ file. A scan with too many points to be drawn can still be downloaded.
- 2026-12-30: A report without features no longer shows a drawing error.
- 2026-12-30: Raster tools replaces the panels Terrain, Flood, Solar, Viewshed and Raster Analysis. It loads a raster from a web address, writes index formulas, makes equal classes and draws a result in a chosen colour scale. Data Sources lists the live layers of the server. The chat's viewshed and flood run as raster tools.
- 2026-12-30: The Assets panel shows the used storage, and uploads and tools say when the storage is full. Finished exports can be deleted.
- 2026-12-29: The interface uses Mantine 9. Switches have a dot in the thumb, and a dropdown that can be cleared keeps its arrow beside the X.
- 2026-12-29: Tools that do not fit in the ribbon's row are in a More menu at its end. They were cut off, and the row scrolled sideways. The tabs of Model Elements are smaller, so they take one line for most models.
- 2026-12-29: The Point Sampling plugin is gone. The data table adds raster values to a point layer, the terrain of the server included. Slope and aspect are in Raster tools. The `defaultSamples` setting of the terrain-profile plugin is gone too, nothing read it.
- 2026-12-28: The header of a shared map takes one row less on a phone. The theme and full screen are under Preferences.
- 2026-12-28: Height profiles read tiletopia's terrain and need an account. They sent the line to api.open-elevation.com. The `elevationApi` setting of the terrain-profile plugin is gone.
- 2026-12-28: The Networks panel saves a network or roads in one request, up to 50,000 lines, and a save that fails leaves nothing behind. It needs the ptolemy release after 0.5.0.
- 2026-12-28: Delivery orders stops by road time and draws the roads. It used straight lines.
- 2026-12-28: **Rasters are drawn beneath features** on the flat map, so a surface or a raster result no longer hides the points and
  lines it was made from.

### Added

- 2026-12-29: **DGN files for viewing.** Assets and the Versions tab take `.dgn` files of MicroStation of up to 50 MB, with their solids, surfaces and meshes, their levels and colours. A CRS places a file with map coordinates. It needs the tiletopia release after 0.9.0.
- 2026-12-29: **Navisworks files for viewing.** Assets and the Versions tab take `.nwc` and `.nwd` files, up to 17 MB by default and 50 MB on a server with more memory, with their elements, storeys, properties and colours. The Viewpoints tab opens the views saved in the file. It needs the tiletopia release after 0.9.0.
- 2026-12-29: **Several models as one building.** Model Elements saves the models on the map as a combined model and opens it with the newest version of each. "All models" has one tree and one search over them, and hides or isolates elements across them. A guest on a share link has it too. It needs the tiletopia release after 0.9.0.
- 2026-12-29: **Quantities of several models.** An open combined model has a Quantities tab with one grouping for all its models, their sum, the total of each model and one CSV, also as a link for Power BI.
- 2026-12-29: **Clash tests and one schedule for several models.** An open combined model has a Clashes tab, where a test is made between any two of its models, and a Schedule tab, where one schedule builds all of them by date.
- 2026-12-29: **Guests read the quantities, clashes and schedule of several models.** A guest of a shared map can open a combined model when all its models are on the map. It needs the tiletopia release after 0.9.0.
- 2026-12-28: **Reports on shared maps.** A layer with a report has a button for it in Layers, with the table, its notes, the CSV and the GeoJSON. Guests have it too, and on a view link with one report it opens by itself. The report was gone after a reload.
- 2026-12-28: **Turn off a share link.** The share dialog of a live map lists the links that work. It needs the agora release after 0.2.1.
- 2026-12-28: **Buildings of an aerial photo.** Raster tools draws the outlines of buildings from an uploaded photo, as a draft to correct by hand. It needs the tiletopia release after 0.9.0.
- 2026-12-28: The chat computes what is visible from a point on an uploaded DEM. It used the platform's terrain and said that it was the DEM.
- 2026-12-28: The chat can repair lines and areas, cut areas with lines, and draw the skeleton of areas.
- 2026-12-28: **Raw satellite scenes.** A new panel uploads a raw Pleiades, SPOT or WorldView delivery, a GeoTIFF with RPC numbers or a Sentinel-1 radar product, and sets its images onto the terrain as a layer and a GeoTIFF. It needs the tiletopia release after 0.9.0.
- 2026-12-28: **Trends of satellite images.** Satellite images shows the trend over years where it is significant, a period against earlier years, one day with its clouds filled, the growing season, and Sentinel-1 radar. It needs the tiletopia release after 0.9.0.
- 2026-12-28: **Land cover from examples.** Raster tools maps classes from a layer or from drawn places, says how good a class map is, with an error table as CSV, and cuts an image into objects. The Legend lists the classes of rasters.
- 2026-12-28: **Cut out a piece.** Asset Export cuts a drawn area out of a model, a scan or a terrain with an image, as GLB or 3D Tiles. Assets adds the outline of a model as a layer.
- 2026-12-28: **Exact points in Measure.** A point snaps to the exact edge, corner or centre of a building model, computed on the server.
- 2026-12-28: **More in Geoprocessing.** Repair lines, repair areas, cut areas with lines, the skeleton of areas, square corners for buffers, and distances between features.
- 2026-12-28: **Natural breaks and standard deviation** as classes in the style of a layer.
- 2026-12-28: **Check a saved dataset.** The Dataset Editor has a Check tab that finds and repairs errors, and the Scenario panel merges a scenario into its base branch. Both need the ptolemy release after 0.5.0.
- 2026-12-28: **Tracks on roads.** Tracks puts a recorded track on roads, with the kilometres of each. The result stays in the browser. It needs the itinera release after 0.5.0.
- 2026-12-28: **Public roads.** Networks shows the busiest roads and those cut off from the rest. It needs the itinera release after 0.5.0.
- 2026-12-28: Whoever made a network or owns its project can delete it in the Networks panel.
- 2026-12-28: Telecom gives the signal of a mast at a distance.
- 2026-12-28: **Lidar.** A new panel makes terrain models, surface models and height statistics from an uploaded LAS or LAZ scan, and
  removes its stray points, finds its ground, thins it or colours it from an aerial photo. It needs the tiletopia release after 0.9.0.

- 2026-12-28: **Satellite images.** A new panel computes vegetation, water, burned land, moisture, built-up land or ground temperature
  from the clear images of a period, or the change between two periods. The indices of Raster Analysis come from TileTopia. It needs
  the tiletopia release after 0.9.0.

- 2026-12-28: **Two rasters in one tool.** Raster tools has fields for a second raster, several rasters, an outline and a layer with a
  column. The change between two surveys lists cut, fill and net volume, with cut in red and fill in blue on the map.

- 2026-12-28: **Water reports.** "Basin above a point" in Raster tools gives a basin's area, slope, longest flow path, time of
  concentration, height curve and runoff volume as a table and a CSV file. "Runoff from land cover" reads ESA WorldCover or your own table.

- 2026-12-28: **Surface from points.** A new panel under Analysis and the chat action `analysis.surface` make a raster from a number
  column of a point layer, by kriging, inverse distance or a spline, with its typical error. It needs an account with the editor role
  and the tiletopia release after 0.9.0.

- 2026-12-28: **Raster values in the Data Table.** Rasters adds columns to a layer: the values at each point, or statistics
  for each polygon, from uploaded rasters, raster results and the server's terrain. Download saves a layer as GeoJSON or CSV.
  Imported layers are listed under their file name. It needs the tiletopia release after 0.9.0.

- 2026-12-28: **Raster values under a click.** Inspect shows the values of your visible rasters and the terrain height, on the
  flat map and on the globe. Timelapse has "Values at a place", a chart of 12 dates.

- 2026-12-28: **Networks.** A new panel under Analysis makes a network from a line layer and answers trace, shortest path, reach and separate
  parts. It finds km positions on roads, and the nearest facility by road.

- 2026-12-27: **Raster tools.** A new panel under Analysis runs 42 tools on an uploaded GeoTIFF or on the server's terrain, such as slope,
  contours, visible ground, flood depth, streams and cheapest path. The result is a layer with its numbers and a download. It needs an
  account with the editor role and the tiletopia release after 0.9.0.

- 2026-12-27: **Map services are in the Layers panel**, with show, opacity and remove. Rasters from Assets and all feature layers have "Zoom to".

- 2026-12-27: **Geoprocessing has eight more tools**: points along lines, split lines by length, parallel lines, lines to areas,
  areas to lines, symmetric difference, triangles between points and concave hull. The chat runs them with `toolbox.run`.

- 2026-12-27: **TileTopia has 2 GiB for its work in the platform stack**, before it was 1 GiB. That leaves room for
  a second user's tiling job while one runs. `TILETOPIA_MEMORY_LIMIT_MIB` in `.env.platform` sets another size.

- 2026-12-27: **Compare two drone surveys.** The Construction panel starts with cut and fill, and both sides take a GeoTIFF
  uploaded in Assets or a LandXML surface. They are labelled "New survey or design" and "Old survey or existing ground". The
  area of the old survey outside the new one is shown too. A warning is shown when only one of the two names a vertical CRS.
  Needs the tiletopia release after 0.9.0.

- 2026-12-27: **Assets shows the notes of an upload when it finishes**, such as a missing geoid grid, with which the heights are
  off by the geoid. The Tiling report button, which shows them later, is on every model and point cloud, not only on IFC and
  LandXML files.

- 2026-12-27: **The Construction panel computes cut and fill from two surfaces.** Both numbers were the difference of two mean
  elevations, so equal cut and fill showed as 0. Pick two LandXML surfaces, or one and a terrain, for cut, fill and net in m³
  and the coloured map. The part of the design without existing ground is shown as an area. Needs the tiletopia release
  after 0.9.0.

- 2026-12-27: **Cut and fill between LandXML surfaces.** The Assets panel takes `.xml` and `.landxml` files. A surface of
  one can be the design or the existing ground in the earthworks fields of the Model Section panel. A LandXML design has
  total cut, fill and net and the coloured map, without stations. Needs the tiletopia release after 0.9.0.

- 2026-12-26: **Cut and fill along a road.** The Model Section panel compares elements of an IFC model with a terrain you
  uploaded. It lists cut, fill and net volume per interval of the alignment, colours both on the map and saves a CSV.
  Needs the tiletopia release after 0.9.0.

- 2026-12-26: **Stations along a road.** The named stations of an IFC alignment are on the map and can be searched by name
  in the Model Section panel. When the file numbers them, the panel shows the station, such as 12+400.0, and goes to one
  you type. Needs the tiletopia release after 0.9.0.

- 2026-12-25: **An embedded map has a legend, and a click on a feature shows its attributes.** On a view link the click
  works without turning on Inspect first.

- 2026-12-25: **Filter a layer, label it from a column, and choose which columns a click shows.** The controls are in the
  expanded layer row. The filter applies to the map, the attribute table, charts, site ranking, the toolbox and exports.
  All three settings are saved with a project and reach the people on a live map, who still receive every feature and
  column.

- 2026-12-25: **An issue on a model can have an assignee, a due date and attached files.** All three are in the BCF export.
  Attached files need the tiletopia release after 0.9.0.

- 2026-12-25: **Comparing two versions of a model colours every change in the open one.** Removed elements are drawn from
  the older version, and unchanged ones are see-through.

- 2026-12-25: **An alert when a sensor reading passes its limit.** An editor sets it under Advanced in the share dialog.
  Members get a notification, everyone on the open map gets a message, and a webhook can be called.

- 2026-12-26: **A share link shows a model's tree and properties to someone without an account.** They click an element
  and press Model tree and properties in Feature Info, in an embed too. This applies to links already sent, until the
  model's key is replaced. Needs the tiletopia release after 0.9.0.

- 2026-12-26: **Quantities of a model.** The Quantities tab in Model Elements shows the number of elements and their
  volume per group, by class, storey, type, material or any other property. The groupings are saved with the model, and
  a guest on a share link sees the totals. Someone with an account can download a CSV with one row per element and
  material, and gets its link for Power BI and Excel, which follows the newest version of the model. Needs the tiletopia release after 0.9.0, and models have to be tiled again.

- 2026-12-26: **Carbon of a model.** An editor uploads a CSV with kg CO₂e per cubic metre for each material, and the
  Quantities tab and its CSV show the carbon per group and how much of the volume it covers. Guests see it too. Needs
  the tiletopia release after 0.9.0.

- 2026-12-26: **Clash detection.** The Clashes tab in Model Elements finds elements that overlap or lie too close
  together, within one IFC model or between two. A click shows the pair in colour, and a pair can become an issue or be
  accepted, which also applies to later versions. Guests on a share link can read the list. Needs the tiletopia release
  after 0.9.0.

- 2026-12-26: **Construction schedules.** The Schedule tab in Model Elements takes a Microsoft Project XML or Primavera
  XER, links its tasks to elements, and plays the build by date. Guests on a share link can play it. Needs the tiletopia
  release after 0.9.0.

- 2026-12-26: **Revit files can be uploaded for viewing.** A `.rvt` of up to 50 MB shows its tree and properties, takes
  issues and can be shared by link. Quantities and clash tests need Revit's IFC export, uploaded as the next version,
  and the issues stay on their elements. Needs the tiletopia release after 0.9.0.

### Fixed

- 2026-12-29: In the Versions tab, Refresh after an upload chooses the new version to compare with. Both sides stayed on the first version, and Compare was disabled.
- 2026-12-28: A GPX import joined places of interest in the file to the recorded track.
- 2026-12-27: Metres in Geoprocessing are metres on the WGS84 ellipsoid. Distances, buffers included, came out up to 0.54% too long at 47 degrees north.
- 2026-12-27: The net in the Volume panel is fill minus cut, as in earthworks. It was cut minus fill.
- 2026-12-27: Building the image from source works on a machine with 8 GB of memory. Node ran out of memory there.
- 2026-12-27: The Model Section panel offers the drawing of a cut only for IFC models. Others got an error.
- 2026-12-26: Model Elements always opens the tree down to the element picked in the scene. Its storey sometimes stayed
  closed when the panel was opened after the click.
- 2026-12-26: A guest of a live map no longer gets an error about element edits for each model on it.
- 2026-12-25: When the last style setting of a layer is cleared on a live map, the other people on it see the change.
- 2026-12-25: Feature Info leaves out the colours a style writes onto features.
- 2026-12-25: The legend leaves out layers that are switched off.
- 2026-12-25: A click while measuring no longer replaces the Measure panel with Feature Info when Inspect is on.

## [0.6.1] - 2026-12-24

### Fixed

- 2026-12-24: the release bundle runs the viewer of its own release. 0.6.0 has no bundle, its compose file named the 0.5.0 viewer.

## [0.6.0] - 2026-12-24

### Changed

- 2026-12-24: the release bundle runs tiletopia v0.8.0, which writes point clouds as glTF points in `.glb` files. The scan
  page does too, also in its 3D Tiles download.

### Fixed

- 2026-12-24: styles work on glTF point clouds. CesiumJS 1.148.1 failed on a style that calculates with a point's intensity or height.

## [0.5.0] - 2026-12-24

### Added

- 2026-12-23: **Log in with single sign-on, reset a forgotten password and answer an invitation in the viewer.** The
  map on screen is kept. Needs a tiletopia with `/api/v1/auth/methods`.
- 2026-12-23: An account screen with password, organization and access tokens.
- 2026-12-23: **netCDF assets are drawn as voxels on the Cesium globe**, with variable, value range, palette, legend and
  the values of a clicked cell.
- 2026-12-23: **Uploaded vector files are draped over the terrain**, and a click lists a feature's attributes. Points stay
  at sea level.
- 2026-12-23: The Assets panel takes DXF, DWG, GML, SPZ, netCDF, Shapefile and geodatabase zips, GeoPackage, KML, KMZ,
  GeoJSON, TopoJSON, .img, .asc and zipped .flt. KML, KMZ and GeoJSON can also be hosted as uploaded.
- 2026-12-23: Tiling jobs show a percentage and can be cancelled.
- 2026-12-23: The Routing panel shows alerts for a whole agency, like a strike, once above the trips, also when no
  trip is found. Needs an itinera with the top-level `alerts`.
- 2026-12-23: The Field Data panel shows how many submissions a publish did not try yet, and the fields whose new type
  the dataset could not take.
- 2026-12-23: The Routing panel marks live transit rides and shows the agency's alerts for them. The platform stack
  passes `GTFS_TRIP_UPDATES_URLS` and `GTFS_SERVICE_ALERTS_URLS` to itinera. Needs an itinera with `live` and `alerts`.
- 2026-12-23: The Routing panel has a Wheelchair switch for step-free transit trips, and lists what is left out because
  its accessibility is unknown.
- 2026-12-23: **A saved survey parcel can be changed.** Open deed, edit the courses, and Save changes replaces the
  polygon and its lines in one step. It is refused if someone changed the parcel after it was opened. Needs ptolemy's
  `POST /api/v1/commits`.
- 2026-12-23: **Site ranking in the toolbar opens the ranking, its weights and the PDF report** on a map with scored
  sites. Only guests of a view only map had the button.
- 2026-12-23: **The 3D tab says when the browser cannot draw it**, with a button to the 2D map, where it was black.
- 2026-12-22: **`?prompt=TEXT` opens the chat with the text in the message box**, for the user to send. It is cut at 500
  characters, removed from the address bar on load, and ignored with `embed`, `live` or `doc`.
- 2026-12-22: **Export PNG works on the 2D tab**, with the layers, labels and credits. A failed export shows why.

### Changed

- 2026-12-23: **Logging out ends the session on tiletopia**, in this browser or everywhere. An ended session opens the
  login dialog over the map.
- 2026-12-23: **Layers and the legend are tabs of one card at the top left of the map.** It stays open beside a tool
  panel and folds to a button, and the browser remembers the fold and the open tab. Their ribbon buttons are gone.
  Phones and chat-only mode open them as a panel. The zoom buttons of the Leaflet map are at the top right on a wide
  window.
- 2026-12-23: The ribbon's tools are one row on every tab and scroll sideways when they do not fit, so the map does not
  move when the tab changes.
- 2026-12-23: The ribbon's scrollbar is taller, and the cursor is a hand over it and over the scrollbars of panels.
- 2026-12-23: Full screen and Map only have a box around them, apart from the ribbon's tools that scroll.
- 2026-12-23: **Signing in keeps the work on screen.** The same user gets it merged into the open project. Work made
  before any sign-in is added to the project or dropped, as the user chooses.
- 2026-12-23: Signing in as a different user clears the previous user's map. Annotations, bookmarks, chats and favorite
  catalogs are separate per user.
- 2026-12-23: Parcel split and merge in Real Estate run in ptolemy, in the parcel's CRS, so corners the cut does not
  touch keep their surveyed coordinates. Needs ptolemy's `/parcels/split` and `/parcels/merge`.
- 2026-12-23: PNG and JPEG exports keep the shape of the map.
- 2026-12-23: **The header is a ribbon.** Every tool has a label, in tabs, where the tools were in icon menus. The arrow
  or a click on the open tab folds it to one row, and Map only (Ctrl+.) hides all the toolbars. Settings has a gear
  button. Theme, tour, plugin manager and chat-only mode are in the preferences menu, and Leave is in the menu under the
  live map's name.
- 2026-12-23: Open deed fills the form as it was typed, with its bearing format, curve values and settings.
- 2026-12-23: **Enter outside the message box sends only while the microphone is live.** With it off, Enter with
  nothing focused sent what was in the box, including text from a `?prompt=` link.
- 2026-12-23: The self-host bundle is started in CI weekly and when the platform compose file or its config changes,
  as well as before a release.
- 2026-12-23: Plugins pass `datasetIds`, a list, in the options of `addGeoJsonLayer`, where it was `datasetId`.
- 2026-12-23: Real Estate: pick the parcels and sales datasets in the panel. They are no longer found by the names
  `parcels`, `sales`, `demo_parcels` and `demo_sales`.
- 2026-12-23: Live map members, project members, mention suggestions and comment authors have display names from
  tiletopia. The user id is shown when there is no name.
- 2026-12-22: **Layers added by hand have their credit.** ptolemy data added as WMS, WMTS, WFS, XYZ or vector tiles has
  its dataset's attribution, and other services have the one in their WMS capabilities or TileJSON. WMS, WMTS and XYZ
  credits are on Cesium too.
- 2026-12-22: **The Offline panel does not download OpenStreetMap tiles**, which their usage policy forbids. Without a
  Carto key that includes Dark, Liberty, Bright, Positron and Self-hosted.
- 2026-12-22: The platform compose file mounts the natural earth volume read-only on geodukt and passes
  `--shared-source-root natural_earth`, so a chat workflow reads those files without a copy or a second approval.

### Removed

- 2026-12-23: "Use API Key" in the login dialog.
- 2026-12-23: The proxy location `/api/v1/auth/oidc/`. Ptolemy's single sign-on is deleted.

### Fixed

- 2026-12-24: Zooming a Leaflet pane in a split view no longer moves the other maps. At zoom 2 one click moved them
  about 15 km.
- 2026-12-23: Typed text is readable in the light theme.
- 2026-12-23: Feature Info leaves out properties with no value, where it showed `undefined`.
- 2026-12-23: The platform stack runs geolang-api as the user geolang-executor runs as. An upload made the user's output
  folder as root, so every tool run after it failed to write its result.
- 2026-12-23: The first save of a survey parcel writes its lines and polygon in one transaction.
- 2026-12-23: Queued dataset edits and cached project maps are sent only for the user who made them.
- 2026-12-23: A project the user lost access to is no longer saved again on every change, and moving to a workspace with
  no project saves the open project first.
- 2026-12-23: Project files no longer name image attachments of the project they were saved from.
- 2026-12-23: Opening the site ranking panel in a live map no longer rewrites everyone's ranks.
- 2026-12-23: Any editor of a live map can move or restyle an overlay a peer published, and the uploader sees it. An edit
  no longer jumps back when an older one is acknowledged.
- 2026-12-23: View only live maps import no dropped file and have no chat, tileset offer or server tilesets.
- 2026-12-23: Routes, service areas, OD matrices and deeds of two members no longer overwrite each other in a live map.
- 2026-12-23: A 3D model or WFS layer removed or hidden while it loads is no longer drawn.
- 2026-12-23: Place search says when the geocoder is down or the browser is offline.
- 2026-12-23: geodukt on the platform stack can write its run state, so unchanged workflows are skipped.
- 2026-12-23: Escape ends the tour, as it closes every other panel.
- 2026-12-23: **The tools are no longer cut off in a live map.** They move to a second header row when the header is
  too narrow, which at 1440 pixels hid every tool menu from an editor.
- 2026-12-23: Reload on the "New version available" notice works when another tab has already loaded the new version,
  and in a tab opened by a hard refresh.
- 2026-12-23: Leaving a live map has a confirmation.
- 2026-12-23: The snapping index builds in less than half the time, 15 ms instead of 36 ms at 100,000 vertices on the
  same machine, because the coordinates go to topoi as typed arrays and not as JSON text.
- 2026-12-23: The comments button on a read-only live map is greyed out, with the reason, while there are no comments.
- 2026-12-23: **Fly to lists the closest names when no place matches exactly.** It flew to the first one, so "new york"
  with a Toronto index went to New Yorkton Avenue in Markham. Routing does the same for its origin and destination.
- 2026-12-23: The self-host bundle pins geodukt v0.4.0. The platform compose file passes `--shared-source-root`, which
  v0.3.0 does not have.
- 2026-12-23: A survey dataset attached to a project by hand before it had a main branch no longer stops parcels from
  being listed and saved. The next save finishes it.
- 2026-12-23: **The sharing warning covers files the chat made from private datasets**, including files made from
  several datasets.
- 2026-12-23: A workflow run says when the assistant was not told about it, for example because the chat session
  expired.
- 2026-12-23: Importing a file says when the chat was not told about it, for example because the chat session expired.
- 2026-12-23: Credits of Fenestra layers are read by dataset id.
- 2026-12-23: The seed scripts and `load-toronto.py` no longer write into another creator's dataset with the same
  name.
- 2026-12-23: **Export PNG on the 3D tab has the map in MapLibre**, where the file was an empty picture.
- 2026-12-23: PNG, JPEG and PDF exports and flythrough videos of the 3D tab have the basemap's credit.
- 2026-12-23: **The Cesium globe shows its credits**, for the basemap, terrain and 3D tiles. They were hidden.
- 2026-12-22: **The scale bar is right on the Cesium globe.** It was 47% off at Toronto in a 1200 pixel wide view. It is
  measured at the ground in the middle of the view.
- 2026-12-22: Saving a survey parcel works again after an earlier save failed while making the project's survey datasets.
  Parcels are listed and opened from the datasets of every member, when two made their first save together.
- 2026-12-22: A legal description with a new curve that leaves out its turn or radius is marked as not read. It took them
  from the curve before it and plotted a wrong curve.

## [0.4.0] - 2026-12-22

### Changed

- 2026-12-22: **Splitting a parcel needs a line drawn on the map.** Without one the parcel was cut in half across its
  bounding box. Confirm stays off until the line is drawn.
- 2026-12-22: **The site report names its sources.** It has the census, GHS-POP or WorldPop as geolang recorded them, or
  says the source is unknown, the type or the file of the competitors, and the date of the OpenStreetMap data.
- 2026-12-22: **A click on a driving direction flies to where it starts.** itinera joins the steps along one road now, so
  the viewer no longer does.
- 2026-12-22: **The site report is a client document.** It has a title and client name you type, a light map with numbered
  sites, trade areas and a legend, the real figures beside each score, what each score counts, the data sources with
  dates and credits, and the limits. Its map no longer comes from the screen, so it works from the 2D tab.
- 2026-12-22: **A view only live map opens only view only panels.** The map menu and the command palette still offered
  routing, bookmarks and the chat. A guest has no share button, because only a signed-in member can create a link.
- 2026-12-22: The share dialog shows members by name where agora has one, and feeds and asset rules are under Advanced.
  Dialogs draw over open panels.
- 2026-12-22: The update notice is at the bottom of the screen, off the chat button.
- 2026-12-22: Parcel search accepts "Street" for "St" and the other usual street types, and a suite number in front.
- 2026-12-22: Layers changed while the map style was still loading kept their old features on MapLibre.
- 2026-12-22: **An uploaded asset is private, and a layer's url has the key that opens it.** Guests of a live map and saved
  projects still show it. The lock in the Assets panel makes an asset public or private, and the key button replaces the
  key, which breaks the maps already shared with it. It needs the tiletopia of the same date.
- 2026-12-22: **The nginx access log leaves out the query string.** It has tile keys, API keys and share links in it. The
  tile locations log nginx errors at `crit` only, because an error line has the query string too.
- 2026-12-22: **A vector tileset in a live map draws for every member.** Only the member who added it saw it.
- 2026-12-22: **Candidate sites are placed by address.** A CSV row with an address and no coordinates is looked up in
  geokode on import, and a CSV of addresses alone can be imported. Only exact matches are used.
- 2026-12-22: **A file the chat cannot use says so.** Importing while signed out, or a refused upload, left the layer on
  the map and only a console warning.
- 2026-12-22: **Parcels can be shown on the map.** The Real Estate panel has a switch that draws the whole parcels dataset
  from vector tiles, shared live maps included. The chat draws a branch over 50,000 features the same way instead of
  its first 50,000. Parcel search starts on the address.
- 2026-12-22: `load-toronto.py` loads the whole city again. ptolemy refused its geometry type, StatCan blocks scripted
  downloads of the files it read, and a newer city file was appended to the older copy. It now uses StatCan's web
  services, 2.4 GB less to download, and stores every address of a parcel instead of the lowest.
- 2026-12-22: The platform stack prepares the OSM extract for the agent's tools (`geolang-osm-init`), nginx compresses
  JSON, scripts and vector tiles, and the site report credits OpenStreetMap.

### Removed

- 2026-12-22: **The Data > Catalog panel.** Its items were titles and tags with nothing behind them, and opening one did
  nothing. Data > Datasets searches the published datasets. nginx no longer proxies `/api/v1/portal/`.

### Fixed

- 2026-12-22: **A flythrough video has the attribution of the datasets on the map**, and so does every layer a plugin
  draws from a ptolemy dataset: comparable sales, fields, surveys, towers, incidents and published field data.
- 2026-12-22: **The scale bar in Print Layout and Export Map has the right distance on MapLibre.** Its label was twice the
  ground the bar covered.
- 2026-12-22: **No Carto tiles without a Carto key.** The Cesium globe and the 2D tab drew keyless Carto tiles, which say
  "API KEY REQUIRED" from about zoom 13. Without `VITE_CARTO_API_KEY` they draw OpenStreetMap in place of the vector
  basemaps, and the Basemap Catalog has no Carto entries. The dashboard map widget draws the OpenFreeMap dark style.
- 2026-12-22: CSV import places an address with a suite in front, such as "Suite 200, 220 Yonge St".
- 2026-12-22: **Private datasets draw as OGC layers.** WMS, WMTS, WFS and OGC API requests to the platform's `/ogc/`
  carry the signed-in user's token, on the globe and on MapLibre. Signing in or out redraws the layers. A service at
  any other address gets no token.
- 2026-12-22: geoplumb starts on a machine with no AWS credentials. It reads the public Copernicus elevation bucket
  unsigned, where it exited at startup.
- 2026-12-22: **Layers of private ptolemy datasets draw on MapLibre.** Branch tile requests carry the signed-in user's
  token.
- 2026-12-22: **The seed and load scripts ask ptolemy for public datasets.** ptolemy now makes a new dataset private
  unless the request says public.

### Added

- 2026-12-22: **Sharing a map warns about private datasets.** The live map and project sharing dialogs name the layers a
  guest cannot read, and the layers whose private features are copied into the map. A guest gets "You do not have
  access" on a layer of a private dataset in the layer list, where the layer was empty with no message.
- 2026-12-22: **Travel Time draws how far public transit gets** from a point, leaving at a given time, when itinera has
  a GTFS feed. The chat has the same as `analysis.travel_time` with the `transit` profile and a `departure`.
- 2026-12-22: **The Survey plugin takes ground distances and saves parcels.** The factor to the grid comes from the
  heights or is typed in, and bearings can be rotated. "Save parcel" writes the parcel and one line per course to the open
  project, with ArcGIS's COGO fields and the grid coordinates, and "Open deed" fills the table from them.
- 2026-12-22: **The Survey plugin reads and writes legal descriptions.** A pasted description fills the table, and each
  clause that was not read is marked with the reason. "Copy description" writes one for the table, which can come from a
  drawn polygon. "Intersect" finds where two directions or distances meet.
- 2026-12-22: **Data > Datasets searches the published datasets** by words and by map view. Each result has its licence,
  version, date and feature count. Selecting one draws its coverage and shows ten sample rows, and "Add to map" draws it.
  The chat has the same search as `dataset.search`.
- 2026-12-22: **`scripts/load-toronto.py` publishes the parcels and the census** with their licences, so the search finds
  them. The credit lines now use the wording each licence requires.
- 2026-12-22: **A dataset's attribution is on the map** while its layer is visible, in MapLibre, Cesium, Leaflet and split
  panes, for shared live maps too. PDF, PNG and JPEG exports have it. The Export Map switch now covers only the basemap's.
- 2026-12-22: **Ranked sites have their rank and name on the map**, in shared live maps too. Moving a weight in the Sites
  tab renumbers the map. Two sites at one place are ranked once, and the panel and the report name the merged row.
- 2026-12-22: **Guests of a view only live map can open the site ranking**, read only.
- 2026-12-22: **The first screen says that uploads and chat need an account**, with buttons to create one or log in.
- 2026-12-22: **A load test for chat.** `loadtest/chat.sh` runs simulated users against geolang, its tool executor and
  sibyl with a scripted model server, and reports the time to the first event, the time to the answer and failed answers.

## [0.3.0] - 2026-12-22

### Added

- 2026-12-22: **Reshape, orthogonalize, extend and trim in Advanced Sketching.** They change the drawn feature itself,
  and "Undo last edit" takes a change back. The panel no longer lists disabled tools.
- 2026-12-22: **Snapping while drawing.** "Configure Snapping" turns it on and sets the tolerance in pixels. New vertices
  and dragged vertices snap to endpoints, vertices, intersections and edges of the drawn features and visible layers,
  on MapLibre and Cesium.
- 2026-12-22: **The Survey plugin plots a deed and checks that it closes.** Type the bearings, distances and curves, and it
  shows the misclosure, closure ratio and area, with the closing gap in red. Add to map makes the parcel a drawn feature.
- 2026-12-22: **Regression and spatial statistics in the Geoprocessing panel.** Linear regression (OLS) has its
  diagnostics, and Moran's I, clusters and outliers (LISA) and hot spots (Getis-Ord Gi*) read any number column. The
  result is a layer shaded by the column you pick.
- 2026-12-22: **Local regression (GWR) in the Geoprocessing panel.** It fits the regression around every feature, on up to
  5,000 of them, and shades the layer by the coefficient where it is significant. The bandwidth is found by AICc or cross
  validation, or typed in.
- 2026-12-22: **The Routing panel plans trips by public transit.** Transit appears next to Drive when itinera has a GTFS
  feed. Pick a departure time, and the chosen trip is drawn with each line in its route colour. `platform-up.sh`
  downloads the Monaco bus timetable, and `GTFS_URLS` sets other feeds.
- 2026-12-22: **Arrive by and Later departures in the Routing panel.** Arrive by finds the trip that leaves last and is
  there in time. Later departures adds the next hour of trips. `fetch-gtfs.sh` replaces a feed while itinera runs.

### Changed

- 2026-12-22: **Columns with values on both sides of zero are shaded blue to red, centred on zero.** They were shaded
  with viridis over their range. The break method "Centred on zero" and the `burd` ramp are in the layer's style menu.
- 2026-12-22: **zod is 4.6.7 and minimatch is 11.0.19**, which fixes GHSA-mrhx-c7xc-m3w5, GHSA-g3hv-75wg-m249 and
  GHSA-c859-jr93-m5j4. @ag-ui/client and @ag-ui/core are 1.0.5, and workbox-build uses glob 15.

### Removed

- 2026-12-17: **The all-in-one image and the verticals compose file.** Neither could start. `Dockerfile.allinone`,
  `docker-compose.verticals.yml`, their files under `deploy/` and the sample `data/addresses.csv` are deleted.

### Fixed

- 2026-12-22: **The Routing panel draws its route on the map.** It showed only the distance and the directions. The line
  is removed when the panel closes.
- 2026-12-22: **Double-clicking to finish a line or polygon adds its last vertex once.** It was added twice.
- 2026-12-17: **The Dataset Editor no longer conflicts with your own edit.** Changing the same attribute or dragging a
  vertex again, after the first change had synced by itself, opened the conflict dialog. After a conflict is
  resolved, the panel shows the version that was picked.
- 2026-12-17: **Branches with over 500 features are read whole.** The Dataset Editor, the Scenario panel, the chat and
  the Collecta, Construction and Field panels stopped at 500 with no notice. They read up to 50,000 and say when the
  branch has more. The Dataset Editor lists 500 at a time and has a filter for the rest.
- 2026-12-17: **A layer styled by its data is saved once in a project.** It was saved twice, which counted twice towards
  the 5 MB limit of a project map.
- 2026-12-17: **Imports count only the features that are drawn.** Features outside the longitude and latitude range were
  dropped and reported as imported. The import now says how many were left out, and fails when none is left. A GeoJSON
  with a `crs` member and a shapefile whose `.prj` matches no EPSG code are converted to longitude and latitude.
- 2026-12-17: **Dated polygons and lines import whole on the Cesium globe.** They became one point each and were missing
  from the layer list. Dated points and GPS tracks are on the timeline and in the layer list.
- 2026-12-17: **Shapefiles with the same name keep their own attributes.** Two in different folders of a zip, or in two
  zips, both got the attributes of one. Layers with the same name also shared one SQL table. The second one now gets
  its own, such as `parcels_shp_2`.
- 2026-12-17: **A live map edit that agora refuses is taken back.** One refused edit turned undo off for the rest of the
  session and was sent again at every reconnect. It is undone with a notice that gives the reason, and a new layer stays
  on your screen with its share button. This needs the agora of the same date.
- 2026-12-17: **Large live map edits are shared.** Deleting a comment thread with over 60 entries, or any other change of
  over 60 items, was refused. It is sent in parts over a few seconds. A change over 128 KiB closed the connection again
  and again. Layer colours with too many classes to share, such as one per address, stay on your screen with a notice.
- 2026-12-17: **Publishing a form names the submissions that were refused.** The panel reported success without them.
- 2026-12-17: **A self-hosted stack can have its own population raster.** The `geolang-population-init` service downloads
  it once. Without it, population totals come from the WorldPop API.
- 2026-12-17: **Ten wrong passwords no longer lock an account for everyone on a self-hosted stack.** Every login had
  nginx's address, so a stranger could lock the owner out for 15 minutes. The lockout now applies to the address the
  wrong passwords came from. TileTopia's port 3100 is published on localhost only.
- 2026-12-17: **The agent's SQL answers are shown in the chat.** A count or a failed query showed nothing. The first 5
  rows or the error are posted and sent back to the model. A `CREATE TABLE` no longer runs twice and reports an
  error. Geometry and WKT columns are drawn, before only longitude and latitude columns were.
- 2026-12-17: **The agent can import a URL and name the layer.** `data.import_url` with a name answered "unsupported
  file", because the format was read from the name.
- 2026-12-17: **The agent can turn and tilt the camera.** `camera.fly_to` ignored pitch, and on Cesium also heading.
- 2026-12-17: **Comparing branches at a past moment says what the areas count.** The map drew the past, the areas in
  the chat were today's, and nothing said so.
- 2026-12-17: **Coordinate Tools shows real UTM coordinates.** It printed the longitude and latitude as metres.
- 2026-12-17: **Polygon geofences match tracks.** A polygon fence was saved with no points. It takes the last drawn
  polygon, and a circle needs coordinates where a blank one was placed at 0, 0.
- 2026-12-17: **The Data Table and Charts count each feature once.** On Cesium a country of four islands was four
  rows, and weighed four times in the statistics. Both panels now list layers on MapLibre and Leaflet too.
- 2026-12-17: **Spatial statistics, heatmaps and hexagons use points only.** The corners of a polygon or line each
  counted as a point. Points with a blank value counted as 0 in a mean, they are left out and counted in the result.
  A sum or mean without a property is refused.
- 2026-12-17: **Toolbox buffers are the right size on layers that span many degrees of latitude.** From Toronto to
  Iqaluit a buffer was up to 25% off. Buffer and simplify measure at each feature. Grids, nearest joins, Voronoi
  cells and single features that span too far come with a warning.
- 2026-12-17: **Raster nodata cells are left out.** The nodata value of a GeoTIFF was never read, so those cells were
  in the statistics, slopes and zonal results.
- 2026-12-17: **Slopes of web mercator rasters are right away from the equator.** At 60 degrees a 45 degree slope came
  out near 27.
- 2026-12-17: **The Space-Time panel leaves out rows with no time.** A position with a blank or unreadable time was
  placed at 1970 or near it. The import says how many rows it skipped.
- 2026-12-17: **Heatmaps, terrain profiles and tables from the agent are shown.** The agent made them and nothing
  appeared. They are drawn under the reply in the chat, and stay there after a reload. Click an image to open it at
  full size. This needs the geolang of the same date.
- 2026-12-17: **The Asset Export panel shows why an export failed.** The reason was cut off in a badge, or only the
  HTTP status was shown.
- 2026-12-17: **A live map reconnects after its token expired.** Every reconnect used the token the map was opened
  with, so after 24 hours, or 12 for a share link guest, it retried forever and edits were lost with the tab. A
  member reconnects once signed in again, and a guest gets a new session from the link. agora now closes sockets
  with an expired token, so deploy this before or with it.
- 2026-12-17: **Split and merged parcels keep their attributes.** The new parcels had only the APN, address, owner
  and zoning. They have every attribute now, and their area and centre are measured from the new shape. Where
  merged parcels differ, the first one selected wins. Values such as the assessed value are copied, not divided.
- 2026-12-17: **A project map the server refuses is reported.** A map over 5 MB stayed in one browser and nobody
  was told. A notice gives the reason and stays until the map is saved.
- 2026-12-17: **The self-host stack takes files over 1 MB.** nginx answered 413 on the agent, ptolemy, agora and indoor
  map routes, so a larger layer was drawn and the agent never got it, and a large project map was not saved. The
  limits are now 256 MB for the agent and each service's own limit for the rest: 64, 16 and 2 MB.
- 2026-12-17: **CSV imports read quoted values.** A comma inside quotes, as in `"1 Main St, Unit 5"`, shifted the
  columns after it, so the row was left out or drawn in the wrong place. A row with blank coordinates was drawn at
  0, 0. Rows with no valid coordinates or with too many values are left out, and the import says how many. This
  covers file imports, the Track Import panel and the Space-Time panel.
- 2026-12-17: **Raster slope, hillshade and aspect use the real cell size.** A raster over 1024 pixels on a side came
  out too steep, a raster in degrees other than EPSG:4326 came out near 90 degrees everywhere, and north to south
  slopes were twice too steep at 60 degrees latitude. A raster with no CRS is refused for these three.
- 2026-12-17: **Raster hillshade is bright on the slopes that face the light.** The light came from the wrong side, so
  hills looked like hollows.
- 2026-12-17: **The self-host stack publishes Postgres on localhost only.** It was open on every interface with the
  default password `ptolemy`. Connecting from another machine now needs an SSH tunnel.
- 2026-12-17: **Shared project maps keep every member's changes.** A save includes the version it replaces, and a map
  another member saved first is merged with this one, per layer, marker, overlay and model. When both changed the same
  one, this browser's version is saved. Moving the camera alone no longer saves the map, and members who may only view
  a project never save it. A ptolemy without `expected_updated_at` still lets the last save win.
- 2026-12-17: **Live maps and projects stay apart.** A live map link no longer draws the active project over the shared
  map, and a live map is never saved into the project. Leaving one reopens the project. Layers on screen before joining
  stay private until their share button is pressed. Starting a live map still publishes the layers on screen.
- 2026-12-17: **Image overlays are kept when their picture has not loaded.** A save made before the download ends, or
  after it fails, used to drop the overlay. The attachment of a removed overlay is now deleted, where the request used
  to answer 404.
- 2026-12-17: **Offline edits are no longer lost.** An edit made while a sync runs stays queued, a 401 keeps the queue
  until the next sign in, and edits to one feature on two branches are queued separately.
- 2026-12-17: **Editing one attribute leaves the others alone.** The Dataset Editor turned null into an empty string and
  an object into `[object Object]`.

### Added

- 2026-12-16: **Scan page.** `pnpm dev:scan` and `pnpm build:scan` serve and build a page where a visitor drops LAS
  or LAZ files and the browser reads, tiles and draws them on a map with no server. Points are coloured by their own
  colour, height, class or intensity. A click reads a point's height, coordinates, class and intensity from the file,
  and two clicks measure a distance or cut a slice, which is drawn from the side with every point in its width and can be
  read and measured too. A scan with no coordinate system opens on an empty background, and a click on
  the map lists the coordinate systems that put it near there. The scan downloads as 3D Tiles at its true height.
  Above 100 million points, or 20 million on a phone, every second or third point is kept and a note says so. The
  reader is tiletopia's `tiletopia-scan-wasm` crate, vendored in `src/scanPage/wasm/`. GitHub Pages serves the page
  at `/viewtopia/scan/`.
- 2026-12-16: **IFC page rooms and exact openings.** A room is drawn when it is selected, found, missing a
  property or failing an IDS rule, and is hidden the rest of the time. Issues list the rooms they show, so other
  BCF tools show the same ones. A stepped window opening keeps its step, recesses stay in the wall, and an
  opening that only touches its wall no longer counts as lost geometry. Saved models are read again once.
- 2026-12-16: **IFC page BCF issues.** The Issues tab saves the view on screen as an issue, with a picture, the
  camera, the selection, hidden elements and cuts, floor plans included. It makes one issue of each failed IDS
  rule, with the failing elements in red. BCF 2.0, 2.1 and 3.0 files open, and a click on an issue moves the
  model to its view. Issues take comments and a status, are saved in the browser with the model, and are
  written as BCF 2.1 or 3.0. Viewpoints saved from a floor plan or elevation in the main app now have an
  orthogonal camera, where saving one used to fail.
- 2026-12-16: **IFC page IDS check and guided starts.** The Check tab opens an IDS file and checks the model
  against it in the browser. Each rule lists the elements that fail with the reason, and the model is painted
  green and red. A missing text or yes/no property can be added to every element that lacks it, and the check
  runs again after each edit and undo. The start card has four more buttons for the sample house: an IDS
  check, a comparison with an older version, the ground floor plan, and wall areas by wall type.
- 2026-12-16: **IFC page comparison, saving and measuring.** The Compare tab opens an older version of the
  model, paints what was added, moved, reshaped or given other data, draws removed elements in red, and
  downloads the changes as a CSV. Elements are matched by GlobalId, then by class, shape and position.
  Opened models and their edits are saved in IndexedDB and listed on the start card. Distances and areas
  can be measured, an edit undone, the view reset and the model closed. Cuts and floor plans are filled,
  in the colours of the comparison while one is open, and a cut goes through both versions.
- 2026-12-16: **IFC page tools.** The IFC page has the element tree, storey views, floor plans, walk and
  CAD edges. Find searches names, ids and property values. Count groups elements by class, storey or a
  property, adds up a quantity, colours the model and downloads a CSV. Check paints the elements of a
  class that have no value for a property red, and adds the property to all of them. Property values can
  be edited, and the changed IFC downloaded. GitHub Pages serves the page at `/viewtopia/ifc/`.
- 2026-12-15: **IFC page.** `pnpm dev:ifc` and `pnpm build:ifc` serve and build a page where a visitor
  drops an IFC and the browser reads, tiles and draws it with no server. A click on an element shows its
  properties, and it can be hidden or shown alone. The model can be cut. A progress bar shows the step
  while the file is read. The reader is tiletopia's `tiletopia-wasm` crate, vendored in
  `src/ifcPage/wasm/`. A model whose meshes exceed 2.5 GB of memory is refused.
- 2026-11-13: **Several clipping planes.** A click on a face adds a plane at that angle. More than one can be on, and each can be deleted. The model section stays the one axis plane. Each plane is filled on its own, and a cap is clipped against the other planes. A slanted BCF plane, and several planes, stay on the model. A project file stores the extra planes when there are any.
- 2026-11-13: **Floor plans and elevations.** BIM controls open an orthographic floor plan or a north, east, south or west elevation. A floor plan also cuts at the storey top when that height is known. The 3D storey view still isolates the storey.
- 2026-11-13: **Drawings.** The Model Section panel projects the model to visible and hidden lines, and adds the section cut as visible lines when a cut is on. Length and angle dimensions sit on the sheet, and the sheet downloads as DXF.
- 2026-11-13: **Alignment cross-section.** An IFC alignment can be scrubbed. The marker follows the station, and a button cuts a plane across the tangent.
- 2026-11-13: **Element geometry edits.** An editor can move or yaw an element, replace its mesh, or add and delete an element or a relation. The change is written into the IFC. This view draws the new mesh until a re-tile. An IDS failure is painted red on the model, and a selection stays yellow. Volume is the mesh volume.
- 2026-11-13: **Styled section fills.** A model section cap is filled and outlined from the element's IFC class. Curtain, plate and member, window, door, column, slab, roof and wall each have a fill and an outline width. Any other class stays grey. A selected element stays the yellow highlight.
- 2026-11-13: **Model snap.** A measurement click on the Cesium globe snaps to a model edge, then to the surface under the pointer, and falls back to the ground. The point keeps its height. Distance is the straight line and area is the polygon's area when a point has a height. A click on the 2D map is unchanged. While measuring, a marker follows the snap under the pointer.
- 2026-11-12: **Property edit.** An editor can change a property value in the Model Elements panel. The save writes it into the IFC. A re-tile reads the new value from that file.
- 2026-11-12: **Section DXF.** The Versions tab can export a section as closed 2D polylines. A section position is sent as `axis` and `position`, with no cut height. A cut height still exports 3D faces.
- 2026-11-12: **IDS check at upload.** An IFC upload can include an `.ids` file, and the check starts when tiling finishes. A new version with no IDS file is checked against the newest earlier version's stored IDS file. The IDS tab still posts a different file.
- 2026-11-12: **Annotation height.** A click on the Cesium globe, and Add at center, stores metres above the ellipsoid from the depth buffer and falls back to the ground point. The pin is drawn at that height. A pin placed on the 2D map has no height and still sits on the ellipsoid. An annotation has no element id. A BCF viewpoint includes the selected element ids.
- 2026-11-05: section caps follow the cut wherever it was made: the `tileset.section` chat action, a BCF
  viewpoint, a project file and the BIM storey cut get caps with the Model Section panel closed. The
  caps of selected elements are drawn in the yellow the tiles use for a selection, and change with the
  selection without a new request. The panel's controls move when a cut changes from outside it. The
  `bim.enter` description says that walls stop walk and that steps up to 0.3 m are climbed.
- 2026-11-05: **3D model state saves with the project.** Project files and project maps, now schema
  version 2, keep each tiletopia model's selected, hidden and isolated element GlobalIds, its model
  section and outline, and BIM mode with the navigation and shown storey, under `modelStatesByAsset`.
  Opening a project applies them once the tileset has loaded, after checking the ids with tiletopia,
  and a notification says how many saved ids no longer exist. BIM mode and the storey view come back
  directly when a Cesium globe is on screen. Version 1 files open with no model state applied.
- 2026-11-05: **IDS checks in the Model Elements panel.** The IDS tab uploads an `.ids` file to
  tiletopia, polls the check while it runs, and lists each specification and requirement with pass or
  fail and its counts. Clicking a failed element selects it in the model and flies to it. A failed check
  shows tiletopia's error text, and a 503 shows tiletopia's message with a hint to set
  `TILETOPIA_IDS_CHECK_URL`. The platform compose stack has an `ids-check` service built from
  `../tiletopia/sidecars/ids-check` and points tiletopia at it. The release bundle has no ids-check
  image, so it leaves the service off and tiletopia answers IDS checks with 503. A JSON 503 from tiletopia
  on any coordination route now shows tiletopia's message instead of calling tiletopia unreachable.
- 2026-11-05: Model Section panel: filled caps on the cut of a tiletopia model, read from tiletopia's
  `GET /v1/assets/{id}/section` once the plane stops moving and drawn in grey on the cut face. They flip
  with the panel, go when the cut turns off or the model closes, and clicking one selects its element.
  The panel names how many outlines of the cut did not close, and shows tiletopia's error when the cut
  cannot be read. Models outside tiletopia and earth-fixed models keep an open cut.
- 2026-11-05: **BIM walk stops at walls and follows floors.** Each step casts against the model at knee
  and chest height in the direction of travel and stops 0.3 m from a wall, or slides along it. A cast
  down from 1.8 m above the floor steps up onto anything up to 0.3 m higher, drops to a lower floor and
  refuses higher steps and steps off the model. Hidden and isolated-out elements do not block. A click
  sets a new floor only on a surface within 20 degrees of facing up, so a click on a wall is refused.
- 2026-11-05: **BCF topic writes, snapshots, change rows in the scene and storey cuts.** The Issues tab
  creates, edits and deletes topics (title, type, status, description) and adds comments through
  tiletopia's topic `PUT` and `DELETE`, and saving a topic can add the current camera, selection, hidden
  or isolated elements and model section as a viewpoint. Viewpoint snapshots show in the topic, read with
  the bearer token. Clicking a change report row selects its element in the open version and flies to it,
  or notes that the open version lacks it. In BIM mode a shown storey can be cut at the base height of the
  storey above, from tiletopia's `baseHeight`.
- 2026-11-05: **issues and versions in the Model Elements panel.** The Issues tab imports and exports
  BCF 3.0 through tiletopia, lists the model's topics with their comments, and choosing a topic restores
  its first viewpoint: camera, selected elements, hidden or isolated elements, and one clipping plane
  along an axis of the model as the model section. Field of view, orthogonal projection, colouring,
  lines and space and opening hints are not applied, and the restore text lists what was left out. The
  Versions tab lists the model's versions, uploads a new one, compares two into a change report with a
  list of added, removed and changed elements, and exports the open version as DXF, cut at a height or
  whole. A 403 from tiletopia shows that the user's role cannot make the change. nginx proxies
  `/v1/change-reports` to tiletopia and takes bodies up to 256 MB on `/v1/assets`.
- 2026-11-05: **BIM mode in the Cesium viewer**, entered from the Model Elements panel or chat actions
  `bim.enter`, `bim.leave` and `bim.show_storey`. It sets the near plane to 0.1 m and turns off terrain
  collision, terrain depth test and camera inertia, and leaving puts them back. Orbit turns about a
  double-clicked point. Walk takes its height from a clicked floor and moves with W A S D or the arrow
  keys and drag to look. Storey views isolate one storey, or a
  storey and those below it, ordered by the middle height of their elements. CAD edges appear only when a tile has `EXT_mesh_primitive_edge_visibility` data,
  which tiletopia does not write yet.
- 2026-11-05: Model Section panel: a switch for a red outline along the cut. CesiumJS has no cap fill,
  so the cut surface stays open.
- 2026-11-05: **model elements for IFC assets.** The Model Elements panel, opened from a ready IFC row
  in the Assets panel or from the Data menu, has a lazily loaded spatial tree, search, a filter on
  class and storey, and properties grouped by set. Selecting in the tree highlights the element in
  every tile it appears in and flies to it, and picking in the scene opens the tree to it. Shift or
  Ctrl adds to the selection. Hide, Isolate and Show all work through the tile style on `asset_id`.
- 2026-11-05: **Model Section panel.** One plane through a tileset along X, Y or Z of the model's own
  frame, with a flip. The globe's Clip panel is unchanged.
- 2026-11-05: chat actions `tileset.select_elements`, `tileset.isolate_elements`,
  `tileset.hide_elements` and `tileset.section`. The first three take `ids` or an element `filter`,
  check them against the server, act on the contents of a storey or other container, and report back
  to the model how many elements changed and how many ids were not found.
- 2026-11-05: project files and project maps save 3D model layers as `tiles3dLayers`. Older files
  load with none.
- 2026-11-05: the Assets panel file picker accepts `.ifczip`.
- 2026-11-05: a ready IFC asset whose tiling job finished with an `error` text, such as elements that
  lost geometry, shows that text as a yellow warning on its row, when Tiling report is pressed, and in
  the Model Elements panel. The list makes no job request.
- 2026-11-05: **digital twin from an IFC model.** `node scripts/seed-twin.mjs
  --from-asset <id>` pages every element of a tiletopia IFC asset, optionally
  only some `--class` values, and writes one ptolemy row per located element
  to `twin-assets-<id>`, keyed by its GlobalId as `asset_id`. A re-run deletes
  rows for elements gone from the model. The live map carries the model, the
  asset points as an agora attachment, the temperature rule and a feed.
- 2026-11-05: the Assets panel file picker accepts `.jp2` and `.j2k` imagery.
- 2026-11-05: **photo set upload in the Assets panel.** Picking a `.zip` of
  geotagged JPEG photos shows a preset list from
  `/tiles/v1/photogrammetry/presets` and Upload photo set, which posts the zip
  with `photogrammetry_preset` when a preset is chosen. The row then polls the
  tiling job like any other upload. A failed job's error appears on its row.
- 2026-11-05: **CZML assets open on the globe.** In the Assets panel a ready
  CZML asset has Add to globe, which loads tiletopia's
  `/tiles/v1/assets/{id}/czml` through Cesium's `CzmlDataSource` and flies to
  it, and Remove from globe takes it off again. The file picker accepts
  `.czml`. The Cesium Ion panel adds an Ion CZML asset the same way. The data
  source is not a layer: it is not in the layer list or a live map, and a
  renderer switch drops it.
- 2026-11-05: **Global terrain in the Global Terrain panel.** The provider
  loads tiletopia's `/tiles/v1/terrain/global/` on the Cesium globe. Levels 7
  to 14 have relief from Copernicus GLO-30, and levels 0 to 6 are the geoid
  surface with no relief.
- 2026-11-05: **WMTS and TMS URLs on imagery rows.** A ready imagery asset in
  the Assets panel has Service URLs, which shows the WMTS capabilities, TMS
  tile map and TMS tile template URLs on the viewer's origin, each with a copy
  button.
- 2026-11-04: **uploaded imagery and DEM assets open in the viewer.** In the
  Assets panel a ready imagery asset has Add as a map layer, which adds
  tiletopia's `/tiles/v1/assets/{id}/imagery/{z}/{x}/{y}.png` tiles as one XYZ
  layer that MapLibre and Cesium both draw. A ready DEM asset has Use as globe
  terrain, which loads the terrain bundle tiletopia wrote under the asset id as
  the Cesium terrain and shows the first line of Cesium's error when it does
  not load. Imagery and terrain rows no longer offer Add to globe, which asked
  for a `tileset.json` those assets do not have.
- 2026-11-04: **`terrain.set_asset` sets the globe terrain from a DEM asset
  id.** An id that is not a uuid is refused, and on another renderer the action
  asks for the Cesium globe. The catalogue has 59 actions.
- 2026-10-19: **offline sync retries with exponential backoff.** A sync that
  got no response, a 429 or a 5xx runs again after 2 s, then 4, 8 and 16 s,
  five attempts in all, after which the edit waits for a reconnect, a new
  edit or Sync Now. A sync with none of those starts the delay over. A 4xx
  refusal and a merge conflict never schedule a retry.
- 2026-10-19: **RoutingPanel lists turn-by-turn directions.** An itinera route
  shows each step's instruction and distance, with the edges of one road
  driven straight on folded into one step. An OSRM route has no steps and
  shows no list.
- 2026-10-19: **a live layer over the inline cap reaches the document.** It
  goes up as an agora `application/geo+json` attachment and travels as its
  url. A share link guest, or a layer over 16 MiB, keeps it local with one
  notice.
- 2026-10-19: **notebooks belong to the active project.** A notebook made with
  no project active is listed in every project.
- 2026-10-19: **ask the chat about a map point.** The right-click menu sends
  the clicked latitude and longitude to the agent as a prompt.
- 2026-10-19: **logistics reads `maxStops`.** A route at the cap takes no more
  stops.
- 2026-10-19: **agent layers in the viewer state name their file**, beside the
  `spec-` id the agent passed to tools as a file name.

### Fixed

- 2026-12-16: the IFC page no longer says geometry was lost for elements drawn only with lines, points or text,
  such as dimensions and room outlines. Models saved in a browser are read again from their IFC.
- 2026-12-15: the station marker of an IFC alignment is at the height of the vertical profile, where it was
  at height zero, and follows transition curves. An alignment tiletopia cannot read is listed with the reason.
- 2026-12-15: a BIM floor plan is cut 1.2 m above the base of its storey, where it was cut at the base of
  the storey above, through the ceiling. A storey with no elevation in the model offers no floor plan.
- 2026-12-15: the outline of a section cut is straight lines on the cut. Cesium drew it as geodesics,
  which left the model as long stray lines.
- 2026-12-15: a plane added from a clicked face lies 5 cm behind the face. On the face itself the red cut
  outline covered the whole face.
- 2026-12-15: a hidden or not isolated element has no filled cut face.
- 2026-11-26: the Region Watch panel lists only geoplumb's raster layers, read from the `kind` of each
  `/layers` entry. A vector layer has no pixel values to reduce. A `/layers` entry with no `kind` fails
  the layer list.
- 2026-11-05: the IDS tab follows a running check only on tiletopia's 409 `IDS_CHECK_RUNNING`. A 409
  `ASSET_NOT_READY` or `ASSET_NOT_IFC` shows tiletopia's message as an error. The tab shows only for a
  model whose name is an `.ifc` or `.ifczip` file, as the Assets panel decides.
- 2026-11-05: BIM walk passes through doors. tiletopia tiles `IfcDoor` and `IfcDoorStandardCase` as
  closed leaves, which stopped the user at every door. A wall behind a measurement point, label or pin
  now stops the step, where the object in front used to hide it. Each cast takes up to three hits.
- 2026-11-05: opening a project checks each saved model state, from a file or a project map. A malformed
  entry is refused in a notification that names the model and the field, and the other models are
  restored. A model whose tileset fails to load gets a note saying so, where it used to hold back the
  notes of every model for the rest of the session. Saved empty selected, hidden and isolated sets clear
  the live ones of the open model.
- 2026-11-05: the viewer starts on a plain http origin other than localhost, such as a LAN address.
  `crypto.randomUUID` exists only on https and localhost, so a blank grey page with
  `crypto.randomUUID is not a function` came up there. Ids now come from `crypto.getRandomValues`.
- 2026-11-05: every icon button without a tooltip shows its name on hover, as the browser's own title.
- 2026-11-05: reopening a project with a 3D model layer already on the globe left the layer's loaded
  tileset out of the layer store, so the Model Elements and Model Section panels saw no tileset.
- 2026-11-05: the Global Terrain panel asks for the bundle list with the bearer,
  which tiletopia needs to list the caller's own DEM uploads. The Assets and
  Asset Export panels show a message when a poll or an export start answers
  404, which tiletopia answers for a deleted asset and for another owner's,
  in place of a row that stops updating with no reason.
- 2026-11-05: **terrain reports a missing bundle.** `terrain.set_asset`, the
  Assets panel and the bundle, platform and global providers of the Global
  Terrain panel read `layer.json` first and fail on a non-OK answer with
  tiletopia's message. Cesium's `fromUrl` reads a 404 there as a heightmap
  tileset and resolves, so a tiling, failed, deleted or non-terrain asset
  reported success. A custom terrain URL still goes straight to Cesium.
- 2026-11-05: **deleting an asset takes its layers off.** An imagery layer or a
  3D tileset that names the asset, added from the panel or from chat, is
  removed, and the globe goes back to the ellipsoid when its terrain is that
  asset's bundle.
- 2026-11-05: **the Assets panel asks where a file goes.** A `.gltf`, `.glb`,
  `.obj`, `.fbx` or `.dae` needs `longitude` and `latitude` before it uploads,
  and a `.jpg`, `.jpeg` or `.png` needs `bounds` or `world_file` with `crs`.
  The same fields are optional on an `.ifc` with site coordinates and on a
  `.jp2` or `.j2k` with placement boxes. Values are checked before the upload
  starts. These uploads used to fail in tiling or at tiletopia's refusal.
- 2026-11-05: a `.zip` in the Assets panel shows `TILETOPIA_NODEODM_URL` and no
  upload button when the presets route answers `configured: false`.
- 2026-11-05: a chat action refuses a `/tiles/` path holding a backslash or an
  encoded dot, slash or backslash, such as `/tiles/..%2fdata`, which nginx
  decodes before it picks a location.
- 2026-11-05: `docker-compose.platform.yml` passes `TILETOPIA_GLOBAL_TERRAIN_*`
  to tiletopia, empty by default, so global terrain can be configured from
  `.env.platform`.
- 2026-11-05: re-running `seed-parcels.mjs` or `seed-twin.mjs` against a
  dataset of more than 100 features no longer inserts duplicates.
  `existingKeys` read only the first page of the branch, and now pages through
  all of it.
- 2026-11-05: re-running `seed-twin.mjs --from-asset` updates the row of an
  element whose name, class, storey or position changed, which kept its old
  row before. Positions match within 1e-7 degrees. An update sends only the
  properties or the geometry that differ, and the output counts inserted,
  updated, deleted and unchanged rows.
- 2026-11-05: **Assets panel polls survive a dropped connection.** A failed
  fetch or a 5xx used to end the poll of a tiling asset, which left its row on
  tiling until a refresh. The poll now continues, and ends on another non-OK
  answer. An upload's 400 shows tiletopia's message unchanged, in place of
  `Upload failed with HTTP 400`.
- 2026-11-04: **chat actions accept a `/tiles/` path.** A URL that starts with
  `/tiles/`, such as a hosted `tileset.json` or an imagery tile template, is
  resolved against the viewer's origin. Since 2026-08-31 every such path was
  refused as not a full URL. A `/tiles/` path whose `..` segments leave
  `/tiles/` is refused, and other relative paths and non-http schemes still
  are.
- 2026-11-03: **cesium is 1.147.0.** The 1.146.0 lock paired it with
  `@cesium/engine` 26.5.0, which no longer exports `ForEach` and other names
  1.146 re-exports. The dependency range of 1.147 matches that engine.
- 2026-11-03: **a long tool run keeps its connection.** nginx's `/agent/`
  `proxy_read_timeout` is 900 s, over geolang's 840 s tool worker timeout. It
  was 300 s.
- 2026-11-03: **RoutingPanel hides a 0 m step distance.**
- 2026-10-19: **a routing reply the viewer cannot read is reported.** `route()`
  no longer swallows an itinera parse error and asks OSRM instead. An
  unreachable itinera still falls back to OSRM.
- 2026-10-19: **a cleared plugin number setting is not stored.** The settings
  form kept `''` for it, which logistics read as a full route. The plugin now
  reads its default until a number is typed.
- 2026-10-19: **map exports wait for tiles.** The site report, Print Layout's
  image export and its live-view PDF page wait for the current view's tiles
  before reading the canvas, which was blank when clicked early.
- 2026-10-19: **deal sites match by feature id.** A `score_sites` or
  `trade_area` row read from a ptolemy layer matches the deal site with the
  same feature id, where it matched by name.
- 2026-10-19: **unit tests wait up to 10 s.** Testing Library's 1 s default
  failed the dataset editor test on a loaded machine.
- 2026-10-01: **a refused collaboration room names its limit.** tiletopia now
  caps connections per room and per account, and the viewer shows one message
  per close reason (room limit, room full, too many connections, name too
  long) instead of one combined text.
- 2026-10-01: **a notebook SQL cell's "Show on map" draws the result.** It
  read a notebook runtime nothing ever set, so every click failed with "No
  runtime available". It now adds the result through `addGeoJsonLayer` and
  frames the map on it.
- 2026-09-24: **the collaboration name is capped at 64 characters.** tiletopia
  closes a Join with a longer name with 4029, and the refusal text now names
  that limit next to the 8-room one.
- 2026-09-24: **chat replies render no images.** A markdown image in a reply
  loaded its remote URL with no click, so text planted in data the agent read
  could send layer contents out. `ChatPanel` now drops every `img`.
- 2026-09-24: **the map sends the bearer token only to its own origin.**
  The MapLibre request transform added the platform JWT to any URL whose path
  started with `/martin/`, whatever the host, so a tile layer saved in a
  shared project could collect the token of everyone who opened it.
  `isMartinUrl` now also requires the viewer's origin.
- 2026-09-24: **the dashboard text widget renders plain text.** It put
  `config.html` from shared project state into the page as HTML, so a project
  member could run script in other members' browsers. It now shows the text
  content only. Nothing in the viewer authors formatting for it.
- 2026-09-23: **sign-in and signup show the server's reason.** A refused
  login or signup read `message`, which tiletopia never sends, so every
  refusal said "Registration failed" or "Invalid credentials". The store now
  reads tiletopia's `error`, so a full demo or a locked account says so.

### Removed

- 2026-11-04: **the Show Preview Tools setting.** No menu entry carried the
  `preview` flag, so the switch, the Preview badges and the floating "Preview:
  not functional yet" marker had nothing to act on. `showPreviewTools` in
  `src/store/app.ts` (25aae306), the `preview` field, `visibleToolItems` and
  `isPreviewPanel` in `src/components/toolMenus.ts` (8174a56d). Settings saved
  with the old key still load.
- 2026-11-04: **`docker-compose.re.yml`** (2ad09e48).
  `docker-compose.verticals.yml` runs the same services plus itinera, seeds
  the same three parcels and three sales, and prints a parcel search and a
  comps search to try.
- 2026-11-04: **the `/ws/` and `/api/v1/sse` proxies to ptolemy**, which
  serves neither. They are gone from `deploy/nginx-platform.conf`, `/ws/` from
  `deploy/nginx-verticals.conf`, and `/ws` from the dev server proxy list in
  `vite.config.js`. The `/agora/` websocket proxy is unchanged.
- 2026-09-24: **the public Nominatim fallback in place search.** `geocode`
  in `src/services/geocode.ts` only asks geokode now, so a geokode miss or
  error returns no hits. It sends `limit`, labels hits with geokode's
  `display_name` and takes the hit type from its `kind`.
- 2026-09-23: **notebook JavaScript and map-action cells.** `executeCodeCell`,
  `executeMapAction` and `replayNotebook` in `src/notebooks/runtime.ts`
  (last held at 46750570), the `code` and `map-action` cell types and
  `MapAction` in `src/notebooks/types.ts` (46750570), `recordAction` in
  `src/notebooks/notebookStore.ts` (4feec260), and the + Code and + Map Action
  buttons in `src/notebooks/NotebookPanel.tsx` (25fad70e). Nothing calls
  `setRuntime`, so both cell kinds answered "No runtime available".
- 2026-09-23: **`registerGeoJson`** in `src/duckdb/loaders.ts` (46750570), which
  had no caller.
- 2026-09-23: **`PluginDefinition.category`** in `src/plugins/sdk.ts`
  (2f37b6bd) and the category filter of `getPlugins` in
  `src/plugins/registry.ts` (9a435155), which no caller passed.
- 2026-11-05: `docker-compose.yml` (3355f4b7). Its tiletopia had no
  `TILETOPIA_JWT_SECRET`, so tiletopia's startup check refused to run, and its
  proxy had no `/tiles/` route. `docker-compose.platform.yml` is the local stack.

### Changed

- 2026-12-08: the image overlay converts `.prj` corners with no ballpark operation first,
  through projicio f473b1a with `transform_coordinates_without_ballpark` and
  `missing_grids_at`. Where that raises, it fetches from `/grids/` the grids of the
  operations whose area of use holds a corner, registers the first that loads and converts
  again. A NAD27(76) (EPSG:4608) `.prj` in Ontario places through `ca_nrc_MAY76V20.tif`,
  where it placed with no datum shift. When no listed grid loads, the overlay is not placed
  and the panel names the grids it tried. Where no grid is listed, the corners convert as
  `cs2cs` does, ballpark included. A `+nadgrids=@name` definition whose grid is missing
  converts with no shift and fetches nothing, as `cs2cs` does, where it raised and fetched
  the grid. nginx serves `/grids/` from `/usr/share/proj` with a 404 for a missing grid, and
  the platform and verticals compose files mount the host's `/usr/share/proj` there.
- 2026-11-29: the image overlay converts `.prj` corners through projicio c55522a, which
  answers as `cs2cs` does with PROJ's shipped `proj.ini`. A `.prj` whose only operation
  besides the ballpark one needs a grid, such as NAD27(76) (EPSG:4608), places with no
  datum shift and fetches no grid, where it used to raise and fetch `/grids/`. A
  `+nadgrids` definition with missing grids still raises and fetches them.
- 2026-11-28: the image overlay converts `.prj` corners through projicio 8d06c0e, which
  picks the operation `cs2cs` 9.8.1 picks. A NAD27 `.prj` places with no grid through
  PROJ's Helmert operation, and `/grids/` is fetched only when the transform raises. A
  dropped `.gsb` is used when its file name is one PROJ accepts for a grid whose
  operation covers the corners, and the drop zone says so. A failed conversion reads
  "could not convert the corners from the .prj coordinate system to lon/lat", and a grid
  that could not be loaded is reported with projicio's error.
- 2026-11-06: 3D Tiles layers load with `maximumScreenSpaceError` 24 instead of
  CesiumJS's 16. Untextured primitives without normals are lit from face normals
  taken from screen-space derivatives of the eye position, which draws tiletopia's
  welded IFC tiles shaded instead of flat.
- 2026-11-05: **`TILETOPIA_ION_BASE_URL` is the viewer's origin on every compose
  stack that runs tiletopia.** nginx sends `/api/v1/assets`, `/api/v1/terrain/`,
  `/v1/assets` and `/tiletopia_ion_uploads/` to tiletopia with the path unchanged,
  and the upload location keeps the client's `Host` header with its port.
  `docker-compose.platform.yml` stops on an empty value, so every compose command
  needs it, a bundle's `.env.platform` included. `platform-up.sh` writes
  `http://localhost:5174` when the file has no value, and the platform workflows
  set the same value. The service worker no longer answers navigations under
  `/v1` and `/tiletopia_ion_uploads`.
- 2026-11-04: **draw, measure and annotations share their map code.**
  `useToolClicksMapLibre` and `useToolClicksCesium` bind the click and
  double-click handlers for both tools, and `drawToolClicks` and
  `measureToolClicks` in the stores say what a click does.
  `toolLayersMapLibre.ts` builds the line and vertex features and adds or
  updates a GeoJSON source, `syncAnnotationMarkers` keeps the MapLibre and
  Leaflet annotation markers in step with the store, and the raster and
  toolbox engines share `createWorkerCall` in `src/lib/workerCall.ts`.
- 2026-11-04: **the platform workflows start the stack through one action.**
  platform-e2e, platform-load, platform-panels and platform-sweep call
  `.github/actions/platform-stack-up` with the services to build, start and
  wait for. platform-e2e writes its executor secret to `GITHUB_ENV`, and
  platform-load sets `PTOLEMY_EXTERNAL_DATABASE_URL` for the whole job.
- 2026-11-03: **dependency updates.** maplibre-gl 6.16.0, react and react-dom
  19.3.1, deck.gl 9.4.1, flatgeobuf 4.6.1, pdfjs-dist 6.4.299, @ag-ui/core
  0.0.59, dompurify 3.4.17, biome 2.6.4, playwright 1.64.1, vitest 4.1.12,
  jsdom 30.1.3 and pnpm 11.28.10. vite is 6.4.5, which keeps the 6.4.4 security
  update.
- 2026-10-28: **source-map-js is 1.2.2**, a lockfile change only.
- 2026-09-24: **geokode serves a prebuilt index.** The platform, re and
  verticals compose files run a one-shot `geokode-index` service that runs
  `geokode build` into the `geokode-index` volume, and `geokode` waits for it
  and runs `serve --index`. Both use the `geokode-platform:latest` image that
  `geokode` builds. The platform index takes addresses from
  `data/region.osm.pbf`, the re and verticals indexes from
  `data/addresses.csv`. docker-compose.release.yml still pins geokode v0.3.1,
  which only has `serve --data`.
- 2026-09-23: **a locked model shows as locked.** When `GET /agent/models`
  reports `locked: true`, the Settings model picker is disabled, says the
  model is fixed on this deployment, and never sends `PUT /agent/model`.
- 2026-09-23: **no action parameter is called `name`.** viewer_control spends
  `name` on the action itself, so a layer, feed, watch or table name sent as a
  plain field replaced the action name and the viewer answered "There is no
  viewer action named Soils". The parameter is now `layer_name` on
  data.import_url, data.add_geojson, data.add_service and data.add_tileset,
  `feed_name` on live.create_feed, `watch_name` on live.watch_region and
  `table_name` on sql.attach_url. A catalogue test refuses `action`, `name`
  and `args` as parameter names.
- 2026-09-19: **the viewer image starts without its compose neighbours.** The
  Dockerfile's nginx resolved `tiletopia` and `geolang` at startup, so the image
  exited on any host where those names do not exist, Fargate included. The
  upstreams now resolve per request through Docker's DNS, the dev compose
  keeps its `/api/` and `/agent/` proxying, and the platform compose still
  mounts its own config over this one.
- 2026-09-16: **the public docs say what the code does.** Corrected the
  Space-Time analysis count (eight, and the Geofences panel feeds one of them),
  deck.gl's place as a MapLibre overlay rather than a viewer, the ISODATA
  option, sketching's disabled tools, the unit test count, the QGIS algorithm
  count, and geocoding's geokode-first path. Dropped the `.env.example`,
  `VITE_*` and `geodukt import` setup steps from the logistics and real-estate
  pages, none of which exist, and pointed duckdb-wasm.md at the files that do.
  On platform.html: 23 modules rather than 22, the viewer draws only the
  agent's map spec, interiora does no BLE or WiFi scanning, panoptes has no
  land cover weights and no object detection command, there is no hosted plan,
  and the one-command deploy is the release bundle's five.

- 2026-09-16: **maplibre-gl 6.10 and deck.gl 9.4, with the interleaved overlay
  from `@deck.gl/maplibre`.** The 5.x patch that stopped an aborted raster tile
  load from stalling the image queue shipped upstream in 6.4.0, so `patches/`
  is gone. `MapLibreOverlay` keeps its Deck private, so the registry holds the
  overlay and the feature picker calls `overlay.pickObject`. maplibre 6 has no
  default export and no UMD bundle: every `maplibregl` import is a namespace
  import, and the exported map and story pages load `maplibre-gl.mjs` from a
  module script. maplibre looks for its worker beside its own module url, so
  every map now calls `setWorkerUrl` with the worker chunk Vite emits.

- 2026-09-01: **the dataset argument of `dataset.draw_branch` and
  `scenario.compare` is described as the name `dataset.list` spells, or the
  id.** "Dataset id or name" had Qwen3.5 inventing `road_network` for Road
  Network, which the resolver refuses.
- 2026-09-01: **the travel-time bands default is `5,10,15`, no spaces, and the
  parameter says so.** The example `"5, 10, 15"` had both local models
  writing `10, 20` for a list the person typed as `10,20`.

### Fixed

- 2026-09-23: **a text column with many values shades by category.**
  `layers.shade_by NAME` on 50 European countries answered "NAME has too few
  distinct values" because categorized (unique values) symbology stopped at 12
  values. It now gives every distinct value a category, and the 12 palette
  colours repeat past 12. A refusal names the missing column, the single value
  a column holds, or that it holds no text or numbers. A ui_spec `shade_by`
  that cannot apply shows a "Layer drawn in one colour" notification with that
  reason instead of drawing one colour silently. The `layers.shade_by`
  description names choropleth (graduated) for numbers and categorized
  (unique values) for text.
- 2026-09-20: **Toronto parcels never read the Monaco demo sales.** The comps
  panel paired every parcels dataset with `demo_sales`, so a Toronto parcel
  searched sales seeded in Monaco. Each parcels dataset now has its own sales
  partner, `sales` for `parcels` and `demo_sales` for `demo_parcels`, and the
  panel names the missing partner when there is none.
- 2026-09-20: **a parcel search shows every match.** The Parcels panel asked
  for one result and rendered it as the answer, so "100 Queen St W" came back
  as 1100 Queen St W with nothing to say other parcels had matched. It now
  fetches ten, lists address and APN per row when more than one comes back,
  and puts an exact match of what was typed first. Picking a row flies to that
  parcel, draws it and feeds the selection, the same as a single hit does.
- 2026-09-20: **the Parcels panel stops inventing fields.** A parcel with no
  `flood_zone` was shown as a green "Zone X" badge, which claims minimal flood
  hazard for data that has no flood field at all, and the 498,469 Toronto
  parcels have none. The Flood Zone section is gone when the field is absent,
  the owner line is gone when there is no owner, and the Valuation section is
  gone when neither assessed nor market value is present instead of printing
  two dashes.
- 2026-09-20: **a comps search with no sales says so.** The form sat
  unchanged, so an empty result read as a panel that had not run. It now
  prints one line naming the radius and period it searched.
- 2026-09-20: **the Data Sources panel minimizes.** Its tab strip is laid out
  with an inline `display: flex`, which beat the class rule that hides a
  minimized card's body, so the chevron flipped and nothing rolled up. The
  rule now wins over inline styles for every panel.
- 2026-09-20: **a chat map result no longer wipes the layers on the map.** A
  result drew its layers by replacing the whole list, so an uploaded census
  layer vanished the moment a trade area came back. The other layers now stay
  in the list, switched off so the result reads alone, and a result drawn
  again replaces its own earlier layer by file name.
- 2026-09-20: **an imported file frames itself.** Adding a layer reframed the
  view to every agent layer at once, so a file dropped while a layer from
  another region was on the map fitted the whole globe and looked like a
  failed import. The store now records the added layer's own box and the
  three renderers fit that. An import whose box is already inside the current
  view leaves the camera where it is, so dropping five files over the area you
  are working on does not jump five times.

### Added

- 2026-09-23: **site weights and a site report.** The real-estate plugin's
  Sites tab ranks the sites of the newest `score_sites` or `trade_area` layer,
  or the deal's shortlisted ones, with a weight slider per criterion that
  re-ranks them in the browser. Its Site report button saves a PDF with the
  map on screen, the ranking, the trade area figures and the comparable sales
  the Comps tab found.
- 2026-09-23: **a deal per project.** The real-estate plugin's Deal tab keeps
  a named deal with a status (prospecting, shortlisted, letter of intent,
  closed, dropped), a shortlist of parcels taken from the Parcels tab's
  selection, and the live map comment threads it cites by id. It is the
  project snapshot's `deal` field, so it saves to ptolemy with the map,
  travels in a `.viewtopia.json` file and comes back on reload.

- 2026-09-20: **the chat starts a live map.** `live.start` creates a live map
  with a name and joins it, what the toolbar's Live control does on Start,
  so "create a live session" no longer has the model guessing an action name.
  `history.show_live` now says it returns from a past moment and is not for
  starting a live map, which "set map to live" was landing on.
- 2026-09-20: **the chat opens panels.** `panel.open` takes any panel id the
  toolbar's buttons or menus open (the catalogue lists each with its label,
  Layers, Legend and Settings included) or a plugin id, and
  `panel.close` closes the open one, so "open the data sources panel" works
  from the chat. In chat-only mode a panel the chat opens is drawn even
  though the toolbars stay hidden, so the older viewshed and measure commands
  open their panels there too instead of posting that chat mode does not
  show them.
- 2026-09-20: **real Toronto parcels and census areas in ptolemy.**
  `scripts/load-toronto.py` downloads the city's property boundaries, address
  points and zoning by-law areas plus StatCan's 2021 dissemination areas and
  profile, joins an address and a zone onto each parcel, and imports them as
  `parcels` and `toronto_census_da`. The real-estate panel now looks for
  `parcels` before `demo_parcels`, so loading the city shadows the demo set
  without deleting it. Sales stay demo data because Ontario publishes no sale
  records as open data.
- 2026-09-20: **an imported file also reaches the agent's upload store.** Every
  `.geojson`, `.json`, `.gpkg`, `.zip` and `.csv` the viewer imports is posted
  to `/agent/upload` alongside the browser layer, with the active chat
  session's sibyl thread id when it has one, so the chat's tools can name the
  file. Signed-out imports send nothing, and a refused upload only warns on the
  console.

- 2026-09-16: **a release bundle that runs the platform from published
  images.** `docker-compose.release.yml` resets every `build:` in the platform
  file to a `ghcr.io/geolang/*` tag and repoints the two `../geolang/.env`
  entries at `./geolang.env`, and the release workflow packs it with
  `deploy/`, the fetch and seed scripts, two env examples and a README as
  `geolang-platform-<tag>.tar.gz`. The release job now filters the artifact
  download, which the docker job's `*.dockerbuild` record used to fail.

- 2026-09-07: **the Analysis tab gains Geofence Crossings, and Network Metrics
  draws its graph.** Crossings mark who entered or left which fence and when.
  Nodes sit on each entity's last fix, sized by degree, with a line per link.

- 2026-08-31: **chat can create a region watch.** `live.watch_region` takes a
  layer, a reducer, an interval and an optional threshold, and reads its
  region from a bbox argument, else the drawn polygon, else the current view.
  No webhook arguments: the panel keeps those.

### Fixed

- 2026-08-31: **every url-taking action refuses anything but an absolute http
  or https url** (`data.import_url`, `data.add_tileset`, `data.add_service`,
  `sql.attach_url`, and the stac actions' catalog url). A caller reaching the
  action registry without geolang's viewer_control can no longer hand them
  `javascript:`, `data:`, `file:` or a path on the app's own origin.

### Removed

- 2026-09-07: **the Space-Time store's case and alert slices.** `Case`,
  `CaseNote`, `CasePhase` and `Alert` had store actions and no UI. Owner call:
  no case management in the movement cube.

- 2026-08-30: **LiveKit voice and video are gone.** The Collaboration panel's
  Voice & Video block, `src/store/livekit.ts`, the `livekitUrl` setting and its
  Settings input, and the `livekit-client` dependency are deleted. Joining a
  call always needed a token from a broker nobody ships, so the block only ever
  appeared for an operator who had already built one. The room itself is
  untouched: presence and chat still run over tiletopia's
  `/api/v1/realtime/{room}` relay. A `livekitUrl` left in a browser's persisted
  settings is ignored, since the store merges persisted state field by field
  and nothing reads that key now.

### Changed

- 2026-08-29: **`platform-up.sh` starts the speech service by itself.** It
  adds `--profile speech` when the Aavaaz checkout at `../../Aavaaz/aavaaz`
  and an NVIDIA GPU are both present, and says which one is missing when they
  are not. `aavaaz` still sits behind the `speech` profile, so a plain
  `docker compose up` skips it. The mic still waits on `/speech/health`.
- DESIGN_TODO brought current 2026-08-28: dropped shipped chat-only phases 2
  and 3, the voice leftover that pointed at a closed P0 item 8, Collecta
  Ptolemy as a gap, GeoGit GeoJSON-without-geometry, the duplicate native
  vector-to-3D-Tiles row, and the tiletopia mesh tiling leftovers now built.

### Fixed

- 2026-08-30: **the globe goes back to a vector basemap after a raster one.**
  `patches/maplibre-gl@5.24.0.patch` backports the upstream fix: a raster tile
  whose `loadTile` resumed after `setStyle` aborted it queued an image request
  with no `AbortController`, and `processQueue` then threw on
  `abortController.signal`, stalling the queue so the new style's sprite never
  loaded and `map.loaded()` stayed false. The patch reads the tile's controller
  before the `transformRequest` await and drops a controller-less queue item.
  Drop it when a maplibre release carries "Let an abort reach an image or raster
  tile load that is still awaiting its `transformRequest`".
- 2026-08-29: **a draw or measure tool can be put down.** Closing its panel
  disarms it, and Escape disarms an armed tool first and closes the panel on
  the next press. Before, the only way out of a tool armed by its letter key
  was the same key again, and the map kept drawing with the panel gone.

### Added

- 2026-08-30: **the viewer half of region watch.** A Region Watch panel lists
  the live document's watches with their layer, reducer, interval, threshold,
  last value and time, the run that crossed the threshold and the last error,
  deletes one with the edit role, and creates one from a polygon in the draw
  store over a layer picked from `/plumb/layers`. `src/live/watchState.ts` holds
  what the `watches` and `watchReading` frames carry, keyed by watch, with the
  newest `MAX_READINGS_KEPT` readings each; `liveStore` routes both frames there
  the way it routes `readings` and `assets`, and clears them on connect and
  disconnect. Picking a watch reads the readings agora kept over
  `GET /documents/{id}/watches/{watchId}/readings?since=`. Every region is
  outlined on the MapLibre globe from the same store, so a view-role member and
  a share link guest see it without anything being written to the document.

- 2026-08-30: **`docs/verticals-setup.md` says what each vertical plugin needs
  before it draws anything.** One section per plugin with the dataset name
  `discoverBranch` matches, the geometry it wants, the API row fields and the
  free-form `properties` keys the panel reads, and every settings key with its
  default and whether any code reads it. Fourteen of the eighteen declared
  settings keys are read by nothing, which the page now says per key. The seven
  unconfigured panel states name their dataset and link their section through
  `missingDatasetMessage`, so the doc path lives in one place, and a unit test
  reads the page to check every dataset constant, settings key and section
  anchor still resolves.

- 2026-08-29: **chat actions are tested with no model on the line.** 19 e2e
  tests drive every view action on both tabs and assert on the live renderer
  (`chat-actions-tabs`), pin that a replay click moves the map without a new
  chat line and that tab, renderer, basemap and chat pane survive a reload
  (`chat-replay-persistence`), and list then act by name for live maps,
  projects and dataset branches (`chat-list-then-act`). Unit tables cover
  every action that can be asked for the state it already has, which is now an
  `ActionError` everywhere, and every argument shape models have sent. geolang
  gained `viewer_runner --record`/`--replay` and a replay test as a CI gate.
- 2026-08-29: **the chat says live map, not live document,** matching the UI.
  `live.join` takes `map`, `live.leave` names the map it left and no longer
  asks first, since the Leave button does not either. A replay click on a
  destructive action counts as its confirmation, so history clicks stop
  stacking "Reply yes" notices. `renderer.set` and `view.set_tab` say that
  leaflet means the map tab.

- 2026-08-28: **Settings holds several cloud APIs and several local models.**
  Each provider is a named base URL with its own key (cloud) or none (local)
  and a comma-separated model list. You switch by picking a model; Add Cloud
  API / Add Local saves another provider without replacing the others. Keys
  stay on sibyl, never in localStorage. A switch still applies to new
  messages only.

- 2026-08-26: **dictating a run of prompts takes one click.** The mic stays
  connected across a send: `handleSend` marks what has been said so far and
  keeps listening, so the next sentence needs no second click.
  `src/speech/segments.ts` gains the watermark that does it, without which the
  ten segments the server keeps resending would walk back into the box after
  every send. Enter sends from anywhere, since a live mic leaves the cursor
  outside the input, and `useKeyboardShortcuts` now stands aside for a focused
  button or link so Enter does not both press it and send.
- 2026-08-26: **the recogniser is told what is on the map.** `src/speech/biasing.ts`
  builds WhisperLive's `initial_prompt` from the project, live document and
  layer names, deduplicated, skipping names that bias nothing ("Layer",
  "untitled", bare numbers) and stopping on a whole name before Whisper's
  224-token prompt window. So "Thames" comes back spelled the way the map
  spells it.

### Changed

- 2026-08-27: **an analysis result is an ordinary layer.** `analysis.viewshed`,
  `analysis.flood` and `analysis.cross_section`, and the Viewshed, Flood, Cross
  Section, Terrain Profile and Terrain Analysis panels, all draw through
  `addGeoJsonLayer` as "Viewshed", "Flood", "Cross section", "Terrain profile"
  and "Contours", so the layer panel and the chat's `layers.*` actions can hide,
  fade, reorder and remove them; before, they went straight to the renderer and
  nothing could reach them.
  `LayerOptions` gains `name` and `fit`, and neither the flood nor a profile
  line frames, since both are computed over the view framing would move.
  Taking a result off through the layer panel now also clears the reading the
  Viewshed and Flood panels report, which would otherwise describe a layer
  nobody can see. `src/features/terrain/resultLayer.ts`,
  `src/viewer/renderGeoJson.ts` and `addMapGeoJson` are gone with their last
  callers. The Terrain Analysis panel's draped raster is the one result the
  panel still owns outright.
- 2026-08-27: `tests/unit/fixtures/viewer-snapshot.json` holds the state the
  viewer sends, beside the action catalogue, so geolang's viewer evals copy
  both rather than keeping a hand-written state that drifts from the real shape.
  Rewrite it with `UPDATE_VIEWER_SNAPSHOT=1`.
- 2026-08-26: `b` no longer toggles the chat. It is `ctrl+b`, which was already
  bound to the same thing.

### Fixed

- 2026-08-27: **a layer removed while the MapLibre style was still loading came
  off the store and stayed on the map.** The effect that draws agent layers can
  only wait for a `load` event that has already fired, and the settled-style
  check re-applied when a layer was missing from the map but never when one was
  left over. It now compares both ways, so the removal lands on the next idle.
  Reached by any `layers.remove` or panel close that happens mid-load.
- 2026-08-26: an action argument wrapped in its own parameter name is read
  rather than refused. Small models send `{"basemap": {"basemap": "satellite"}}`
  where the action takes a string, and `basemap.set` answered `basemap must be a
  string`. `coerceArguments` now unwraps a single-key object whose key is the
  parameter's own name, for scalar parameters only, so an object parameter
  holding a same-named key is untouched. Every action gets this, not just
  `basemap.set`.

### Added

- 2026-08-26: **the dictation path checked against the real speech service.**
  `tests/e2e/dictation-live.spec.js` and `playwright.dictation-live.config.js`
  drive a headless chromium whose microphone is `tests/fixtures/fly-to-paris.wav`
  against a stack running the `speech` profile, mint a platform token into
  `viewtopia_auth`, and expect the spoken words in the chat input. This settles
  what the scripted socket in `dictation.spec.js` cannot: chrome accepting the
  101 with `Sec-WebSocket-Protocol: bearer`, and `AudioContext` at 16 kHz taking
  the mic stream. `large-v3-turbo` downloads on the first connection and the
  download stops when that client goes away, so warm the model with one
  long-lived connection before the run.

- 2026-08-26: **the analysis, simulate and data panels answer in the chat.**
  `src/actions/` grew from 25 to 41 named actions. `terrain.ts` adds
  `analysis.viewshed`, `analysis.flood`, `analysis.terrain_profile` and
  `analysis.cross_section`, `scene.ts` adds `scene.shadows`, `scene.clipping`,
  `analysis.travel_time` and `analysis.spatial_stats`, and `data.ts` adds
  `data.import_url`, `data.add_service`, `data.export`, `stac.search`,
  `stac.add_asset`, `sql.query`, `sql.to_layer` and `sql.attach_url`. Each is
  the same function the panel calls, so the Viewshed, Flood, Terrain Profile,
  Cross Section, Shadows, Clipping, Travel Time, Spatial Stats, Data Sources
  and STAC panels lost their inline copies to `src/features/terrain/`,
  `src/features/scene/`, `src/features/analysis/`,
  `src/features/dataSources/` and `src/features/stac/`. Viewshed now draws on
  MapLibre too, which chat mode ships with. The profile, cross section, STAC
  search and SQL query actions read their result back to the model. Unit
  tests per module and three chat-mode e2e specs cover them.
- 2026-08-25: **the chat takes dictation.** A mic button beside the send button
  streams the microphone to a WhisperLive server and the transcript into the
  input as you speak, a second click stops it, the text stays for editing and
  Enter sends. `src/speech/` holds the client: the WhisperLive handshake over
  `ws://<host>/speech/`, an AudioWorklet posting 16 kHz float32 frames, the
  server's segment windows merged by start time, `END_OF_AUDIO` on stop. The
  server is the Aavaaz GPU image as the `aavaaz` compose service behind the
  `speech` profile (`SPEECH_MODEL`, default `large-v3-turbo`), and the button
  is offered only when `/speech/health` answers. `tests/e2e/dictation.spec.js`
  drives it against a scripted server and Chromium's fake microphone. Since
  2026-08-26 the socket is not open: the browser offers the platform JWT as
  `['bearer', token]` subprotocols and Aavaaz verifies it on the handshake
  with `AAVAAZ_JWT_SECRET`, set from `PLATFORM_JWT_SECRET` in compose.
- 2026-08-25: **the chat runs the viewer on its own, and `?mode=chat` leaves it
  as the only control**. `src/actions/` holds 25 named actions with typed
  parameters, from `camera.fly_to` and `layers.set_visible` through
  `project.open`, `live.set_asset_rule`, `history.show_at` and
  `scenario.compare`, each registered by its domain module and each the same
  function the panel offering that capability calls, so the Scenario panel's
  compare logic now sits in `src/features/scenario/compare.ts`, the asset rule
  write in `src/live/assetRule.ts` and the scrubber's fetch in
  `src/live/assetHistory.ts`. A layer, project, feed, dataset or branch argument
  is an id or a name, resolved by exact id, exact name, then a unique
  case-insensitive substring, and an ambiguous name comes back naming the
  candidates. Every chat message carries `buildViewerSnapshot()` and
  `actionCatalogue()` as the AG-UI run state, so the model is told the camera,
  renderer, basemap, up to 50 layers, project, live document, asset rule and
  picked feature, and it answers with `viewer_control(action='run', name,
  args)`. A destructive action asks for a confirming reply in the chat before it
  runs, and a read action's answer goes back as a follow-up turn, at most two per
  prompt. In chat mode the header, dock, toolbars and overlays are not rendered,
  a floating "Exit chat mode" button sits over the map, entering posts one
  message listing what still needs the mouse, and a command that only opens a
  panel says which panel it would have opened. `tests/unit/actions-*.test.ts`
  and the deterministic `tests/e2e/chat-mode.spec.js` cover it with no model in
  the loop.
- 2026-08-25: **a scenario branch is compared against its base, side by side**.
  A Scenario panel picks a ptolemy dataset, a base branch and a scenario branch,
  makes a new scenario from the base where there is none, and draws each branch
  as its own layer in the split view: the base in the left pane, the scenario in
  the right, because a pane now carries a list of layer ids it leaves out and
  all three agent-layer hooks skip them. Each side shows its feature count and
  the area of the union of buffers around its features, from
  `GET /api/v1/branches/{id}/analytics/coverage?distance=`, with the difference
  as a signed area and percentage. Recompute re-reads both branches after an
  edit in the Dataset Editor, and Stop comparing takes both layers off and puts
  the split view back. Either side may name a past moment, which draws that
  branch through `/features/at`. `tests/e2e/digital-twin-scenario.spec.js`
  drives the whole path against the platform stack.
- 2026-08-25: **a scrubber shows every asset as it was at a past moment**. A
  live map carrying an asset rule grows a bar along the bottom: a window of 1h
  to 30d, a slider over it, a box taking an exact time, and a Live button. A
  drag or a keystroke settles for 200 ms, then asks
  `GET /agora/documents/{id}/assets/at?t=`, and the answer goes to the asset
  store beside the live state rather than over it, so the 2D layer, the tileset
  style and the inspector all paint that moment while readings keep arriving
  underneath and Live goes back to them with no request. An answer to a moment
  that is no longer the one asked for is dropped, so a slow one cannot win.
- 2026-08-25: **a 3D tileset is a layer of the map, and the asset rule colours
  its tile features**. Add to globe in the Assets panel, the agent's
  `load_tileset` and a live document all go through one layer store, so the
  model gets a Layers panel row with a switch and a remove, and every member of
  a live map loads the same tileset.json for themselves rather than one browser
  holding a primitive nobody else has. The asset rule accepts a tileset layer:
  it becomes a `Cesium3DTileStyle` with one colour condition per asset the
  readings store knows, matched on the tile feature's `asset_id`, and the
  tileset's own style comes back when the rule goes. Clicking a tile feature
  with Inspect on shows the ptolemy asset's attributes under the tile's own and
  the same live readings the 2D pick shows, because both key on `asset_id`.
  `scripts/seed-twin.mjs` takes a tileset url and the ids the tiles carry, and
  `tests/e2e/digital-twin-3d.spec.js` drives the whole path from an IFC of
  twelve boxes.
- 2026-08-25: **live asset readings recolour the map and fill the inspector**.
  The share dialog of a live map grows a Feeds section: an editor creates a feed
  with a name and an expected interval, copies the token it answers with once,
  and a producer sends `readings` frames into `/agora/feeds/ws` with it. Agora
  fans each reading out over the document websocket, and the browser holds them
  outside the document, so nothing about a reading is an op. An "Asset rule"
  form saves one `assets/rule` op naming the asset layer, the reading kind,
  breakpoints as `value:color`, and a default and offline colour, and the
  matching features on the 2D map take the colour of the last breakpoint at or
  below their latest reading, the offline colour once agora has missed three
  intervals from that asset. Clicking one with Inspect on shows every kind's
  latest value with its time, and whether the asset is online, following the
  feed without a second click. `scripts/seed-twin.mjs` writes the twelve-asset
  demo (ptolemy dataset, live document, layer, rule and feed) and
  `tests/e2e/digital-twin.spec.js` drives it from a node producer.
- 2026-08-25: **field data publishes into a ptolemy dataset from the Field Data
  panel**. Publish, next to the form picker, posts to collecta's
  `/collecta/api/v1/forms/{id}/publish`, then draws the dataset branch it
  answers with as the `ptolemy-branch-{id}` layer, so the submissions are on
  the globe as ptolemy features under their own submission ids. The
  notification says how many were published and how many were already there,
  and the button stays for a repeat publish, which writes only what is new.
  A refusal from collecta or ptolemy is shown as its own message.
- 2026-08-25: **a feature's geometry is editable at the vertex, and no WKB type
  keeps a feature out of the editor**. Selecting a feature in the Dataset
  Editor and pressing "Edit vertices" puts a draggable handle on every vertex,
  on both MapLibre and Cesium, and each released drag queues one update against
  the version the row was opened at, so a corner moves without redrawing the
  shape. Moving a polygon ring's first vertex moves its closing vertex with it,
  and a position that carried an elevation keeps it. The WKB codec now reads
  ISO Z, M and ZM type codes, the EWKB flag bits, an embedded SRID and
  GeometryCollection, keeping Z as the third ordinate and dropping M, and
  writes Z back for a geometry that has it. Features in those forms used to
  decode as null, which left them unselectable and unredrawable.
- 2026-08-25: **a project's datasets are managed from the Project menu**.
  Manage Datasets, shown to editors and owners, lists every readable dataset
  with Attach on the ones in no project and Detach on the ones in this one,
  over ptolemy's `PUT`/`DELETE /api/v1/datasets/{id}/project`. Attaching makes
  the dataset private to the project's members, detaching leaves it private,
  and a refusal is shown as a notification with the modal still open.

- 2026-08-24: **the Space-Time panel grew its GeoTime core**. A cube view
  toggle pitches the map so time reads as height over the existing
  elevation-equals-time deck.gl layers, with a sweep plane at the playhead,
  ground-projected track shadows, and a trail window that now actually
  filters (the control existed and did nothing). CSV import downsamples
  above 100k track points by uniform stride, keeping each track's endpoint,
  and says how much it dropped. The seven Analysis buttons run their
  already-written algorithms for real through a worker (colocation,
  pattern-of-life with anomalies, network metrics, behavioral clustering,
  predictive location, data quality, and new co-travel detection built on
  sustained colocation runs), each drawing into the cube and map plus a
  result list. The Entity Resolution button is gone, nothing implements it.
  Ontology, CDR import, classification, RBAC, geofencing UI and case
  management stay not implemented and the README/FEATURES say so plainly.

### Changed

- 2026-08-26: **sibyl's key and model variables are renamed.** The compose files
  pass `SIBYL_CLOUD_API_KEY` instead of `XAI_API_KEY`. The platform compose no
  longer lists `SIBYL_API_BASE`, `SIBYL_MODEL` or `SIBYL_THINKING` under
  `environment`: every `SIBYL_CLOUD_*` and `SIBYL_LOCAL_*` value now comes from
  `geolang/.env` through `env_file`, because an `environment` entry, even an
  empty one, hides the file's value. The
  platform E2E and sweep workflows write the `XAI_API_KEY` secret into
  `geolang/.env` as `SIBYL_CLOUD_API_KEY` and no longer write `OPENAI_API_KEY`.
- 2026-08-25: **the 3D and 2D tabs switch the highlighted split pane.** The
  viewer pane shows Leaflet in its own quadrant instead of collapsing the grid,
  a compare pane swaps to Leaflet and back to the globe it drew, the tab bar
  reads whichever pane is highlighted, and the Split View panel's "only on the
  3D tab" notice is gone. `tests/e2e/split-pane-tabs.spec.js` covers it.
- 2026-08-24: **a plan run names the chat session its report goes to**. The
  approve button's `run_workflow` call sends the viewer session's sibyl id as
  `thread_id`, so geolang appends the run report to that session and to no
  other. Before this geolang wrote to whichever sibyl session was active
  process-wide, which is how another caller's upload notes ended up in a
  person's chat.

- 2026-08-24: **a service that is down says which one it is**. The header names
  every platform service whose health probe went unanswered, one line per
  service in the sync popover and a "<service> is unreachable" wherever a
  ptolemy, tiletopia, agora or agent call fails with no reply or a gateway
  status. A layer whose tiles fail shows the reason on its own row in the
  Layers, Data Sources and tileset lists with a Retry that asks for the tiles
  again where the user already is. An edit the server refuses is shown once and
  dropped from the sync queue instead of being retried against a branch the
  user cannot write. `tests/e2e/backend-absent.spec.js` proves all of it in the
  browser with every backend prefix answered by the test: boot with four
  services down, an XYZ layer answering 503 and recovering on Retry, a commit
  answered 403, and a chat send with the agent gone. DESIGN.md now says which
  service answers for each layer type.

- 2026-08-24: **approving a plan records the approval before it runs**. The
  approve button posts the plan's own manifest to `/agent/workflow/approve`
  first, which is the only record geolang has that a person agreed, and only
  then to `run_workflow`, which now refuses a manifest without one. A refused
  approval shows its reason in the panel, runs nothing, and leaves the button
  pressable.

- 2026-08-24: **the platform e2e runs a real agent tool and draws its output**.
  `tests/e2e/agent-tool-run.spec.js` posts an inline point FeatureCollection to
  `/agent/upload`, calls `POST /agent/tools/voronoi` over the same nginx proxy
  the viewer uses, and asserts the run answers a result rather than a `❌`
  string. The GPKG the tool names is then replayed through chat history, so
  `renderUISpec` fetches it from the real `/agent/geojson/<file>` route with no
  mock, and the test reads the MapLibre source back to check the four cells and
  their labels are the tool's own. The tool call and the browser share one token
  `sub`, because geolang scopes an output file to its caller. No LLM is
  involved, so this costs nothing to run.

- 2026-08-23: **a geometry edit commits like an attribute edit**. The Dataset
  Editor's Redraw geometry button arms the Draw machinery in the selected
  feature's shape family, and the finished shape replaces the feature's
  geometry through the same queue, three-way merge and
  `POST /branches/{id}/commit` as a property edit, with the geometry treated as
  one value in a conflict. A single shape replacing a Multi geometry keeps the
  Multi type. The Draw panel gets a Save to dataset section that commits every
  drawn shape as an insert with a client-minted feature id, and a circle goes
  as its center point carrying `_radius_m`. `wkb.ts` now codes all six 2D WKB
  types both ways, so line features list with a drawable geometry instead of
  none.

- 2026-08-23: **a large vector file is tiled on the server instead of parsed in
  the tab**. A dropped or browsed `.geojson`, `.fgb` or `.csv` over 50 MB, and a
  `.geojson.gz` at any size, is offered to tiletopia's tileset builder rather
  than read into a FeatureCollection: the file is uploaded with a progress bar,
  the build is polled until it is ready or failed, and a failure shows the tail
  of tippecanoe's stderr. A ready archive becomes a vector tile layer reading
  its TileJSON at `/martin/{source}`, styled per source layer across the three
  geometry kinds, and it rides the project snapshot like every other layer. A
  smaller file that the builder can read is offered the same route as a second
  option after it imports. Only the MapLibre renderer draws these, the same as
  PMTiles. The Layers panel lists the archives with their status and build date,
  adds one as a layer, and deletes one behind a confirmation. nginx routes
  `/martin/*` to tiletopia and takes tileset uploads up to 4 GB, and the map
  puts the platform bearer on its `/martin` requests.

- 2026-08-23: **the share dialog can email an invite link**. It reads
  `GET /api/v1/capabilities` when it opens and shows an "Email the link to"
  field only where ptolemy reports a relay. The address goes with the
  create-invitation call, and the dialog says the invite was emailed or names
  the relay's refusal, leaving the link to copy either way.

- 2026-08-23: **a first run says where to start**. A profile that has imported
  nothing, opened no project and joined no live session gets a panel on the map
  naming those three entry actions. Doing any one of them retires it, as does
  the Got it button, under the `viewtopia-first-run` localStorage key. The
  panel also carries the demo-dataset-and-tour offer, and the separate
  WelcomeCard strip that used to make it is deleted, so a fresh profile sees
  one first-run surface instead of two.

- 2026-08-23: **a project's map lives on the server**. The snapshot
  `serializeProject` builds goes to ptolemy under the project's `map` state key,
  debounced four seconds behind any change to the renderer, basemap, layers,
  split view or camera, and is read back on project switch and on sign-in.
  IndexedDB `projectMaps` stays as the offline cache: the newer `savedAt` of the
  two wins, and a save the network refused goes out again on the next change,
  the next project switch, or the browser's `online` event. Opening a project
  over a live MapLibre map now moves that map, which it did not do before:
  MapLibre reads the shared camera when it is built and never again.

- 2026-08-23: **overlay bitmaps travel with the project**. A draped image is
  uploaded as a ptolemy project attachment and the snapshot names the
  attachment, so a member who has never seen the picture draws it instead of
  skipping the overlay. IndexedDB `overlayImages` stays the local cache and is
  still what a project saved to a file relies on.

- 2026-08-23: **a dashboard belongs to a project**. The dashboards store reads
  and writes the project's `dashboards` state key rather than the
  `viewtopia_dashboards` localStorage key, so every member sees the same ones.
  Dashboards already in that key move into the first project opened after this
  and the key is dropped. With no project open there is nowhere to put a
  dashboard, so the edit is refused rather than held in a browser that would
  lose it.

- 2026-08-23: **escape closes popups in full screen on chromium**. Entering
  full screen locks the Escape key through the keyboard lock api, so one press
  closes an open menu or dialog instead of leaving full screen, and leaving
  full screen takes press-and-hold Escape or the header button. Browsers
  without the api keep the native behavior.

- 2026-08-23: **comments pin to the map**. "Comment here" in the map context
  menu, offered in a live edit session, composes a comment at the clicked point
  and marks its anchor `placed`. Placed unresolved threads draw as pins over
  all three renderers through one projected overlay, and clicking a pin opens
  the thread in a floating box sharing the side panel's thread component, so
  replies, mentions, resolve and copy-link behave identically. Resolving
  removes the pin. Camera-anchored comments keep their fly-to behavior and
  never pin.

- 2026-08-23: **one real editing path against a ptolemy branch**. A new Dataset
  Editor panel picks a dataset and branch, lists the branch's features, and
  edits one feature's properties. Each edit queues an op that the sync engine
  commits as `POST /branches/{id}/commit` with an `update`, authenticated like
  every other client call. Values keep the JSON type they had, so a number
  edited in place does not come back a string. Before this the sync engine sent
  `PUT /features/{id}` with no bearer to a route ptolemy has never had, so
  nothing it queued could reach the server and the three-way merge, which ran
  only after a successful read, had never run at all. The draw store no longer
  queues: a drawn shape has no dataset behind it.

- 2026-08-23: **a replayed chat map says why a layer is missing**. geolang
  resolves a layer under the caller's own outputs directory, so opening an old
  chat message as a different account returned 404 and the viewer reported the
  same red "Could not load N layers" it shows for a broken request. A 404 now
  says the files are not in this workspace and that analysis outputs belong to
  the account that ran them.

- 2026-08-23: **a live map started inside a project is linked to it**.
  `createLiveDocument` sent `project_id` where agora reads `projectId`, so the
  key was dropped and every session started from the UI was created unlinked
  with a 201. Project members could not reach it, and the Live picker did not
  list it for them either, which is fixed on agora's side.

- 2026-08-23: **annotations work on the 2D Map tab**. `useAnnotationsLeaflet`
  draws the same dot and label the globe renderers use, through a leaflet
  divIcon carrying the shared marker element, and binds click-to-place with a
  crosshair over the container. The panel no longer refuses with "Click to
  place needs the 3D globe", and a placement armed on the globe tab stays armed
  across a switch to 2D.

- 2026-08-23: **offline conflict resolution runs end to end**. Editing a
  feature's properties queues an `update` op keyed on the feature id, so repeat
  edits collapse into one op whose base stays at the state of the last sync. On
  sync that op fetches the server's version and runs the three-way merge:
  changes to different properties merge and go out as one PUT, and
  same-property changes on both sides leave the op queued and land in
  `conflicts` without burning a retry attempt. The sync indicator then offers
  "Resolve Conflicts", which opens `ConflictResolver` with both values side by
  side. Picking a side rewrites the queued op with the server version as its
  new base and syncs, so the retry merges cleanly. What was sent is written to
  the local features store as the base for the next edit, and the server
  receives only `properties` and `geometry`, not the merge bookkeeping.

- 2026-08-21: Space-Time docs name the four panel surfaces that work
  (entities, CSV ingest, track player, manual links). FEATURES.md, README
  and docs/index.html no longer list colocation, classification, RBAC or
  the rest of the 31-row table.
- 2026-08-15: each agent run sends the sibyl session id as the AG-UI
  `threadId`, so two tabs keep separate histories instead of sharing one
  server-side active session.

### Fixed

- 2026-08-25: **no light grid between 2D tiles on dark imagery.** Leaflet
  1.9.4 blends tiles with `mix-blend-mode: plus-lighter` and paints the map
  ground `#ddd`, so every sub-pixel overlap or gap read as a light seam on the
  satellite basemap. The tiles blend normally through an SVG alpha filter that
  makes their edge pixels opaque (the fix the iD editor shipped) and the ground
  is dark.
- 2026-08-25: **the react smoke and default boot specs wait for the first
  boot.** Their first shell assertion after `goto` took Playwright's 5 s
  default, which a cold vite compile or a box running other suites exceeds,
  so they failed locally while CI's single worker passed them. They now wait
  the same 60 s the panel suites do.
- 2026-08-25: **a branch drawn at a past moment decodes WKB only.** ptolemy's
  `/features/at` now answers `geometry_wkb` as WKB like `/features`, so the
  reader no longer sniffs the first byte for GeoJSON text.
- 2026-08-25: **an attachment dropped by a save the server refused is still
  deleted on the retry.** The cached map record now carries the attachment ids
  the last accepted snapshot may still name and the current one does not, so
  the retry from a later change, the online event or the next start deletes
  them once the PUT succeeds. Before this the retry had no earlier snapshot to
  compare against and the attachment stayed in ptolemy. An overlay drawn again
  before the retry goes through leaves the list.
- 2026-08-25: **the first-run overlay's three entry rows do what they say.**
  Each row is a button now. Import data dismisses the overlay and opens the
  `import` tool panel, the project row opens the New Project modal in the
  project switcher, and the live row opens the live map picker. The two header
  controls read the request from a new `onboarding/entryPoints` store, so a
  click before the switcher has loaded its workspaces still lands, and a
  request from a workspace the user cannot create in opens the project menu
  instead. A live-session request while a live map is already open does
  nothing.

- 2026-08-25: **a removed image overlay takes its ptolemy attachment with it,
  the map retry queue survives a reload, and dashboard edits are one write.**
  After the server takes a map snapshot, `mapSync` compares it with the one it
  replaced and calls the new `deleteProjectAttachment` for every attachment id
  the map has stopped naming, so removing an overlay from the layer manager,
  the overlay panel or a live-sync edit clears the file behind it, and only
  once the snapshot that drops it is on the server. The retry queue moved from
  a Set in memory onto an `unpushed` flag on the cached `projectMaps` record,
  and every flagged record is pushed when the app starts watching the map, so
  a reload sends up each project's stale cache and not only the open one.
  Dashboard edits now wait a second and go up as one `putProjectState`, sent
  early when another project loads and dropped when the project closes, where
  each edit used to be its own PUT.
- 2026-08-25: **an oversize drop offers the tileset route for every file, not
  just the first.** `useTilesetStore` held one `offered` file, so a drop of
  several files past `BROWSER_IMPORT_LIMIT_BYTES` offered the first and told
  the rest to be brought back one at a time. The store now keeps a queue,
  `importFiles` appends every server-bound file in drop order with its own
  browser fallback, and the modal shows the head with a "1 of N" line while
  more wait. Cancel, "Load in the browser anyway" and a finished build each
  answer the head and bring up the next file. A failed build keeps the head
  with its error, as before.
- 2026-08-25: **the Statistics grid no longer stalls the browser's GPU
  process.** The panel's deck.gl `GridLayer` used GPU aggregation, which
  allocates one bin for every cell in the data extent, so points in two
  distant clusters at a small cell size meant millions of bins. Under
  SwiftShader that left the GPU process spinning after the page closed and the
  next `browser.newContext` in the panels e2e never returned, which is the
  flake on the two analysis-2 tests in every scheduled run since 08-16.
  The layer now aggregates on the CPU, which bins only the occupied cells.
- 2026-08-25: **a map spec with no layers no longer clears the globe.** geolang
  now answers an `emit_ui_spec` call with nothing to draw with an empty map
  spec rather than an error, and the viewer used to hand that empty list to the
  agent-layer store, dropping whatever the previous answer had put on the
  globe. `renderUISpec` leaves the store alone when the spec names no layer.
- 2026-08-23: **an asset upload over 1 MB was 413'd by nginx before tiletopia
  saw it.** `/tiles/v1/assets` gets its own location block, matching the one
  vector tileset uploads already had: body size up to tiletopia's 4 GiB cap,
  request buffering off so the progress bar tracks the real transfer, and a
  600s read timeout.

- 2026-08-21: notebooks IndexedDB access no longer throws when `indexedDB` is
  missing (jsdom / vitest). The all-panels test mounts NotebookPanel and that
  was failing CI on macos.

- 2026-08-15: **the Assets panel and 3D export talked to ptolemy.** Both
  hardcoded `/api/v1`, and nginx `/api/` is ptolemy. Terrain already used
  `/tiles/v1`, which rewrites to tiletopia `/api/`. The panels now do too.
  Auth, portal and realtime stay on `/api/v1` through their own nginx
  locations. Verified by the existing unit suites, now pointed at `/tiles/v1`.

- 2026-08-14: **switching to 3D with the origin down killed the globe with
  Cesium's "rendering has stopped" panel showing "[object Object]"**. The
  service worker precached the app shell but left cesium's lazy-loaded
  Workers, Assets and ThirdParty files on the network, so the shell booted
  and 2D worked while building a 3D viewer fetched those files from the dead
  origin and a stringified `RequestErrorEvent` landed in the render loop. The
  whole cesium runtime is precached now (422 entries, ~21 MB total), and the
  manifest test asserts the lazy files are present instead of asserting they
  are absent. Verified by installing the worker, killing the server,
  reloading and switching to 3D against a build served from cache alone.

- 2026-08-14: **the STAC item search box was dead on every catalog the panel
  offers**, since neither Earth Search nor Planetary Computer advertises the
  free-text conformance class the input is gated on. The CEDA STAC API does
  advertise it and now sits in the well-known list, so the box is live on a
  default catalog. Its `q` also goes out as an array of terms, which is what
  that class takes on POST, where the string the panel used to send comes back
  HTTP 400.

- 2026-08-14: **the README sold the Environmental plugin as live sensor
  monitoring with threshold alerts**, and it is neither. `SensorPanel` fetches
  `/api/v1/sensors` once when it opens and never again, with no websocket and
  no polling, and the status badge it shows per sensor is whatever the server
  already put on the feature, not a threshold this code evaluates. The
  plugin's own `wsUrl` and `alertThreshold` settings are declared and then
  never read by anything. The verticals table now describes what the panel is,
  a sensor inventory with server-reported status that filters by type and
  flies to a sensor.

- 2026-08-14: **the Logistics row and plugin description claimed fleet tracking
  via WebSocket**, but FleetPanel is a deliberate empty state, since no service
  serves vehicle positions. Both now lead with the real half, the itinera
  multi-stop delivery optimizer, and say the fleet panel waits on a feed.

- 2026-08-13: **the Cesium globe drew every basemap tile upside down**, a
  patchwork of flipped tiles mismatched at their borders. The offline
  `CachedImageryProvider` decoded tiles with `imageOrientation: 'none'`, while
  Cesium's own `ImageryProvider.loadImage` fetches everything with `flipY`, so
  each tile came out inverted relative to what the renderer expects. Found by a
  headless probe whose screenshot showed EUROPE mirrored, pinned by a test on
  the decode options.

### Added

- 2026-08-24: **a nightly job runs every geolang tool against the real stack**.
  `.github/workflows/platform-sweep.yml` boots the data plane plus geolang,
  sibyl and geodukt at 06:00 UTC, mints an editor token from
  `scripts/platform-token.mjs`, and runs geolang's `tool_sweep.runner` against
  `http://localhost:5174/agent`, the same nginx origin the viewer uses, so the
  sweep exercises the proxy path the product does. One `POST /tools/{name}` per
  manifest entry, failing the job on any tool error and on any manifest tool
  geolang has no sample arguments for. The per-tool JSONL is uploaded whether
  the run passed or not, because a failed run is the one worth reading. Not a
  per-push gate: geolang's own CI keeps the offline subset.

- 2026-08-14: **collecta joins the platform: field data lands on the map**. The
  compose stack gains a collecta service (OpenRosa for ODK Collect plus its
  REST API) behind an nginx /collecta/ route whose 60m body limit lets photo
  parts reach collecta's own 50MB cap instead of 413ing at the proxy. A Field
  Data panel (Data menu) lists the forms the account may read and loads a
  form's submissions as a map layer: geometry from the first geo field in the
  form's field order, falling back to the device location, scalar answers as
  feature properties, and photo attachments fetched with the bearer into
  object URLs, since an img tag cannot send Authorization. Submissions with no
  location are counted and said, not silently dropped. Platform tokens verify
  at collecta directly because both sides already speak HS256 {sub, exp,
  role}; ODK Collect signs in with Basic auth against collecta's own seeded
  users. Pushing submissions into ptolemy stays deliberately parked
  (DESIGN_TODO).

- 2026-08-13: **a print layout panel composes a page instead of screenshotting
  the window**. Page size (A4, A3, Letter, Legal), orientation and margins, with
  a title, a scale bar sized from the zoom and the width the map prints at, a
  north arrow that follows the bearing, and the Legend panel's own swatches down
  the right, all out as PDF through jsPDF. The map keeps the captured aspect and
  letterboxes rather than stretching. Atlas mode takes a loaded vector layer and
  prints one page per feature, fitting the camera to each feature's padded
  bounds and titling the page from a chosen attribute, capped at 60 pages with
  the layer's real count reported. The camera goes back where the user left it,
  including when a page fails mid-series. Print/Export is absorbed: its PNG and
  JPEG export at a chosen size and DPI is a format on the new panel, and the
  `printExport` id still opens it. Capture reads the live canvas, so MapLibre
  and Cesium work and Leaflet refuses with a message: it draws its tiles as
  images that no canvas can read back.

- 2026-08-13: **one Data Sources panel replaces the OGC Layers, SQL and Import
  panels**. Services, Database and Files are now tabs of a single card, each one
  the body of the panel it came from, moved to `src/features/dataSources/` with
  its logic and tests intact. The three menu entries collapse into one, and the
  command palette matches it on the old names through the menu registry's new
  `keywords`. Opening `ogc`, `sqlWorkspace` or `import` still works and lands on
  the matching tab, so links and agent commands holding an old id keep working.
  The tabs stay mounted, so a half-written query survives a look at another tab,
  and the tab in front is component state that is not persisted. The STAC browser
  stays its own panel.

- 2026-08-13: **a multi-band raster converts to one multi-band COG**. The Convert to
  COG card offers All bands above the per-band options whenever the raster carries
  two or more, writing every band into one pixel-interleaved file through terrano's
  new `writeCogBands`. The vendored `src/raster/wasm/` artifact was rebuilt for that
  binding, and the single-band write now goes through it at one band, which is what
  terrano's own `writeCog` already does. One file carries one sample type, so bands
  read at different widths go out as f64, and the nodata value is one no band uses.

- 2026-08-13: **STAC free text is only sent to catalogs that advertise it**. The
  landing page's `conformsTo` is read alongside its links, and `q` goes into the
  search body only when the item-search free-text class is there. None of Earth
  Search, Planetary Computer or LandsatLook advertises it and they quietly return
  unfiltered results, while NASA CMR answers HTTP 500 to any body carrying `q`, so
  the browser panel now disables the item search box with a note when the open
  catalog has no text search. The OpenLandMap default was dropped: its host serves
  an SPA on every path, and the real catalog is a static file with no collections
  link the panel could walk.

- 2026-08-13: **every tool panel minimizes and moves out of the way**. The shared
  panel header gained a minimize button beside the close X, collapsing the card to
  its title bar in place, docked or floating, with a double click of the title bar
  doing the same. The title bar is also a drag handle: pointer drag detaches the
  card to a fixed position clamped inside the viewport, portaled cards included,
  and the handlers sit on the header alone so touch scrolling inside a panel still
  works. The collapsed flag and the dragged position live in the app store keyed by
  card, since the space-time panel opens beside a tool panel, and are dropped when
  the panel closes or another one opens, so neither is persisted. Settings,
  geoprocessing, image overlay and raster analysis now render through
  `PanelCard`, and the space-time and convert panels through `PanelHeader`, so
  every panel carries both affordances.

- 2026-08-13: **a loaded raster converts to a Cloud Optimized GeoTIFF and downloads**.
  The raster panel gained a Convert to COG card beside the analysis ops, pointed at
  any source band or the last result, writing through the same terrano wasm module
  in the raster worker and the same download the vector Convert panel uses. The
  vendored `src/raster/wasm/` artifact was rebuilt from terrano master for the
  `writeCog` binding. A band goes out in the sample type it was read as, tracked on
  `RasterMetadata.sampleFormats`, so an 8-bit image writes 8-bit instead of eight
  times the bytes, and a result writes f32. Nodata keeps the source's own value when
  the sample type can hold it, otherwise the write takes a sample the band never
  uses. A failure shows in the panel's alert rather than downloading a broken file.

- 2026-08-13: **the terrain panel offers tiletopia's prebuilt terrain bundles**.
  The panel asks `/tiles/v1/terrain/bundles` on mount, an anonymous list, and adds
  a provider option per name under a "Terrain bundles" group. Picking one loads
  `/tiles/v1/terrain/bundles/<name>/`, the trailing slash being what keeps Cesium's
  `layer.json` lookup inside the bundle. A viewer deployed without tiletopia gets a
  404 there and a tiletopia holding no bundles answers an empty list, so in both
  cases the group is absent rather than empty and the other providers are untouched.

- 2026-08-13: **external services say when they are offline instead of failing
  obscurely**. Geocoding and routing already preferred the platform's own
  geokode and itinera, and now go through the offline API cache, so a place or
  a route asked for before still answers with no network. Nominatim and the
  public OSRM remain the fallback for a stack with neither deployed, but
  offline they are not attempted: the call raises, and the fly-to box and the
  routing panel show that message rather than "no place matching" or "no route
  found". Open-elevation, open-meteo and Overpass stay online only, because
  each is keyed by a fresh line, view or camera bbox that no second call
  repeats and a cache would never hit. All five now refuse up front with one
  message naming the network, in the elevation, weather, wind, traffic,
  buildings and OSM-download panels alike.

- 2026-08-13: **a pane gets its agent layers by subscription on every
  renderer**. `useMapLibre` and `useCesium` publish the instance they build as
  state, the way `useLeaflet` already did, and `useAgentLayersMapLibre` and
  `useAgentLayersCesium` key their effects on that instance rather than on the
  app-level renderer and tab. A compare pane switched to MapLibre or Cesium
  after mount now draws the layers that were already on, which before depended
  on effect ordering and did not happen.

- 2026-08-13: **expression renderers in the symbology editor**. A layer can now
  be coloured by arithmetic over its own columns, `population / area` rather
  than one column's classes, and points sized by the same value between a low
  and a high radius. The language is column names, numbers, brackets and
  `+ - * /` and nothing else, which is what QGIS, Mapbox and OGC filters all
  write, so the renderer exports whole to a Mapbox style and comes back off one,
  and reaches SLD and QGIS as five classes over the same arithmetic with the
  loss listed under the export buttons. A half-written expression says what is
  wrong with it and leaves the last working renderer on the map. The legend
  samples the ramp across the value range and draws the point sizes with it.

- 2026-08-13: **symbology imports and exports QGIS layer styles (.qml)**, next
  to the SLD and Mapbox exchanges. Import reads a single symbol, categorized,
  graduated or rule-based `renderer-v2` off SimpleFill, SimpleLine and
  SimpleMarker symbols, in both the `<Option>` map QGIS writes now and the
  older `<prop k v>` form, and carries the layer opacity and the scale-based
  visibility across as the layer's zoom range. Export writes the same set back,
  so a renderer round-trips. A file whose renderer this viewer cannot draw is
  refused by name, and everything a symbology has no place for is listed under
  the button rather than dropped quietly: symbol outlines and sizes, per-class
  opacity, per-rule scale ranges, else rules and hidden classes.

- 2026-08-13: **runtime plugin install from an owner-controlled registry**.
  More → Plugin Manager installs, updates and removes plugins listed by the
  registry named in `VITE_PLUGIN_REGISTRY_URL` or the panel's own setting, so
  a self-hoster may point at their own. Bundles are fetched over https only
  and verified against a mandatory sha256 integrity value at install and again
  at every load from IndexedDB, a bundle cannot claim a built-in plugin's id,
  and a plugin that fails any check is disabled with a visible reason rather
  than retried. There is no sandbox and the design does not claim one:
  installation is the trust decision, made per plugin with the bundle origin
  shown. `docs/plugins.md` covers the registry format and how to build a
  bundle against the host globals.

- 2026-08-13: **story presenter window**. The Stories panel opens a second
  window showing the current step's speaker notes, the next step, and the
  position, with prev/next/jump controls that drive the viewer over a
  BroadcastChannel. Steps gain a notes field, which stays out of the exported
  scroll page. The presenter boots its own 4 kB entry, never the viewer engine.

- 2026-08-13: **flythrough records the map to a video file**. Arming "Record
  Video" captures the flight from the Cesium canvas and downloads it when the
  flight ends, as MP4 where the browser can write it and WebM otherwise.
  Routing can hand its result to the flythrough as a path with "Fly This
  Route", at a configurable altitude, so a route animation records the same
  way.

- 2026-08-13: **the Timelapse panel plays a PMTiles series**. A source select
  switches the panel between geoplumb layers and a series of PMTiles archives
  added by URL or by file. Each archive takes its step from a date in its name
  (2024, 2024-06, 2024-06-01, anywhere in the basename), editable by hand, and
  the series runs oldest first with unlabelled archives at the end. The step
  slider and play button show one archive at a time, raster or vector, styled
  from the same header probe the layer list uses. The series lasts as long as
  the panel is open.

- 2026-08-13: **symbology exports to SLD 1.0 and Mapbox style JSON, and imports
  Mapbox styles**, next to the existing SLD import. Export is client-side and
  writes the constructs fenestra's importer reads back, so an exported SLD
  round-trips to an equivalent renderer. Mapbox export carries categorized,
  graduated and rule renderers as match, step and case expressions; import
  takes the first layer classified that way and lists what it could not carry
  rather than dropping it silently.

- 2026-08-13: **the split view styles the pane you click, and offers 2D panes**.
  Clicking a pane makes it the active one, framed in violet while the split is
  on, and the map-corner basemap and renderer pickers act on that pane instead
  of always on the viewer. The active pane goes back to the viewer when the
  split closes or the grid shrinks past it, and tools, agent commands and the
  viewer registry still act on pane 0 whichever pane is active. Cesium is
  limited to one pane at a time: its option is closed in every other pane's
  renderer select, in the panel and in the corner control, with no rule behind
  it in the store, so a project file naming two Cesium panes still loads as it
  was saved. A compare pane can also draw with Leaflet, on the raster
  approximation of a vector basemap the way the 2D tab does it, following the
  shared camera by centre and zoom. The viewer pane stays a globe, since the
  tools bound to it assume one, and the agent's layers draw on the globe panes
  only.

- 2026-08-13: **the split view tiles four panes**. The Split View panel now
  picks between two panes across and a 2x2 grid, naming the grid's panes by
  quadrant. The layout is the pane count rather than a field of its own, so a
  saved project carries it already: growing the split appends MapLibre panes
  and shrinking it drops the extra ones, keeping the pane beside the viewer.
  Every pane still picks its own renderer and basemap and follows the one
  shared camera, and tools and agent commands still act on the viewer, which is
  the top left pane. A swipe compare overlays two panes, so it stays two panes
  only and a timelapse takes the split back to two across while it runs.

- 2026-08-12: **each split-view pane picks its own basemap**. Pane state is a
  list of renderer-plus-basemap entries rather than a single right-pane
  renderer, the viewer itself is pane 0 and keeps its state in the app store
  where viewer-scoped tools already read it, and the Split View panel shows a
  renderer and a basemap select per pane. Cameras stay locked and there is
  still no focused-pane concept. A project file saves the pane list, and one
  saved before this keeps whatever panes are loaded instead of restoring an
  empty list. Nothing can grow the list past two panes yet, so the cap of 4
  and the one-Cesium rule wait for the tiled compare view.

- 2026-08-12: **STAC search pages past its first 20 items**. A filtered search
  now offers Load more, replaying the catalog's next link as the STAC API spec
  says: the link's own method, body and headers, with `merge: true` folding the
  link body over the body that produced the page so the filters survive. On a
  same-origin catalog the session bearer is applied after the link's headers,
  so a link cannot displace it.

- 2026-08-12: **the Offline panel says when saved regions starve the cache**.
  Region tiles are pinned and everything else shares the 200 MB budget, so
  regions alone filling it silently stopped browsing tiles from caching. The
  panel now says so in one line, shown only when pinned region size meets or
  exceeds the budget.

- 2026-08-12: **spatial SQL no longer leaves the app origin**. `INSTALL
  spatial` pulled from extensions.duckdb.org on every fresh session. A
  `prebuild` script now probes the pinned DuckDB-wasm for its engine version
  and downloads the spatial extension for each shipped wasm platform into
  `public/duckdb-extensions/` (gitignored, refetched on version bumps), and
  the worker points `custom_extension_repository` at the app origin, falling
  back to the CDN only when the origin copy is missing. The binaries stay out
  of the service worker precache like the DuckDB wasm itself, so a session
  with no network at all still has no spatial SQL, what changed is that no
  external host is needed.

- 2026-08-12: **STAC item filters, and the data-catalog plugin is gone**. The
  STAC Browser panel listed a collection's items and could cut them to the
  current view, and nothing else. Free text and a maximum cloud cover now sit
  next to that checkbox: with either one set the panel leaves the collection's
  item listing and posts to the catalog's search endpoint instead, carrying the
  collection, the text as the free-text extension's `q`, `eo:cloud_cover` under
  the query extension, and the view as `bbox`. With neither set the plain
  listing stays in use, so an ordinary browse still pages through the catalog's
  own next links. A search whose next link is a POST offers no Load more,
  because that link carries a body this client does not replay. The
  data-catalog plugin searched the same catalogs from a shallower panel and is
  deleted, with its README row, its docs card and the plugin counts those
  pages quote.

- 2026-08-12: **a story exports as a scroll-driven page**. The Stories panel
  writes a `story.html` you can open off disk: one card per step down the left,
  a full-bleed MapLibre map behind them, and an IntersectionObserver flying the
  map to a step's camera as that card reaches the middle of the screen. The
  steps, their cameras, the layout and the page's own script are in the file;
  the basemap tiles and the MapLibre bundle come off the network, so a reader
  with no connection gets the cards and no map. Cesium camera heights and
  pitches convert to MapLibre zoom and pitch on the way out, and a reader who
  asked for reduced motion gets jumps instead of flights. As with the standalone
  map export, a local .pmtiles basemap is refused rather than written into a
  page nobody else can load. Layers and drawn features are not included, and
  there is no presenter view.

- 2026-08-12: **Run history across sessions**. geodukt has kept every pipeline
  run it executed, with the manifest, the steps and the caller, and nothing
  outside the session that started it could see them. It is internal to the
  platform stack, so nginx now proxies its runs subtree at `/api/pipeline/runs`
  in both deploy configs, and a Run History panel under Data lists what comes
  back: the project, how the run ended, who ran it, and, per run, each step with
  its outcome and the manifest that executed. Only the runs subtree is exposed;
  `/run` stays inside the network. geodukt itself decides whose runs a token
  sees, so the panel shows a caller its own runs and an admin everyone's, and a
  refused token ends the session like every other platform call. A record
  carries no time, only the order geodukt ran them in, so the list says newest
  first and claims nothing more.

- 2026-08-11: **Travel time panel: service areas and OD matrices**. itinera
  already served both, but nothing in the viewer called them. Picking a centre
  on the map and a list of minutes draws one polygon per band, widest under
  narrowest, from `/api/isochrone`. Picking two point layers builds an
  origin-destination matrix from `/api/network/od-matrix`, which nginx did not
  proxy until now, so it was reaching ptolemy instead of itinera. Both results
  are ordinary layers, so all three renderers draw them, symbology shades them
  by `minutes`, and they save with the project. The matrix also shows as a grid
  in the panel and downloads as a CSV, one row per pair, matching the desire
  lines the layer draws. A pair itinera cannot route is left blank rather than
  filled in, and a band with nothing reachable is reported instead of drawn.

- 2026-08-11: **a .pmtiles file on disk can be the basemap, not just an
  overlay**. The basemap popover takes a local archive through the same reader
  a dropped one already used, so MapLibre styles a vector archive with the
  Protomaps layer set and the app's own glyphs and sprites, and a raster one as
  a single raster source. Nothing copies the archive into IndexedDB, since it
  can be tens of gigabytes and the browser is free to evict it, so a reload
  comes back knowing which file to ask for and shows an empty map until it gets
  one rather than quietly falling back to a hosted basemap. Cesium, Leaflet and
  the minimap cannot read pmtiles at all, so `rasterTiles` returns null for a
  local archive, each of them draws no basemap, and the picker says only
  MapLibre shows it. A project file carries the archive name and asks whoever
  opens it for the file. A live document carries no basemap at all, so a peer
  keeps their own.

- 2026-08-11: **a STAC catalog is browsable down to its assets**. The new STAC
  Browser panel (Data menu) takes a catalog URL, follows its `data` link to the
  collections, opens a collection to a page of items, and lists each item's
  assets with what the viewer can do with them: a GeoJSON asset becomes a map
  layer, a `.pmtiles` asset an OGC layer whose header is read on the spot, a
  `{z}/{x}/{y}` template an XYZ layer, and a COG opens prefilled in Raster
  Analysis, which is the panel that can actually do something with one. Items
  can be cut to the current view, and their footprints go on the map as one
  layer, which is how you see what a collection covers before opening anything.
  A catalog or a single collection can be starred, and the stars persist. The
  platform bearer only goes to a catalog on our own origin: the well-known
  catalogs are third-party servers with no business seeing a session token.

- 2026-08-12: **the plan panel marks a step that runs the agent's own code**.
  geolang sets `runs_caller_code` on every plan step from the tool's own
  declaration, and a true one means approving that step hands over something the
  model wrote rather than a fixed geodukt operation. The step row now carries a
  "runs agent code" badge beside its kind, and the plan gains a line above the
  steps saying what approving it does, alongside the existing "not validated"
  one. A plan from a geolang older than the field is read as ordinary: the panel
  labels, it does not gate, so approve and run are unchanged.

- 2026-08-12: **offline basemaps in Cesium and Leaflet, not just MapLibre**.
  All three renderers now read their raster tiles through one function over the
  IndexedDB tile cache, so a region downloaded in the Offline panel draws in the
  globe, the 2D map and the minimap once the network is gone. Cesium gets a
  `UrlTemplateImageryProvider` subclass that only replaces `requestImage`, and
  Leaflet a `TileLayer` subclass that only replaces `createTile`, so the tiling
  scheme, zoom limits and attribution stay whatever the plain layer made of the
  same options. The key is `z/x/y@template` in every renderer, built in one
  place, with the coordinates in that order whatever order the template writes
  them, so the satellite basemap's `{z}/{y}/{x}` lands on the same entry as the
  rest. A tile fetched from the network is now stored on the way through, which
  makes panning while online fill the cache for later; the Offline panel's
  region download stays the way to pick an area on purpose. Cesium's OSM
  basemap dropped `OpenStreetMapImageryProvider` for the same tile template the
  other renderers use, which is what puts it on the shared cache entry.

- 2026-08-12: **the app shell survives a reload with no network**. Offline used
  to mean "the tab was already open": `public/manifest.json` advertised a PWA
  but nothing registered a worker, and a stale hand-written `public/sw.js` sat
  unregistered in the repo caching tiles and API JSON, which would have fought
  the IndexedDB layer had anyone ever turned it on. It is deleted. vite-plugin-pwa
  now generates `sw.js` at build time, precaching the 24 files `index.html`
  pulls at boot (entry chunks, styles, fonts, and the Cesium runtime the bundle
  binds to as a global), 13.6 MiB. It precaches and nothing else: no runtime
  caching strategies, and the navigation fallback denies every backend prefix,
  so API responses and map tiles stay with `offlineFetch` and the tile cache
  rather than landing in a second cache that disagrees. The duckdb wasm, the
  basemap assets and Cesium's lazily-loaded Assets and Workers stay on the
  network. `manifest.json` is deliberately not precached, because
  `offline/network.ts` pings it to tell online from offline and a cached answer
  would always say online. A new build does not take over silently: the tab
  polls hourly and whenever it comes back into view, then offers a Reload
  notice, and only skips the waiting worker when that is clicked, so a
  lazily-imported chunk cannot vanish under a session in progress. Dev
  unregisters any worker instead of installing one, so a production build on
  the same host cannot serve stale chunks over the dev server.

- 2026-08-12: **SLD files import as symbology**. The symbology editor takes a
  `.sld` or `.xml` file per layer, posts it to fenestra's `/sld/symbology`
  (reached same-origin through the `/ogc/` proxy, with the platform bearer),
  and applies the returned renderer through `setSymbology` like any other. A
  symbology carries colour and nothing else, so the endpoint reports what it
  could not carry, and the editor lists every entry under the button rather
  than dropping it: labels, stroke width, scale ranges, filters no symbology
  rule can express. A file whose rules classify nothing by a property is a
  normal answer, not an error, and says so while the layer keeps its colour.
  fenestra converts the first NamedLayer and UserStyle in the document and
  reports the rest as unsupported, so the viewer needs no picker for them.
  A rejected document shows fenestra's own reason.

- 2026-08-11: **a dead session ends instead of erroring**. Platform sessions
  last 24 hours, and one that expired while a tab stayed open surfaced whichever
  service refused first, so agora's "invalid or expired token" reached a live
  dialog as if the feature were broken. A token past its `exp` now ends the
  session in `getAuthToken` before it reaches the wire, which is the only thing
  that covers the websockets, since a browser cannot read the status behind a
  refused upgrade. A 401 on a request that carried the bearer ends it too,
  catching what a slow client clock hides. Both sign the user out with one
  "Session expired" notice. An API key holder is untouched, since a wrong or
  revoked key is not a finished session, and an anonymous read has none to lose.

- 2026-08-11: **The tool that wrote a layer can say what to shade it by**. A
  ui_spec layer entry takes an optional fourth part, `shade_by`, naming one
  column in that file: `Gaps|outputs/gaps.gpkg|#ff6b35|gap_score`. The viewer
  picks the renderer from the data rather than being told, so a numeric column
  gets graduated classes and a text one gets a colour per value, and it reuses
  the same builders the symbology editor calls. A column the file does not
  carry, or one with nothing to separate, leaves the layer in its single
  colour. The suggestion is ordinary symbology once applied, so the editor
  changes or clears it like any other. geolang's `emit_ui_spec` rejects a
  fourth part that is not a column name instead of dropping it silently, and
  `service_gap` now tells the model to shade its cells by `gap_score`.

- 2026-08-11: **Scale-dependent visibility**. A layer can be limited to a zoom
  range, min inclusive and max exclusive, the way QGIS scale ranges and
  MapLibre's minzoom/maxzoom work. The range sits on the layer rather than on
  the symbology, so a single-colour layer can carry one too, and the symbology
  editor offers it whether or not a field is worth shading by. MapLibre takes it
  natively; Leaflet and Cesium have no scale range of their own, so they follow
  the camera and take the layer off or put it back. It saves to the project file
  and travels to live peers as a style override.

- 2026-08-11: **SQL and vector basemap labels stop reaching a CDN**. DuckDB-WASM
  fetched its bundle from jsDelivr on the first query, and a pmtiles basemap
  pulled glyphs and sprites from protomaps.github.io, so even a locally served
  vector style broke without internet. The mvp and eh bundles are now vite asset
  imports emitted next to the app, and the protomaps assets are vendored under
  `public/basemaps-assets` (11.2 MB, refreshed by
  `scripts/fetch-basemap-assets.sh`). Only the three font stacks the en-language
  style asks for ship, which a test enforces by reading the style's `text-font`
  values, and the one left out is a symlink farm that would not survive a
  windows checkout. The duckdb spatial extension still loads from
  extensions.duckdb.org.

- 2026-08-11: **a field alias is displayed**. A ptolemy dataset's schema is read
  at `/api/v1/datasets/{id}/schema` when the vector-tiles panel loads the dataset,
  and its aliases label the attribute table headers, the feature-info rows, the
  legend, and the join, stats, symbology, charts, spatial-stats and toolbox field
  selects. A field with no alias still shows its column name, and the alias is a
  label only: sorting, property lookups and every select's value stay the column
  name. `lib/datasetSchema.ts` is the one place ptolemy's `FieldDef` JSON is
  written down, since ptolemy and verne both write that shape.

- 2026-08-10: **the cross section panel's failure is tested**. A DEM lookup that
  answers 503, the way a loaded free service does, has to put the error on the
  panel and plot nothing, and a 200 carrying no usable results has to reach the
  same surface instead of plotting whatever parsed. Both are now asserted in the
  react e2e suite, along with the chart and the stats block being absent. The
  panel has thrown rather than invented terrain since the synthetic fallback was
  removed, and nothing checked it, which is how a stale comment claiming the
  fallback still existed survived for months.

- 2026-08-09: **OGC layers reach a live document**. A WMS, WMTS, XYZ or remote
  PMTiles layer travels as the service handle, so every member requests the
  same tiles for themselves and the layer keeps its id, which is what a later
  delete needs. A WFS layer stays out, since its features already travel from
  the agent layers, and so does a dropped `.pmtiles`, which is a browser File
  nobody else can read. The layers gained a visibility and an opacity both
  renderers honour, and the layer manager row a live document gives them drives
  both. `layerVisibility.ts` is now `layerControls.ts` and carries the opacity
  switchboard as well.

- 2026-08-09: **a project remembers its map**. Switching projects saves what
  the outgoing one was showing and puts back what the incoming one was left
  with, held per project in IndexedDB in the same shape as a saved project
  file. A project nobody has left a map in keeps what is on screen, so a new
  project starts from the map you made it from rather than a blank globe.
  Switching inside a live document imports the project into it, since the
  outbound sync watches the same stores. `Project.layerIds` and
  `bookmarkIds`, only ever written empty, are gone.

- 2026-08-09: **one visibility switch per layer**. A layer sits in the layer
  list and in the store the renderers draw from, and the list's switch reached
  only the list, so an overlay or a live document's layer had two switches and
  one of them did nothing to the map. Every switch now writes both, agent
  layers honour it in all three renderers, a peer switching a layer off is
  followed locally, and the layer manager shows one row per layer: the row
  whose opacity, shading and remove reach what is drawn.

- 2026-08-09: **agent strings render as data, never markup**. A marker label
  went to Leaflet's `bindTooltip` as a string, which Leaflet assigns via
  `innerHTML`, so markup in an agent-authored label became live DOM. Labels
  now travel as elements with `textContent`. MapLibre marker colours are
  assigned as a style property rather than interpolated into `cssText`,
  closing a CSS injection that could fire an outbound request.

- 2026-08-09: **image overlays sync into live documents**. The bitmap uploads
  once as an agora attachment and the overlay travels as its url plus four
  corners, so corner drags and opacity changes reach peers without resending
  the image, and per-user undo takes an overlay frame back like any other. A
  share link session keeps its overlays local with one quiet notice, since
  only platform members may upload.

- 2026-08-09: **quad overlays warp on Cesium**. An image overlay dragged out
  of square renders warped onto its four corners instead of showing the
  rectangle around it. An axis-aligned overlay still drapes as imagery so it
  follows the terrain.

- 2026-08-09: **tiling progress on the asset row**. The assets panel reads the
  job the upload queued and shows its progress, stopping when the asset goes
  terminal. An asset this session did not upload finds its job through
  tiletopia's new `GET /assets/{id}/jobs`, looked up once per polled asset, so
  progress survives a page reload.

- 2026-08-09: **colours are parsed or dropped**. A layer or marker colour from
  the agent or a file reached three renderers unchecked. Anything the browser
  does not read as a css colour now falls back to the default, which keeps
  Cesium from answering undefined to its own parser and taking down the draw
  of every layer behind it.

- 2026-08-09: **per-user undo in live sessions**. cmd/ctrl+z takes back your
  own last applied frame as inverse ops and shift adds redo, with buttons
  beside the session controls. A batch comes back as one step, a key someone
  else wrote since is skipped rather than clobbered, undo waits until every
  sent op is acked, and a view-role session gets no affordance.

- 2026-08-09: **live sessions know they are guests**. The live store records
  whether the session joined through a share link, so the share dialog and the
  mention list stop asking agora for members a session token cannot read.

- 2026-08-09: **bookmarks restore on leaving a live session**. The browser's
  own bookmarks are held aside while a live document is showing and put back
  on the same leave path annotations use. A mid-session reload keeps them.

- 2026-08-09: **image overlays place by their four corners**. Drag handles on
  the MapLibre map move each corner (Cesium and Leaflet drape the bounding
  rectangle), and images and PDFs dropped anywhere on the window land at the
  viewport centre ready to place. Overlays save and reload with a project, the
  placement in the project file and the bitmap in IndexedDB, so a project
  opened in another browser comes back without its pictures and says so. The
  layer panel gives overlays a visibility switch and stacking order.

- 2026-08-09: **datum shift grids in the browser**. When a `.prj` names a
  coordinate system that needs an NTv2 grid (NAD27 and friends), the overlay
  fetches candidates from `/grids/<name>` and retries the transform; no grids
  ship with the app, deployments drop `.gsb` files there. A `.gsb` dropped into
  the overlay panel alongside the `.prj` registers under its filename and
  satisfies the transform with no fetch. Vendored projicio wasm regenerated
  with `register_grid`, `registered_grids` and `missing_grids`.
- 2026-08-09: **nightly panels suite runs serial in CI**, after five timing
  failures at two workers on the shared runner. The overlay panel also no
  longer flashes a false not-lon/lat error while a `.prj` transform is still
  loading, and the first wasm assert in the overlay spec gets the same 30s
  budget the raster suite uses.

- 2026-08-09: **live layers carry their publisher's colour**. A layer entry's
  `styleOverrides` may hold a CSS `color`, which the GeoLang agent and peers
  write alongside the layer. A materialized layer takes that colour instead of
  the default blue, and a later colour change from the publisher restyles the
  layer in place. A member who restyles the layer themselves keeps their own
  overrides.

- 2026-08-08: **live documents carry layer data**. A layer entry may hold a
  `source`: inline GeoJSON when the op stays under 48KiB (agora caps op values
  at 64KiB), or a URL each member fetches. Local agent layers publish inline
  automatically and materialize on peers under the document's layer id, so an
  external agent writing layer ops reaches every open viewer. Oversized layers
  stay local for now, and creating a document snapshots agent layers too.

- 2026-08-08: **georeferenced image + PDF overlays**. A Data menu "Image
  Overlay" panel drapes a site plan image or a PDF page over the map. A world
  file sidecar places it exactly, a `.prj` names its coordinate system
  (transformed by projicio compiled to wasm, the platform's own CRS engine,
  vendored in src/overlay/wasm), and rotated or reprojected images resample
  north-up onto their bbox. Without sidecars, two clicks pin the corners with
  the image aspect held at that latitude. Placement stays editable (bbox
  fields, opacity) until "Keep layer" hands it to the raster layer store all
  three renderers draw. Supersedes the georeferencer preview plugin, deleted.

- 2026-08-08: **embed postMessage API**. An `?embed=1` iframe now offers its
  host page a message surface (lib/embedMessaging.ts, active only inside an
  iframe): host → embed `viewtopia:flyTo` {lng, lat, zoom?},
  `viewtopia:getCamera`, `viewtopia:listLayers`,
  `viewtopia:setLayerVisibility` {layerId, visible}; embed → host
  `viewtopia:ready` on boot, `viewtopia:camera` (as the getCamera reply and
  throttled on every move), `viewtopia:layers`, `viewtopia:click` {lng, lat}.
  Only messages from the parent window are honoured. Unit tests cover the
  handlers, and a react e2e drives a real iframe from a host page (fly,
  camera stream, click).

- 2026-08-08: **compact phone toolbar**. The phone row used to mount the
  full desktop toolbar behind a horizontal scroll. `ViewerToolbar compact`
  now keeps the renderer tabs, fly-to search and one-tap Layers/Inspect,
  and folds the five labeled menus plus Measure, Legend, More, Plugins and
  Settings into a single scrollable "All tools" menu with section labels.
  View-only sessions keep their icon row and badge.

- 2026-08-08: **embed mode**. `?embed=1` renders the viewer with no chrome:
  header, toolbar, chat, panels, palette, shortcuts, welcome and tour all
  gone, just the map plus a pill badge naming the live document and linking
  back to the full app (same URL minus the param). Pairs with a view role
  share link for a read only live embed, and with hash share links for
  static maps. The share dialog offers a copyable iframe snippet under view
  links. Live share links and embed snippets now carry the sharer's current
  camera as the existing `#cam=` hash (built by cameraHashFragment, shared
  with ShareLinkPanel), because the live document syncs layers but holds no
  camera, so recipients used to land at the default view. e2e: a golden-path
  scenario mints a view link and asserts an anonymous visitor gets the live
  map, the badge and none of the chrome.

- 2026-08-08: **comment deep links and export**. Every thread offers a Link
  button copying a URL that opens the document at that thread: guests keep
  their share token (`?live=…&comment=…`), members link by id
  (`?doc=…&comment=…`, signed in members only, with a sign-in prompt
  otherwise). Following one joins the document, opens Comments, reveals the
  thread (resolved included), rings it for a few seconds and flies to the
  comment's anchor. The panel header grew an export menu writing the
  document's comments as CSV or GeoJSON (thread order, anchored comments as
  Points, `geometry: null` for the rest). Fixed along the way: the client
  now adopts the member role the snapshot carries, so joining through the
  bell or a doc link as a view member renders view-only instead of
  assuming edit. e2e: a golden-path deep-link scenario (copy in one
  browser, follow in a second, read-only panel ringed at the thread).

- 2026-08-08: **comment mentions and a notifications bell**. The comment
  compose and reply boxes offer document members while an `@name` is being
  typed (MentionTextarea over the members list, named by their peer entry
  when online; share link guests get no suggestions because they cannot
  list members). A posted comment carries the picked mentions the text
  still names, agora turns each into a notification row for that member
  (see agora's changelog), and rendered comment text highlights the
  tokens. A bell in the header, for signed in users only, polls
  `/agora/notifications` every minute, badges the unread count, and
  clicking an entry marks it read, joins that document and opens its
  comments panel (the panel open state moved into the live store for
  this). e2e: the golden path live-session spec grew a mention + bell
  scenario; unit tests cover the trigger parsing, candidate matching,
  posting, segment rendering and the bell.

### Fixed

- 2026-08-13: **the verticals doc credited panoptes with work it does not do**.
  It was named for observation management and time-series storage under
  environmental monitoring, and for soil moisture and weather station monitoring
  under agriculture. panoptes does neither: it extracts features from imagery
  through tile IO, ONNX segmentation, polygonization and pixel-difference change
  detection, and ships no trained weights. Both verticals now name it for that
  and credit collecta for observation forms and storage, fluvius for the sensor
  feeds. The status table's panoptes test count is 44, not 45.

- 2026-08-13: **agent layers draw on leaflet compare panes**. The leaflet
  agent-layer hook keyed its effects on the 2D tab, a proxy for "the map was
  rebuilt", so it never saw a pane map appear. useLeaflet now renders its
  caller again when the map instance changes and the hook keys on the instance,
  so layers appear when a pane switches to leaflet and come off with the pane's
  map, with visibility, opacity, zoom range and symbology behaving as on the 2D
  tab.

- 2026-08-12: **docs page claimed 15 QGIS ports**. The QGIS Plugin Equivalents
  section shows 11 cards, and the stat beside it now says 11.

- 2026-08-12: **the standalone map export drew no basemap**. Its raster style
  carried the app's `cached://` tile URLs, which resolve only through the
  offline cache protocol the app registers at startup, so the exported page had
  nothing to load tiles from. Both standalone exports now write the plain XYZ
  URL.

- 2026-08-10: **the react e2e suite reaches no third-party host at all**. Two
  were left. The agent-layer basemap-change test picked Satellite, which is
  Esri World Imagery, so around 24 tile requests a run went to
  `server.arcgisonline.com` carrying the same intermittent
  `ERR_NAME_NOT_RESOLVED` the other basemap hosts were fixed for; the page
  fixture now answers it with the one-pixel raster it already serves
  `basemaps.cartocdn.com`. The Cross Section test fetched a real DEM from
  `api.open-elevation.com`, and the panel throws rather than inventing terrain
  when that lookup fails, so a slow or unresolvable API failed the test. That
  lookup is now stubbed with a climb of 7 m per sample and one deep notch, and
  the test asserts the profile carries those numbers: the stats line, and the
  drawn chart's own path rescaled back to the elevations it was built from. It
  used to assert only that a chart appeared, under a comment claiming the panel
  falls back to synthetic terrain, which it has not done since the DEM errors
  were surfaced. Both hosts joined the react config's resolver rules, so
  anything past a stub fails outright.

- 2026-08-10: **the react e2e suite draws its basemap from disk**. Every page
  load fetched a style from `tiles.openfreemap.org`, and chromium fails to
  resolve that host every few runs on a loaded box while the shell resolves it
  fine. A style that never arrives leaves MapLibre with no layers, which failed
  whichever test was reading the map. The shared page fixture now answers that
  host and `basemaps.cartocdn.com` itself, with the OpenFreeMap dark style and
  its TileJSON exactly as they are served, saved under `tests/e2e/fixtures/`,
  plus empty vector tiles and a one-pixel raster. The react config also tells
  chromium neither host resolves, so anything that slips past the fixture fails
  outright instead of intermittently. Nothing in the suite watches whether the
  hosted style is reachable any more, which is the point.

- 2026-08-10: **the react e2e suite stops failing on a busy machine**. Three
  unrelated causes, none of them the app. The share link and stories panels
  were asserted with a bare `getByText`, which matches both the panel title
  and the menu item that opened it, so the assertion raced the menu's close
  transition and hit a strict-mode violation; both now scope to `.panel-dock`
  the way the neighbouring panel tests already do, which the menu's portal
  sits outside of. The config's 60s test timeout was under the 40-44s the
  heaviest Cesium tests really take on swiftshader under load, and it fired
  before any of the specs' own 30-60s waits could report what was slow, so it
  now matches the 120s the other two swiftshader configs use. The vector-tiles
  and traffic tests waited 15s for a MapLibre style that comes from a public
  CDN, against the 60s every other MapLibre spec allows.

- 2026-08-09: **a saved OGC layer comes back as itself**. Opening a project
  file minted a new id for every OGC layer, which lost a WFS layer's features
  (they are filed in the agent layers under the old id, so removing the layer
  left them on the map) and left a remote PMTiles layer in the list with no
  archive behind it, drawing nothing. Each layer is now put back under its
  saved id, and an archive's header is read again, since the pmtiles protocol
  only resolves a url it was given a source for in this session. One archive
  failing to load no longer stops the rest of the project from opening.

- 2026-08-09: **a peer's layer keeps the colour its publisher chose, or none**.
  A layer arriving from a live document with no colour of its own was given
  blue on the way in, and the next local edit to that layer, a visibility
  toggle was enough, published that blue back to everyone as a chosen colour.
  A layer may now carry no colour at all, and the renderers, the legend and
  the map all fall back to the same default at draw time.

- 2026-08-08: **live errors read like the app wrote them**. The Live dialog,
  share dialog and link-join banner rendered `AgoraRequestError.message` raw
  ("agora GET /documents failed with 500"). One helper (`agoraErrorText` in
  live/api.ts) now shows a plain sentence, plus agora's own refusal reason
  when the response carried one.

- 2026-08-08: **unit suite teardown flake**. A component tree left mounted
  when a test file ends keeps a React scheduler task queued, and the task
  reads `window` after vitest tears down jsdom (`ReferenceError: window is
  not defined` out of performWorkOnRootViaSchedulerTask, twice on macOS CI).
  A vitest setup file now runs testing-library `cleanup` after every test;
  most files only cleaned up in `beforeEach`, leaving their last render
  mounted.

- 2026-08-08: **`#cam=` hashes now restore MapLibre views**. The share hash
  hook seeded the shared camera and then flew only a Cesium viewer, but
  viewers mount before the hook's effect runs, so a maplibre link (every
  embed snippet, most share links) landed at the default view. The hook now
  flies whichever viewer registers, and the embed golden-path e2e asserts
  the landing camera.

### Changed

- 2026-08-12: **run history says when a run happened**. geodukt records now
  carry a start and a finish time, so the Run History panel no longer has to
  present the id it hands out as the only thing it knows about ordering. Each
  run shows when it started, in the reader's own locale, and how long it took,
  down to milliseconds for the quick ones and minutes and seconds for the slow
  ones. The list is ordered newest first by finish time. Both times are optional
  on the client, because the viewer can be pointed at a geodukt too old to send
  them: a listing where any record is missing them falls back to the id order,
  which is the order that geodukt ran them in, and a run missing them shows no
  timing line rather than an empty one.

- 2026-08-12: **the offline tile cache has a ceiling**. Every tile ever viewed
  was kept forever, and the only deletion was a saved region's own delete. The
  tiles a saved region covers are still exactly that, pinned, and nothing but
  deleting the region drops them. Everything panning the map left behind now
  sits under a 200MB ceiling on the store: crossing it evicts unpinned tiles
  oldest first until the total is back under, and stops there even if only
  pinned tiles are left. Pinned-ness is derived from the saved regions store
  rather than a flag per tile, so tiles already on disk are covered without a
  schema migration, and the tile count and size a region's badges report cannot
  start lying. The Offline panel reports how much of the cache is browsing tiles and
  clears them behind an inline confirm, saved regions untouched. Writes carry a
  running byte total instead of scanning the store, seeded from it on the first
  write and re-read from the scan every eviction pass, so a total another tab
  has drifted comes back in line at the next pass.

- 2026-08-08: **the tour drives the app**. The static five-step TourPanel
  (statements over screen regions, two of them aiming at elements that
  did not exist) is replaced by a driven tour in its own overlay + store,
  so it survives the panels it opens: seven steps that open the command
  palette, arm the draw line tool, arm distance measuring, open Layers,
  open the basemap/renderer popover, and point at Live — each step's
  action undone when stepped back or closed. Started from the welcome
  card or More → Tour (the 'tour' panel slot now just launches it). The
  panels-suite tour e2e asserts the driven behavior per step.

- 2026-08-08: **first run and share (UI polish phase 4)**. A clean profile
  gets a bottom-center welcome card offering a demo dataset and the tour:
  accepting fetches the bundled SF-landmarks GeoJSON (public/demo/), adds
  it as an agent layer (the framing generation bump frames it) and opens
  the tour; dismissal persists in the viewtopia-welcome key. Dragging
  files anywhere over the window raises a full-screen drop affordance
  with an importing state; drops route through the Import panel's paths,
  now extracted to lib/importFiles.ts (a drop on the panel's own zone
  still wins via defaultPrevented). Joining a live document by view-role
  link renders view-only chrome: the toolbar collapses to tabs, search,
  Measure/Layers/Legend/Inspect and a "View only" badge, chat and its
  toggles hide, draw shortcuts drop (measure keys stay), and the command
  palette filters to view-safe groups. e2e: default-boot covers the
  welcome accept and dismiss-persists paths, react-smoke seeds the
  welcome flag; three unit tests pin the view-only toolbar.

- 2026-08-08: **command palette, tool shortcuts, panel states (UI polish
  phase 3)**. Cmd/Ctrl+K opens a Spotlight palette (@mantine/spotlight)
  over the same registries the toolbar renders: view switches, the quick
  tools, all seven menus, Export PNG and every plugin, preview items
  filtered by the existing setting. The toolbar's hardcoded Actions menu
  moved into toolMenus.ts, and Export PNG and the inspect toggle became
  shared helpers, so palette and toolbar render one table. One-letter
  shortcuts arm tools: P/L/G/C/R for the draw modes, M/A for
  distance/area, shown as tooltip hints on the mode controls; any armed
  mode shows a crosshair cursor on all three renderers. The data panels
  (geocoding, routing, weather, data-catalog) get skeleton loading rows
  and empty states that offer an action (new PanelStates primitives);
  their inline error text moved to red toasts, except weather, which
  shows an inline Retry because it loads on open. Panel cards animate in
  over 120ms (reduce-motion honored; close stays instant by design), the
  MapLibre/Leaflet controls get focus-visible rings, and 58 icon-only
  controls across 35 files got aria-labels. Dialog focus traps needed no
  work: every dialog is a Mantine Modal.

- 2026-08-08: **react e2e runs one worker on CI**. The suite's 3-per-run
  CI-only failures were wedged pages, not selectors: clicks stalled after
  "done scrolling", a page.evaluate never executed, and one browser died,
  with a different victim list each run. Playwright defaults to 2 workers
  on the 4-core runner, so two Cesium tabs software-rendering through
  swiftshader starved the machine. Local runs never reproduced it because
  spare cores absorbed the load.

- 2026-08-08: **panels dock, widgets go dark (UI polish phase 2, part 3)**.
  Right-anchored PanelCards now portal into a dock column at the map's top
  right and stack without collisions (Legend, live Comments and a tool
  panel can all be open); left/center panels and unit tests keep the
  floating card via a no-dock fallback. Map widgets match the chrome: the
  Cesium nav control loses its white box, MapLibre/Leaflet controls and
  attributions restyle via global.css, scrollbars are thin and dark. The
  toolbar dropdown menus swap emoji for Tabler icons from the registry,
  and the last alert/confirm calls became a confirm modal (project
  delete) and notifications (plugin errors). React e2e's console guard
  now records the failing resource URL and allows only the two backend
  health probes, which is what failed every CI run of the suite (no
  platform stack in that workflow, so the dev proxy answers 500; locally
  a running stack masked it).

- 2026-08-08: **one panel chrome, tokenized (UI polish phase 2, part 2)**.
  Every standard floating tool panel (~50 files) now renders through
  PanelCard/PanelHeader, which paints the header icon accent itself, and
  the GitHub-dark chrome hexes moved to Mantine theme variables app-wide
  (violet-4 in the theme is now the #a78bfa accent). Kept hand-rolled
  where the shape differs: SettingsPanel's wrapper (z-index above the nav
  toggle), the bottom bars (DataTable, Timeline), centered overlays (Tour,
  DragDropImport), self-scrolling wrappers (Raster, Toolbox), wrappers and
  close buttons pinned by tests (LiveComments, Legend, FeaturePicker), and
  ConvertPanel's blue-accented header. Map and data colors (MapLibre
  paint, Cesium colors, deck.gl, swatches, entity defaults) keep their
  literals by design.

- 2026-08-08: **MapLibre boots first, on the dark vector basemap (UI polish
  phase 2, part 1)**. A clean profile starts on the MapLibre globe with
  OpenFreeMap's dark style instead of Cesium on liberty; Cesium is one
  renderer switch away and persisted choices are untouched. 'dark' moved
  from the raster basemap list to a real vector style (its raster
  approximation stays for Cesium/Leaflet/minimap). Input chrome now comes
  from a theme-level `Input.extend` defaultProps instead of per-component
  `styles`, and the hand-rolled floating panel chrome collapsed into
  `PanelCard`/`PanelHeader`/`PanelCloseButton` primitives across the tool
  panels. e2e: a new default-boot spec pins the clean-profile boot, the
  Cesium-surface suites seed a persisted cesium renderer, the specs that
  still clicked pre-Actions-menu toolbar buttons go through the menu now,
  and the agent-layer chat seed moved to `addInitScript` so the running
  page can no longer clobber it before reload.

- 2026-08-08: **Cesium frames agent results top-down**, matching MapLibre's
  fitBounds. The shared camera records the camera's ground point as the
  look-at center, which only holds untilted: Cesium's default tilted flyTo
  poisoned that state, so a cesium → maplibre → cesium round trip could
  restore a view with the result off screen (caught by the e2e pick test,
  flaky since July; the react e2e suite runs in no CI workflow, so nothing
  flagged it).

- 2026-08-08: **the map owns the viewport (UI polish phase 1)**. The chat
  sidebar starts closed and toggles from a header icon (Ctrl+B unchanged, on
  phones the floating button remains); its header session switcher is the one
  session control, the dead Session 1/name/New/Clear row is gone. The toolbar
  merged into the single header row: brand and project left, viewer tabs and
  tools in the middle, offline/status/chat/theme right, with More, Plugins and
  Settings as icon buttons. The renderer and basemap selects moved off the
  toolbar into a map-corner popover control, the TILETOPIA/GEOLANG chips folded
  into one status dot with a per-service popover, and the minimap is off by
  default (Settings still has it). Ctrl+. (Cmd+. on mac) hides every piece of
  chrome for a map-only view. Map is now >90% of the viewport at rest.

- 2026-08-07: **one presence system, agora's**. Clicking a peer avatar in the live
  session header follows that peer: the local camera lands on every presence
  viewport they report until a local camera gesture takes it back, or a second
  click, or the peer leaving. Only a real gesture carries MapLibre's
  `originalEvent`, which is what keeps the client's own `jumpTo` from reading as
  the user grabbing the map, and because that jump publishes to the shared camera
  the minimap and the other renderers come along. The older room path lost its
  presence half: `collaboration.ts` no longer handles `Cursor` or `ViewChanged`,
  broadcasts no camera, and has no follow state, and the collab panel's eye icon
  is gone. That panel keeps chat, the online roster and LiveKit voice/video on the
  same tiletopia socket. Cursors and camera-follow now exist only inside a live
  document, which is the intended end state.
- 2026-08-07: **live documents have comment threads**. A comments panel in the
  live session controls: top-level comments with replies, resolve/unresolve
  with a resolved filter, delete-own, and an optional map anchor that flies
  the camera to where the comment was written. Carried as `comments/{id}`
  ops on the same agora log as every other live edit, so guests with edit
  links comment too, attribution frozen at write time. Deletion authority
  is UI-level only, the generic op log cannot enforce authorship.
- 2026-08-07: **the share dialog manages document members**. Members list
  with per-row role toggle and remove, an add row taking an exact platform
  user id (there is no directory to search), driving agora's PUT/DELETE
  membership routes. Server refusals surface verbatim, including the
  last-editor guard. Share-link guests see no members section.
- 2026-08-07: **the platform E2E gate covers live multiplayer**. agora is
  checked out, built, started and health-waited in platform-e2e.yml, and
  tests/e2e/live-session.spec.js runs a real browser client against one raw
  websocket peer: the browser starts a session from the header control, mints an
  edit share link, and the peer joins through nginx with the session token. It
  asserts both directions, an annotation placed in the browser arriving as an op
  on the peer and an op from the peer showing in the browser's panel, so the
  websocket upgrade on /agora/, agora's ordering and fan-out, and the viewtopia
  client are all in the gate. The job timeout went to 75 minutes to leave room
  for the added Rust build.

- 2026-08-07: **annotations render and place on MapLibre**, not Cesium only.
  Both renderer bindings moved out of AnnotatePanel into useAnnotationsCesium
  and useAnnotationsMapLibre, called from ViewerArea, so an annotation arriving
  from a live peer draws even with the panel closed. The pending placement is
  store state the renderer hooks watch, which is what lets either of them arm
  the map click, and "Place on map" no longer answers "No active viewer" on
  MapLibre. MapLibre draws each annotation as a DOM marker carrying its dot and
  label: a symbol layer needs a `glyphs` entry the basemaps mostly lack, so the
  label would go missing on all but one of them.

- 2026-08-06: the client half of agora, live multiplayer on a shared map
  document, landed in src/live/. A live document holds the layer list (order as
  a base62 fractional index, visibility, opacity, style overrides, layers by id
  only), annotations and camera bookmarks; ops are server ordered and last
  writer wins per key, applied optimistically and reconciled on ack. The socket
  resumes from the last applied sequence with exponential backoff and takes a
  snapshot when the service cannot replay; presence is throttled to one frame
  per 100 ms and dropped rather than buffered across reconnects. The header
  carries the session control, peer avatars and a view/edit share link dialog,
  peer cursors draw on MapLibre, and a share link opens the document through
  ?live=<token>. Annotations moved out of AnnotatePanel into a store so a
  session can own them. The client-side Project store stays as it is for local
  projects.

- 2026-08-06: the timelapse panel shows a "Pulling tiles…" spinner while
  either compare source still has tiles in flight, driven by MapLibre's
  source data events on whichever map holds each source, so a cold step's
  on-demand compute no longer looks like a hang.
- 2026-08-06: the timelapse panel left the preview gate as a real A/B time
  compare over geoplumb, proxied at /plumb/. The layer picker is the tile
  service's own list, filtered to the layers whose STAC collection advertises a
  temporal extent, and that extent becomes a sequence of month or year steps
  that A and B each pick from; each step asks for its own half-open interval,
  so the tiles are composited over that calendar month or year rather than a
  fixed date. Swipe puts B in the split view's second map clipped at the
  position slider, side by side leaves the split halved, and opacity blend
  draws both on the one map. Play walks B through the sequence at the speed
  slider's steps per second and any hand on B stops it. The panel is MapLibre
  only and says so on the other renderers, and it puts the split view back the
  way it found it on close. The platform compose gains the geoplumb service,
  its layer file (Copernicus DEM hillshade and Sentinel-2 NDVI) and a spill
  volume.

- 2026-08-06: the indoor panel left the preview gate as a real client of
  interiora, proxied at /api/indoor/. Venues come from the service, the floor
  picker is built from each venue's own ordinals, and the chosen floor's
  GeoJSON (unit polygons, doors, amenities) is drawn as an agent layer, so
  Cesium, MapLibre and Leaflet all show it; switching floors swaps it and
  closing the panel takes it off. Two map clicks set the route ends on the
  floor on screen, an accessible switch picks the wheelchair mode, and the
  answer draws as a line with its distance, ETA and turn instructions, showing
  the server's own message when a floor carries no graph node. An IndoorMapDoc
  .json can be uploaded, which refreshes the catalogue; a viewer-role account
  is told it needs editor rights. The hardcoded B1-to-Floor-3 list and the
  dead load button are gone. The platform compose gains the interiora service
  and a named volume for its documents.

- 2026-08-06: the photo panel left the preview gate as a real keyless client
  over two catalogues. Turning on photo markers arms a map click, which
  searches Panoramax (bbox from the click and the radius slider, metres
  converted at the clicked latitude) and Wikimedia Commons geosearch
  (lat|lon plus radius, origin=* for anonymous CORS) at once. Results land
  as Cesium point entities coloured per source, cleared when the toggle
  goes off or the panel closes. Clicking a marker or a result row shows the
  thumbnail with its author and license link, and the full image opens in a
  new tab. A source that fails costs its own results only. Panoramax
  thumbnails are host-probed the way the Panoramax plugin does, so photos
  on a down origin instance are dropped instead of rendering broken.

- 2026-08-05: the export panel left the preview gate as a real client for
  tiletopia's newly routed export API: ready assets and the server's
  advertised formats populate the pickers, start posts the job, status
  polls every 3s until ready or failed, and the download link pulls the
  file through an authed fetch into a blob anchor the way the COG export
  does. The fake resolution slider and the hardcoded stl/obj/gltf/ply
  list are gone, formats come from the backend.

- 2026-08-05: cached tiles now serve back to MapLibre. Raster basemap
  styles reference a cached:// scheme (registered beside the pmtiles
  protocol) that fetches from the network while online and answers from
  the offline tile cache when the fetch fails or the browser is offline,
  so regions downloaded in the Offline panel keep rendering without a
  network. MapLibre only: Cesium and Leaflet still build plain tile URLs,
  recorded in DESIGN_TODO.

- 2026-08-05: four preview stubs deleted instead of implemented (owner
  decision): noise and energy had no engine or data source anywhere in
  the platform, webxr had no Cesium XR path, point cloud compare had no
  registration or alignment substrate. Their panel keys, menu entries,
  switch cases and the compare_pointclouds agent command mapping are
  gone. tiletopia's server-side arvr module is untouched.

- 2026-08-05: the volume and assets panels left the preview gate. Volume:
  cut and fill over a polygon from the draw store, 64x64 grid clipped by
  even-odd test, heights from sampleTerrainMostDetailed, base height min,
  mean or typed, refuses to sample the ellipsoid provider and points at
  the Global Terrain panel instead of reporting zeros. Assets: real
  tiletopia pipeline, authed list/upload/delete on /api/v1/assets with
  XHR upload progress, asset status polled every 3s until ready or error
  (the upload response carries no job id, so job progress is not
  reachable from the viewer, recorded in DESIGN_TODO), add-to-globe
  loads the public tileset.json for ready assets.

- 2026-08-05: the flythrough and drone panels left the preview gate over a
  shared camera path helper (src/lib/cameraPath.ts): catmull-rom or linear
  spline parametrised by cumulative arc length so uneven waypoints fly at
  one speed, camera driven per animation frame with heading from a
  great-circle bearing and pitch from the height change, user input locked
  during playback and restored on pause, stop, completion, Escape and
  unmount. Flythrough records camera-position waypoints and flies them at
  a m/s speed. Drone draws a ground track by click (double-click ends),
  shows it as point and polyline entities, and simulates the flight
  raised by the altitude input above each clicked height.

- 2026-08-05: the model import panel left the preview gate, scoped honestly
  to glTF/GLB (Cesium's entity model layer takes nothing else, the
  OBJ/FBX/IFC claims are gone). Choose a file, click the globe to place it
  with the chosen scale and heading, placed models list with remove, blob
  URLs revoked on remove and unmount, entities stay on the globe after the
  panel closes. minimumPixelSize 64 keeps metre-scale models visible at
  globe zoom.

- 2026-08-05: the Cesium Ion and Google 3D panels left the preview gate.
  Ion: a token validates against api.cesium.com, becomes
  `Ion.defaultAccessToken`, persists in settings, and the account's assets
  list with per-asset add and remove (3D Tiles to primitives, imagery to
  imagery layers, terrain to the terrain provider, removal resets terrain
  to the ellipsoid as the Global Terrain panel does). Google 3D: an API
  key toggles Photorealistic 3D Tiles via the public root.json with
  on-screen credits, key persisted only after a successful load. Both
  show the switch-to-Cesium notice on other renderers.

- 2026-08-05: the Offline panel left the preview gate and caches for real.
  "Cache Current View" downloads the active raster basemap's tiles for the
  viewport at the current zoom plus two (capped at z19, refused over 2000
  tiles), with progress from tiles actually fetched, and records a named
  region (bbox, zoom range, tile count, bytes) in IndexedDB. Regions list
  from the store and delete evicts their tiles. Vector basemaps cache the
  nearest raster equivalent and say so. Cached tiles are not yet served
  back to the renderers offline, that needs the service worker tracked in
  DESIGN_TODO.

- 2026-08-04: the Global Terrain panel names the rejection behind its
  NO_SOURCE status. The catch-all message stays, with the provider's own error
  ("An error occurred while accessing /tiles/v1/terrain/layer.json.", "The tile
  format is not specified in the layer.json file.") on a line under it and the
  full error in `console.error`. Nothing was wrong deployment-side: probed
  against the live stack, `/tiles/v1/terrain/` reaches tiletopia through the
  nginx rewrite, terrain reads are exempt from auth, and the panel enables a
  real quantized-mesh provider. NO_SOURCE reproduces only when tiletopia is
  down, which the status now says.

- 2026-08-04: `pnpm audit` is clean: overrides in pnpm-workspace.yaml force the
  patched undici and `@babel/core`. Both are pinned to their current majors
  (`^7.29.0`, `^7.29.1`): an open `>=` range resolved them to the next major,
  which broke jsdom (undici 8 moved paths it deep-imports) and `pnpm dev`
  (Babel 8 misparses `<T = unknown>` arrow generics in .tsx that esbuild
  accepts, so only dev broke). All 13 advisories were dev-only (jsdom/vitest,
  the vite react plugin), nothing shipped to users.

- 2026-08-02: geodukt's `/run` now follows the shared `PLATFORM_JWT_SECRET` in
  the platform compose instead of a separate never-set variable, and the agent
  client sends the bearer everywhere geolang now enforces it: `/agent/models`
  and `/agent/geojson` fetches carry the header, and output downloads go
  through an authenticated fetch instead of a plain anchor, which cannot.

### Added

- 2026-08-08: **fullscreen toggle in the header**, on every renderer, via
  the browser fullscreen API. Cesium's own fullscreen widget is disabled
  so there is one control.

- 2026-08-06: **attribute table upgrades** (Tools ▸ 📋 Data Table): column
  sorting, a field calculator, virtual fields, attribute joins and column
  statistics, in `src/features/attributes/`. Headers cycle asc, desc and off,
  and the order is applied before the 500-row cap so the cap shows the true
  top rows. Fields are DuckDB SQL expressions over the layer's columns, with
  no expression parser added: as a virtual field the expression is evaluated
  for display only, added to the layer it is materialized into the features
  and the layer is replaced in place, so every renderer redraws it. A join
  picks a second layer and a key on each side, left joins them in DuckDB with
  the keys compared as text, and lands the match as a new layer with
  colliding columns prefixed. Stats give count, distinct, min, max, mean and
  median over the filtered rows, with a bar, line or pie chart through the
  existing chart views. In-place cell editing stays out.

- 2026-08-06: **convert loaded layers to cloud-native formats** (Data ▸ 🔄
  Convert). Pick a drawn or loaded vector layer and write it out as
  GeoParquet, FlatGeobuf, PMTiles or GeoJSON, downloaded straight from the
  browser. GeoParquet is a DuckDB spatial COPY, which stamps the GeoParquet
  `geo` metadata (1.0.0, WKB, bbox, PROJJSON CRS) onto the parquet; FlatGeobuf
  is serialized by the flatgeobuf package, because the GDAL write drivers in
  this duckdb-wasm build abort the wasm instance instead of writing a file;
  PMTiles calls the writer the layer list already uses. COG stays open, no
  browser-side writer exists yet.

- 2026-08-06: **browser geoprocessing toolbox** (Data ▸ 🧰 Geoprocessing),
  computed by topoi over wasm in a worker. Eighteen tools in one panel that
  renders from the catalogue in `src/toolbox/catalog.ts`: buffer, simplify,
  centroid, convex hull, explode, collect, intersection, difference, clip to
  a layer or to an extent, dissolve, union, voronoi, square and hex grids,
  spatial join, a per-feature validity report and make valid. Inputs are the
  drawn features and every loaded or plugin layer, results become map layers,
  and a batch runner chains steps so each reads a layer or the step before
  it, stopping at the first error with the failing step named. Every op runs
  in a local equirectangular frame centred on its inputs, so distances,
  tolerances and cell sizes are metres. The Turf.js geoprocessing plugin it
  supersedes is deleted, and that plugin's collect-with-field aggregation is
  replaced by plain multi-part collect.

- 2026-08-04: **raster analysis results are real layers**. Add as layer hands a
  result to the layer store every renderer draws from, so runs stack, survive a
  renderer switch, and get listed in the Layers panel with their own opacity and
  remove, instead of the single drape the panel used to own and replace on the
  next run. Raster results ride a new `rasterLayers` list rather than widening
  `AgentLayer`: an image shares none of the vector machinery (symbology, PMTiles
  export, feature bounds), and keeping it out of the vector list also keeps its
  multi-megabyte data URL out of saved project files. Drawn on all three
  renderers (MapLibre image source, Cesium single-tile imagery, Leaflet image
  overlay). The panel loses its overlay bookkeeping entirely.

- 2026-08-04: **focal and zonal statistics in the Raster panel**, on new
  terrano-core ops. Focal runs a moving window (min/max/mean/sum/std/median/
  majority/range, square or circular, any radius) over a source band or the
  panel's last result and drapes like any other grid. Zonal summarizes one
  input grouped by another, and the zones can be a band, a previous result, or
  a polygon layer already on the map, which burns onto the raster's own grid
  through the new rasterize op first. Rows land in a table keyed by zone, named
  after the source feature when the zones came from a layer.

- 2026-08-04: **polygonize in the Raster panel**, on a new terrano-core op of
  the same name. Traces connected runs of equal cells into GeoJSON polygons
  with holes, reading a source band or the panel's last result, so the flow is
  reclass then polygonize. Contours and polygons now share one result slot and
  one drape path. Polygonizing a continuous raster returns a square per cell,
  so the wrapper refuses an input with more than 256 distinct values and says
  to reclass first. Rings are wound to the GeoJSON convention (exterior
  counter-clockwise) after the flip to north-up.

- 2026-08-04: **spectral index presets and a reclassify UI in the Raster
  panel**. The NDVI block became a preset picker over NDVI, NDWI and EVI,
  each declaring its band roles and ramp in one table (`src/raster/indices.ts`):
  a normalized-difference index runs the wasm call, EVI runs its expression
  through band math, and preset band defaults clamp to what the raster
  actually holds. Reclass now has a class table with an equal-interval
  generator, reading either a source band or the panel's last result, which
  is how a slope or NDVI raster gets binned. Its top class runs past the data
  maximum because terrano bins by [min, max). Fixes the reclass result range,
  which was the class count rather than the assigned values, so the render
  saturated.

- 2026-08-04: **in-browser raster processing on terrano wasm**. The Data menu's
  Raster panel left the preview gate: load a GeoTIFF/COG by URL or file
  (geotiff.js, auto-downsampled to 1024px), run hillshade, slope
  (degrees/percent), aspect, NDVI and contours computed by terrano-core
  compiled to wasm in a web worker, the same engine tiletopia runs
  server-side, replacing the orphaned JS reimplementations in src/raster.
  Band math (expression over b1..bn) stays JS. Geographic rasters convert
  their degree cell size to ground meters at center latitude, so gradients
  read true. Results preview inline with the color ramps and drape onto
  MapLibre or Cesium when the raster is EPSG:4326, contours as GeoJSON lines.
  The wasm artifact is vendored (src/raster/wasm, regeneration steps in its
  README), unit tests run the real module via initSync, and a panels e2e
  exercises the worker path end to end in a browser. The terrain panel exports any live
  op (hillshade with its sun, slope, ndvi) over the current view as a web
  mercator COG through tiletopia's new gated `/analysis/export/` route: a
  resolution input in m/px, bearer-authenticated fetch, blob anchor download,
  and the server's plain-text refusal (malformed bbox, pixel cap) shown
  verbatim in the panel.
- 2026-08-04: **live NDVI layer**. The terrain panel's live section grew an
  NDVI button: sentinel-2 red and nir reduced to a monthly median and painted
  brown-tan-green, served tile by tile from the same
  `/tiles/v1/analysis/xyz/` endpoint as hillshade and slope and managed as an
  ordinary XYZ layer. The op takes no parameters, so it dedups on its plain
  tile URL. Requires the tiletopia analysis bbox to be configured, tiles
  answer 500 otherwise.
- 2026-08-04: **live terrain analysis layers**. The terrain panel can add
  hillshade or slope as an XYZ layer over tiletopia's
  `/tiles/v1/analysis/xyz/{op}/{z}/{x}/{y}.png`, rendered per tile on demand
  instead of one PNG for the current view. Hillshade gained azimuth and
  altitude inputs, which the one-shot Run now sends too, and they are baked
  into the layer's tile URL and name (`hillshade 315/45 (live)`). The layer
  goes into the OGC layer store, so the layer panel toggles and removes it like
  any other, and adding the same op and parameters twice reuses the layer
  already on the map. The tiles are anonymous, so this works signed out.

- 2026-08-02: **PMTiles as a layer source and an export target**. As a source:
  a PMTiles archive can be added by URL from the OGC panel or dropped onto the
  import panel as a local file (`src/features/pmtiles/source.ts`); vector
  archives draw one colour per source layer, raster archives drape as imagery,
  both on the MapLibre renderer only (Cesium has no provider for the protocol,
  and a `.pmtiles` basemap URL already worked before this). A dropped file
  lives for the session and is kept out of saved project files. As a target:
  every agent layer's row offers Export PMTiles, cut in the browser by
  geojson-vt/vt-pbf to zoom 12 and written by our own PMTiles v3 writer
  (`src/features/pmtiles/writer.ts`: gzipped root/leaf directories, clustered
  tile data, `vector_layers` metadata), round-trip tested against the pmtiles
  reader the map itself uses.

- 2026-08-02: **Data-driven symbology**: agent layers can be styled by their
  data with three renderers picked per layer in the layer panel
  (`src/features/symbology/`): graduated (equal-interval or quantile breaks,
  2–9 classes, any raster colour ramp), categorized (one editable colour per
  distinct value, capped at 12), and rule-based (ordered field/op/value rules,
  first match wins, unmatched features keep the layer colour). Colours are
  baked into simplestyle feature properties as before, so MapLibre, Cesium and
  Leaflet all render them with no renderer-specific code. A new Legend toolbar
  panel auto-generates one swatch row per class for every layer. Symbology
  survives the project file; files saved with the old single-field choropleth
  shape are migrated to graduated on load.

- 2026-08-02: **SQL workspace** (Data ▸ 🗄 SQL): run DuckDB SQL against
  everything already in the browser database, Ctrl+Enter or the Run button,
  results capped at 500 displayed rows, the last 25 queries kept in
  localStorage. The result can go straight onto the map as an agent layer via
  `queryAsGeoJson`, out as CSV or Parquet (`src/duckdb/exportFile.ts`), and a
  remote `.parquet` or `.csv` URL can be attached as a view.

- 2026-08-02: **Binary vector import**: GeoPackage (one layer per import),
  Shapefile with its sidecars or as a zip, FlatGeobuf and GeoParquet drop into
  the import panel and are read entirely in the browser by the DuckDB-WASM
  spatial extension (`src/duckdb/importVector.ts`). Sources with a CRS other
  than EPSG:4326 are reprojected on the way in, and every imported layer also
  lands as a queryable DuckDB table.

- 2026-08-02: **Project file**: save and open the whole workspace as one JSON
  file (`*.viewtopia.json`, schemaVersion 1): renderer, basemap including
  custom, camera, split view, agent layers with styles and choropleth, markers,
  OGC layers. New Project panel in the Data menu, drag and drop opens a project
  file directly, unknown schema versions and basemaps are rejected with a clear
  error. Chat, settings, bookmarks and offline stores deliberately stay out.

- **In-browser DuckDB-WASM Spatial** ([docs/duckdb-wasm.md](docs/duckdb-wasm.md))
  - New `src/duckdb/` module: lazy worker-backed `AsyncDuckDB` singleton, `query`/`exec`/`queryAsGeoJson` API, geo-format loaders (`registerGeoJson`, `attachParquetUrl`, `attachCsvUrl`)
  - Spatial extension (`INSTALL spatial; LOAD spatial;`) auto-loaded on first connection
- **SQL cell type** in notebooks
  - `'sql'` added to `CellType`; `executeSqlCell()` in [src/notebooks/runtime.ts](src/notebooks/runtime.ts)
  - Mantine table renderer with 100-row preview and full row count
  - "+ SQL" button in the cell toolbar
- **Map ↔ SQL bridge**
  - `showSqlAsLayer(sql, layerId)` notebook store action
  - "Show on map" button on SQL cell results; auto-detects `GEOMETRY`, WKT strings, or lon/lat pairs and renders to Cesium + Leaflet with auto-fit
- **Agent `sql_query` viewer command** ([src/viewer/commands.ts](src/viewer/commands.ts))
  - GeoLang agent can emit `{action: "sql_query", params: {sql, show_on_map, color, fit}}` over SSE
  - Results dispatched as `viewtopia:sql_result` / `viewtopia:sql_error` CustomEvents; last 20 summaries stashed on `window.__viewtopiaSqlResults`
- `add_geojson` viewer command now accepts a direct `params.geojson` object in addition to `params.url`
- Shared `renderGeoJson()` helper consolidates Cesium + Leaflet rendering for `add_geojson` and `sql_query`
- **Dataset styling for vector tiles** ([src/lib/datasetStyle.ts](src/lib/datasetStyle.ts))
  - Vector Tiles panel takes an optional ptolemy dataset ID and draws the source with the layers from `/api/v1/datasets/{id}/style`
  - Falls back to the panel's own fill + outline when the dataset has no convertible style, and conversion losses go to `console.debug`
  - Sprites from the response's optional `images` object are decoded and registered with `addImage` at their declared css size, with `icon-image` / `fill-pattern` references rewritten to match ([src/lib/styleImages.ts](src/lib/styleImages.ts))

### Dependencies

- Added `@duckdb/duckdb-wasm` (~5 MB, code-split into a secondary chunk; WASM still fetched lazily from jsDelivr at first use)

## [0.1.0] - 2026-05-30

### Added

- Initial release.
