"""Read-only JPEG preview and status endpoint for the isolated SMT-U2 camera."""
import json
import os
from pathlib import Path
import signal
import socket
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import cv2

import rtsp
import scene

os.environ['OPENCV_FFMPEG_CAPTURE_OPTIONS'] = 'rtsp_transport;tcp|analyzeduration;100000|probesize;100000'
SDK = f'OpenCV {cv2.__version__} / FFmpeg'


class Frames:
    def __init__(self, camera_port):
        self.source = f"rtsp://{rtsp.HOST}:{camera_port}/smt-u2"
        self.latest = (0, 0, 0, 0, None)

    def submit(self, frame):
        n = self.latest[0] + 1
        height, width = frame.shape[:2]
        label = f"SIM   SMT-U2   CAM 01             {time.strftime('%H:%M:%S')}    {n:06d}"
        cv2.rectangle(frame, (0,0), (width, 31), (26,27,24), -1)
        cv2.putText(frame, label, (14, 22), cv2.FONT_HERSHEY_DUPLEX, .62, (240, 247, 245), 1, cv2.LINE_AA)
        ok, jpg = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 88])
        if not ok:
            raise RuntimeError('JPEG encoding failed')
        self.latest = (n, width, height, time.monotonic(), jpg.tobytes())

    def snapshot(self):
        count, width, height, last, image = self.latest
        live = bool(image and time.monotonic() - last < 1.0)
        return dict(online=live, frames=count, width=width, height=height,
                    source=self.source, sdk=SDK), image if live else None


class Preview(BaseHTTPRequestHandler):
    def do_GET(self):
        status, image = self.server.frames.snapshot()
        if self.path == '/status':
            payload = json.dumps(status).encode()
            content_type = 'application/json'
        elif self.path == '/frame.jpg':
            if image is None:
                return self.send_error(503, 'No recent RTSP frame')
            payload = image
            content_type = 'image/jpeg'
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.end_headers()
        self.wfile.write(payload)

    def log_request(self, code='-', size='-'):
        if code != 200:
            super().log_request(code, size)


def pull(frames, stop):
    attempts = 0
    while not stop.is_set():
        client = cv2.VideoCapture(frames.source, cv2.CAP_FFMPEG,
                                 [cv2.CAP_PROP_N_THREADS, 1, cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 4000, cv2.CAP_PROP_READ_TIMEOUT_MSEC, 2000])
        try:
            while client.isOpened() and not stop.is_set():
                ok, frame = client.read()
                if not ok:
                    break
                frames.submit(frame)
                attempts = 0
        finally:
            client.release()
        if not stop.is_set():
            attempts += 1
            print(f'RTSP 断流，重连第 {attempts} 次', flush=True)
            stop.wait(1)


def watch_stdin(stop):
    # Node closes this private pipe on shutdown. Avoid buffered I/O locks at exit.
    try:
        while os.read(sys.stdin.fileno(), 4096):
            pass
    finally:
        stop.set()


def main(http_port=18868, camera_port=18869, control_port=18867):
    token = os.environ.pop('LINE_TOKEN', None)
    stop = threading.Event()
    if os.environ.pop('LINE_WATCH_STDIN', None) == '1':
        threading.Thread(target=watch_stdin, args=(stop,), daemon=True).start()
    rtsp.check_encoder()  # Fail early, before rendering or opening the local ports.
    with tempfile.TemporaryDirectory(prefix='smt-camera-') as scratch:
        folder = Path(scratch)
        frame = scene.pose_reader(folder, control_port, token, stop)
        if stop.is_set():
            return
        with socket.create_server((rtsp.HOST, camera_port)) as listener, ThreadingHTTPServer((rtsp.HOST, http_port), Preview) as http:
            http.frames = Frames(camera_port)
            signal.signal(signal.SIGTERM, lambda *_: stop.set())
            signal.signal(signal.SIGINT, lambda *_: stop.set())
            server = threading.Thread(target=rtsp.serve, args=(listener, frame, stop))
            server.start()
            threading.Thread(target=http.serve_forever, daemon=True).start()
            try:
                pull(http.frames, stop)
            finally:
                stop.set()
                http.shutdown()
                server.join()


if __name__ == '__main__':
    main()
