import io
import json
import struct
import unittest
from datetime import datetime, timezone
from reader import Library, BUCKET, FOLDERS, inspect_glb

def glb(**kwargs):
    doc = {"asset": {"version": "2.0"}, "meshes": [{}], "nodes": [{"name": "电机"}]*2, **kwargs}
    chunk = json.dumps(doc).encode()
    chunk += b' ' * (-len(chunk)%4)
    return struct.pack("<4sIII4s", b"glTF", 2, len(chunk)+20, len(chunk), b"JSON") + chunk

class Store:
    def __init__(self):
        self.calls = []
        self.data = glb()
        self.etag = "v1"

    def get_paginator(self, kind):
        assert kind == "list_objects_v2"
        return self

    def paginate(self, Bucket, Prefix):
        assert Bucket == BUCKET and Prefix.rstrip("/") in FOLDERS
        yield {}
        if Prefix == "SMT/":
            yield {"Contents": [dict(Key=Prefix+name, Size=len(self.data), ETag=self.etag,
                               LastModified=datetime.now(timezone.utc)) for name in ("SMT-U2.glb", "notes.txt")]}

    def get_object(self, Bucket, Key, IfMatch):
        assert Bucket == BUCKET and Key == "SMT/SMT-U2.glb" and IfMatch == self.etag
        self.calls.append(Key)
        return {"Body": io.BytesIO(self.data)}

class ReaderTest(unittest.TestCase):
    def test_catalog_refresh_and_content_are_distinct(self):
        source = Store()
        library = Library(source)
        entry, = library.catalog()
        self.assertEqual(entry["inspection"]["duplicateNodeNames"], ["电机"])
        self.assertEqual(entry["id"], library.catalog()[0]["id"])
        self.assertEqual(1, len(source.calls))
        self.assertEqual(source.data, library.content(entry["id"]))
        self.assertEqual(2, len(source.calls))
        with self.assertRaises(KeyError):
            library.content("projects/private")
        source.data = glb(meshes=[{},{}])
        source.etag = "v2"
        self.assertNotEqual(entry["id"], library.catalog()[0]["id"])
        with self.assertRaises(KeyError):
            library.content(entry["id"])

    def test_self_contained_models_only(self):
        for invalid in (glb(images=[{"uri":"https://elsewhere"}]), glb()[:-1], b""):
            with self.assertRaises(ValueError):
                inspect_glb(invalid)
