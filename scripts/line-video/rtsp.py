"""Single-viewer camera for our OpenCV client. H.264 on RTSP/TCP, loopback only."""
from contextlib import contextmanager
import select
import socket
import struct
import subprocess
import time

from scene import FPS

HOST = '127.0.0.1'
SDP = '\r\n'.join([
    'v=0', f'o=- 1 1 IN IP4 {HOST}', 's=SMT-U2 simulation', f'c=IN IP4 {HOST}',
    't=0 0', 'a=control:*', 'm=video 0 RTP/AVP 96', 'a=rtpmap:96 H264/90000',
    'a=fmtp:96 packetization-mode=1', 'a=control:trackID=0', ''
])
SESSION = 'Session: 01001;timeout=60\r\n'
RESPONSES = {
    'OPTIONS': 'Public: OPTIONS, DESCRIBE, SETUP, PLAY, TEARDOWN\r\n',
    'DESCRIBE': f'Content-Type: application/sdp\r\nContent-Length: {len(SDP)}\r\n',
    'SETUP': SESSION + 'Transport: RTP/AVP/TCP;unicast;interleaved=0-1\r\n',
    'PLAY': SESSION + 'Range: npt=0-\r\n',
    'TEARDOWN': SESSION,
}


def request(stream):
    head = stream.read(1)
    if not head:
        raise ConnectionError('viewer disconnected')
    if head == b'$':  # Interleaved RTCP receiver report.
        header = stream.read(3)
        if len(header) != 3:
            raise ConnectionError('truncated RTCP header')
        stream.read(int.from_bytes(header[1:], 'big'))
        return None, None
    method = (head + stream.readline(1024)).decode('ascii').split(' ', 1)[0]
    headers = {}
    for _ in range(20):
        line = stream.readline(1024).decode('ascii')
        if line == '\r\n':
            break
        key, value = line.split(':', 1)
        headers[key.lower()] = value.strip()
    else:
        raise ValueError('oversized RTSP request')
    if method == 'SETUP' and 'RTP/AVP/TCP' not in headers['transport']:
        raise ValueError('camera requires TCP')
    return method, int(headers['cseq'])


def respond(stream, conn):
    method, seq = request(stream)
    if method:
        body = SDP if method == 'DESCRIBE' else ''
        conn.sendall(f'RTSP/1.0 200 OK\r\nCSeq: {seq}\r\n{RESPONSES[method]}\r\n{body}'.encode())
        print(f'RTSP {seq} {method}', flush=True)
    return method


@contextmanager
def encoder(port):
    process = subprocess.Popen([
        'ffmpeg', '-hide_banner', '-nostdin', '-loglevel', 'error',
        '-analyzeduration', '1', '-probesize', '32', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', 'pipe:0',
        '-an', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-tune', 'zerolatency', '-preset', 'veryfast',
        '-x264-params', 'repeat-headers=1', '-g', str(FPS), '-f', 'rtp', '-payload_type', '96',
        '-rtpflags', 'skip_rtcp', f'rtp://{HOST}:{port}?pkt_size=1250'
    ], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL)
    try:
        yield process
    finally:
        process.stdin.close()
        if process.poll() is None:
            process.terminate()
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
            raise


def publish(conn, frame, stop):
    conn.settimeout(3)
    with conn.makefile('rb') as stream, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rtp:
        while not stop.is_set():
            method = respond(stream, conn)
            if method == 'PLAY':
                break
            if method == 'TEARDOWN':
                return
        rtp.bind((HOST, 0))
        tick = time.monotonic()
        with encoder(rtp.getsockname()[1]) as process:
            while not stop.is_set():
                if process.poll() is not None:
                    raise ConnectionError(f'ffmpeg exited with code {process.returncode}')
                if time.monotonic() >= tick:
                    tick = time.monotonic() + 1 / FPS
                    process.stdin.write(frame())
                    process.stdin.flush()
                ready = select.select([rtp, conn], [], [], max(0, tick - time.monotonic()))[0]
                if conn in ready and respond(stream, conn) == 'TEARDOWN':
                    return
                if rtp in ready:
                    packet = rtp.recv(4096)
                    conn.sendall(b'$\x00' + struct.pack('!H', len(packet)) + packet)


def serve(listener, frame, stop):
    listener.settimeout(.25)
    while not stop.is_set():
        try:
            conn, _ = listener.accept()
        except socket.timeout:
            continue
        with conn:
            try:
                publish(conn, frame, stop)
            except (ConnectionError, socket.timeout, ValueError, KeyError) as exc:
                print(f'RTSP: {exc}', flush=True)
