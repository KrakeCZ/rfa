"""Regenerate the inlined WASM from the project root using ziglang==0.13.0."""
import base64, re, subprocess, sys, tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)/'clip.wasm'
    subprocess.run([sys.executable,'-m','ziglang','c++','--target=wasm32-freestanding','-msimd128','-O3',
                    '-nostdlib','-fno-exceptions','-fno-rtti','-Wl,--no-entry','-Wl,--strip-all',
                    '-Wl,--export=source','-Wl,--export=result','-Wl,--export=clip','engine/rgb_clip.cpp','-o',path],check=True)
    js=Path('assets/lab/rgb-clip.js')
    data=base64.b64encode(path.read_bytes()).decode()
    js.write_text(re.sub("const binary='[^']+'","const binary='"+data+"'",js.read_text()))
