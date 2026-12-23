# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "geopandas>=1.1,<2",
#     "pyogrio>=0.13,<0.14",
#     "requests>=2.34,<3",
# ]
# ///

import argparse
import base64
import csv
import hmac
import io
import json
import os
import re
import time
from contextlib import contextmanager
from datetime import date
from pathlib import Path

import geopandas
import pandas
import requests
from shapely.geometry import mapping

REPOSITORY_ROOT = Path(__file__).resolve().parent.parent

PROPERTY_BOUNDARIES_FILE = "property-boundaries-4326.gpkg"
PROPERTY_BOUNDARIES_URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/1acaa8b0-f235-4df6-8305-02025ccdeb07/resource/7e9fff54-71c8-4958-b74a-2419f727c8a7/download/property-boundaries-4326.gpkg"
ADDRESS_POINTS_FILE = "address-points-4326.gpkg"
ADDRESS_POINTS_URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/abedd8bc-e3dd-4d45-8e69-79165a76e4fa/resource/f9557b4f-724f-47ff-9326-c9d55050f648/download/address-points-4326.gpkg"
ZONING_AREAS_FILE = "zoning-area-4326.geojson"
ZONING_AREAS_URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/34927e44-fc11-4336-a8aa-a0dfb27658b7/resource/d75fa1ed-cd04-4a0b-bb6d-2b928ffffa6e/download/zoning-area-4326.geojson"
DISSEMINATION_AREA_BOUNDARIES_FILE = "dissemination-areas-toronto-2021.geojson"
# dissemination area ids starting 3520 are in the Toronto census division
DISSEMINATION_AREA_BOUNDARIES_URL = "https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Cartographic_boundary_files/MapServer/12/query?where=DAUID+LIKE+'3520%25'&outFields=DAUID,DGUID&outSR=4326&f=geojson"
CENSUS_PROFILE_URL = (
    "https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/data/STC_CP,DF_DA"
)

PARCEL_DOWNLOADS = [
    (PROPERTY_BOUNDARIES_FILE, PROPERTY_BOUNDARIES_URL),
    (ADDRESS_POINTS_FILE, ADDRESS_POINTS_URL),
    (ZONING_AREAS_FILE, ZONING_AREAS_URL),
]
CENSUS_DOWNLOADS = [
    (DISSEMINATION_AREA_BOUNDARIES_FILE, DISSEMINATION_AREA_BOUNDARIES_URL)
]

PARCELS_DATASET = "parcels"
CENSUS_DATASET = "toronto_census_da"
CENSUS_GEOPACKAGE_FILE = "toronto_census_da.gpkg"
MAIN_BRANCH = "main"
IMPORT_AUTHOR = "load-toronto"

# both licences require these words
TORONTO_ATTRIBUTION = (
    "Contains information licensed under the Open Government Licence – Toronto"
)
STATISTICS_CANADA_ATTRIBUTION = (
    "Adapted from Statistics Canada, 2021 Census of Population. This does not "
    "constitute an endorsement by Statistics Canada of this product."
)

PARCELS_METADATA = {
    "description": "Property boundaries in the City of Toronto with addresses, zoning and lot area",
    "source": "https://open.toronto.ca/dataset/property-boundaries/",
    "license": "Open Government Licence – Toronto",
    "license_url": "https://open.toronto.ca/open-data-licence/",
    "attribution": TORONTO_ATTRIBUTION,
    "keywords": ["parcels", "property", "lots", "zoning", "real estate"],
}
CENSUS_METADATA = {
    "description": "2021 census dissemination areas in Toronto with population, age bands and median income",
    "source": "https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/index.cfm",
    "license": "Statistics Canada Open Licence",
    "license_url": "https://www.statcan.gc.ca/en/terms-conditions/open-licence",
    "attribution": STATISTICS_CANADA_ATTRIBUTION,
    "keywords": ["demographics", "households", "population"],
}
CENSUS_VERSION = "2021"

WGS84 = "EPSG:4326"
SQUARE_FEET_PER_SQUARE_METRE = 10.7639
SQUARE_METRES_PER_ACRE = 4046.856
# parcels on the bbox edge lose their address and zone without this
NEIGHBOUR_PADDING_DEGREES = 0.002

MAX_FEATURES_PER_IMPORT = 50_000
MAX_IMPORT_BODY_BYTES = 48 * 1024 * 1024
FEATURES_PER_DELETE_COMMIT = 5_000
FEATURE_PAGE_SIZE = 10_000

HTTP_TIMEOUT_SECONDS = 120
IMPORT_TIMEOUT_SECONDS = 900
DOWNLOAD_CHUNK_BYTES = 1024 * 1024

PLATFORM_SECRET_VARIABLE = "PLATFORM_JWT_SECRET"
PLATFORM_ENV_FILE = ".env.platform"
PLATFORM_SECRET_PATTERN = re.compile(
    r"^\s*(?:export\s+)?PLATFORM_JWT_SECRET\s*=\s*(.*)$"
)
TOKEN_ROLE = "editor"
TOKEN_LIFETIME_SECONDS = 3600

DISSEMINATION_AREA_ID_COLUMN = "DAUID"
DISSEMINATION_GUID_COLUMN = "DGUID"

# statcan numbers these differently in the profile csv download, where 229 is 243
CENSUS_CHARACTERISTICS = {
    "1": "population",
    "9": "age_0_14",
    "13": "age_15_64",
    "24": "age_65_plus",
    "113": "median_income",
    "229": "median_household_income",
}
AREAS_PER_CENSUS_REQUEST = 200

# -1, -2 and -3 in the PRCNT_ columns mean the zone sets no ratio
SMALLEST_REAL_ZONING_RATIO = 0.0

STATED_AREA_PATTERN = re.compile(r"[0-9]*\.?[0-9]+")


@contextmanager
def timed(label):
    started = time.monotonic()
    yield
    print(f"  {label} in {time.monotonic() - started:.1f}s")


def base64url(value):
    raw = value.encode() if isinstance(value, str) else value
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def platform_secret():
    from_environment = os.environ.get(PLATFORM_SECRET_VARIABLE)
    if from_environment:
        return from_environment
    env_file = REPOSITORY_ROOT / PLATFORM_ENV_FILE
    if not env_file.exists():
        return None
    for line in env_file.read_text().splitlines():
        match = PLATFORM_SECRET_PATTERN.match(line)
        if match:
            return match.group(1).strip().strip("\"'")
    return None


def auth_headers():
    secret = platform_secret()
    if not secret:
        return {}
    header = base64url(json.dumps({"alg": "HS256", "typ": "JWT"}))
    claims = base64url(
        json.dumps(
            {
                "sub": IMPORT_AUTHOR,
                "exp": int(time.time()) + TOKEN_LIFETIME_SECONDS,
                "role": TOKEN_ROLE,
            }
        )
    )
    signing_input = f"{header}.{claims}"
    signature = base64url(
        hmac.new(secret.encode(), signing_input.encode(), "sha256").digest()
    )
    return {"Authorization": f"Bearer {signing_input}.{signature}"}


def download(url, destination):
    if destination.exists():
        print(f"have {destination.name}, {destination.stat().st_size} bytes")
        return 0

    unfinished = destination.with_name(f"{destination.name}.part")
    with requests.get(url, stream=True, timeout=HTTP_TIMEOUT_SECONDS) as response:
        if not response.ok:
            raise RuntimeError(f"GET {url} -> {response.status_code}")
        with unfinished.open("wb") as handle:
            for chunk in response.iter_content(DOWNLOAD_CHUNK_BYTES):
                handle.write(chunk)
    unfinished.replace(destination)
    fetched = destination.stat().st_size
    print(f"downloaded {destination.name}, {fetched} bytes")
    return fetched


class Ptolemy:
    def __init__(self, base_url):
        self.base = base_url.rstrip("/") + "/api/v1"
        self.session = requests.Session()
        self.session.headers.update(
            {"Content-Type": "application/json", **auth_headers()}
        )

    def get(self, path):
        response = self.session.get(self.base + path, timeout=HTTP_TIMEOUT_SECONDS)
        if not response.ok:
            raise RuntimeError(
                f"GET {path} -> {response.status_code}: {response.text[:400]}"
            )
        return response.json()

    def send(self, method, path, body, timeout=HTTP_TIMEOUT_SECONDS):
        response = self.session.request(
            method, self.base + path, data=json.dumps(body), timeout=timeout
        )
        if not response.ok:
            raise RuntimeError(
                f"{method} {path} -> {response.status_code}: {response.text[:400]}"
            )
        return response.json() if response.text else None


def ensure_dataset(ptolemy, name):
    for dataset in ptolemy.get("/datasets"):
        if dataset["name"] == name and dataset["created_by"] == IMPORT_AUTHOR:
            return dataset["id"]
    created = ptolemy.send(
        "POST",
        "/datasets",
        {
            "name": name,
            "geometry_type": "multipolygon",
            "srid": 4326,
            "visibility": "public",
            "created_by": IMPORT_AUTHOR,
        },
    )
    return created["id"]


def ensure_branch(ptolemy, dataset_id, name):
    for branch in ptolemy.get(f"/datasets/{dataset_id}/branches"):
        if branch["name"] == name:
            return branch["id"]
    created = ptolemy.send(
        "POST",
        f"/datasets/{dataset_id}/branches",
        {"name": name, "created_by": IMPORT_AUTHOR},
    )
    return created["id"]


def delete_all_features(ptolemy, branch_id):
    deleted = 0
    while True:
        page = ptolemy.get(f"/branches/{branch_id}/features?limit={FEATURE_PAGE_SIZE}")
        ids = [feature["id"] for feature in page["features"]]
        if not ids:
            return deleted
        for start in range(0, len(ids), FEATURES_PER_DELETE_COMMIT):
            chunk = ids[start : start + FEATURES_PER_DELETE_COMMIT]
            ptolemy.send(
                "POST",
                f"/branches/{branch_id}/commit",
                {
                    "message": "clear for reload",
                    "author": IMPORT_AUTHOR,
                    "operations": [
                        {"type": "delete", "feature_id": feature_id}
                        for feature_id in chunk
                    ],
                },
                timeout=IMPORT_TIMEOUT_SECONDS,
            )
            deleted += len(chunk)


def prepare_branch(ptolemy, dataset_name, replace):
    dataset_id = ensure_dataset(ptolemy, dataset_name)
    branch_id = ensure_branch(ptolemy, dataset_id, MAIN_BRANCH)
    existing = ptolemy.get(f"/branches/{branch_id}/features/count")["count"]
    if existing and not replace:
        print(
            f"{dataset_name}: {existing} features already present, pass --replace to reload"
        )
        return None
    if existing:
        deleted = delete_all_features(ptolemy, branch_id)
        print(f"{dataset_name}: deleted {deleted} existing features")
    return branch_id


def import_batches(features):
    batch = []
    batch_bytes = 0
    for feature in features:
        encoded_bytes = len(json.dumps(feature))
        over_count = len(batch) >= MAX_FEATURES_PER_IMPORT
        over_bytes = batch_bytes + encoded_bytes > MAX_IMPORT_BODY_BYTES
        if batch and (over_count or over_bytes):
            yield batch
            batch = []
            batch_bytes = 0
        batch.append(feature)
        batch_bytes += encoded_bytes
    if batch:
        yield batch


def import_features(ptolemy, branch_id, features, message):
    imported = 0
    for batch in import_batches(features):
        result = ptolemy.send(
            "POST",
            f"/branches/{branch_id}/import/geojson",
            {
                "type": "FeatureCollection",
                "message": message,
                "author": IMPORT_AUTHOR,
                "features": batch,
            },
            timeout=IMPORT_TIMEOUT_SECONDS,
        )
        imported += result["imported"]
        errors = result.get("errors") or []
        if errors:
            print(f"  {len(errors)} import errors, first: {errors[0]}")
    return imported


def publish(ptolemy, dataset_name, metadata, version):
    dataset_id = ensure_dataset(ptolemy, dataset_name)
    ptolemy.send("PUT", f"/datasets/{dataset_id}/metadata", metadata)
    with timed(f"publish {dataset_name}"):
        listing = ptolemy.send(
            "POST",
            f"/datasets/{dataset_id}/listing",
            {"version": version},
            timeout=IMPORT_TIMEOUT_SECONDS,
        )
    print(
        f"{dataset_name}: published version {version}, "
        f"{listing['feature_count']} features covering {listing['coverage']}"
    )


def json_value(value):
    if value is None or pandas.isna(value):
        return None
    if hasattr(value, "item"):
        return value.item()
    return value


def geojson_features(geometries, attributes, source):
    for geometry, row in zip(geometries, attributes.itertuples(index=False)):
        properties = {key: json_value(value) for key, value in row._asdict().items()}
        properties["source"] = source
        yield {
            "type": "Feature",
            "geometry": mapping(geometry),
            "properties": properties,
        }


def padded(bbox):
    if bbox is None:
        return None
    minimum_longitude, minimum_latitude, maximum_longitude, maximum_latitude = bbox
    return (
        minimum_longitude - NEIGHBOUR_PADDING_DEGREES,
        minimum_latitude - NEIGHBOUR_PADDING_DEGREES,
        maximum_longitude + NEIGHBOUR_PADDING_DEGREES,
        maximum_latitude + NEIGHBOUR_PADDING_DEGREES,
    )


def parse_stated_area(value):
    if value is None or pandas.isna(value):
        return None
    match = STATED_AREA_PATTERN.search(str(value))
    return float(match.group()) if match else None


def load_parcels(ptolemy, data_dir, bbox, replace):
    branch_id = prepare_branch(ptolemy, PARCELS_DATASET, replace)
    if branch_id is None:
        return

    with timed("read parcels"):
        parcels = geopandas.read_file(
            data_dir / PROPERTY_BOUNDARIES_FILE,
            engine="pyogrio",
            bbox=bbox,
            columns=["PARCELID", "FEATURE_TYPE", "STATEDAREA"],
        )
    print(f"parcels: {len(parcels)} polygons")
    if parcels.empty:
        print("parcels: nothing in the bbox")
        return

    with timed("read address points"):
        addresses = geopandas.read_file(
            data_dir / ADDRESS_POINTS_FILE,
            engine="pyogrio",
            bbox=padded(bbox),
            columns=["ADDRESS_FULL", "ADDRESS_NUMBER"],
        )
    with timed("read zoning areas"):
        zoning = geopandas.read_file(
            data_dir / ZONING_AREAS_FILE,
            engine="pyogrio",
            bbox=padded(bbox),
            columns=["ZN_ZONE", "ZN_STRING", "PRCNT_COMM", "PRCNT_OFFC", "PRCNT_RES"],
        )
    print(f"parcels: {len(addresses)} address points, {len(zoning)} zoning polygons")

    with timed("join addresses to parcels"):
        address_join = geopandas.sjoin(
            addresses, parcels[["geometry"]], predicate="within"
        )
        address_join["address_number"] = pandas.to_numeric(
            address_join["ADDRESS_NUMBER"], errors="coerce"
        )
        address_join = address_join.sort_values("address_number")
        address_counts = address_join.groupby("index_right").size()
        addresses_by_parcel = (
            address_join.drop_duplicates(["index_right", "ADDRESS_FULL"])
            .groupby("index_right")["ADDRESS_FULL"]
            .agg("; ".join)
        )

    representative_points = geopandas.GeoDataFrame(
        geometry=parcels.geometry.representative_point(), crs=parcels.crs
    )
    with timed("join zoning to parcels"):
        projected_crs = parcels.estimate_utm_crs()
        zoning_join = geopandas.sjoin(
            representative_points.to_crs(projected_crs),
            zoning.to_crs(projected_crs),
            predicate="within",
        )
        zoning_join = zoning_join[~zoning_join.index.duplicated(keep="first")]

    area_sqm = parcels["STATEDAREA"].map(parse_stated_area)

    def zone_column(name):
        return zoning_join[name].reindex(parcels.index)

    def percent(name):
        ratios = pandas.to_numeric(zone_column(name), errors="coerce")
        return ratios.where(ratios >= SMALLEST_REAL_ZONING_RATIO)

    attributes = pandas.DataFrame(
        {
            "apn": parcels["PARCELID"].astype(str),
            "address": addresses_by_parcel.reindex(parcels.index),
            "address_count": address_counts.reindex(parcels.index)
            .fillna(0)
            .astype(int),
            "zoning": zone_column("ZN_STRING"),
            "zone_category": zone_column("ZN_ZONE"),
            "percent_commercial": percent("PRCNT_COMM"),
            "percent_office": percent("PRCNT_OFFC"),
            "percent_residential": percent("PRCNT_RES"),
            "land_use": parcels["FEATURE_TYPE"],
            "area_sqm": area_sqm,
            "sqft": area_sqm * SQUARE_FEET_PER_SQUARE_METRE,
            "acres": area_sqm / SQUARE_METRES_PER_ACRE,
            "lat": representative_points.geometry.y,
            "lng": representative_points.geometry.x,
        }
    )
    with_address = int(attributes["address"].notna().sum())
    with_zoning = int(attributes["zoning"].notna().sum())
    print(f"parcels: {with_address} with an address, {with_zoning} with a zone")

    with timed("import parcels"):
        imported = import_features(
            ptolemy,
            branch_id,
            geojson_features(parcels.geometry, attributes, TORONTO_ATTRIBUTION),
            "Toronto property boundaries with zoning and addresses",
        )
    print(f"parcels: imported {imported} features into branch {branch_id}")
    downloaded_at = (data_dir / PROPERTY_BOUNDARIES_FILE).stat().st_mtime
    publish(
        ptolemy,
        PARCELS_DATASET,
        PARCELS_METADATA,
        date.fromtimestamp(downloaded_at).isoformat(),
    )


def read_dissemination_areas(path, bbox):
    areas = geopandas.read_file(path, engine="pyogrio")
    if bbox is not None:
        minimum_longitude, minimum_latitude, maximum_longitude, maximum_latitude = bbox
        areas = areas.cx[
            minimum_longitude:maximum_longitude, minimum_latitude:maximum_latitude
        ]
    return areas.reset_index(drop=True)


def fetch_census_profile(geography_ids):
    characteristics = "+".join(CENSUS_CHARACTERISTICS)
    values = {}
    for start in range(0, len(geography_ids), AREAS_PER_CENSUS_REQUEST):
        areas = "+".join(geography_ids[start : start + AREAS_PER_CENSUS_REQUEST])
        # A5 is every five years, and the 1s are both genders and counts
        response = requests.get(
            f"{CENSUS_PROFILE_URL}/A5.{areas}.1.{characteristics}.1",
            headers={"Accept": "application/vnd.sdmx.data+csv"},
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        if not response.ok:
            raise RuntimeError(f"census profile -> {response.status_code}")
        for row in csv.DictReader(io.StringIO(response.text)):
            column = CENSUS_CHARACTERISTICS[row["CHARACTERISTIC"]]
            # statcan leaves the value of a suppressed figure empty
            if row["OBS_VALUE"]:
                values.setdefault(row["REF_AREA"], {})[column] = float(row["OBS_VALUE"])
    return values


def load_census(ptolemy, data_dir, bbox, replace):
    branch_id = prepare_branch(ptolemy, CENSUS_DATASET, replace)
    if branch_id is None:
        return

    with timed("read dissemination area boundaries"):
        areas = read_dissemination_areas(
            data_dir / DISSEMINATION_AREA_BOUNDARIES_FILE, bbox
        )
    print(f"census: {len(areas)} Toronto dissemination areas selected")
    if areas.empty:
        print("census: nothing in the bbox")
        return

    with timed("fetch census profile"):
        profile = fetch_census_profile(list(areas[DISSEMINATION_GUID_COLUMN]))
    print(f"census: profile rows found for {len(profile)} of {len(areas)} areas")

    attributes = pandas.DataFrame(
        {
            "dauid": areas[DISSEMINATION_AREA_ID_COLUMN],
            "dguid": areas[DISSEMINATION_GUID_COLUMN],
            **{
                column: [
                    profile.get(geography_id, {}).get(column)
                    for geography_id in areas[DISSEMINATION_GUID_COLUMN]
                ]
                for column in CENSUS_CHARACTERISTICS.values()
            },
        }
    )

    geopackage_path = data_dir / CENSUS_GEOPACKAGE_FILE
    with timed("write census geopackage"):
        export = geopandas.GeoDataFrame(
            attributes.assign(source=STATISTICS_CANADA_ATTRIBUTION),
            geometry=areas.geometry,
            crs=areas.crs,
        )
        export.to_file(geopackage_path, driver="GPKG", layer=CENSUS_DATASET)

    with timed("import census areas"):
        imported = import_features(
            ptolemy,
            branch_id,
            geojson_features(areas.geometry, attributes, STATISTICS_CANADA_ATTRIBUTION),
            "2021 census dissemination areas for Toronto",
        )
    print(f"census: imported {imported} features into branch {branch_id}")
    publish(ptolemy, CENSUS_DATASET, CENSUS_METADATA, CENSUS_VERSION)
    print(f"census: GeoPackage for the viewer at {geopackage_path}")


def parse_bbox(text):
    if text is None:
        return None
    parts = [float(part) for part in text.split(",")]
    if len(parts) != 4:
        raise argparse.ArgumentTypeError("bbox needs minlon,minlat,maxlon,maxlat")
    return tuple(parts)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--ptolemy-url", default="http://localhost:3000")
    parser.add_argument("--bbox", type=parse_bbox)
    parser.add_argument("--data-dir", default="data/toronto")
    parser.add_argument("--skip-census", action="store_true")
    parser.add_argument("--skip-parcels", action="store_true")
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    if not data_dir.is_absolute():
        data_dir = REPOSITORY_ROOT / data_dir
    data_dir.mkdir(parents=True, exist_ok=True)

    started = time.monotonic()
    downloaded_bytes = 0
    wanted = []
    if not args.skip_parcels:
        wanted += PARCEL_DOWNLOADS
    if not args.skip_census:
        wanted += CENSUS_DOWNLOADS
    for filename, url in wanted:
        downloaded_bytes += download(url, data_dir / filename)

    ptolemy = Ptolemy(args.ptolemy_url)
    if not args.skip_parcels:
        load_parcels(ptolemy, data_dir, args.bbox, args.replace)
    if not args.skip_census:
        load_census(ptolemy, data_dir, args.bbox, args.replace)

    print(
        f"done in {time.monotonic() - started:.1f}s, "
        f"{downloaded_bytes} bytes downloaded this run"
    )


if __name__ == "__main__":
    main()
