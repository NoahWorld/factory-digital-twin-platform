"""Camera integration test on separate loopback ports, isolated from the demo."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import time
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request
from uuid import uuid4

import cv2
import numpy as np


ROOT = Path(__file__).resolve().parent
LOCAL = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def get(route):
    with LOCAL.open("http://127.0.0.1:18968/" + route, timeout=2) as resp:
        return resp.read()


def image():
    frame = cv2.imdecode(np.frombuffer(get("frame.jpg"), np.uint8), cv2.IMREAD_COLOR)
    assert frame.shape == (360, 640, 3)
    return frame[42:-38]  # Exclude the decoding clock and frame count.


def motion(seconds):
    first = image()
    time.sleep(seconds)
    return np.count_nonzero(cv2.absdiff(first, image()) > 35)


def terminate(process):
    if process.poll() is None:
        process.terminate()
        process.wait(timeout=8)


def close_camera(camera):
    camera.stdin.close()
    try:
        camera.wait(timeout=8)
    finally:
        terminate(camera)


def camera_fixture():
    # Inject a single encoder outage, without pgrep or touching any other process.
    import video
    current = None
    encoder, watch_stdin = video.rtsp.encoder, video.watch_stdin

    @contextmanager
    def track_encoder(port):
        nonlocal current
        with encoder(port) as process:
            current = process
            yield process

    def break_stream(stop):
        if os.read(sys.stdin.fileno(), 1) == b'!':
            current.terminate()
        watch_stdin(stop)

    video.rtsp.encoder = track_encoder
    video.watch_stdin = break_stream
    video.main(18968, 18969, 18967)


class CameraTest(unittest.TestCase):
    def test_rtp_delivery(self):
        import rtsp

        def packet(seq, tick=42, end=False):
            return struct.pack('!BBHII', 128, 96 | (128 if end else 0), seq, tick, 1) + b'V'

        frames = rtsp.RtpFrames()
        self.assertIsNone(frames.push(packet(0)))
        self.assertEqual(frames.push(packet(1, end=True)),
                         b'$\x00\x00\r' + packet(0) + b'$\x00\x00\r' + packet(1, end=True))
        self.assertIsNone(frames.push(packet(2, 43)))
        with self.assertRaisesRegex(ConnectionError, 'sequence gap'):
            frames.push(packet(4, 43, end=True))
        frames = rtsp.RtpFrames()
        self.assertIsNone(frames.push(packet(0)))
        with self.assertRaisesRegex(ConnectionError, 'without a marker'):
            frames.push(packet(1, 43))
        frames = rtsp.RtpFrames()
        frames.seq = 65535
        self.assertIsNone(frames.push(packet(65535)))
        self.assertIsNotNone(frames.push(packet(0, end=True)))

    def test_encoder_requirements(self):
        import rtsp
        self.addCleanup(rtsp.ffmpeg_path.cache_clear)
        with patch.dict(os.environ, LINE_FFMPEG='relative/ffmpeg'):
            with self.assertRaisesRegex(FileNotFoundError, 'LINE_FFMPEG'):
                rtsp.ffmpeg_path()
        with patch.dict(os.environ, LINE_FFMPEG=sys.executable), \
                patch.object(subprocess, 'check_output', return_value=b'libx264rgb'):
            with self.assertRaisesRegex(RuntimeError, 'libx264'):
                rtsp.check_encoder()

    def test_live_stream(self):
        token = str(uuid4())
        env = dict(os.environ, LINE_TOKEN=token)
        control = subprocess.Popen(['node', '--input-type=module', '-e',
            'import {serve} from "../line-control/service.mjs";'
            'const controller=await serve(process.env.LINE_TOKEN,18967);'
            'process.on("SIGTERM",()=>controller.close());'], cwd=ROOT, env=env)
        self.addCleanup(terminate, control)
        camera = subprocess.Popen([sys.executable, '-B', __file__, '--camera'],
                                  cwd=ROOT, env=dict(env, LINE_WATCH_STDIN='1'), stdin=subprocess.PIPE)
        self.addCleanup(close_camera, camera)
        start = time.monotonic()
        while time.monotonic() - start < 45:
            self.assertIsNone(control.poll(), "test controller exited")
            self.assertIsNone(camera.poll(), "video.py exited during startup")
            time.sleep(.25)
            try:
                status = json.loads(get("status"))
            except urllib.error.URLError as e:
                if isinstance(e.reason, (ConnectionRefusedError, TimeoutError)):
                    continue
                raise
            if status["online"]:
                break
        else:
            self.fail("no RTSP frames after 45 seconds")

        self.assertEqual(status['source'], 'rtsp://127.0.0.1:18969/smt-u2')
        self.assertIn('OpenCV', status['sdk'])
        self.assertEqual([status['width'], status['height']], [640, 360])
        self.assertLess(motion(.8), 200)

        def command(action):
            request = urllib.request.Request('http://127.0.0.1:18967/commands',
                data=json.dumps(dict(id=str(uuid4()), action=action)).encode(),
                headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
            with LOCAL.open(request, timeout=2) as reply:
                self.assertEqual(json.load(reply)['status'], 'executed')

        command('start')
        self.assertGreater(motion(1.5), 1500, 'shuttle must move')
        command('stop')
        time.sleep(1)
        self.assertLess(motion(1), 200, 'shuttle must stop')
        steady = json.loads(get("status"))["frames"]
        self.assertGreater(steady, status["frames"] + 8)
        camera.stdin.write(b'!')
        camera.stdin.flush()
        offline = False
        for _ in range(100):
            time.sleep(.1)
            state = json.loads(get("status"))
            if not state["online"] and not offline:
                with self.assertRaises(urllib.error.HTTPError) as error:
                    get("frame.jpg")
                self.assertEqual(error.exception.code, 503)
                offline = True
            elif offline and state["online"] and state["frames"] > steady:
                image()
                break
        else:
            self.fail("expected 503 during outage, followed by fresh frames")
        terminate(control)
        time.sleep(2)
        self.assertFalse(json.loads(get('status'))['online'])
        camera.stdin.close()
        self.assertEqual(camera.wait(timeout=8), 0, 'camera must exit when launcher closes its pipe')


if __name__ == '__main__':
    if sys.argv[1:] == ['--camera']:
        camera_fixture()
    else:
        unittest.main()
