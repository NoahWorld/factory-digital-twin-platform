#!/usr/bin/env python3
import http.client
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import sys
import tarfile
import tempfile
from urllib.parse import urlsplit


def write_new(path, text):
    # Link a completed private file into place. A failed retry cannot truncate it.
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
            os.link(temporary, path)
        finally:
            temporary.unlink()


def settings():
    return dict(line.split("=", 1) for line in Path(".env").read_text().splitlines()
                if line.strip() and not line.lstrip().startswith("#"))


def configure(origin, local_port=None):
    url = urlsplit(origin)
    if (url.scheme not in ("http", "https") or not url.hostname or url.username is not None
            or url.password is not None or url.query or url.fragment
            or not re.fullmatch(r"(?:/[A-Za-z0-9_-]+)*/?", url.path)
            or not re.fullmatch(r"[A-Za-z0-9.:\[\]-]+", url.netloc)):
        raise SystemExit("Use an HTTP(S) address with an optional deployment path and no credentials, query or fragment.")
    default_port = 443 if url.scheme == "https" else 80
    host = "[" + url.hostname + "]" if ":" in url.hostname else url.hostname
    public_port = url.port if url.port is not None else default_port
    if not 1 <= public_port <= 65535:
        raise SystemExit("Public port must be between 1 and 65535.")
    canonical = url.scheme + "://" + host + (f":{public_port}" if public_port != default_port else "")
    base_path = url.path.rstrip("/")
    port = int(local_port) if local_port is not None else (19080 if base_path or url.scheme == "https" else public_port)
    if not 1 <= port <= 65535:
        raise SystemExit("Published HTTP port must be between 1 and 65535.")
    default_bind = "127.0.0.1" if base_path or url.scheme == "https" or host in ("localhost", "127.0.0.1", "[::1]") else "0.0.0.0"
    bind = str(ipaddress.IPv4Address(os.environ.get("BIND_ADDRESS", default_bind)))
    path = Path(".env")
    if path.exists():
        current = settings()
        if (current.get("PUBLIC_ORIGIN"), current.get("PUBLIC_BASE_PATH", ""), current.get("HTTP_PORT")) != (canonical, base_path, str(port)):
            raise SystemExit("Existing instance uses a different URL or port. Review .env before changing the public endpoint.")
        return
    values = {"PUBLIC_ORIGIN": canonical, "PUBLIC_BASE_PATH": base_path, "HTTP_PORT": port, "BIND_ADDRESS": bind,
              "SECURE_COOKIE": str(url.scheme == "https").lower(), "RUNTIME_ALLOWED_ORIGINS": "",
              "TWIN_SOURCE_PROFILES": ""}
    for key in ("DATABASE_PASSWORD", "VALKEY_PASSWORD", "S3_ACCESS_KEY", "S3_SECRET_KEY", "BOOTSTRAP_TOKEN"):
        values[key] = secrets.token_hex(24)
    write_new(path, "".join(f"{key}={value}\n" for key, value in values.items()))


def image_ids(archive, tag):
    # Classic Docker reports the config ID, containerd reports the manifest digest.
    ids = set()
    docker_manifest = []
    oci_descriptors = []
    with tarfile.open(archive, mode="r|gz") as stream:
        for entry in stream:
            name = entry.name.removeprefix("./")
            if name in ("manifest.json", "index.json"):
                if not entry.isfile() or entry.size > 1024 * 1024:
                    raise SystemExit(f"Invalid image metadata in {archive}: {name}")
                metadata = json.load(stream.extractfile(entry))
                if name == "index.json":
                    oci_descriptors = metadata["manifests"]
                else:
                    docker_manifest = metadata
    matches = [item for item in docker_manifest if tag in
               [name.removeprefix("docker.io/") for name in item.get("RepoTags", [])]]
    if len(matches) != 1:
        raise SystemExit(f"Expected one image named {tag} in {archive}.")
    config_id = Path(matches[0]["Config"]).name.removesuffix(".json")
    ids.add("sha256:" + config_id)
    for descriptor in oci_descriptors:
        labels = descriptor.get("annotations", {})
        name = labels.get("io.containerd.image.name", "").removeprefix("docker.io/")
        if name == tag or (not name and len(oci_descriptors) == 1):
            ids.add(descriptor["digest"])
    if not all(re.fullmatch(r"sha256:[a-f0-9]{64}", value) for value in ids):
        raise SystemExit(f"Invalid image identities for {tag} in {archive}.")
    print("\n".join(sorted(ids)))


def bootstrap():
    config = settings()
    origin = config["PUBLIC_ORIGIN"]
    headers = {"Host": urlsplit(origin).netloc, "Origin": origin}
    bind = config["BIND_ADDRESS"]
    address = "127.0.0.1" if bind == "0.0.0.0" else bind

    def request(method, path, data=None):
        connection = http.client.HTTPConnection(address, int(config["HTTP_PORT"]), timeout=20)
        try:
            extra = {"Content-Type": "application/json", "X-Bootstrap-Token": config["BOOTSTRAP_TOKEN"]} if data else {}
            connection.request(method, "/api/v1/auth/" + path, json.dumps(data) if data else None, {**headers, **extra})
            response = connection.getresponse()
            body = response.read()
            if not 200 <= response.status < 300:
                raise SystemExit(f"{method} /api/v1/auth/{path} returned HTTP {response.status}, request {response.getheader('X-Request-Id')}.")
            return json.loads(body) if body else {}
        finally:
            connection.close()

    if request("GET", "bootstrap-status")["setupRequired"]:
        private = Path("private")
        private.mkdir(mode=0o700, exist_ok=True)
        admin_file = private / "admin.json"
        if not admin_file.exists():
            admin = {"identifier": "admin", "email": "admin@dtwin.local", "displayName": "平台管理员",
                     "password": secrets.token_urlsafe(27)}
            write_new(admin_file, json.dumps(admin, ensure_ascii=False, indent=2) + "\n")
        request("POST", "bootstrap", json.loads(admin_file.read_text()))
        print("Initialized admin; credentials are in private/admin.json (0600).")
    else:
        print("Administrator already initialized.")
    print("Platform ready at " + origin + config.get("PUBLIC_BASE_PATH", "") + "/")


if __name__ == "__main__":
    if sys.argv[1] == "configure":
        configure(*sys.argv[2:])
    elif sys.argv[1] == "image-ids" and len(sys.argv) == 4:
        image_ids(sys.argv[2], sys.argv[3])
    elif sys.argv[1:] == ["bootstrap"]:
        bootstrap()
    else:
        raise SystemExit("Usage: instance.py configure PUBLIC_URL [LOCAL_HTTP_PORT] | bootstrap")
