# GeoLang platform

The self-hosted preview runs from container images. The Compose files beside
this README specify the versions and services included in this archive.

## Prerequisites

- Docker Engine with a current Compose v2 release. The first `up` pulls the
  GeoLang images and third-party dependencies such as PostGIS and Jupyter.
- Bash, `openssl`, `curl`, and GNU `md5sum` for the example commands and the
  OSM download helper. If you supply a verified OSM extract yourself, put it
  at `data/region.osm.pbf` and skip the download helper.

## Run it

1. Generate the two secrets and set the viewer's origin. Replace
   `http://localhost:5174` with the address clients open, with no trailing slash,
   if the stack is not on this machine.

```sh
printf 'PLATFORM_JWT_SECRET=%s\nGEOLANG_EXECUTOR_SECRET=%s\nTILETOPIA_ION_BASE_URL=%s\n' \
  "$(openssl rand -base64 48 | tr -d '\n')" \
  "$(openssl rand -base64 48 | tr -d '\n')" \
  http://localhost:5174 > .env.platform
```

`PLATFORM_JWT_SECRET` is one HS256 secret shared by every service that
validates JWTs, so a token minted by one is accepted by the others. Services
that need it refuse to start on an empty value rather than serve
unauthenticated writes. `GEOLANG_EXECUTOR_SECRET` is what the agent API
presents to the executor that runs tool code. Generate both once and keep them,
a new secret invalidates every session.

`TILETOPIA_ION_BASE_URL` is the start of every absolute URL in Tiletopia's WMTS,
TMS and Ion answers, and of its Ion upload location. Compose stops on an empty
value. A proxy in front of the stack must pass the `Host` header unchanged,
because an Ion upload's signature covers it.

Optional `TILETOPIA_GLOBAL_TERRAIN_*` settings supply the elevation and geoid
inputs for self-hosted global terrain. See the
[TileTopia terrain reference](https://github.com/GeoLang/tiletopia/blob/master/docs/reference.md#terrain-sources)
for the format and coverage requirements.

IFC Information Delivery Specification (IDS) checks require a compatible
TileTopia build and the separate `ids-check` service. The release override
omits that service from its default startup. See the
[TileTopia coordination reference](https://github.com/GeoLang/tiletopia/blob/master/docs/reference.md#model-coordination)
for source setup.

2. Fetch an OSM extract for the region you want. Geocoding and routing read it,
and the file name is fixed.

```sh
scripts/fetch-osm-extract.sh https://download.geofabrik.de/europe/monaco-260101.osm.pbf data/region.osm.pbf
```

3. Start the stack.

```sh
docker compose --env-file .env.platform -f docker-compose.platform.yml -f docker-compose.release.yml up -d
```

4. Wait for the services to report healthy.

```sh
docker compose --env-file .env.platform -f docker-compose.platform.yml -f docker-compose.release.yml ps
```

Routing builds its graph from the extract on first start. For a big metro that
import runs for minutes and the container reports unhealthy meanwhile.

5. Open http://localhost:5174 and search for **Monte Carlo** to try the
   Geokode index built from the Monaco extract. If you downloaded another
   region, search for a place in that extract.

## Public transit

The Routing panel offers **Transit** once the stack has a GTFS timetable for the region. This one
is Monaco's buses:

```sh
scripts/fetch-gtfs.sh https://www.data.gouv.fr/api/1/datasets/r/2f510784-2957-48e3-b01c-b0e4f9938da7
```

Each run replaces every timetable in `data/gtfs`, so give all the URLs at once. Itinera loads the
change within a minute. Timetables expire, so run it again for newer ones.

## The agent

Chat needs a model. Either put a cloud key in `geolang.env` beside this file:

```sh
cp geolang.env.example geolang.env
```

and set `SIBYL_CLOUD_API_KEY`, `SIBYL_CLOUD_API_BASE` and
`SIBYL_CLOUD_MODELS` for your provider. For a local model, set
`SIBYL_LOCAL_API_BASE` to the OpenAI-compatible endpoint reachable from the
Sibyl container and set `SIBYL_LOCAL_MODELS` to the model name it serves.
Settings → AI Model in the viewer can also configure these values. Saved
settings override the file on restart. Browser tools such as local file
viewing and spatial SQL work without a model.

Speech to text is not part of this bundle. It needs an NVIDIA GPU and a
separate Aavaaz checkout, so the bundle leaves that service out.

## Defaults you should know

- The preview Compose stack exposes a shared Jupyter kernel at `/jupyter/`
  with the local-development token `viewtopia-local` by default. Use the
  default configuration on a trusted development machine. For a shared
  deployment, configure access to the notebook service separately or omit it.
- Share links never expire, there is no expiry column, and a link is revoked by
  hand.
- Whether an anonymous share-link guest gets a `view` or an `edit` role is set
  per link, so a link can hand editing to anyone who has the URL.
- Tiletopia serves every asset's tiles and `tileset.json` publicly, even for
  private assets, so anyone holding the asset id can read them.
- For an external Postgres database, see the
  [Ptolemy database TLS settings](https://github.com/GeoLang/ptolemy/blob/master/docs/reference.md#database-tls).
  The packaged lockfiles belong to the image tags in this archive.

## What is in here

- `docker-compose.platform.yml`, the stack.
- `docker-compose.release.yml`, the override that selects release images for
  the GeoLang services in the preview.
- `deploy/`, the nginx config, the database init script and the geoplumb layer
  file. The stack bind-mounts these, so keep the directory beside the compose
  files.
- `data/`, where the OSM extract goes. Routing writes its graph here too.
- `.env.platform.example`, a template for the two secrets and the viewer's
  origin.
- `geolang.env.example`, the model settings, see [The agent](#the-agent).
- `scripts/fetch-osm-extract.sh`, a geofabrik download checked against the
  published md5.
- `scripts/fetch-gtfs.sh`, a download of transit timetables, see [Public transit](#public-transit).
- `scripts/seed-parcels.mjs`, an optional demo dataset of parcels and sales on
  your region: `node scripts/seed-parcels.mjs`. Node only, no install step.
  `ptolemy-seed.mjs` and `platform-token.mjs` beside it are what it imports.
