#include <jni.h>
#include <cstring>
// The same four-wide operations lower to NEON on arm64 and SSE on x86.
using v128_t = float __attribute__((vector_size(16)));
static inline v128_t wasm_v128_load(const float* p){v128_t v; std::memcpy(&v,p,16);return v;}
static inline void wasm_v128_store(float* p,v128_t v){std::memcpy(p,&v,16);}
static inline v128_t wasm_f32x4_splat(float x){return v128_t{x,x,x,x};}
static inline v128_t wasm_f32x4_mul(v128_t a,v128_t b){return a*b;}
static inline v128_t wasm_f32x4_add(v128_t a,v128_t b){return a+b;}
static inline v128_t wasm_f32x4_max(v128_t a,v128_t b){return (a>b)?a:b;}
namespace {
#include "../preview.c"
}

extern "C" JNIEXPORT void JNICALL Java_cz_krake_vision_Zero_install(JNIEnv* env,jclass,jbyteArray data){
    if (!data || env->GetArrayLength(data)!=sizeof(model)) return;
    env->GetByteArrayRegion(data,0,sizeof(model),reinterpret_cast<jbyte*>(model));
    if (!env->ExceptionCheck()) prepare();
}
extern "C" JNIEXPORT jboolean JNICALL Java_cz_krake_vision_Zero_process(
        JNIEnv* env,jclass,jobject rgba,jint w,jint h,jint stride,jint edge){
    if (!rgba || w<1 || h<1 || w>MAX_SIDE || h>MAX_SIDE || stride<w*4 ||
        env->GetDirectBufferCapacity(rgba)<jlong(h-1)*stride+4*w) return JNI_FALSE;
    auto p=static_cast<byte*>(env->GetDirectBufferAddress(rgba));
    if (!p) return JNI_FALSE;
    for(int y=0;y<h;y++) std::memcpy(image+4*y*w,p+size_t(y)*stride,4*w);
    if(!preview(w,h,edge)) return JNI_FALSE;
    for(int y=0;y<h;y++) std::memcpy(p+size_t(y)*stride,image+4*y*w,4*w);
    return JNI_TRUE;
}
