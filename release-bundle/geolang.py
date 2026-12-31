#!/usr/bin/env python3
from __future__ import annotations

import argparse
import getpass
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PLATFORM = Path(__file__).resolve().parent / "platform"
SETUP_PAGE = PLATFORM / "setup.html"
REGIONS = PLATFORM / "regions.json"
ENVIRONMENT_FILE = PLATFORM / ".env.platform"
DATA = PLATFORM / "data"
EXTRACT = DATA / "region.osm.pbf"
REGION_MARKER = DATA / ".region-url"
INSTALLED_MARKER = DATA / ".installed"

LOCAL_VIEWER = "http://localhost:5174"
SECRETS = ("PLATFORM_JWT_SECRET", "GEOLANG_EXECUTOR_SECRET", "TILETOPIA_IDS_CHECK_TOKEN")
MONACO = "https://download.geofabrik.de/europe/monaco/monaco-latest.osm.pbf"
TIMETABLES = {MONACO: "https://www.data.gouv.fr/api/1/datasets/r/2f510784-2957-48e3-b01c-b0e4f9938da7"}
LONGEST_START_SECONDS = 3600

STEPS = (
    "Download GeoLang",
    "Download the map data",
    "Start the services",
    "Create your account",
    "Add the sample data",
)


class SetupError(Exception):
    pass


class RefusedRequest(SetupError):
    def __init__(self, status: int, reason: str) -> None:
        super().__init__(f"GeoLang answered {status}: {reason}")
        self.status = status


class Progress:
    def __init__(self, echo: bool) -> None:
        self.echo = echo
        self.reset()

    def reset(self) -> None:
        self.step = -1
        self.detail = ""
        self.error = ""
        self.working = False

    def begin(self, title: str) -> None:
        self.step = STEPS.index(title)
        self.detail = ""
        if self.echo:
            print(f"\n{title}", flush=True)

    def say(self, detail: str) -> None:
        # a megabyte count changes many times a second
        if self.echo and detail.split(",")[0] != self.detail.split(",")[0]:
            print(f"  {detail}", flush=True)
        self.detail = detail


def run(command: list[str], on_line=lambda line: None) -> str:
    process = subprocess.Popen(
        command,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    lines = []
    for line in process.stdout:
        lines.append(line.rstrip())
        on_line(lines[-1])
    if process.wait() != 0:
        raise SetupError("\n".join(lines[-15:]) or f"{command[0]} failed")
    return "\n".join(lines)


def compose(*arguments: str, on_line=lambda line: None) -> str:
    command = ["docker", "compose", "--progress", "plain", "--env-file", str(ENVIRONMENT_FILE)]
    for name in ("docker-compose.platform.yml", "docker-compose.release.yml"):
        command += ["-f", str(PLATFORM / name)]
    return run([*command, *arguments], on_line)


def check_docker() -> None:
    if shutil.which("docker") is None:
        raise SetupError("Docker is not installed. Install Docker Desktop, then start it.")
    try:
        run(["docker", "info"])
    except SetupError as error:
        if "permission denied" in str(error):
            raise SetupError(
                "Your user may not use Docker yet. Add it to the docker group, then log in again."
            ) from error
        raise SetupError("Docker is not running. Start Docker Desktop.") from error
    try:
        run(["docker", "compose", "version"])
    except SetupError as error:
        raise SetupError("Docker has no Compose plugin. Install docker-compose-plugin.") from error


def is_installed() -> bool:
    return INSTALLED_MARKER.exists()


def is_running() -> bool:
    return is_installed() and bool(compose("ps", "--status", "running", "-q", "viewtopia"))


def read_environment() -> dict[str, str]:
    if not ENVIRONMENT_FILE.exists():
        return {}
    lines = ENVIRONMENT_FILE.read_text(encoding="utf-8").splitlines()
    return dict(line.split("=", 1) for line in lines if "=" in line and not line.startswith("#"))


def write_environment(address: str | None) -> None:
    values = read_environment()
    for name in SECRETS:
        values.setdefault(name, secrets.token_hex(32))
    if address or "TILETOPIA_ION_BASE_URL" not in values:
        viewer = (address or LOCAL_VIEWER).rstrip("/")
        values["TILETOPIA_ION_BASE_URL"] = viewer
        values["CORS_ORIGINS"] = viewer
        values["FENESTRA_PUBLIC_URL"] = f"{viewer}/ogc"
        values["COLLECTA_BASE_URL"] = f"{viewer}/collecta"
        values["VIEWER_BIND"] = "0.0.0.0" if address else "127.0.0.1"
    descriptor = os.open(ENVIRONMENT_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as file:
        file.writelines(f"{name}={value}\n" for name, value in values.items())


def megabytes(size: str) -> float:
    number, unit = re.fullmatch(r"([\d.]+)([kMG]?B)", size).groups()
    return float(number) * {"B": 1e-6, "kB": 1e-3, "MB": 1, "GB": 1e3}[unit]


def download_images(progress: Progress) -> None:
    progress.begin("Download GeoLang")
    images, finished, layers = set(), set(), {}

    # compose writes "Image <name> Pulling", "Image <name> Pulled" and "<layer> Downloading 3.2MB"
    def count(line: str) -> None:
        words = line.split()
        if len(words) != 3:
            return
        if words[0] == "Image":
            images.add(words[1])
            if words[2] == "Pulled":
                finished.add(words[1])
        elif words[1] == "Downloading":
            layers[words[0]] = megabytes(words[2])
        activity = "unpacking" if words[1] == "Extracting" else "downloaded"
        progress.say(f"{len(finished)} of {len(images)} parts, {sum(layers.values()):,.0f} MB, {activity}")

    compose("--profile", "setup", "pull", on_line=count)


def run_setup_script(script: str, *arguments: str) -> None:
    owner = ["--user", f"{os.getuid()}:{os.getgid()}"] if hasattr(os, "getuid") else []
    compose("run", "--rm", "-T", *owner, "setup-script", f"/scripts/{script}", *arguments)


def download_region(region: str, progress: Progress) -> None:
    progress.begin("Download the map data")
    current = REGION_MARKER.read_text(encoding="utf-8").strip() if REGION_MARKER.exists() else ""
    if current == region and EXTRACT.exists():
        return
    progress.say(region)
    DATA.mkdir(exist_ok=True)
    REGION_MARKER.unlink(missing_ok=True)
    compose("down", "--remove-orphans")
    run_setup_script("fetch-osm-extract.sh", region, "/data/region.osm.pbf")
    (DATA / "graph.bin").unlink(missing_ok=True)
    if (DATA / "gtfs").exists():
        shutil.rmtree(DATA / "gtfs")
    if region in TIMETABLES:
        progress.say("Bus timetable")
        run_setup_script("fetch-gtfs.sh", TIMETABLES[region])
    REGION_MARKER.write_text(f"{region}\n", encoding="utf-8")


def start_services(progress: Progress) -> None:
    progress.begin("Start the services")
    compose("up", "-d", "--remove-orphans")
    deadline = time.monotonic() + LONGEST_START_SECONDS
    while True:
        listing = compose("ps", "-a", "--format", "{{.Service}}\t{{.State}}\t{{.ExitCode}}\t{{.Health}}")
        waiting = []
        rows = [line.split("\t") for line in listing.splitlines() if line.count("\t") == 3]
        for service, state, exit_code, health in rows:
            if state == "exited" and exit_code != "0":
                raise SetupError(f"{service} stopped:\n{compose('logs', '--tail', '15', service)}")
            if state != "exited" and (state != "running" or health not in ("", "healthy")):
                waiting.append(service)
        if rows and not waiting:
            return
        if time.monotonic() > deadline:
            raise SetupError(f"These services did not start in time: {', '.join(waiting)}")
        progress.say(f"{len(rows) - len(waiting)} of {len(rows)} ready, waiting for {', '.join(waiting)}")
        time.sleep(3)


def request(path: str, body: bytes | None, headers: dict[str, str]) -> dict | list:
    call = urllib.request.Request(f"http://127.0.0.1:5174{path}", data=body, headers=headers)
    # urllib sends a proxy the requests to 127.0.0.1 too when HTTP_PROXY is set
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(call, timeout=300) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise RefusedRequest(error.code, error.read().decode()) from error


def post_json(path: str, value: dict[str, str]) -> dict:
    return request(path, json.dumps(value).encode(), {"Content-Type": "application/json"})


def sign_in(email: str, password: str) -> str:
    try:
        return post_json("/api/v1/auth/login", {"email": email, "password": password})["token"]
    except RefusedRequest as error:
        if error.status == HTTPStatus.UNAUTHORIZED:
            raise SetupError(f"{email} has an account already, with another password.") from error
        raise


def create_admin(email: str, password: str, progress: Progress) -> str:
    progress.begin("Create your account")
    try:
        name = email.split("@")[0]
        post_json("/api/v1/auth/signup", {"email": email, "password": password, "name": name})
    except RefusedRequest as error:
        if error.status != HTTPStatus.CONFLICT:
            raise
        sign_in(email, password)
    compose("exec", "-T", "tiletopia", "tiletopia", "set-role", "--data-dir", "/data", "--", email, "admin")
    return sign_in(email, password)


def upload(token: str, file: Path, fields: dict[str, str]) -> None:
    boundary = uuid.uuid4().hex
    parts = [
        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
        for name, value in fields.items()
    ]
    disposition = f'Content-Disposition: form-data; name="file"; filename="{file.name}"'
    parts += [f"--{boundary}\r\n{disposition}\r\n\r\n".encode(), file.read_bytes()]
    parts.append(f"\r\n--{boundary}--\r\n".encode())
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    }
    request("/api/v1/assets", b"".join(parts), headers)


def add_samples(token: str, progress: Progress) -> None:
    progress.begin("Add the sample data")
    progress.say("Parcels and sales")
    compose("run", "--rm", "-T", "demo-parcels")
    assets = request("/api/v1/assets", None, {"Authorization": f"Bearer {token}"})
    present = {asset["name"] for asset in assets}
    samples = {
        "sample-heights.tif": {"asset_type": "imagery"},
        "sample-building.ifc": {"longitude": "7.4197", "latitude": "43.7306"},
    }
    for name, fields in samples.items():
        if name not in present:
            progress.say(name)
            upload(token, PLATFORM / "samples" / name, fields)


def check_account(email: str, password: str) -> None:
    if "@" not in email:
        raise SetupError("Type your email address.")
    if len(password) < 8:
        raise SetupError("The password needs at least 8 characters.")


def install(region: str, email: str, password: str, address: str | None, progress: Progress) -> None:
    check_account(email, password)
    check_docker()
    write_environment(address)
    download_images(progress)
    download_region(region, progress)
    start_services(progress)
    add_samples(create_admin(email, password, progress), progress)
    INSTALLED_MARKER.touch()


def in_background(progress: Progress, work) -> None:
    def finish() -> None:
        try:
            work()
        except (SetupError, OSError) as error:
            progress.error = str(error)
        progress.working = False

    progress.reset()
    progress.working = True
    threading.Thread(target=finish, daemon=True).start()


def setup_state(progress: Progress) -> dict:
    state = {
        "steps": STEPS,
        "step": progress.step,
        "detail": progress.detail,
        "error": progress.error,
        "working": progress.working,
        "docker_problem": "",
        "installed": is_installed(),
        "running": False,
        "address": read_environment().get("TILETOPIA_ION_BASE_URL", LOCAL_VIEWER),
    }
    if progress.working:
        return state
    try:
        check_docker()
        state["running"] = is_running()
    except SetupError as error:
        state["docker_problem"] = str(error)
    return state


def page_handler(key: str, progress: Progress) -> type[BaseHTTPRequestHandler]:
    class PageHandler(BaseHTTPRequestHandler):
        def log_message(self, *arguments) -> None:
            pass

        def answer(self, content_type: str, body: bytes) -> None:
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            if self.path == f"/{key}/":
                self.answer("text/html; charset=utf-8", SETUP_PAGE.read_bytes())
            elif self.path == f"/{key}/regions":
                self.answer("application/json", REGIONS.read_bytes())
            elif self.path == f"/{key}/state":
                self.answer("application/json", json.dumps(setup_state(progress)).encode())
            else:
                self.send_error(HTTPStatus.NOT_FOUND)

        def do_POST(self) -> None:
            body = self.rfile.read(int(self.headers["Content-Length"]))
            actions = {
                f"/{key}/install": lambda: install(**json.loads(body), address=None, progress=progress),
                f"/{key}/start": lambda: start_services(progress),
                f"/{key}/stop": lambda: compose("stop"),
            }
            if self.path not in actions:
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            if progress.working:
                self.send_error(HTTPStatus.CONFLICT)
                return
            in_background(progress, actions[self.path])
            self.answer("application/json", b"{}")

    return PageHandler


def open_setup_page(progress: Progress) -> None:
    key = secrets.token_urlsafe(24)
    server = ThreadingHTTPServer(("127.0.0.1", 0), page_handler(key, progress))
    page = f"http://127.0.0.1:{server.server_port}/{key}/"
    print(f"The setup page is open in your browser. If not, open this address:\n\n  {page}\n")
    print("Leave this window open until GeoLang has started.")
    webbrowser.open(page)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Set up, start and stop GeoLang.")
    commands = parser.add_subparsers(dest="command")
    installing = commands.add_parser("install", help="set up without the page")
    installing.add_argument("--email", required=True)
    installing.add_argument("--region", default=MONACO, help="address of an .osm.pbf file")
    installing.add_argument("--address", help="where people open GeoLang, such as https://maps.example.com")
    commands.add_parser("start")
    commands.add_parser("stop")
    arguments = parser.parse_args()

    if arguments.command is None:
        open_setup_page(Progress(echo=False))
        return
    progress = Progress(echo=True)
    try:
        if arguments.command == "install":
            password = os.environ.get("GEOLANG_PASSWORD") or getpass.getpass("Password: ")
            install(arguments.region, arguments.email, password, arguments.address, progress)
        elif not is_installed():
            raise SetupError("GeoLang is not set up yet. Run geolang.py without arguments.")
        elif arguments.command == "start":
            start_services(progress)
        else:
            compose("stop")
    except SetupError as error:
        sys.exit(str(error))
    if arguments.command != "stop":
        print(f"\nGeoLang is ready: {read_environment()['TILETOPIA_ION_BASE_URL']}")


if __name__ == "__main__":
    main()
