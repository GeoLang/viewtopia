# GeoLang Real Estate MVP

A self-hosted real estate panel prototype. Parcel and sales search read
the Ptolemy datasets you pick in the panel.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                   viewtopia (Frontend)                    │
│  ParcelPanel · CompsPanel · ParcelEditPanel · Geocoding  │
│  Routing · FloodZone · Measurement · PrintExport         │
└───────────┬───────────────────────┬─────────────────────┘
            │                       │
┌───────────▼───────────┐ ┌────────▼──────────┐
│   ptolemy (API)        │ │  geokode          │
│   Datasets, Branches,  │ │  Geocoding API    │
│   Parcel search, MVT,  │ └───────────────────┘
│   Parcel split, merge  │
└────────────────────────┘ ┌───────────────────┐
                           │  itinera          │
                           │  Routing +        │
                           │  Drive-time       │
                           └───────────────────┘
```

## Quick Start

### 1. Start the stack

The panels reach ptolemy, geokode and itinera through the platform stack's
nginx on 5174, so bring up the whole stack from the `viewtopia/` checkout.
It needs Docker Engine with Compose v2 and the sibling repos, see the
[README](../README.md#requirements).

```bash
bash scripts/platform-up.sh
```

Open http://localhost:5174, or run `pnpm run dev` for the dev server on 5173,
which proxies to the stack.

### 2. Load parcel data

Pick the parcels dataset at the top of the Parcels tab and the sales dataset at the
top of the Comps tab. The datasets of the open project are listed first, and two
datasets with the same name have their creator after it. The panel reads the branch
called `main`, or the first branch when there is none, and the choice is remembered in
the browser. No dataset is picked for you.

`scripts/seed-parcels.mjs` creates the demo datasets `demo_parcels` and `demo_sales`
against a running ptolemy, anchored on the region the stack imported. `platform-up.sh`
already runs it, so this is only needed to seed again:

```bash
node scripts/seed-parcels.mjs
```

#### Real Toronto parcels

`scripts/load-toronto.py` writes City of Toronto open data into `parcels` and
2021 census dissemination areas into `toronto_census_da`. Pick `parcels` in the
Parcels tab to search it.

```bash
uv run scripts/load-toronto.py                                  # the whole city
uv run scripts/load-toronto.py --bbox -79.40,43.64,-79.37,43.66 # one neighbourhood
```

Parcels get `apn` (the city's PARCELID), `address` with every address point inside
the polygon in number order, separated by "; ", `address_count` for how many fell in it,
`zoning` and `zone_category` from by-law 569-2013, the three floor-space ratios,
`land_use`, `area_sqm`, `sqft`, `acres`, `lat`, `lng` and `source`. Dissemination areas get `population`,
the three age bands, `median_income` and `median_household_income`.

The first run downloads 440 MB of source files into `data/toronto/`. Files already
there are kept, so delete one to get the city's newer copy. The census figures are
fetched from StatCan's web service on every run and take about two minutes. The whole
city is 498,569 parcels and 3,743 dissemination areas: 80 seconds for the parcels,
three minutes for the census, and 450 MB in the database. A second run refuses to write over a dataset that already has
features unless you pass `--replace`. `--skip-parcels` and `--skip-census` load
one half only, `--data-dir` moves the download directory, and `--ptolemy-url`
points at a ptolemy other than `http://localhost:3000`.

Both datasets are created public. After each import the loader writes the description,
licence and attribution to ptolemy and publishes the dataset, so
`/api/v1/catalog/search?q=toronto+zoning` finds it. The version is the download date of
the property boundaries file for `parcels` and `2021` for the census. A dataset loaded
before listings existed is published by loading it again with `--replace`.

The loader also writes `data/toronto/toronto_census_da.gpkg`, which you can drop
straight onto the map.

Copy that file to where the agent's tools look, so trade areas and site rankings count the
2021 census inside the city and the GHS-POP raster outside it:

```bash
docker compose --env-file .env.platform -f docker-compose.platform.yml --profile population \
  run --rm --no-deps -v "$PWD/data/toronto:/toronto:ro" geolang-population-init \
  cp /toronto/toronto_census_da.gpkg /app/geolang/population/census.gpkg
```

Routing and address search read the one OSM extract the stack was started with,
Monaco by default. For Toronto drive times and addresses start the stack on the
Toronto extract instead:

```bash
scripts/platform-up.sh https://download.bbbike.org/osm/bbbike/Toronto/Toronto.osm.pbf
```

Two attributions travel with the data in each feature's `source` property, and
both licences allow commercial use:

- Contains information licensed under the Open Government Licence – Toronto
- Adapted from Statistics Canada, 2021 Census of Population. This does not constitute an
  endorsement by Statistics Canada of this product.

The first is under the
[Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/), the second under the
[Statistics Canada Open Licence](https://www.statcan.gc.ca/en/terms-conditions/open-licence).

Ontario does not publish property sale records as open data, so there is no sales
dataset for Toronto. Load your own sales as a dataset of any name and pick it in the
Comps tab.

To read a branch other than `main`, put its id in Settings, Real Estate, under
`parcelBranchId` or `salesBranchId`.

## Features

### Parcel Lookup (ParcelPanel)
- Search by APN, street address, or owner name, and pick from the matches when
  more than one parcel comes back
- An address can have a suite number in front and the street type spelled out or short:
  `Suite 200, 220 Yonge Street` finds `220 Yonge St`
- View zoning designation with color coding
- See assessed value, market value, year built
- Lot area and building square footage
- FEMA flood zone designation when the data carries one
- Click to fly to parcel on map
- **Show parcels on the map** draws every parcel from ptolemy's vector tiles, from zoom
  13 up. The layer is in the Layers panel and travels with a shared live map. MapLibre
  only

### Comparable Sales (CompsPanel)
- Search sales within configurable radius (0.1–3 miles)
- Filter by time period (1–24 months)
- Filter by square footage range
- View average price and $/sqft
- Click individual comps to fly to location
- All comps highlighted on map

### Parcel Editing (ParcelEditPanel)
- **Split**: Draw a line across a parcel to subdivide it
- **Merge**: Select 2+ adjacent parcels to combine
- Ptolemy cuts or joins the parcels and commits the result in one step, through
  `POST /api/v1/branches/{id}/parcels/split` and `/parcels/merge`. A parcel with
  surveyed coordinates is cut in its own CRS, and the corners the cut does not touch
  keep their coordinates
- The commit runs the dataset's rules, topology rules included
- `split_from`, `merged_from` and `source_parcel_ids` record the parcels a new one was
  made from. Its area fields are measured again
- Refused with the reason: a line that does not cross the parcel, parcels that do not
  share a boundary, a parcel of several parts, and a parcel saved by the Survey plugin

### Deal (DealPanel)
- One deal per project: a name, a status and a shortlist of candidate parcels
- Status is one of Prospecting, Shortlisted, Letter of intent, Closed and
  Dropped. Each status offers only its next moves, a closed deal stays closed
  and a dropped deal reopens into Prospecting
- Add parcels to the selection from the Parcels tab, then add the selection to
  the shortlist
- Attach comment threads from the live map. The deal keeps their ids, so their
  text shows while that live map is joined
- The deal saves with the project map and in a saved `.viewtopia.json` file, so
  every project member, including one who joined from an invite link, opens the
  same deal

### Sites (SiteWeightsPanel)
- Ranks from the `score_sites` layer and its weights, also when a `trade_area` layer of the
  same sites is newer. Without scores for those sites it ranks from the `trade_area` layer
- A `score_sites` layer made with a travel time is labelled by it, such as "Population within
  a 10 minute drive"
- The map draws each scored site with its rank and its name, on MapLibre, Cesium and the
  2D tab. Where sites are too close, the better rank keeps its number and the others
  are dots until you zoom in
- One weight slider per measure. Letting go of one re-ranks the sites in the browser
  as a weighted mean of their 0 to 100 scores, the formula `score_sites` uses, with
  no call to the agent. The new ranks and weights are written into the layer, so the
  map, a saved project and a shared live map have them too. A deal is not shared, so in a
  live map its shortlist changes the panel only, and the layer keeps the ranks of the last
  weight change
- The table has the real figure of each measure with its score below it. A `trade_area`
  layer has figures only, so each one is scaled 0 to 100 across the sites, fewer
  competitors scoring higher. A figure missing for any site is left out
- Two rows at the same coordinates are one site. The panel and the report name the row
  that was merged
- With a deal shortlist, only the shortlisted sites are ranked and numbered. The panel
  matches the layer's feature ID when present, then falls back to a
  case-insensitive label match. Unmatched sites are listed under the weights.
- **Site report** saves an A4 PDF with the title and client name you type: a light map
  with numbered sites, trade areas and a legend, the ranking, the figures of each trade
  area, what each score counts, the data sources with dates and credits, the limits, and
  the sales the Comps tab last found. The map is drawn for the report on a light
  basemap, so it is the same from every tab and theme. A self-hosted or local `.pmtiles`
  basemap is used when one is selected, otherwise OpenFreeMap has to be reachable
- A census column averaged over areas, such as median household income, is labelled as an
  average of census areas and explained under the limits
- **Site ranking** on the ribbon's Map tab opens all of this once the map has scored sites. A guest
  of a view only live map gets the same button, and the ranking read only
- Rows of a candidate sites CSV that have an address and no coordinates are placed with
  geokode on import. Only an exact address match is used, and the import message lists
  what was placed and what was not found

### Additional Tools
- **Geocoding**: address search powered by geokode (self-hosted, no API keys)
- **Travel Time**: drive-time bands from itinera, 5, 10 and 15 minutes by default
- **Flood**: Flood under Simulate computes the depth of water at a level over the terrain. There is no FEMA flood zone overlay, only the parcel's own `flood_zone` badge
- **Measurement**: measure lot frontage, depth, area
- **Print Layout**: a PDF page with title, scale bar, north arrow and legend

## Data Sources

The system works with standard open data formats:

| Data Type | Common Source | Format |
|-----------|-------------|--------|
| Parcels | County Assessor | Shapefile, GeoPackage |
| Sales | MLS / County Recorder | CSV, GeoJSON |
| Zoning | City Planning Dept | GeoJSON, Shapefile |
| Flood zones | FEMA NFHL | Shapefile |
| Imagery | USGS, local govt | GeoTIFF (via terrano) |

## Configuration Reference

The plugin reads no environment variables. Everything it can be told is a plugin
setting, stored in localStorage:

| Setting | Description | Default |
|---------|-------------|---------|
| `parcelBranchId` | Branch id for parcels | empty. Set by the Parcels dataset list |
| `salesBranchId` | Branch id for sales | empty. Set by the Sales dataset list |
| `defaultRadius` | Declared but not read. The radius slider starts at 0.5 miles | `1600` |
| `maxDays` | Declared but not read. The age input starts at 6 months | `365` |

### Docker Compose Services

```yaml
services:
  ptolemy:     # API + storage (port 3000)
  geokode:    # Geocoding (port 3001)
  itinera:    # Routing (port 3002)
  viewtopia:  # Frontend behind nginx (port 5174)
```

## Comparison with Esri

ArcGIS Business Analyst offers trade-area and suitability analysis with
demographic and business data and reporting. ArcGIS Enterprise can run on
customer infrastructure. GeoLang's prototype uses your parcel, sales and
demographic layers or the documented demo data. It supports drive-time bands,
site scoring and PDF export with the dependencies and limits above.
[ArcGIS Business Analyst](https://doc.esri.com/en/arcgis-business-analyst/latest/web/what-is-business-analyst-web-app.html) ·
[ArcGIS Enterprise deployment](https://doc.esri.com/en/arcgis-enterprise/latest/introduction/what-is-arcgis-enterprise-.html)

## License

AGPL-3.0-or-later. Free to use, modify and self-host. Network use requires source disclosure.
