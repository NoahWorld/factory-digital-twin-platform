"""Generate silent frames from a fixed camera looking at the U2 transfer shuttle."""
import base64
from http.client import HTTPConnection, HTTPException
import json
import time
import os
import pathlib
import subprocess
import sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent
FPS = 8
TRAVEL = 3.36
STEPS = 84


def render(folder, stop):
    model = os.environ.get('LINE_MODEL')
    if not model:
        model = folder / 'SMT-U2.glb'
        subprocess.run(['node', ROOT / '../plant-demo/local-c1/u2/generate.mjs', model],
                       check=True, stdin=subprocess.DEVNULL, env=dict(os.environ, LINE_PYTHON=sys.executable))
    if stop.is_set():
        return []
    page_file = folder / 'camera.html'
    subprocess.run(['node', ROOT / 'render.mjs', model, page_file], check=True, stdin=subprocess.DEVNULL)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', args=['--disable-background-networking', '--enable-unsafe-swiftshader'])
        try:
            page = browser.new_page(offline=True)
            page.goto(page_file.as_uri())
            page.evaluate("() => window.cameraReady")
            # Cache poses, not a video. Every live frame uses the current PLC position.
            return [
                base64.b64decode(page.evaluate("z => window.capture(z)", TRAVEL * (.5 - i / STEPS)))
                for i in range(STEPS + 1) if not stop.is_set()
            ]
        finally:
            browser.close()


def read_position(port, token):
    # No redirects or proxy forwarding. This process cannot issue device commands.
    connection = HTTPConnection('127.0.0.1', port, timeout=.25)
    try:
        connection.request('GET', '/state', headers={'Authorization': 'Bearer ' + token})
        response = connection.getresponse()
        if response.status != 200:
            raise ConnectionError(f'CV-01 HTTP {response.status}')
        state = json.loads(response.read(65536))
    except (OSError, HTTPException) as exc:
        raise ConnectionError(f'CV-01 state unavailable: {exc}') from exc
    finally:
        connection.close()
    if not isinstance(state, dict) or state.get('online') is not True:
        raise ConnectionError('CV-01 offline')
    position, sample = state.get('position'), state.get('sampledAt')
    if type(position) not in (int, float) or not 0 <= position <= TRAVEL:
        raise ValueError('invalid CV-01 position')
    if type(sample) is not int or abs(time.time() * 1000 - sample) > 1200:
        raise ConnectionError('stale CV-01 sample')
    return position


def pose_reader(folder, port, token, stop):
    poses = render(folder, stop)

    def frame():
        if token is None:  # Explicit standalone demonstration without a controller.
            point = time.monotonic() * .6 % (TRAVEL * 2)
            position = TRAVEL - abs(TRAVEL - point)
        else:
            position = read_position(port, token)
        return poses[round(position / TRAVEL * STEPS)]

    return frame
