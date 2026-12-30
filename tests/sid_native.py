"""Check JNI on a host JDK and cross-compile with a locally installed Android NDK."""
import os
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

def verify():
    home=Path(os.environ['JAVA_HOME'])
    src=Path(__file__).resolve().parents[1]/'engine'/'sid'
    with TemporaryDirectory() as tmp:
        out=Path(tmp)
        run(['g++','-std=c++17','-O3','-fPIC','-shared','-I'+str(home/'include'),
             '-I'+str(home/'include'/'linux'),src/'bridge.cpp',src/'zero_bridge.cpp','-ffp-contract=off','-fno-strict-aliasing',src/'sid.cpp','-o',out/'libvision_sid.so'],check=True)
        run([home/'bin'/'javac','-d',tmp,src/'Sid.java',src/'Zero.java',src/'SidTest.java',src/'ZeroYuvTest.java'],check=True)
        run([home/'bin'/'java','-Djava.library.path='+tmp,'-cp',tmp,'SidTest'],check=True)
        if os.getenv('ZERO_TFLITE'):
            run([home/'bin'/'java','-Djava.library.path='+tmp,'-cp',tmp,'ZeroYuvTest',os.environ['ZERO_TFLITE']],check=True)
        ndk=os.getenv('ANDROID_NDK_HOME') or os.getenv('ANDROID_NDK_ROOT')
        if not ndk:
            print('NDK unavailable, no Android build',flush=True)
            return
        run(['cmake','-S',src,'-B',out/'build','-DCMAKE_TOOLCHAIN_FILE='+ndk+'/build/cmake/android.toolchain.cmake',
            '-DANDROID_ABI=arm64-v8a','-DANDROID_PLATFORM=android-26','-DCMAKE_BUILD_TYPE=Release'],check=True)
        run(['cmake','--build',out/'build'],check=True)
        assert (out/'build/libvision_sid.so').read_bytes()[:4]==b'\x7fELF'
        print('Android arm64-v8a SID and Zero-DCE build passed',flush=True)

if __name__=='__main__':
    verify()
