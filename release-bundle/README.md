# GeoLang on your computer

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), or Docker Engine with
Compose on Linux, [Python](https://www.python.org/downloads/) 3.9 or newer, 8 GB of free memory
and 20 GB of disk. The images are built for Intel and AMD processors.

## Start

1. Start Docker Desktop.
2. Windows: double-click `geolang.py`. Mac and Linux: open a terminal in this folder and run
   `python3 geolang.py`.
3. A page opens in your browser. Choose an email and a password, and press **Start GeoLang**.
4. Press **Open GeoLang** and log in.

The first start downloads about 3 GB. After that GeoLang starts with Docker. Run `geolang.py`
again to stop or start it.

You get an admin account, parcels and sales, a height model and a building to try things on. The
[quick start](https://geolang.github.io/quick-start/) has a first task for each kind of work.

## Chat

Chat needs a language model. Add one in GeoLang under Settings, AI Model: a key of a provider, or
the address of a local server that speaks the OpenAI API.

## Another region

Search and routing use the map data of the region you pick on the setup page. To change it later,
delete `platform/data/.installed` and run `geolang.py` again with the same email and password.

## On a server

```sh
GEOLANG_PASSWORD=... python3 geolang.py install --email you@example.com --address https://maps.example.com
```

`--address` is where people open GeoLang. It also opens port 5174 to other computers, without
it only this one can connect. The port speaks plain HTTP, so put a proxy with TLS in front that
passes the `Host` header unchanged. `--region` takes the address of an `.osm.pbf` file from
[Geofabrik](https://download.geofabrik.de).

- Anyone who can open the page can create an account. New accounts can look but not upload. An admin
  changes roles.
- Share links do not expire. Delete one to end it.
- The tiles of an asset are readable for anyone who has its id.
- For more transit timetables, put GTFS zip files in `platform/data/gtfs`.
- Settings for mail, single sign-on and terrain go in `platform/.env.platform`, the names are in the
  [TileTopia reference](https://github.com/GeoLang/tiletopia/blob/master/docs/reference.md#accounts).
  Run `geolang.py start` after a change.
- Python cells in notebooks need the `notebooks` profile of the Compose files in `platform`. Its kernel
  is shared by everyone who can open the page, so leave it off on a public server.

## Update

Download the new `geolang.zip`, unpack it over this folder, run `geolang.py`, and press **Stop** and then
**Start**. Your data is in Docker volumes and stays.

## Remove

This deletes all your data in GeoLang:

```sh
docker compose -p geolang-platform down --volumes
```
