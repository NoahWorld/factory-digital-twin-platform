"""Local GET-only transport for online models. No remote listener or stored SSH secret."""
import argparse
import hmac
import json
import logging
import os
import re
import select
import shlex
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MAX_BODY = 26 * 1024 * 1024


def ssh_command(host, control_path, reader):
    args = ["ssh", "-T", "-o", "StrictHostKeyChecking=yes", "-o", "ServerAliveInterval=20",
            "-o", "ServerAliveCountMax=3", "-o", "NumberOfPasswordPrompts=1",
            "-o", "ClearAllForwardings=yes"]
    if control_path:
        args.extend(["-S", str(control_path)])
    return [*args, "--", host, "python3 -u -c " + shlex.quote(reader)]


class Channel:
    """One request and exactly one framed response per turn on the SSH stream."""

    def __init__(self, command, timeout=45):
        self.process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.lock = threading.Lock()
        self.timeout = timeout

    def close(self):
        if self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
        self.process.stdin.close()
        self.process.stdout.close()

    def request(self, key):
        deadline = time.monotonic() + self.timeout
        if not self.lock.acquire(timeout=self.timeout):
            raise TimeoutError("SSH reader queue busy")
        try:
            if self.process.poll() is not None:
                raise ConnectionError("SSH reader stopped")
            self.process.stdin.write((key + "\n").encode("ascii"))
            self.process.stdin.flush()
            return self._response(deadline)
        except (ValueError, OSError):
            # Once framing is uncertain, the stream must never serve another request.
            self.close()
            raise
        finally:
            self.lock.release()

    def _response(self, deadline):
        def receive(size):
            pipe = self.process.stdout
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not select.select([pipe], [], [], remaining)[0]:
                raise TimeoutError("SSH reader timed out")
            chunk = os.read(pipe.fileno(), size)
            if not chunk:
                raise ConnectionError("Truncated SSH reader frame")
            return chunk

        header = bytearray()
        while b"\n" not in header:
            if len(header) >= 512:
                raise ValueError("Invalid header length")
            header.extend(receive(512 - len(header)))
        line, _, data = header.partition(b"\n")
        frame = json.loads(line)
        if not isinstance(frame, dict):
            raise ValueError("Invalid header")
        status, size = frame.get("status"), frame.get("size")
        if type(status) is not int or not (status == 200 or 400 <= status <= 599):
            raise ValueError("Invalid response status")
        if type(size) is not int or not len(data) <= size <= MAX_BODY:
            raise ValueError("Invalid response size")
        while len(data) < size:
            data.extend(receive(min(size - len(data), 65536)))
        return status, data


class Request(BaseHTTPRequestHandler):
    timeout = 15

    def parse_request(self):
        if not super().parse_request():
            return False
        auth = self.headers.get_all("Authorization", [])
        if len(auth) != 1 or not hmac.compare_digest(auth[0].encode(), self.server.auth):
            self.send_error(401)
            return False
        if self.command != "GET":
            self.send_error(405)
            return False
        return True

    def do_GET(self):
        # http.server normalizes leading double slashes, require the exact raw target.
        path = self.requestline.split()[1]
        match = re.fullmatch(r"/models/(online:[a-f0-9]{64})", path)
        if path != "/catalog" and not match:
            self.send_error(404)
            return
        key = match.group(1) if match else "catalog"
        try:
            status, data = self.server.channel.request(key)
        except (ValueError, OSError) as exc:
            logging.error("Reader failed for %s (%s). Restart bridge to reconnect.", key, type(exc).__name__)
            self.send_error(502)
            return
        if status != 200:
            logging.warning("Reader returned %s for %s", status, key)
            self.send_error(status)
            return
        self.send_response(200)
        self.send_header("Content-Type", "model/gltf-binary" if match else "application/json")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):
        # Never log raw request targets or headers.
        logging.debug("HTTP request from %s", self.client_address[0])


class Bridge(ThreadingHTTPServer):
    def __init__(self, token, channel, port=18335):
        self.channel = channel
        self.auth = ("Bearer " + token).encode("ascii")
        super().__init__(("127.0.0.1", port), Request)

    def serve_while_connected(self):
        self.timeout = 0.5
        while self.channel.process.poll() is None:
            self.handle_request()
        raise SystemExit("SSH reader disconnected. Restart bridge to reconnect.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True)
    parser.add_argument("--token-file", type=Path, required=True)
    parser.add_argument("--control-path", type=Path)
    args = parser.parse_args()
    token = args.token_file.read_text(encoding="ascii").strip()
    if not re.fullmatch("[!-~]{32,256}", token):
        parser.error("Expected a random token with 32–256 visible ASCII characters")
    reader = Path(__file__).with_name("reader.py").read_text(encoding="utf-8")
    channel = Channel(ssh_command(args.host, args.control_path, reader))
    try:
        with Bridge(token, channel) as server:
            # Rebuild the ID map even when the API still has a fresh catalog from an earlier session.
            status, data = channel.request("catalog")
            if status != 200:
                raise SystemExit(f"MinIO catalog request failed (HTTP {status}).")
            print(f"已连接线上模型库，共 {len(json.loads(data))} 个模型。请保留此窗口，按 Ctrl+C 断开。", flush=True)
            server.serve_while_connected()
    except KeyboardInterrupt:
        pass
    finally:
        channel.close()


if __name__ == "__main__":
    main()
