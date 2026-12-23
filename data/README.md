# data

The platform compose file mounts this directory into geokode-index and itinera
at `/data`. Everything here except this README is generated and gitignored.

| File | What it is |
|------|------------|
| `region.osm.pbf` | The OSM extract. geokode-index builds the geokode index from it, itinera builds its routing graph from it. `scripts/platform-up.sh` downloads it, Monaco by default |
| `graph.bin` | itinera's routing graph. itinera builds it on start only when it is missing, so delete it after swapping the extract |
| `gtfs/` | Public transit timetables. itinera loads every zip in it on start and checks them for changes every minute. `scripts/fetch-gtfs.sh` downloads them |
| `.region-url` | The extract URL `platform-up.sh` last fetched. A different URL on the next run triggers a new download and graph build |
| `toronto/` | Source downloads and `toronto_census_da.gpkg` from `scripts/load-toronto.py` |

To swap the extract by hand:

```bash
scripts/fetch-osm-extract.sh https://download.geofabrik.de/europe/luxembourg-latest.osm.pbf data/region.osm.pbf
rm -f data/graph.bin
docker compose --env-file .env.platform -f docker-compose.platform.yml stop geokode
docker compose --env-file .env.platform -f docker-compose.platform.yml up -d geokode
docker compose --env-file .env.platform -f docker-compose.platform.yml restart itinera
```

## Public transit

`platform-up.sh` runs `scripts/fetch-gtfs.sh` with the URLs in `GTFS_URLS`, and with
the Monaco bus feed by default next to the Monaco extract. The feeds must be in one
time zone, and at least one stop of each must be inside the extract.

| Region | GTFS feed | Licence |
|--------|-----------|---------|
| Monaco | `https://www.data.gouv.fr/api/1/datasets/r/2f510784-2957-48e3-b01c-b0e4f9938da7` | Licence Ouverte 2.0 |
| Toronto | `https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/b811ead4-6eaf-4adb-8408-d389fb5a069c/resource/c920e221-7a1c-488b-8c5b-6d8cd4e85eaf/download/completegtfs.zip` | Open Government Licence Toronto |

Both cover two weeks, so fetch them again every day. itinera loads a changed zip within a
minute, and keeps the old timetable when the new one does not load:

```cron
0 4 * * * cd /path/to/viewtopia && scripts/fetch-gtfs.sh <url>
```

Restart itinera after the first feed is added to an empty `data/gtfs/`.

Live delays, cancellations and alerts come from GTFS-Realtime feeds, which itinera reads every
30 s. Set their URLs before `platform-up.sh`, or in `.env.platform`. For Toronto:

```bash
export GTFS_TRIP_UPDATES_URLS='https://gtfsrt.ttc.ca/trips/update?format=binary https://gtfsrt.ttc.ca/trips/subway?format=binary'
export GTFS_SERVICE_ALERTS_URLS='https://gtfsrt.ttc.ca/alerts/all?format=binary'
```

With several zips in `data/gtfs/`, put the name of the zip before each URL, like
`toronto.zip=https://...`. `docker compose logs itinera` has the reason when a feed is not used.

Without `region.osm.pbf` and `graph.bin`, itinera's container starts no server,
so routing, isochrones, travel time and delivery ordering all fail.
