# GRASS 8.5 against GeoLang

Read on 2026-12-27 from the GRASS 8.5.0 source, the manual page of the add-ons, and the GeoLang repos at their local HEAD. Nothing was built or run. A status comes from reading code, not from comparing results.

Paused by an owner call of 2026-12-28: batch A still has to be completed, with B1, B4, B6, C2, C3, D2 and E1 below, then the work moves to areas other than GRASS. The statuses are those of 2026-12-27, before batch A, so "Reach" is out of date for the raster ops, line tools, networks, surfaces, table tools and image periods. What is open, and in which order, is in `DESIGN_TODO.md` under "Algorithms from GRASS".

## Counts

| Directory | have | partly | in progress | planned | missing | not needed | all |
|---|---|---|---|---|---|---|---|
| raster | 32 | 26 | 7 | 23 | 38 | 26 | 152 |
| raster3d | 0 | 0 | 0 | 0 | 9 | 15 | 24 |
| vector | 39 | 29 | 1 | 0 | 20 | 14 | 103 |
| imagery | 9 | 10 | 0 | 1 | 23 | 4 | 47 |
| temporal | 6 | 14 | 0 | 1 | 3 | 27 | 51 |
| scripts | 29 | 12 | 0 | 0 | 11 | 30 | 82 |
| display | 0 | 0 | 0 | 0 | 0 | 33 | 33 |
| general | 0 | 0 | 0 | 0 | 0 | 25 | 25 |
| db | 1 | 0 | 0 | 0 | 0 | 12 | 13 |
| misc | 2 | 0 | 0 | 0 | 1 | 2 | 5 |
| ps | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| **the six module groups** | **115** | **91** | **8** | **25** | **104** | **116** | **459** |
| **all** | **118** | **91** | **8** | **25** | **105** | **189** | **536** |

The directories are 536, counted by `parity-work/check.py`, which also fails when one is not in this map. The containers `r.li`, `r.sim` and `v.lrs` are not counted, their inner modules are. 4 programs without a directory of their own (`r3.mapcalc`, `r3.univar`, `r3.colors`, `r3.colors.out`) are in the tables too. Of the add-ons, 124 are in the map: 16 have, 45 partly, 3 in progress, 60 missing.

"Not needed" modules only serve GRASS itself: its database, regions, mapsets, screen drawing and own file formats.

A module can be `have` and still not replace GRASS, because a user has to reach it. Of the 120 program names with `have`, 88 can be reached in the viewer or chat and 32 only through a layer file or command line. Of the 90 with `partly`, 44 can be reached in part, 33 only through a layer file or command line, 12 only through a server route without a caller, and 1 only as a library function.

Codes in the "Reach" column:

- **P**: a button, panel or chat tool of the running product.
- **S**: a server route of tiletopia, ptolemy or itinera that no panel and no chat tool calls. For a user this is the same as not there.
- **L**: a geoplumb layer file or a command line. Only the person who runs the server can edit the layer file. The product ships with two layers in it, a hillshade and an NDVI (`viewtopia/deploy/geoplumb-layers.toml`).
- **K**: a library function only.
- **P L** means both, and the note says what the viewer part lacks.

## What I would act on first

1. **A user's own terrain does not reach the terrain tools.** Slope, contours, viewshed, flood and solar in the viewer read SRTM, or tiles the operator put in the data folder. The server has a store for other grids (`DemStore` in tiletopia `elevation.rs`), and only tests fill it. The one tool that reads a user's file is the Raster Analysis panel, which shrinks it to 1024 pixels a side. A consultant with a 50 cm lidar DEM has no drainage, no viewshed and no solar on it.
2. **Every new GRASS op ends in a layer file.** The seven tracks, the three approved after them and the next three all add geoplumb ops. Without a way to run an op on an uploaded raster from the viewer or the chat, none of them replaces GRASS for a user. One general way fixes this for all ops at once.
3. **QGIS leaves the product, and with it many tools people can reach today.** The chat can run 170 QGIS algorithms (`ALLOWED_ALGORITHM_IDS` in geolang `qgis_session.py`). The owner decided on 2026-12-26 to remove QGIS. The list of what then has no replacement is below. I counted these as missing or partly, not as have.

## There, but not reachable from the viewer or chat

Ordered by worth to a consultant.

1. Drainage: flow direction, flow accumulation, basins and stream order. tiletopia already answers `POST /api/v1/analysis/terrain` for all four. The Terrain panel offers slope, aspect, hillshade and contours. It needs four more entries in the panel and one chat action. The route returns at most 256 cells a side and reads SRTM, see point 1 above.
2. Kriging and inverse distance from any points: tiletopia `POST /api/v1/geostatistics/interpolate`, with the kriging variance. No caller. Soil and pollution samples need it.
3. Positions along a road in km: ptolemy `/routes/{id}/locate`, `/subline`, `/events`. No caller.
4. Networks of a user's own lines: ptolemy `/networks/{id}/trace`, `/shortest-path`, `/isochrone`, `/tsp`, `/connectivity`. No caller. Water and power networks need `trace`.
5. Nearest facility, connected parts and busy links on roads: itinera `/network/closest-facility`, `/network/components`, `/network/betweenness`. No caller.
6. Classes from training areas: geoplumb `classifier`, with `geoplumb accuracy` for the error table. Layer file only.
7. Resampling, reprojection, mosaic and clip of rasters: geoplumb `run`, `build-vrt`, `clip_raster`. Command line only.
8. Ground points of a lidar file: `nubis pmf`, and thinning and outliers. Command line only, and tiletopia does not use nubis.
9. Statistic of an image stack over a chosen period, and the difference of two periods: geoplumb `stac` with `composite`, fan-in `combine`. Layer file only.
10. Distance to features, fill holes, drop small areas, ruggedness, position index, roughness: geoplumb ops. Layer file only.
11. Principal components, k-means at full size, image objects, texture, radar speckle, pansharpening: geoplumb ops. Layer file only.
12. Trend per pixel, anomaly and season dates: terrano `linear_trend`, `anomaly_zscore`, `phenology`. No caller in any repo.
13. Topology check of a dataset: ptolemy `/topologies/{name}/validate`. No caller.
14. Triangulation: `wasm_delaunay` is in the viewer's topoi build, the toolbox has no entry.
15. The seven tracks in progress land here too: solar energy, breached drainage, flood depth, height above drainage, runoff, travel cost, landforms, spline.

## What the chat loses when QGIS leaves

These GRASS jobs work in chat today only through a QGIS algorithm. I read the allow list and did not run them.

- Points along lines, splitting lines by length, offset lines of a layer (`v.to.points`, `v.split`, `v.parallel`)
- Random points and random selections (`v.random`, `v.kcv`)
- Raster values at points, statistics per polygon as columns, histogram per zone (`v.what.rast`, `v.rast.stats`, `r.coin` in part)
- Raster calculator, cell statistics over several rasters, reclassify, unique value report with areas (`r.mapcalc`, `r.series`, `r.reclass`, `r.report`)
- Fill sinks, fill nodata, ruggedness (`r.fill.dir`, `r.fillnulls`, `r.tri`)
- Heights from a raster on lines (`v.drape`)
- Shift, scale and turn a layer (`v.transform`)
- Triangulation, concave hull, repair of duplicates and holes, merge of lines, lines to areas and back
- Topological colouring, named in the chat instructions (`agent_manager.py`)

Batch A below replaces most of them. It should land before QGIS is taken out.

## Proposed batches

At most seven agents at a time. Tracks in one batch write to separate files, except the shared lists (`config.rs`, `lib.rs`, `mod.rs`, `reference.md`), which the join agent merges as it does for the seven tracks. The rules file of the GRASS tracks applies to all.

- **Batch 2:** wetness map, horizon, landscape measures. It comes first when this work goes on, then the comparison with WhiteboxTools, then batches B to F.

### Batch A: reach what is there

A1 goes first and alone, because the others use its list of ops. A2 to A7 then run side by side.

1. Run any op on an uploaded raster or on the platform's terrain, from one panel and one chat tool. The panel is drawn from a list of ops with their settings. The result is a layer and a downloadable GeoTIFF. Medium to large.
2. Table tools: raster values at points, statistics per polygon as columns, one or many rasters. Replaces `r.what`, `v.what.rast`, `v.rast.stats`. Small.
3. Surface from points: kriging and inverse distance in a panel and chat, spline when its track is pushed. Small.
4. Line tools in the toolbox: points and pieces at a distance, parallel lines, line to area and back, symmetric difference, triangulation, concave hull. Small.
5. Networks and road positions: panel and chat for ptolemy networks and routes, and itinera's nearest facility. Medium.
6. Image periods: a statistic of a chosen period, and the difference of two, with the index presets burn, moisture, built-up and ground temperature. Small.
7. Value of any raster on click, with a chart of all bands or dates. Small.

### Batch B: water reports

Needs the `drainage` track. Five side by side.

1. Basin above a point, with the point snapped to the stream. Small.
2. Stream lines with order, length and slope, and the path of a raindrop. Small.
3. Cut culverts and streams into a DEM, and export the repaired DEM. Small.
4. Runoff by the curve number method, and roughness from land cover as input for `runoff`. Small.
5. Terrain position, valley floors and curvature at several window sizes. Small.

Then, after 1 and 2, and after soil erosion and `runoff`:

6. Basin report: area, slope, longest flow path, height curve, time of concentration. Small.
7. Erosion and deposition of a storm. Large.

### Batch C: building sites and land

1. Area per class, cross table of two class maps, most common class per zone. Small.
2. Change between two DEMs with an error limit, sloped design plane, cut and fill. Small. It has to fit the earthworks work already planned.
3. Lidar statistics per cell, which gives canopy height and point density. Small.
4. DEM from contour lines. Medium.
5. Viewshed with earth curvature and target height, and the sum over many points. Small.
6. Shadow of one moment as a raster, and solar energy summed over a year. Small, needs the `solar` track.
7. Suitability map from weighted criteria rasters. Small.

### Batch D: roads, plans and CAD

1. Cross sections every x metres and heights on lines, for plain lines. Small, needs A4.
2. Repair of line and area layers: snap, break, dangles, gaps, holes, duplicates. Medium.
3. DXF export of contours, lines and parcels. Small.
4. Placing a scan by several control points, and the same for a vector layer. Medium.
5. Buildings and trees in lidar. Medium.
6. Lines to a shortest connecting network, weak links and capacity. Medium.
7. Station labels along a road, and labels from a column in the viewer. Medium.

### Batch E: environmental reports

1. Trend per pixel over years, on STAC and on local files. Small.
2. Water map with an automatic threshold, tasseled cap. Small.
3. Plant water use after FAO 56, and degree days. Small.
4. Forest breakup and diversity in a window. Small, needs `landscape measures`.
5. Links between habitats. Medium, needs `cost` and `landscape measures`.
6. Shallow landslide risk. Small, needs the wetness map.
7. Random and stratified sample points. Small.

Later, if asked for: species distribution with the 19 climate variables, smooth yearly curves, regression by random forest, sky view pictures, point density raster.

WhiteboxTools (MIT) has code for many of these: burning streams, longest flow path, hypsometry, stream statistics, multiscale terrain position, feature preserving smoothing, embankment mapping. Its comparison is approved and comes after batch 2, so do it before batch B and take code from it where it fits.

## Left out for good

- **Voxels** (`r3.*`, `v.vol.rst`, `t.rast3d.*`): they need a new data type in every layer of the platform, and no user has asked.
- **TOPMODEL** (`r.topmodel`) and its file formats: it needs calibration with river gauges. `runoff` and the curve number method answer the same reports.
- **SEBAL energy balance** (`i.eb.*`, `i.biomass`): an expert has to pick hot and cold pixels in every scene.
- **6S haze correction, raw Landsat and ASTER, old cloud masks, SPOT Vegetation** (`i.atcorr`, `i.landsat.toar`, `i.landsat.acca`, `i.aster.toar`, `i.modis.qc`, `i.in.spotvgt`, `r.in.aster`): the agencies deliver corrected images with a cloud band.
- **Canonical components, SMAP, support vector machines, Fourier filters, colour space change** (`i.cca`, `i.smap`, `i.svm.*`, `i.fft`, `i.ifft`, `i.rgb.his`, `i.his.rgb`): random forest, ONNX models and pansharpening do these jobs.
- **Random surfaces** (`r.surf.random`, `r.surf.gauss`, `r.surf.fractal`, `r.random.surface`, `r.random.cells`): test data for research.
- **Hand drawn ridges, thinning, flowlines, latitude raster** (`r.basins.fill`, `r.thin`, `r.flow`, `r.latlong`): older ways to get what other ops give.
- **Temporal algebra as a language** (`t.rast.algebra` in full, `t.vect.algebra`): the two date difference covers the common use.
- **Add-ons `r.futures.*` and `r.green.*`**: growth models and energy rules that need calibration for one country.
- **Everything under "not needed"**: GRASS bookkeeping, screen drawing and own formats.

Batch F is wildfire (`r.ros`, `r.spread`, `r.spreadpath`) and groundwater (`r.gwflow`, `r.solute.transport`), approved on 2026-12-27. `r3.gwflow` needs voxels.

One licence question for the owner: tiletopia sends drone photos to a NodeODM server, which is AGPL and not ours. That looks like the case the rule against third-party GPL and AGPL programs covers.

## The map

### Raster: terrain, sun and visibility

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r.slope.aspect` | slope, aspect, curvatures | partly | terrano terrain.rs, geoplumb `slope` `aspect`, tiletopia analysis.rs | P L | Curvatures are in the `geomorphon` track (profile, tangential), not reachable from the viewer. Partial derivatives missing. |
| `r.relief` | shaded relief | have | geoplumb `hillshade`, tiletopia analysis.rs | P L |  |
| `r.shade`, `d.shade`, `r.his`, `r.blend` | drape one picture over another | partly | viewer layer opacity over live hillshade | P | No multiply blend, so colours turn gray. Low, small. |
| `r.geomorphon` | landform classes | in progress | track `geomorphon`, terrano geomorphon.rs in the join worktree | L |  |
| `r.param.scale` | slope, curvature and landform at any window size | missing |  |  | Medium: noisy lidar needs a larger window than 3x3. Small. DEM. Wood 1996 thesis, Evans 1980. |
| `r.horizon` | horizon angle by direction | planned | owner's batch 2 `horizon` |  | Dozier and Frew 1990. |
| `r.sun` | solar energy per day | in progress | track `solar`, terrano solar.rs | L | The Solar panel today is noon only, no shadows (tiletopia analysis.rs `NoonIrradiance`). Cloud cover input missing. |
| `r.sunhours` | sun angle and hours of daylight | planned | owner's batch 2 `horizon` |  |  |
| `r.sunmask` | shadow of terrain at one moment | partly | viewer ShadowsPanel.tsx, action `scene.shadows` | P | A picture on the globe, no shadow raster or area. High for building sites, small once `solar` is in: its shadow search at one time. DEM or surface model. |
| `r.viewshed` | what an observer sees | have | terrano viewshed.rs, geoplumb `viewshed`, tiletopia `/analysis/viewshed` | P L | No earth curvature, refraction or target height. High for wind and mast reports, small. |
| `r.surf.area` | true area of sloped ground | missing |  |  | Medium: seeding and liner areas. Small. DEM. Jenness 2004, WhiteboxTools surface_area_ratio (MIT). |
| `r.plane` | tilted plane raster | missing |  |  | Medium: design surface of a pad. Small. None. Plane equation. |
| `r.volume` | volume of earth over a base | partly | viewer VolumePanel.tsx, ConstructionPanel.tsx through ptolemy `/surveys/compare` | P | 64 x 64 samples of the globe terrain, base is one level. Two uploaded surfaces and a sloped base are missing. |
| `r.contour` | contour lines | have | terrano contour.rs, geoplumb `contours`, RasterPanel, tiletopia `/analysis/terrain` | P L |  |
| `r.profile`, `r.transect` | raster values along a line | partly | viewer TerrainProfilePanel.tsx, chat `terrain_profile` | P | Terrain only. Any other raster is missing. Medium, small. |
| `r.flow` | flowlines and their length | missing |  |  | Low: flow accumulation covers most uses. Medium. DEM. Mitasova and Hofierka 1993. |
| `r.latlong` | latitude or longitude of each cell | missing |  |  | Low. Small. Any raster. projicio. |
| `r.circle` | distance rings round a point | partly | viewer plugin shape-tools (circles as vectors) | P | No raster. Low. |

### Raster: water and soil

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r.watershed` | drainage, basins, streams, slope length | partly | terrano hydrology.rs, watershed.rs, geoplumb `flow_direction` `flow_accumulation` `watershed` `stream_order`, tiletopia `/analysis/terrain` | L | tiletopia serves all four, the viewer calls none (src/lib/terrainAnalysis.ts sends slope, aspect, hillshade, contours). Track `drainage` adds breaching and flow split. Slope length is in `soil erosion`. Stream power index missing. Weighted rain input missing. |
| `r.water.outlet` | basin above one point | missing |  |  | High: the first question for a culvert, bridge or pond. Small. DEM and a point. Reverse walk over flow direction, Jenson and Domingue 1988, with pour point snap. `watershed` only gives basins of the region border. |
| `r.stream.extract` | stream network from a DEM | partly | geoplumb `stream_order` | L | Raster only. Stream lines with order, length and slope are missing. High, small. DEM. Thinning is not needed, lines follow flow direction. |
| `r.terraflow` | flow accumulation of very large DEMs | partly | geoplumb `flow_accumulation` | L | The region is held in memory. Low, large. |
| `r.fill.dir` | fill pits, flow direction | partly | terrano `fill_sinks` (also in terrano-wasm), `flow_direction` | L | The filled or breached DEM is not an output. High, small: return it from the `drainage` kernel. |
| `r.basins.fill` | basins from hand drawn ridges | partly | geoplumb `watershed` | L | Ridge input missing. Leave out. |
| `r.carve` | cut a stream or culvert into a DEM | missing |  |  | High: lidar roads act as dams, every culvert needs it. Small. DEM and lines. WhiteboxTools burn_streams_at_roads, fill_burn (MIT), Lindsay 2016. |
| `r.lake` | flooded area connected to a point | in progress | track `lake`, terrano flood.rs `flood_depth` | L | The Flood panel today also floods basins the water cannot reach. |
| `r.sim.water` | water depth and discharge of a storm | in progress | track `runoff`, terrano runoff.rs | L |  |
| `r.sim.sediment` | erosion and deposition by a storm | missing |  |  | High for construction erosion plans. Large. `runoff` output, soil, cover. Mitas and Mitasova 1998, or the simpler USPED of Mitasova and others 1996. |
| `r.topidx` | wetness index | planned | owner's batch 2 `wetness map` |  |  |
| `r.topmodel` | rainfall to river flow | missing |  |  | Low: calibration needed. Large. Rain series, wetness index. Beven and Kirkby 1979. |
| `r.uslek` | soil erodibility factor | planned | owner's batch 1 `soil erosion` |  |  |
| `r.usler` | rain erosivity factor | planned | owner's batch 1 `soil erosion` |  |  |
| `r.gwflow`, `r3.gwflow` | groundwater level and flow | missing |  |  | Waits for a customer (DESIGN_TODO). Large. Aquifer data. MODFLOW 2005 manual, public domain. |
| `r.solute.transport` | spread of a pollutant in groundwater | missing |  |  | Waits with r.gwflow. Large. MT3DMS manual. |

### Raster: cost, distance, fire

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r.cost`, `r.walk`, `r.path` | travel cost and cheapest path | in progress | track `cost`, terrano least_cost.rs | L |  |
| `r.drain`, `scripts/r.drain` | path of water or lowest cost downhill | partly | track `cost` `least_cost_path` | L | Raindrop path over a DEM missing. High, small. DEM and a point. Follow flow direction. |
| `r.grow.distance` | distance to the nearest feature | partly | geoplumb `proximity` | L | Value or id of the nearest feature is missing. Low, small. |
| `r.distance` | closest points between two rasters' objects | missing |  |  | Low: `find_nearest` in chat does it for vectors. Small. |
| `r.buffer`, `r.buffer.lowmem` | distance zones | have | geoplumb `proximity` then `reclassify` | L | Vector buffer is in the viewer. |
| `r.grow` | widen areas by cells | partly | geoplumb `proximity` then `mask` | L | The widened cells do not keep the old values. Low, small. |
| `r.ros` | fire spread rate | missing |  |  | Waits for a customer. Medium. Fuel, moisture, wind. Rothermel 1972. |
| `r.spread`, `r.spreadpath` | fire spread over time | missing |  |  | Waits for a customer. Medium, after r.ros. Finney 2002. |

### Raster: statistics and tables

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r.univar` | mean, range, deviation, percentiles of a raster | partly | viewer raster/operations.ts `computeStats`, geoplumb `/zonal` | P L | Median and percentiles missing. Medium, small. |
| `r.stats`, `r.report`, `r.describe` | area and cell count per class | missing |  |  | High: "hectares per land cover class" is in every report. Small. Class raster. Counting by true cell area. |
| `r.coin`, `r.cross` | area of each pair of classes in two maps | missing |  |  | High: land cover change table. Small. Two class rasters. Cross tabulation, Pontius and others 2004. |
| `r.kappa` | accuracy of a classification | have | geoplumb accuracy.rs, `geoplumb accuracy` | L | The reference is points or polygons, not a raster. |
| `r.statistics`, `r.stats.zonal` | statistic per zone | have | terrano zonal.rs, RasterPanel, geoplumb `/zonal` | P L | Count, sum, min, max, mean, deviation. The panel reads at most 1024 pixels a side. |
| `r.stats.quantile`, `r.quantile` | percentiles, per zone or whole | missing |  |  | Medium. Small. Raster and zones. Sorting. |
| `r.mode` | most common class per zone | missing |  |  | Medium: land cover of each parcel. Small. Same table as r.coin. |
| `r.covar` | correlation between rasters | missing |  |  | Low. Small. geoplumb pca.rs already computes the covariance. |
| `r.regression.line`, `r.regression.multi` | regression between rasters | missing |  |  | Low: nubis OLS does it for vector layers in the viewer. Small. |
| `r.support.stats` | refresh stored statistics | not needed |  |  | GRASS file upkeep. |
| `r.what` | raster values at points | partly | geoplumb `pixel-info`, viewer plugin point-sampling (elevation, slope, aspect) | P L | Any raster at a click or at a point layer is missing in the viewer. High, small. |

### Raster: algebra, windows and shapes

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r.mapcalc`, `r.mapcalc.simple` | raster calculator | partly | viewer raster/operations.ts, geoplumb `bandmath`, fan-in `combine` | P L | Viewer takes one file at 1024 pixels a side. geoplumb has no sine, cosine, modulo or neighbour cells. High, small. |
| `r.neighbors` | moving window statistics | have | terrano focal.rs, RasterPanel, geoplumb `focal` | P L | The viewer has 8 statistics, geoplumb 4. No weights or percentiles. |
| `r.mfilter` | custom window filter | have | geoplumb `convolve` | L |  |
| `r.texture` | texture measures | have | geoplumb `texture` | L | 8 of about 14 measures. |
| `r.smooth.edgepreserve` | smooth but keep edges | partly | geoplumb `mean_shift` | L | Diffusion is missing, and `mean_shift` is slow on DEMs. Medium for noisy lidar, small. Perona and Malik 1990, WhiteboxTools feature_preserving_smoothing (MIT). |
| `r.clump` | number connected areas | partly | terrano polygonize.rs | P L | Gives polygons, no numbered raster. Part of `landscape measures`. |
| `r.reclass`, `r.recode` | change classes or ranges | have | terrano algebra.rs, RasterPanel, geoplumb `reclassify` | P L |  |
| `r.reclass.area` | drop small areas | have | geoplumb `sieve` | L |  |
| `r.rescale` | stretch values to a range | have | `geoplumb run --scale`, band math | P L |  |
| `r.rescale.eq` | equalize a histogram | missing |  |  | Low. Small. Any raster. |
| `r.null` | set or replace nodata | partly | geoplumb `cast`, `mask`, `fill_nodata` | L | Replace nodata by a chosen value is missing. Low, small. |
| `r.mask` | limit work to an area | have | geoplumb `clip_raster`, `mask` | L | A user cannot clip a raster to a polygon in the viewer. High to expose. |
| `r.thin` | thin wide lines to one cell | missing |  |  | Low: only needed for scanned maps. Small. Zhang and Suen 1984. |
| `r.to.vect` | raster to polygons, lines or points | partly | terrano polygonize.rs, RasterPanel | P L | Areas only. Lines from cells missing, needed for streams. |
| `r.object.geometry` | size and shape of areas | planned | owner's batch 2 `landscape measures` |  |  |
| `r.li.cwed`, `r.li.dominance`, `r.li.edgedensity`, `r.li.mpa`, `r.li.mps`, `r.li.padcv`, `r.li.padrange`, `r.li.padsd`, `r.li.patchdensity`, `r.li.patchnum`, `r.li.pielou`, `r.li.renyi`, `r.li.richness`, `r.li.shannon`, `r.li.shape`, `r.li.simpson` | landscape measures: patches, edges, diversity | planned | owner's batch 2 `landscape measures` |  | McGarigal and Marks 1995. |
| `r.li.daemon` | background worker of r.li | not needed |  |  | Internal program. |

### Raster: surfaces, resampling, gaps

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r.resamp.interp`, `r.resamp.stats`, `r.resamp.filter`, `r.resample`, `r.proj` | change cell size or CRS | have | geoplumb resample.rs, reproject.rs, `geoplumb run --resampling` | L | near, bilinear, cubic, spline, lanczos, average, mode, min, max, median. Gauss filter missing. Not in the viewer. |
| `r.resamp.bspline`, `v.surf.bspline` | spline surface with smoothing | missing |  |  | Low: track `spline` covers it for points. Medium. Brovelli and others 2004. |
| `r.resamp.rst` | smooth a raster to finer cells | missing |  |  | Low. Small after `spline`: feed cells as points. |
| `r.fillnulls`, `r.fill.stats` | fill holes in a raster | have | geoplumb `fill_nodata` | L | Inverse distance and nearest, as gdal_fillnodata. |
| `r.surf.idw`, `v.surf.idw` | surface from points, inverse distance | partly | nubis interpolation.rs, geoplumb `idw`, `grid`, tiletopia `/geostatistics/interpolate` | L | geoplumb reads LAS and COPC only. CSV and GeoJSON points are planned. The tiletopia route takes any points and nothing calls it. |
| `r.surf.contour` | DEM from contour lines | missing |  |  | High: old site plans come as contours. Medium. Contour lines. Triangulate with topoi delaunay.rs, or `spline` with line vertices. Hutchinson 1989. |
| `r.patch` | join rasters side by side | have | geoplumb fan-in `mosaic`, `build-vrt` | L |  |
| `r.in.lidar`, `r.in.pdal`, `r.in.xyz` | raster of point statistics | partly | geoplumb `grid` (`average`, `nearest`), `idw` | L | Highest, lowest, count, range and percentile per cell missing. High: canopy height and point density. Small. LAS, COPC. Counting. |
| `r.surf.random`, `r.surf.gauss`, `r.surf.fractal`, `r.random.cells`, `r.random.surface` | made up random surfaces | missing |  |  | Leave out. Low: error simulation in research. Small. |
| `r.random` | random sample cells and points | missing |  |  | Medium: field sample plans. Small. Raster or area. Stratified sampling, Cochran 1977. |

### Raster: time stacks and output

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r.series` | statistic of many rasters, cell by cell | partly | geoplumb `stac` `composite`, terrano timeseries.rs | L | 8 statistics on STAC only. The trend in terrano `linear_trend` has no caller. Local file stacks missing. High, small. |
| `r.series.interp` | raster between two dates | planned | owner's batch 1 `cloud gaps` |  |  |
| `r.series.accumulate` | sum of degree days | missing |  |  | Medium: crops and pests. Small. Daily temperature stack. McMaster and Wilhelm 1997. |
| `r.composite`, `r.rgb` | build or split a colour picture | have | geoplumb PNG `rgba`, `run --bands` | L |  |
| `r.colors`, `r.colors.stddev`, `r3.colors`, `r.colors.out`, `r3.colors.out`, `r.what.color` | colour tables | have | viewer raster ramps, geoplumb `color_relief`, `ramp` | P L | Standard deviation breaks missing. |
| `r.in.gdal`, `r.import`, `r.external`, `r.in.srtm`, `r.in.bin` | read raster files | have | geoplumb sources, tiletopia upload, RasterPanel | P L | The viewer takes GeoTIFF, tiletopia also HGT, DTED and JPEG 2000. The rest only in a layer file. |
| `r.in.wms` | read WMS and WMTS | have | viewer OgcServicesTab.tsx, geoplumb `wms` `wmts` | P L |  |
| `r.in.aster` | read ASTER scenes | missing |  |  | Leave out: the Terra SWIR bands stopped in 2008. |
| `r.out.gdal`, `r.out.png`, `r.external.out` | write raster files | have | `geoplumb run`, RasterPanel COG export | P L |  |
| `r.out.ascii`, `r.out.xyz` | write text grids | missing |  |  | Low: hydraulic models still take .asc. Small. geoplumb reads both formats already. |
| `r.buildvrt` | virtual mosaic | have | `geoplumb build-vrt` | L |  |
| `r.tile`, `r.tileset` | cut a raster in tiles | have | `geoplumb pyramid`, `chips` | L |  |
| `r.out.mpeg`, `r.out.vtk`, `r.out.pov`, `r.out.vrml`, `r.out.ppm`, `r.out.ppm3`, `r.out.mat`, `r.in.mat`, `r.out.gridatb`, `r.in.gridatb`, `r.in.png`, `r.in.poly`, `r.in.ascii`, `r.out.bin` | odd or GRASS only formats | not needed |  |  | GRASS text, TOPMODEL, POV-Ray, VRML, PPM, Matlab 4. |
| `r.category`, `r.compress`, `r.info`, `r.quant`, `r.region`, `r.support`, `r.timestamp`, `r.mask.status`, `r.pack`, `r.unpack`, `r.semantic.label`, `r.to.rast3`, `r.to.rast3elev` | GRASS map upkeep | not needed |  |  | File metadata, regions, archives and voxel stacking. `geoplumb info` prints file facts. |

### Raster 3D (voxels)

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r3.mapcalc`, `r3.neighbors`, `r3.univar`, `r3.stats`, `r3.gradient`, `r3.flow`, `r3.cross.rast`, `r3.to.rast`, `v.vol.rst`, `v.to.rast3`, `r3.in.xyz`, `r3.in.lidar`, `v.what.rast3` | voxel algebra, statistics, interpolation, sections | missing |  |  | Low: geology and groundwater work, no user has asked. Large as a set. A voxel type does not exist in terrano. Kriging or splines in 3D would come first. |
| `r3.out.netcdf` | write voxels to NetCDF | missing |  |  | Low, with the row above. |
| `r3.in.ascii`, `r3.in.bin`, `r3.in.v5d`, `r3.info`, `r3.mask`, `r3.mkdspf`, `r3.showdspf`, `r3.null`, `r3.out.ascii`, `r3.out.bin`, `r3.out.v5d`, `r3.out.vtk`, `r3.retile`, `r3.support`, `r3.timestamp` | GRASS voxel files | not needed |  |  | No voxel store here. |

### Vector: geometry

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `v.buffer` | buffer | have | topoi buffer.rs, viewer toolbox, chat, geodukt | P |  |
| `v.overlay`, `v.clip`, `v.select` | overlay, clip, select by location | have | topoi overlay.rs, viewer toolbox, chat `clip_layer` `spatial_join` | P | Symmetric difference is in topoi, not in the toolbox. Small. |
| `v.dissolve` | merge areas by attribute | have | topoi `fc_dissolve`, toolbox, geodukt | P |  |
| `v.patch` | join layers | have | toolbox `union`, SQL | P |  |
| `v.hull` | convex hull | have | topoi, toolbox | P | 2D only. |
| `v.voronoi` | nearest areas of points | have | topoi voronoi.rs, toolbox, chat `voronoi` | P |  |
| `v.delaunay` | triangles between points | partly | topoi delaunay.rs, in topoi-wasm | K | The wasm function is built, the toolbox has no entry. Medium, small. |
| `v.mkgrid` | square or hex grid | have | topoi grid.rs, toolbox | P |  |
| `v.generalize` | simplify and smooth | partly | topoi `simplify`, toolbox, sketching plugin | P | Smoothing is one drawn line at a time. Keeping shared borders is missing. Medium, medium. Visvalingam 1993, Chaikin 1974. |
| `v.parallel` | parallel line | partly | viewer sketching plugin | P | One drawn line, not a layer. High for road corridors, small. topoi buffer code. |
| `v.split`, `v.to.points`, `v.segment` | cut lines, points every x metres | partly | ptolemy `/routes/{id}/subline`, sketching densify | S | Points or pieces at a fixed distance over a layer missing. High: chainage points and sections on roads. Small. Lines. |
| `v.transform`, `v.rectify` | shift, scale, turn, fit to control points | missing |  |  | Medium: site plans in local grids. Small. Lines and point pairs. Least squares affine, Helmert. |
| `v.clean`, `v.fill.holes`, `v.build.polylines` | repair and tidy | partly | topoi validity.rs, toolbox `make-valid`, ptolemy `/topologies/{name}/validate` | P | Snap, break at crossings, remove dangles, gaps, holes and duplicates missing. High: consultant data from CAD. Medium. topoi snap.rs. Martinez and others 2009. |
| `v.type`, `v.to.lines`, `v.centroids` | change between areas, lines, points | partly | toolbox `centroid`, `explode` | P | Area to line and line to area missing. Low, small. |
| `v.drape`, `v.to.3d` | add heights to a vector | missing |  |  | High: road lines and pipes need z. Small. Lines and DEM. Bilinear sampling. |
| `v.extrude` | raise areas to 3D | partly | ptolemy `/3d/extrude`, viewer 3D buildings | P | The viewer raises buildings only, the ptolemy route has no caller. |
| `v.perturb` | move points at random | missing |  |  | Low: privacy masking. Small. |
| `v.random` | random points in an area | missing |  |  | Medium: field sample plans, with r.random. Small. |
| `v.kcv` | split points in test groups | missing |  |  | Low. Small. geoplumb `chips` does it for images. |
| `v.edit` | edit features | have | viewer DatasetEditorPanel.tsx, sketching plugin | P |  |
| `v.proj`, `m.proj` | change CRS | have | projicio, geodukt `reproject`, `geoplumb run --crs`, coordinate-tools plugin | P L |  |

### Vector: attributes and statistics

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `v.extract`, `v.db.select`, `db.select`, `v.what` | pick or query features | have | viewer data table, DuckDB SQL, chat `sql_query`, `find_feature` | P |  |
| `v.db.addcolumn`, `v.db.dropcolumn`, `v.db.renamecolumn`, `v.db.update`, `v.db.droprow`, `v.db.join`, `v.reclass` | edit attribute columns | have | viewer features/attributes, geodukt `schema_map` `expression`, SQL | P |  |
| `v.to.db`, `v.report` | length and area as attributes | have | geodukt `expression` `$area` `$length` | P | Slope and azimuth of lines missing. Low, small. |
| `v.univar`, `v.db.univar`, `db.univar` | statistics of a column | have | viewer AttributeTools.tsx `columnStats`, SQL | P |  |
| `v.class` | class breaks | have | viewer symbology.ts, jung classification.rs | P | Equal, quantile, zero centred, natural breaks, standard deviation. |
| `v.vect.stats`, `v.neighbors`, `v.qcount` | count and sum points in areas or cells | have | chat `aggregate_by_region`, action `analysis.spatial_stats` | P |  |
| `v.what.vect`, `v.distance` | attributes or distance of nearest feature | have | toolbox `spatial-join`, chat `find_nearest` | P |  |
| `v.rast.stats` | raster statistics per polygon | partly | RasterPanel zonal, geoplumb `/zonal` | P L | The result is a table beside the map, not columns of the layer. 1024 pixels a side. High, small. |
| `v.what.rast`, `v.sample` | raster value at points | partly | viewer plugin point-sampling | P | Terrain only. High, small, with r.what. |
| `v.what.strds`, `t.vect.what.strds`, `t.vect.observe.strds`, `t.rast.what` | values over time at points | partly | geoplumb `/zonal/{layer}/series`, viewer RegionWatchPanel.tsx | P L | Polygons only, and new readings only in the panel. A chart of the past for a point or parcel is missing. High, small. |
| `v.cluster` | groups of points | have | chat `cluster_points` | P |  |
| `v.kernel` | point density | partly | chat `generate_heatmap`, HeatmapPanel.tsx | P | A picture. A density raster per square km is missing. Medium, small. Silverman 1986. |
| `v.normal` | test for normal distribution | missing |  |  | Low. Small. |
| `v.outlier` | remove wrong points | partly | nubis `outlier-removal` | L | By distance in space, not by height above a surface. Low. |
| `v.label`, `v.label.sa` | labels | missing |  |  | Medium: no label setting in viewer symbology.ts. Medium in the viewer: MapLibre places labels itself. Label column and size. |
| `v.surf.rst` | smooth surface from points | in progress | track `spline`, nubis spline.rs | L | Slope from the spline, anisotropy and cross validation missing. LAS and COPC only until CSV and GeoJSON are read. |

### Vector: networks and roads

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `v.net.path`, `v.net.iso`, `v.net.allpairs`, `v.net.distance`, `v.net.timetable` | routes, travel time, distance tables, transit | have | itinera, viewer RoutingPanel, TravelTimePanel, chat `compute_route` | P | On the OpenStreetMap roads only. A user's own lines go through ptolemy `/networks/{id}/*`, which nothing calls. |
| `v.net.salesman` | shortest round trip | have | itinera `/delivery/optimize`, viewer logistics plugin | P |  |
| `v.net.alloc`, `v.net.components`, `v.net.centrality` | nearest centre, connected parts, busy links | partly | itinera network_analysis.rs, `/network/closest-facility` `/network/components` `/network/betweenness` | S | No panel or chat tool. Closeness and degree missing. |
| `v.net.bridge`, `v.net.connectivity`, `v.net.flow` | weak links, capacity | missing |  |  | Medium: water mains and evacuation. Medium. Line network. Tarjan 1974, Edmonds and Karp 1972. |
| `v.net.spanningtree`, `v.net.steiner` | shortest connecting network | missing |  |  | Medium: cable and pipe layout. Small. Line network. Kruskal 1956, Kou and others 1981. |
| `v.net.visibility` | paths around obstacles | missing |  |  | Low. Medium. Polygons. Lee 1978. `least_cost_path` does it on a raster. |
| `v.net` | build a network from lines | partly | ptolemy `/datasets/{id}/networks`, `/networks/{id}/edges` | S | No panel or chat tool. |
| `v.lrs.create`, `v.lrs.label`, `v.lrs.segment`, `v.lrs.where` | positions along a road in km | partly | ptolemy `/datasets/{id}/routes`, `/routes/{id}/locate` `/subline` `/events` | S | No panel or chat tool. Station labels missing. High for roads, small. |

### Vector: lidar and files

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `v.lidar.edgedetection`, `v.lidar.growing`, `v.lidar.correction` | separate ground, buildings, trees | partly | nubis filter.rs `pmf`, `ground-classify` | L | Ground only. Buildings and trees missing. High: bare ground DEM from a drone survey. Medium. LAS. Zhang and others 2003, Pingel and others 2013. |
| `v.decimate` | thin points | have | nubis `thin` | L |  |
| `v.profile` | profile of a lidar strip | partly | ptolemy `/pointclouds/{id}/profile` | S | Medium, small. |
| `v.in.lidar`, `v.in.pdal`, `v.out.lidar` | read and write LAS | have | tiletopia upload, nubis io.rs | P L |  |
| `v.in.ogr`, `v.import`, `v.external`, `v.in.wfs`, `v.in.dxf`, `v.in.lines`, `v.in.db`, `v.in.geonames` | read vector files and services | have | viewer importFiles.ts, OgcServicesTab.tsx, geoplumb sources, geokode | P L | The viewer reads GeoJSON, KML, GPX, CSV, GeoPackage, shapefile, FlatGeobuf, Parquet and WFS. DXF, file geodatabase, GML and MapInfo only in a layer file. |
| `v.out.ogr`, `v.external.out`, `v.out.postgis` | write vector files | have | viewer convert, `geoplumb run` | P L | The viewer writes GeoParquet, FlatGeobuf, PMTiles and GeoJSON. Shapefile and GeoPackage only on the command line or in a chat workflow. |
| `v.out.dxf` | write CAD | partly | tiletopia dxf_export.rs (sections of 3D models) | P | Contours, parcels and lines to DXF missing. High for engineers, small. verne and geoplumb read DXF already. |
| `v.to.rast` | burn features into a raster | have | terrano rasterize.rs, geoplumb `rasterize` | L |  |
| `v.in.ascii`, `v.out.ascii`, `v.out.svg`, `v.out.vtk`, `v.out.pov`, `v.in.e00`, `v.in.mapgen`, `v.in.region`, `v.pack`, `v.unpack` | old or GRASS only formats | not needed |  |  | CSV and GeoJSON take their place. |
| `v.build`, `v.build.all`, `v.category`, `v.colors`, `v.colors.out`, `v.db.connect`, `v.db.addtable`, `v.db.droptable`, `v.db.reconnect.all`, `v.info`, `v.support`, `v.timestamp` | GRASS map upkeep | not needed |  |  | Topology files, category numbers, table links. Colours are in symbology. |

### Imagery

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `i.vi` | vegetation and water indices | partly | viewer raster/indices.ts (NDVI, NDWI, EVI), band math, geoplumb `bandmath` | P L | 3 presets of about 15. NBR for burns, SAVI, NDMI, NDBI are one line each. High, small. Two or more bands. |
| `i.tasscap` | brightness, greenness, wetness | missing |  |  | Medium. Small. Landsat or Sentinel-2. Coefficients of Kauth and Thomas 1976, Nedkov 2017. Presets over `bandmath`. |
| `i.albedo`, `i.emissivity` | albedo and emissivity of the ground | missing |  |  | Low alone, needed for heat maps. Small. Liang 2001, Sobrino 2008. |
| `i.topo.corr` | mountain shading correction | planned | owner's batch 1 `mountain shading` |  |  |
| `i.atcorr` | remove haze from raw images | missing |  |  | Low: Sentinel-2 L2A and Landsat Level 2 come corrected. Large. 6S, Vermote and others 1997. |
| `i.landsat.toar` | raw Landsat to reflectance | missing |  |  | Low, same reason. geoplumb does it for Pleiades, SPOT, WorldView. Small. USGS handbook. |
| `i.aster.toar`, `i.in.spotvgt`, `i.landsat.acca`, `i.modis.qc` | old sensors and cloud masks | missing |  |  | Leave out: `item_mask` on a STAC source masks clouds by the delivered class band. |
| `i.pansharpen` | sharpen colour with gray band | have | geoplumb `pansharpen` | L | One method of three. |
| `i.pca` | principal components | have | geoplumb `pca` | L |  |
| `i.cca` | canonical components | missing |  |  | Leave out. Low, small. |
| `i.cluster` | classes without training | have | geoplumb `kmeans`, viewer plugin raster-classification | P L | The plugin reads 512 pixels a side. |
| `i.gensig`, `i.maxlik`, `i.gensigset`, `i.smap`, `i.svm.train`, `i.svm.predict` | classes from training areas | have | geoplumb `classifier` (random forest), `onnx` | L | Another method for the same job. Not in the viewer: high to expose. |
| `i.segment` | cut an image in objects | have | `geoplumb segment` | L |  |
| `i.oif` | best three bands | missing |  |  | Low. Small. Chavez 1982. |
| `i.spectral` | values of all bands at a point | partly | `geoplumb pixel-info` | L | No chart in the viewer. Medium, small, with r.what. |
| `i.image.mosaic` | mosaic images | have | geoplumb `mosaic`, `stac` `latest` | L |  |
| `i.colors.enhance` | automatic contrast | partly | geoplumb `gray` range set by hand | L | A 2 to 98 percent stretch missing. Medium, small. |
| `i.fft`, `i.ifft`, `i.zc` | Fourier filters, edges | missing |  |  | Low: `convolve` does smoothing and simple edges. Medium. Cooley and Tukey 1965, Canny 1986. |
| `i.rgb.his`, `i.his.rgb` | colour space change | missing |  |  | Leave out: `pansharpen` does not need it. |
| `i.rectify`, `i.ortho.transform` | place a scan or photo by control points | partly | viewer overlay/georeference.ts, ImageOverlayPanel.tsx | P | Four corners only. Several control points with an error report missing. High: scanned plans. Medium. Least squares, first to third order polynomial, thin plate spline (Bookstein 1989). |
| `i.ortho.photo`, `i.ortho.rectify`, `i.ortho.camera`, `i.ortho.elev`, `i.ortho.init`, `i.ortho.target` | straighten one air photo | partly | geoplumb `rpc`, tiletopia photogrammetry (calls a NodeODM server) | P L | Satellite images by RPC and drone sets by NodeODM. One frame camera photo missing. Low, medium. NodeODM is third-party AGPL, so check the owner's rule. |
| `i.evapo.pm`, `i.evapo.mh`, `i.evapo.pt`, `i.evapo.time` | water use of plants | missing |  |  | Medium: irrigation and water balance. Small. Weather and albedo. Allen and others 1998 (FAO 56), Hargreaves 1985, Priestley and Taylor 1972. |
| `i.eb.eta`, `i.eb.evapfr`, `i.eb.hsebal01`, `i.eb.netrad`, `i.eb.soilheatflux`, `i.biomass` | water use from satellite heat | missing |  |  | Low: needs expert choice of hot and cold pixels. Large. Landsat thermal, weather. Bastiaanssen and others 1998, Monteith 1972. |
| `i.band.library`, `i.find`, `i.group`, `i.signatures`, `i.target` | GRASS image groups | not needed |  |  | Bookkeeping. |

### Temporal

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `t.rast.series`, `t.rast.aggregate`, `t.rast.aggregate.ds` | statistic per month or year of an image stack | partly | geoplumb `composite` with `t`, terrano timeseries.rs | L | One interval per request, STAC only. The viewer has the monthly NDVI of tiletopia and nothing else. High, small. |
| `t.rast.univar` | statistics of each date | have | geoplumb `/zonal/{layer}/series`, RegionWatchPanel.tsx | P L | See v.what.strds for the missing chart. |
| `t.rast.gapfill` | fill cloudy dates | planned | owner's batch 1 `cloud gaps` |  |  |
| `t.rast.accumulate`, `t.rast.accdetect` | degree days and when a limit is passed | missing |  |  | Medium, with r.series.accumulate. Small. Daily temperature. |
| `t.rast.algebra`, `t.rast.mapcalc` | calculate between dates | partly | geoplumb fan-in `combine` of two `stac` inputs, each with its `datetime` | L | Two dates only, set in the file. High to expose for burn, flood and building change, small. The full language is low. |
| `t.rast.neighbors`, `t.rast.contour`, `t.rast.to.vect` | one tool on every date | partly | the same op with another `t` | L | Loop in a chat workflow missing. Low. |
| `t.rast.extract`, `t.sample`, `t.select`, `t.vect.extract`, `t.vect.db.select` | pick maps by date | have | STAC search, viewer STAC browser, ptolemy history | P |  |
| `t.rast.import`, `t.rast.export` | read and write a stack | partly | geoplumb `netcdf`, `zarr` sources and writers | L | The writers write one date. Low, small. |
| `t.vect.algebra` | calculate between dated vectors | missing |  |  | Leave out: ptolemy `/diff` compares versions. |
| `t.vect.univar` | statistics of dated vectors | partly | SQL | P | Low. |
| `t.rast.to.rast3`, `t.rast.out.vtk`, `t.rast3d.algebra`, `t.rast3d.extract`, `t.rast3d.list`, `t.rast3d.mapcalc`, `t.rast3d.univar` | time as voxels | not needed |  |  | No voxel store here. |
| `t.connect`, `t.copy`, `t.create`, `t.info`, `t.list`, `t.merge`, `t.rast.colors`, `t.rast.list`, `t.register`, `t.remove`, `t.rename`, `t.shift`, `t.snap`, `t.support`, `t.topology`, `t.unregister`, `t.upgrade`, `t.vect.export`, `t.vect.import`, `t.vect.list` | GRASS time database | not needed |  |  | Bookkeeping. Dates come from STAC items and files. |

### Scripts, display, general, database, misc

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `d.correlate`, `d.polar` | scatter plot of two rasters, rose of directions | missing |  |  | Low. Small. ChartsPanel.tsx reads vector columns only. |
| `d.rast.edit` | paint raster cells by hand | missing |  |  | Medium: fix a class or a DEM bridge. Medium in the viewer. |
| `d.what.rast` | click a raster for its value | missing |  |  | High, part of r.what. The viewer has no raster value on click. |
| `d.background`, `d.frame`, `d.out.file`, `d.rast.leg`, `d.to.rast`, `d.what.vect`, `d.barscale`, `d.colorlist`, `d.colortable`, `d.erase`, `d.extract`, `d.font`, `d.fontlist`, `d.geodesic`, `d.graph`, `d.grid`, `d.his`, `d.histogram`, `d.info`, `d.labels`, `d.legend`, `d.legend.vect`, `d.linegraph`, `d.mon`, `d.northarrow`, `d.path`, `d.profile`, `d.rast`, `d.rast.arrow`, `d.rast.num`, `d.redraw`, `d.rgb`, `d.rhumbline`, `d.text`, `d.title`, `d.vect`, `d.vect.chart`, `d.vect.thematic`, `d.where`, `ps.map`, `m.nviz.image`, `m.nviz.script`, `wxpyimgview` | drawing maps on screen and paper | not needed |  |  | The viewer draws, PrintLayoutPanel.tsx prints. |
| `m.cogo` | bearings and distances to points | have | viewer survey plugin deed.ts | P |  |
| `m.measure` | distance and area | have | viewer MeasurementPanel.tsx | P |  |
| `m.transform` | fit of control points | missing |  |  | With i.rectify. |
| `db.dropcolumn`, `db.droptable`, `db.in.ogr`, `db.out.ogr`, `db.test`, `db.columns`, `db.connect`, `db.copy`, `db.createdb`, `db.databases`, `db.describe`, `db.drivers`, `db.dropdb`, `db.execute`, `db.login`, `db.tables`, `db/drivers` | GRASS database links | not needed |  |  | DuckDB and ptolemy. |
| `g.download.location`, `g.download.project`, `g.extension`, `g.extension.all`, `g.manual`, `g.search.modules`, `g.access`, `g.cairocomp`, `g.copy`, `g.dirseps`, `g.filename`, `g.findetc`, `g.findfile`, `g.gisenv`, `g.gui`, `g.list`, `g.mapset`, `g.mapsets`, `g.message`, `g.mkfontcap`, `g.parser`, `g.pnmcomp`, `g.ppmtopng`, `g.proj`, `g.region`, `g.remove`, `g.rename`, `g.setproj`, `g.tempfile`, `g.version`, `general/manage` | GRASS housekeeping | not needed |  |  | Mapsets, regions, windows. |

### Add-ons

| Module | What it does | Status | Ours | Reach | What is missing, or what it takes |
|---|---|---|---|---|---|
| `r.stream.order`, `r.stream.basins`, `r.stream.watersheds` | stream orders and their basins | partly | geoplumb `stream_order`, `watershed` | L | Strahler only. Basins per stream piece or per point missing. High, small, with r.water.outlet. |
| `r.stream.distance`, `r.hand` | distance and height above the stream | in progress | track `lake`, `height_above_drainage` | L | Distance along the flow missing. Medium, small. |
| `r.stream.snap`, `r.stream.segment`, `r.stream.slope`, `r.stream.channel`, `r.stream.stats`, `r.stream.variables` | snap points, stream slopes, stream statistics | missing |  |  | Snapping is high and small, the rest medium. Jasiewicz and Metz 2011, Horton 1945, WhiteboxTools stream_network_analysis (MIT). |
| `r.basin`, `r.hypso`, `r.width.funct`, `r.lfp`, `r.accumulate`, `r.upflowlength` | basin report: area, slope, longest flow path, shape | missing |  |  | High: a drainage report starts with this table. Small after r.water.outlet. DEM and point. Horton 1945, WhiteboxTools longest_flowpath, hypsometric_analysis (MIT). |
| `r.hydrodem` | repair a DEM for drainage | in progress | track `drainage` breaching | L |  |
| `r.curvenumber`, `r.runoff` | runoff depth by the curve number method | missing |  |  | High: the standard method for site drainage permits in many places. Small. Land cover, soil group, rain depth. NRCS National Engineering Handbook part 630, public domain. |
| `r.timeofconcentration`, `r.traveltime` | time for water to reach the outlet | missing |  |  | High, same report. Small. DEM, roughness. Kirpich 1940, NRCS TR-55. |
| `r.manning` | roughness from land cover | missing |  |  | Medium: input of `runoff`, which takes one value now. Small. Chow 1959. |
| `r.damflood` | flood after a dam break | missing |  |  | Low now, `runoff` kernel can start from a filled reservoir. Medium. Bates 2010 as in `runoff`. |
| `r.hazard.flood` | flood prone ground by wetness index | missing |  |  | Low: `height_above_drainage` answers it better. |
| `r.earthworks`, `r.dem.change`, `r.dem.dod`, `r.dem.lod`, `r.dem.errprop` | cut and fill, change between two DEMs with an error limit | partly | ConstructionPanel.tsx, ptolemy `/surveys/compare` | P | No raster of the change, no error limit. High for building sites, small. Two DEMs. Wheaton and others 2010. |
| `r.dem.coregister`, `r.dem.nk`, `r.dem.icp` | line up two DEMs | missing |  |  | Medium: needed before two drone surveys are compared. Medium. Nuth and Kaab 2011. |
| `r.shalstab`, `r.slopeunits.create` | shallow landslide risk | missing |  |  | High in hills, small. DEM, soil strength, rain. Montgomery and Dietrich 1994, after wetness index. |
| `r.droka`, `r.stone`, `r.massmov` | rockfall and debris run-out | missing |  |  | Low now. Medium. Corominas 1996 for the angle method. |
| `r.tri` | ruggedness | have | geoplumb `tri` | L |  |
| `r.tpi`, `r.convergence`, `r.vector.ruggedness`, `r.roughness.vector`, `r.valley.bottom`, `r.terrain.texture` | position, ruggedness and valley floor at several scales | partly | geoplumb `tpi`, `roughness` | L | Fixed 3x3 window. Medium, small. Weiss 2001, Sappington 2007, Gallant and Dowling 2003, Iwahashi and Pike 2007, WhiteboxTools (MIT). |
| `r.skyview`, `r.local.relief`, `r.shaded.pca` | pictures of small terrain features | missing |  |  | Medium: archaeology reports. Small after `horizon`. Zaksek 2011, Hesse 2010. |
| `r.northerness.easterness` | aspect as two numbers | partly | viewer band math on an aspect file made before | P | No single step. Low, small. |
| `r.viewshed.cva`, `r.viewshed.exposure`, `r.survey` | sum of many viewsheds | missing |  |  | High: wind farm and mast visual impact. Small: loop and add. DEM, points. Fisher 1995. |
| `r.windfetch` | open water length by direction | missing |  |  | Low. Small. WhiteboxTools fetch_analysis (MIT). |
| `r.sun.daily`, `r.sun.hourly` | sun over many days | partly | track `solar`, one date | L | Year sum missing. High for solar sites, small. |
| `r.bioclim` | 19 climate variables | missing |  |  | Medium: input of species maps. Small. Monthly climate. Nix 1986, Hijmans 2005. |
| `r.learn.ml2`, `r.learn.train`, `r.learn.predict`, `r.learn.ml` | machine learning on rasters | partly | geoplumb `classifier`, `onnx`, `chips` | L | Classes only, no numbers, and no variable importance. Medium, medium. |
| `r.maxent.train`, `r.maxent.predict`, `r.mess` | where a species can live | missing |  |  | Medium for environmental reports. Medium. Points and climate. Phillips and others 2006, maxnet formulation Fithian and Hastie 2013. |
| `r.connectivity.corridors`, `r.connectivity.distance`, `r.connectivity.network`, `r.pi.index`, `r.pi.graph` | links between habitats | missing |  |  | Medium for environmental reports. Medium after `cost` and `landscape measures`. Urban and Keitt 2001. |
| `r.forestfrag`, `r.diversity` | forest breakup, diversity in a window | missing |  |  | Medium. Small, with `landscape measures`. Riitters 2000. |
| `r.futures.pga`, `r.futures.simulation` | city growth model | missing |  |  | Leave out: needs calibration by a specialist. Large. |
| `r.mcda.ahp`, `r.mcda.topsis`, `r.fuzzy.logic`, `r.fuzzy.system` | weigh many criteria maps | partly | chat `score_sites`, viewer SiteRankingPanel.tsx | P | Works on points, not on rasters. High: suitability map for a site or road corridor. Small. Criteria rasters. Saaty 1980, Hwang and Yoon 1981. |
| `r.regression.series`, `t.rast.trend` | trend per cell over years | partly | terrano timeseries.rs `linear_trend` | K | No caller. High, small. Mann 1945, Sen 1968. |
| `r.hants`, `r.series.lwr`, `r.series.decompose`, `t.rast.stl` | smooth yearly curves | missing |  |  | Medium after `cloud gaps`. Medium. Roerink 2000, Cleveland 1990. |
| `r.green.hydro`, `r.green.biomassfor` | energy potential | missing |  |  | Leave out: rules of single countries. |
| `r.gwr` | local regression on rasters | partly | nubis gwr.rs, toolbox `gwr` | P | Vector layers, up to 20,000 features. Low. |
| `i.segment.stats`, `i.segment.uspo`, `i.superpixels.slic` | object statistics and segment settings | partly | `geoplumb segment` | L | Colour statistics yes, shape no. Low, small. Achanta 2012. |
| `i.sentinel.download`, `i.sentinel.import`, `i.sentinel.preproc`, `i.sentinel.mask`, `i.landsat.download`, `i.landsat.import`, `i.modis.download`, `i.modis.import`, `i.eodag`, `t.stac.item` | get satellite images | have | geoplumb `stac`, viewer STAC browser, action `stac.search` | P L | Images of STAC catalogs open without a download. MODIS HDF4 is not read. |
| `i.wi`, `i.water`, `i.cva` | water and change maps | partly | NDWI preset, band math, zonal | P L | Threshold of water by Otsu missing. High for flood reports, small. Otsu 1979, McFeeters 1996. |
| `i.landsat8.swlst` | ground temperature | missing |  |  | High: heat island reports. Small with Landsat Level 2 ST band and `bandmath`, so a preset. USGS Collection 2 guide. |
| `i.sar.speckle` | radar noise | have | geoplumb `despeckle` | L |  |
| `v.krige`, `v.kriging` | kriging | partly | tiletopia geostatistics.rs (ordinary, simple, universal, with variance), nubis geostatistics.rs | S | No panel or chat tool. High to expose: soil and pollution samples. |
| `v.centerline`, `v.transects`, `v.civil` | centre lines, cross sections every x metres, road alignments | partly | tiletopia alignment.rs, section.rs (IFC only) | P | From plain lines and a DEM missing. High for roads and rivers, small. |
| `v.concave.hull` | tight outline of points | missing |  |  | Medium. Small. Duckham and others 2008. |
| `v.in.osm`, `v.in.gps`, `v.in.ogc.features` | read OpenStreetMap, GPS, OGC features | have | chat `download_osm_data`, osm-downloader plugin, TrackImportPanel.tsx | P L | OGC API Features missing in the viewer. Low, small. |
| `v.isochrones` | travel time areas | have | itinera, TravelTimePanel.tsx, chat `calculate_isochrones` | P |  |
| `v.surf.nnbathy`, `r.surf.nnbathy` | natural neighbour surface | missing |  |  | Low: `spline` and `linear` cover it. Medium. Sibson 1981. |
| `v.lidar.mcc` | ground filter by curvature | partly | nubis `pmf` | L | Another method for the same job. |
| `v.nnstat` | are points clustered | partly | toolbox `morans-i`, `hot-spots` | P | Test on positions alone missing. Low, small. Clark and Evans 1954. |
| `v.what.rast.multi`, `v.strds.stats`, `v.rast.bufferstats` | many rasters to a table | missing |  |  | High, one tool with v.rast.stats. Small. |
| `r.vif`, `m.eigensystem`, `r.scatterplot`, `r.boxplot` | helpers for statistics | partly | viewer ChartsPanel.tsx, OLS report | P | Vector columns only. Low. |

## How the add-ons were chosen

The manual page lists about 500 add-ons. I found no download or usage numbers. I took the ones that are linked from the core manual (most of the `r.stream` family, `i.segment.stats`, `v.transects`, `m.eigensystem`), that form a family of tools, or that answer a question of a consultant on terrain, water, sites, roads or the environment. That choice is my judgment. The rest of the add-ons are not in this map.

## What was not checked

- Nothing was run. "Have" means the code is there and I read it or its reference page.
- Papers are named from memory. I opened none of them. Each track has to check its source.
- QGIS algorithms in chat were read from the allow list, not called.
- Licence of the papers' example code, and patents.
- The quality of the seven tracks: I took the state from their reports and the join notes.
- fenestra, fluvius, verne, jung, interiora, collecta and agora were not searched for hidden algorithms, apart from the routes the viewer calls.
