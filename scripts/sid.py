"""Regenerate the inlined SID packer from the repository root, ziglang==0.13.0."""
from pathlib import Path
import base64, re, subprocess, sys, tempfile
with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)/'sid.wasm'
    subprocess.run([sys.executable,'-m','ziglang','c++','--target=wasm32-freestanding','-msimd128','-O3',
                    '-nostdlib','-fno-exceptions','-fno-rtti','-Wl,--no-entry','-Wl,--strip-all',
                    '-Wl,--export=source','-Wl,--export=result','-Wl,--export=base','-Wl,--export=pack',
                    'engine/sid/sid.cpp','-o',path],check=True)
    js=Path('assets/lab/sid.js')
    data=base64.b64encode(path.read_bytes()).decode()
    js.write_text(re.sub("const binary='[^']+'","const binary='"+data+"'",js.read_text()))
