"""Opt-in real inference. Run with a directory containing indoor.pth and brve.pth."""
import json
import os
import subprocess
import sys
import tempfile
import threading
from functools import partial
from pathlib import Path

from batch import dng
from browser import ROOT, Handler, TestServer, sync_playwright


def verify(browser, url, weights, folder, family):
    raw = family == 'brve'
    # Cross the 128-row boundary with an uneven last band on demand.
    height = 162 if os.getenv('CHECK_BANDS') == '1' else 64
    page = browser.new_page(viewport={'width': 390, 'height': 820})
    page.goto(url)
    page.wait_for_selector('#before[data-ready]')
    page.click('#ports > summary')
    page.select_option('#sequenceMode', family)
    page.select_option('#sequenceOutput', 'video')
    if os.getenv('CHECK_DISK') == '1':
        page.check('#sequenceDisk')
    page.set_input_files('#portModel', weights / ('brve.pth' if raw else 'indoor.pth'))
    if os.getenv('CHECK_GPU') == '1':
        page.check('#portGPU')
        if raw and os.getenv('CHECK_DECODER') == '1':
            page.select_option('#portDecoder','last')
        if raw and os.getenv('CHECK_VERIFY') == '1':
            page.check('#portVerify')
        if raw and os.getenv('CHECK_DECODER') in ('deep', 'full', 'fusion'):
            page.select_option('#portDecoder', os.environ['CHECK_DECODER'])
    if raw:
        if os.getenv('CHECK_DNG_COLOR') == '1':
            page.check('#portColor')
        page.set_input_files('#portFiles', [
            dict(name=f'{n}.dng', buffer=dng(10, 200*n), mimeType='image/x-adobe-dng')
            for n in [10, 2, 1, 3]])
    else:
        page.select_option('#windowFrames', '7')
        clip = folder / 'clip.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', f'testsrc2=s=96x{height}:r=10:d=0.6',
                        '-f', 'lavfi', '-i', 'sine=d=0.6', '-c:v', 'libx264', '-c:a', 'aac', clip], check=True)
        page.set_input_files('#portFiles', clip)
    if os.getenv('CHECK_GPU') == '1':
        page.click('#probePorts')
        page.wait_for_selector('#labJob', state='hidden', timeout=1200000)
        status = page.inner_text('#labStatus')
        assert 'v toleranci 1/255' in status, status
        assert not page.is_visible('#labDownload')
        if raw and os.getenv('CHECK_DECODER') in ('deep','full'):
            page.click('#runPorts')
            assert 'pouze pro diagnostiku' in page.inner_text('#labStatus')
            assert not page.is_visible('#labDownload')
            return page.close()
    page.click('#runPorts')
    page.wait_for_selector('#labJob', state='hidden', timeout=1200000 if raw and os.getenv('CHECK_DECODER') == 'full' else 240000)
    assert page.is_visible('#labDownload'), page.inner_text('#labStatus')
    with page.expect_download() as save:
        page.click('#labDownload')
    result = folder / family
    save.value.save_as(result)
    streams = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-count_frames', '-show_streams', '-of', 'json', result]))['streams']
    video, = [s for s in streams if s['codec_type'] == 'video']
    assert int(video['nb_read_frames']) == (4 if raw else 6)
    assert (video['width'], video['height']) == ((64, 48) if raw else (96, height))
    assert [s['codec_name'] for s in streams if s['codec_type'] == 'audio'] == ([] if raw else ['aac'])
    if raw:
        pixels = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', result, '-pix_fmt', 'gray',
                                          '-f', 'rawvideo', '-'])
        means = [sum(pixels[i:i+3072])/3072 for i in range(0, len(pixels), 3072)]
        assert all(a < b for a, b in zip(means, means[1:])), means
    elif height > 128:
        pixels = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', result, '-pix_fmt', 'gray',
                                          '-f', 'rawvideo', '-'])
        frame = height * 96
        assert len(pixels) == frame * 6
        for start in range(0, len(pixels), frame):
            bottom = pixels[start + 128*96:start + frame]
            assert max(bottom) > min(bottom), 'Missing bottom band'
    status = page.inner_text('#labStatus')
    print(status, flush=True)
    if os.getenv('CHECK_GPU') == '1':
        assert 'WebGPU' in status and '→ CPU' not in status and 'ověřeno' not in status, status
        if raw:
            assert 'rekonstrukce na GPU' in status, status
            assert ('po spojení snímků' in status) == (os.getenv('CHECK_DECODER') == 'fusion')
            assert ('poslední blok dekodéru' in status) == (os.getenv('CHECK_DECODER') == '1')
    if raw and os.getenv('CHECK_DNG_COLOR') == '1':
        assert 'profil DNG' in status, status
    page.close()


if __name__ == '__main__':
    with TestServer(('127.0.0.1', 0), partial(Handler, directory=ROOT/'_site')) as server, \
            sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        flags = ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
                 '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface']
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                     args=flags if os.getenv('SWIFTSHADER') == '1' else [])
        families = ['fastllve', 'brve']
        selected = os.getenv('VIDEO_FAMILY')
        if selected and selected not in families:
            raise ValueError('VIDEO_FAMILY must be fastllve or brve')
        for family in ([selected] if selected else families):
            verify(browser, f'http://127.0.0.1:{server.server_port}/', Path(sys.argv[1]), Path(folder), family)
        browser.close()
        server.shutdown()
