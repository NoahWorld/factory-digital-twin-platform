"""Single-viewer camera for our OpenCV client. H.264 on RTSP/TCP, loopback only."""
from contextlib import contextmanager, suppress
from functools import lru_cache
import os
import select
import shutil
import socket
import struct
import subprocess
import time

from scene import FPS

HOST = '127.0.0.1'
RTP_BUFFER = 1024 * 1024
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


@lru_cache(maxsize=1)
def ffmpeg_path():
    explicit = os.environ.get('LINE_FFMPEG')
    if explicit:
        if not os.path.isabs(explicit) or not os.path.isfile(explicit):
            raise FileNotFoundError('LINE_FFMPEG 必须指向有效的 ffmpeg 可执行文件绝对路径')
        return explicit
    installed = shutil.which('ffmpeg')
    if installed:
        return installed
    try:
        from imageio_ffmpeg import get_ffmpeg_exe
    except ImportError as exc:
        raise FileNotFoundError('请设置 LINE_FFMPEG 或在当前 Python 环境安装 imageio-ffmpeg') from exc
    return get_ffmpeg_exe()


def check_encoder():
    # A multimedia application's FFmpeg on PATH may not include H.264 encoding.
    encoders = subprocess.check_output(
        [ffmpeg_path(), '-hide_banner', '-encoders'], timeout=5, stdin=subprocess.DEVNULL,
        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if b'libx264' not in encoders.split():
        raise RuntimeError('当前 FFmpeg 不支持 libx264，请将 LINE_FFMPEG 指向支持 libx264 的版本')


@contextmanager
def encoder(port):
    process = subprocess.Popen([
        ffmpeg_path(), '-hide_banner', '-nostdin', '-loglevel', 'error',
        '-analyzeduration', '1', '-probesize', '32', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', 'pipe:0',
        '-an', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-tune', 'zerolatency', '-preset', 'veryfast',
        '-x264-params', 'repeat-headers=1', '-g', str(FPS), '-f', 'rtp', '-payload_type', '96',
        '-seq', '0', '-rtpflags', 'skip_rtcp', f'rtp://{HOST}:{port}?pkt_size=1250'
    ], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    try:
        yield process
    finally:
        # Windows may raise EINVAL instead of BrokenPipeError if the encoder exits.
        with suppress(OSError):
            process.stdin.close()
        if process.poll() is None:
            process.terminate()
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
            raise


class RtpFrames:
    """Forward complete H.264 access units only, including at shutdown."""
    def __init__(self):
        self.seq = 0  # Initial value set by the encoder's -seq option.
        self.timestamp = None
        self.pending = bytearray()

    def push(self, packet):
        if len(packet) <= 12 or packet[0] >> 6 != 2 or packet[1] & 127 != 96:
            raise ConnectionError('invalid RTP video packet')
        seq, timestamp = struct.unpack_from('!HI', packet, 2)
        if seq != self.seq:
            raise ConnectionError(f'RTP sequence gap: expected {self.seq}, received {seq}')
        if self.pending and self.timestamp != timestamp:
            raise ConnectionError('RTP frame ended without a marker')
        self.seq = (seq + 1) & 0xffff
        self.timestamp = timestamp
        self.pending.extend(b'$\x00' + struct.pack('!H', len(packet)) + packet)
        if len(self.pending) > RTP_BUFFER:
            raise ConnectionError('oversized RTP frame')
        if packet[1] & 128:  # Marker bit on the last packet of this frame.
            frame, self.pending = self.pending, bytearray()
            return frame
        return None


def publish(conn, frame, stop):
    conn.settimeout(3)
    with conn.makefile('rb') as stream, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rtp:
        while not stop.is_set():
            method = respond(stream, conn)
            if method == 'PLAY':
                break
            if method == 'TEARDOWN':
                return
        else:
            return
        # Windows defaults to 64 KiB. A single local keyframe can overflow it
        # while this thread is fetching a position sample or writing to TCP.
        rtp.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, RTP_BUFFER)
        rtp.bind((HOST, 0))
        frames = RtpFrames()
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
                    complete = frames.push(rtp.recv(4096))
                    if complete:
                        conn.sendall(complete)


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
            except (OSError, ValueError, KeyError) as exc:
                print(f'RTSP: {exc}', flush=True)
