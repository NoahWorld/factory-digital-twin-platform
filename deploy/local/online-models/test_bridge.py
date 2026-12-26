import concurrent.futures
import http.client
import subprocess
import sys
import threading
import unittest

from bridge import Bridge, Channel, ssh_command

TOKEN = "t" * 64
MODEL = "online:" + "1" * 64
FAKE = r"""
import json, sys, time
for key in sys.stdin:
    key = key.strip()
    data = b'[]' if key == 'catalog' else b'glTF\x00' + key.encode() * 1500
    code = 200
    if key.endswith('cc'):
        code, data = 404, b'internal detail'
    if key.endswith('dd'):
        time.sleep(30)
    if key.endswith('ee'):
        print('{"size":999999999,"status":200}', flush=True)
        continue
    print(json.dumps({'status': code, 'size': len(data)}), flush=True)
    if key.endswith('ff'):
        break
    sys.stdout.buffer.write(data)
    sys.stdout.buffer.flush()
"""


class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.channel = Channel([sys.executable, "-u", "-c", FAKE], timeout=2)
        self.addCleanup(self.channel.close)
        self.server = Bridge(TOKEN, self.channel, port=0)
        self.addCleanup(self.server.server_close)
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(self.server.shutdown)

    def request(self, path, auth="Bearer " + TOKEN, method="GET"):
        conn = http.client.HTTPConnection(*self.server.server_address, timeout=4)
        try:
            conn.request(method, path, headers={"Authorization": auth} if auth else {})
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def test_private_and_read_only(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")
        for auth in ("", TOKEN, "Bearer " + TOKEN[:-1]):
            self.assertEqual(self.request("/catalog", auth)[0], 401)
        self.assertEqual(self.request("/catalog", method="POST")[0], 405)
        for path in ("//catalog", "/catalog?", "/catalog?token=foo", "/models/../x",
                     "/models/" + MODEL[:-1], "/models/" + MODEL + "x",
                     "/models/" + MODEL.replace(":", "%3A")):
            self.assertEqual(self.request(path)[0], 404, path)

    def test_interleaved_requests_keep_frame_boundaries(self):
        keys = ["online:" + str(i) * 64 for i in range(5)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(self.request, ["/models/" + key for key in keys]))
        for key, response in zip(keys, results):
            self.assertEqual(response, (200, b"glTF\0" + key.encode() * 1500))
        with self.assertLogs(level="WARNING"):
            status, body = self.request("/models/online:" + "c" * 64)
        self.assertEqual(status, 404)
        self.assertNotIn(b"internal detail", body)
        self.assertEqual(self.request("/catalog"), (200, b"[]"))

    def test_oversize(self):
        self.assert_channel_stops("e")

    def test_truncation(self):
        self.assert_channel_stops("f")

    def test_timeout(self):
        self.channel.timeout = 0.3
        self.assert_channel_stops("d")

    def assert_channel_stops(self, digit):
        with self.assertLogs(level="ERROR"):
            self.assertEqual(self.request("/models/online:" + digit * 64)[0], 502)
            self.assertIsNotNone(self.channel.process.poll())
            self.assertEqual(self.request("/catalog")[0], 502)

    def test_lost_session_does_not_start_a_new_login(self):
        self.channel.close()
        with Bridge(TOKEN, self.channel, port=0) as listener:
            with self.assertRaisesRegex(SystemExit, "Restart"):
                listener.serve_while_connected()

    def test_command_keeps_reader_in_one_argument(self):
        import shlex
        code = 'print("foo \' \\ bar")\n'
        args = ssh_command("user@example.test", "/tmp/control", code)
        self.assertIn("StrictHostKeyChecking=yes", args)
        self.assertIn("/tmp/control", args)
        self.assertEqual(shlex.split(args[-1]), ["python3", "-u", "-c", code])


if __name__ == "__main__":
    unittest.main()
