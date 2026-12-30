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

#include <cstdint>
namespace {
struct Matrix { int offset, gain, rv, gu, gv, bu; };
// Q8 YCbCr conversion, in Zero.Color code order.
constexpr Matrix matrices[] = {
    {16,298,409,100,208,516}, {0,256,359,88,183,454}, {16,298,459,55,136,541}
};
inline byte channel(int value){
    return byte(value<=0 ? 0 : value>=255*256 ? 255 : (value+128)/256);
}
bool overlaps(const byte* a,size_t n,const byte* b,size_t m){
    auto x=reinterpret_cast<uintptr_t>(a),y=reinterpret_cast<uintptr_t>(b);
    return x<=y ? y-x<n : x-y<m;
}
}

extern "C" JNIEXPORT jboolean JNICALL Java_cz_krake_vision_Zero_processYuv(
        JNIEnv* env,jclass,jobject y,jobject u,jobject v,jint ys,jint cs,jint step,
        jint w,jint h,jint color,jobject rgba,jint stride,jint edge){
    if (!y || !u || !v || !rgba || w<1 || h<1 || w>MAX_SIDE || h>MAX_SIDE ||
        color<0 || color>2 || (step!=1 && step!=2) || ys<w || cs<(w-1)/2*step+1 ||
        stride<4*w || edge<16 || edge>SIDE) return JNI_FALSE;
    // The final row need not include padding. U and V may share storage.
    const jlong ny=jlong(h-1)*ys+w, nc=jlong((h-1)/2)*cs+(w-1)/2*step+1;
    const jlong no=jlong(h-1)*stride+4*w;
    if (env->GetDirectBufferCapacity(y)<ny || env->GetDirectBufferCapacity(u)<nc ||
        env->GetDirectBufferCapacity(v)<nc || env->GetDirectBufferCapacity(rgba)<no)
        return JNI_FALSE;
    const auto Y=static_cast<const byte*>(env->GetDirectBufferAddress(y));
    const auto U=static_cast<const byte*>(env->GetDirectBufferAddress(u));
    const auto V=static_cast<const byte*>(env->GetDirectBufferAddress(v));
    const auto out=static_cast<byte*>(env->GetDirectBufferAddress(rgba));
    if(!Y || !U || !V || !out || overlaps(out,no,Y,ny) || overlaps(out,no,U,nc) ||
       overlaps(out,no,V,nc)) return JNI_FALSE;
    const auto m=matrices[color];
    // Reuse chroma terms across each 2x2 block and feed the model workspace directly.
    for(int row=0;row<h;row+=2)for(int x=0;x<w;x+=2){
        const size_t k=size_t(row/2)*cs+(x/2)*step;
        const int cb=U[k]-128,cr=V[k]-128;
        const int r=m.rv*cr,g=-m.gu*cb-m.gv*cr,b=m.bu*cb;
        for(int j=row;j<row+2 && j<h;j++)for(int i=x;i<x+2 && i<w;i++){
            const int l=(Y[size_t(j)*ys+i]-m.offset)*m.gain;
            byte* p=image+4*(j*w+i);
            p[0]=channel(l+r);p[1]=channel(l+g);p[2]=channel(l+b);p[3]=255;
        }
    }
    if(!preview(w,h,edge)) return JNI_FALSE;
    for(int j=0;j<h;j++)std::memcpy(out+size_t(j)*stride,image+4*j*w,4*w);
    return JNI_TRUE;
}
