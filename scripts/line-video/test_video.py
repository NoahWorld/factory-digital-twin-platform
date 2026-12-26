"""Black-box simulation test on separate loopback ports, isolated from the demo."""
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
import unittest
import urllib.error
import urllib.request
from uuid import uuid4

import cv2
import numpy as np


ROOT = Path(__file__).resolve().parent


def get(route):
    with urllib.request.urlopen("http://127.0.0.1:18968/" + route, timeout=2) as resp:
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


class CameraTest(unittest.TestCase):
    def test_live_stream(self):
        token = str(uuid4())
        env = dict(os.environ, LINE_TOKEN=token)
        control = subprocess.Popen(['node', '--input-type=module', '-e',
            'import {serve} from "../line-control/service.mjs";'
            'const controller=await serve(process.env.LINE_TOKEN,18967);'
            'process.on("SIGTERM",()=>controller.close());'], cwd=ROOT, env=env)
        self.addCleanup(terminate, control)
        camera = subprocess.Popen([sys.executable, '-c', 'import video; video.main(18968,18969,18967)'],
                                  cwd=ROOT, env=env)
        self.addCleanup(terminate, camera)
        start = time.monotonic()
        while time.monotonic() - start < 45:
            self.assertIsNone(control.poll(), "test controller exited")
            self.assertIsNone(camera.poll(), "video.py exited during startup")
            time.sleep(.25)
            try:
                status = json.loads(get("status"))
            except urllib.error.URLError as e:
                if isinstance(e.reason, ConnectionRefusedError):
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
            with urllib.request.urlopen(request, timeout=2) as reply:
                self.assertEqual(json.load(reply)['status'], 'executed')

        command('start')
        self.assertGreater(motion(1.5), 1500, 'shuttle must move')
        command('stop')
        time.sleep(1)
        self.assertLess(motion(1), 200, 'shuttle must stop')
        steady = json.loads(get("status"))["frames"]
        self.assertGreater(steady, status["frames"] + 8)
        child = subprocess.check_output(["pgrep", "-P", str(camera.pid), "-x", "ffmpeg"])
        os.kill(int(child.strip()), signal.SIGTERM)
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


if __name__ == '__main__':
    unittest.main()
