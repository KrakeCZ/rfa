"""Opt-in CPU test with local SwinIR-L and RealBasicVSR weights. Requires FFmpeg."""
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from functools import partial
from pathlib import Path

from browser import ROOT, Handler, TestServer, sync_playwright, expect


class Isolated(Handler):
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        super().end_headers()


def check(page, folder, video):
    start = time.monotonic()
    page.click('#runPorts' if video else '#upscale')
    deadline = start + (1000 if video else 650)
    previous = None
    while page.is_visible('#labJob'):
        state = page.inner_text('#labStatus')
        if state != previous:
            print(round(time.monotonic() - start, 1), state, flush=True)
            previous = state
        if time.monotonic() > deadline:
            raise TimeoutError(state)
        page.wait_for_timeout(500)
    print(round(time.monotonic() - start, 1), page.inner_text('#labStatus'), flush=True)
    expect(page.locator('#labDownload')).to_be_visible()
    with page.expect_download() as download:
        page.click('#labDownload')
    path = folder / ('result.mp4' if video else 'result.png')
    download.value.save_as(path)
    streams = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-count_frames', '-show_streams', '-of', 'json', path]))['streams']
    image, = [s for s in streams if s['codec_type'] == 'video']
    assert (image['width'], image['height']) == (256, 192)
    assert int(image['nb_read_frames']) == (3 if video else 1)
    if video:
        sound, = [s for s in streams if s['codec_type'] == 'audio']
        assert sound['codec_name'] == 'aac'
        assert abs(float(image['duration']) - 0.3) < 0.002
    else:
        assert image['codec_name'] == 'png'


def main(weights, engine, threads):
    handler = Handler if threads == 1 else Isolated
    with TestServer(('127.0.0.1', 0), partial(handler, directory=ROOT/'_site')) as server, tempfile.TemporaryDirectory() as tmp:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        folder = Path(tmp)
        clip = folder / 'clip.mp4'
        photo = folder / 'photo.png'
        subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=64x48:r=10:d=0.3',
                        '-f', 'lavfi', '-i', 'sine=d=0.3', '-c:v', 'libx264', '-c:a', 'aac', clip], check=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-i', clip, '-frames:v', '1', photo], check=True)
        with sync_playwright() as pw:
            browser = getattr(pw, engine).launch(executable_path=os.getenv('BROWSER_PATH'))
            print(engine, browser.version, threads, flush=True)
            for video in (False, True):
                p = browser.new_page(viewport={'width': 360, 'height': 800})
                p.goto(f'http://127.0.0.1:{server.server_port}/')
                p.wait_for_selector('#before[data-ready]')
                if threads != 1:
                    p.select_option('#cpuThreads', str(threads), force=True)
                assert p.input_value('#cpuThreads') == str(threads)
                if video:
                    p.click('#ports > summary')
                    p.select_option('#sequenceMode', 'realbasicvsr')
                    p.set_input_files('#portModel', weights/'RealBasicVSR_x4.pth')
                    p.set_input_files('#portFiles', clip)
                else:
                    p.set_input_files('#photo', photo)
                    p.click('#more > summary')
                    p.select_option('#srBackend', 'wasm')
                    p.set_input_files('#srFile', weights/'swinir_realsr_x4.onnx')
                check(p, folder, video)
                p.close()
            browser.close()
        server.shutdown()


if __name__ == '__main__':
    main(Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1)
