"""Run in memory on the MinIO host via SSH. The only input is a catalog request or model ID."""
import collections
import hashlib
import json
import logging
import struct
import subprocess
import sys
from contextlib import closing

BUCKET = "jetlinks-huanggang-dev-twin"
FOLDERS = ("AGV", "Assembly", "Buffer", "SMT", "Server", "THT")
LIMIT = 25 * 1024 * 1024


def inspect_glb(data):
    if len(data) < 20:
        raise ValueError("Short GLB header")
    magic, version, total, size, kind = struct.unpack_from("<4sIII4s", data)
    if (magic, version, total, kind) != (b"glTF", 2, len(data), b"JSON") or size % 4 or size > 8*1024*1024:
        raise ValueError("Invalid GLB header")
    end = size + 20
    if end > total:
        raise ValueError("Truncated JSON chunk")
    doc = json.loads(data[20:end])
    while end < total:
        if total - end < 8:
            raise ValueError("Short GLB chunk")
        length, = struct.unpack_from("<I", data, end)
        end += length + 8
        if length % 4 or end > total:
            raise ValueError("Invalid GLB chunk")
    if doc.get("asset", {}).get("version") != "2.0":
        raise ValueError("glTF 2.0 is required")
    for table in ("buffers", "images"):
        for obj in doc.get(table, []):
            if "uri" in obj and not obj["uri"].startswith("data:"):
                raise ValueError("External dependencies are not permitted")
    names = collections.Counter(n["name"] for n in doc.get("nodes", []) if "name" in n)
    result = {k+"Count":len(doc.get(k+"s", [])) for k in
              ("scene", "node", "material", "texture", "image", "animation")}
    result.update(format="glb", gltfVersion="2.0", meshCount=len(doc.get("meshes", [])),
                  namedNodeCount=sum(names.values()), duplicateNodeNames=[k for k,n in names.items() if n>1],
                  externalResourceCount=0)
    return result


class Library:
    def __init__(self, client):
        self.client = client
        self.by_id = {}
        self.by_key = {}

    def read(self, key, etag):
        result = self.client.get_object(Bucket=BUCKET, Key=key, IfMatch=etag)
        with closing(result["Body"]) as stream:
            data = stream.read(LIMIT+1)
        if len(data) > LIMIT:
            raise ValueError("Oversized model")
        return data

    def describe(self, item):
        key, etag = item["Key"], item["ETag"]
        if (key, etag) in self.by_key:
            return self.by_key[key, etag]
        if not 0 < item["Size"] <= LIMIT:
            raise ValueError("Invalid model length")
        data = self.read(key, etag)
        if len(data) != item["Size"]:
            raise ValueError("Truncated object")
        digest = hashlib.sha256(data).hexdigest()
        identity = hashlib.sha256((key+"\0"+digest).encode()).hexdigest()
        return dict(id="online:"+identity, sha256=digest, onlineFolder=key.split("/")[0],
                    originalFilename=key.rsplit("/", 1)[1], byteSize=len(data),
                    createdAt=item["LastModified"].isoformat(), inspection=inspect_glb(data))

    def catalog(self):
        by_id, by_key = {}, {}
        paginator = self.client.get_paginator("list_objects_v2")
        for folder in FOLDERS:
            prefix = folder+"/"
            for page in paginator.paginate(Bucket=BUCKET, Prefix=prefix):
                for item in page.get("Contents", []):
                    key = item["Key"]
                    if not key.startswith(prefix) or not key.lower().endswith(".glb"):
                        continue
                    try:
                        entry = self.describe(item)
                    except (ValueError, KeyError, OSError):
                        logging.error("Cannot inspect model %r", key)
                        raise
                    pair = key, item["ETag"]
                    by_key[pair] = entry
                    by_id[entry["id"]] = pair
        self.by_id, self.by_key = by_id, by_key
        return list(by_key.values())

    def content(self, identity):
        return self.read(*self.by_id[identity])


def storage():
    # Use the server's existing SDK and container configuration only on the host.
    import boto3
    from botocore.config import Config
    env = subprocess.check_output(["docker", "inspect", "--format", "{{json .Config.Env}}", "szh-minio"])
    config = dict(line.split("=", 1) for line in json.loads(env))
    return boto3.client("s3", endpoint_url="http://127.0.0.1:9000", region_name="us-east-1",
                        aws_access_key_id=config["MINIO_ROOT_USER"],
                        aws_secret_access_key=config["MINIO_ROOT_PASSWORD"],
                        config=Config(connect_timeout=3, read_timeout=12, retries={"total_max_attempts": 1}))


def serve():
    from botocore.exceptions import BotoCoreError, ClientError
    library = Library(storage())
    out = sys.stdout.buffer
    for command in sys.stdin:
        request = command.rstrip("\n")
        try:
            if request == "catalog":
                data = json.dumps(library.catalog(), separators=(",", ":")).encode()
            elif request in library.by_id:
                data = library.content(request)
            else:
                print('{"status":404,"size":0}', flush=True)
                continue
            status = 200
        except (ValueError, TypeError, KeyError, OSError, BotoCoreError, ClientError) as error:
            code = error.response.get("Error", {}).get("Code") if isinstance(error, ClientError) else type(error).__name__
            logging.error("MinIO read failed for %s (%s)", request, code)
            status, data = 502, b""
        out.write(json.dumps({"size":len(data), "status":status}).encode() + b"\n")
        out.write(data)
        out.flush()


if __name__ == "__main__":
    serve()
