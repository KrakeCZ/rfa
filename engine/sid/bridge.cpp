#include <jni.h>
#include <stdint.h>
extern "C" int sid_rows(const unsigned short*,const unsigned short*,int,const float*,float,float,float*);

extern "C" JNIEXPORT jboolean JNICALL Java_cz_krake_vision_Sid_convert(
    JNIEnv* env,jclass,jobject raw,jint w,jint h,jint stride,jfloatArray black,
    jfloat white,jfloat ratio,jobject output){
  if(!raw||!output||!black||env->GetArrayLength(black)!=4||w<2||h<2||w>16384||h>16384||
     (w|h|stride)&1||stride<w*2)return JNI_FALSE;
  const jlong need=(jlong)(h-1)*stride+2*w,bytes=(jlong)w*h*4;
  if(env->GetDirectBufferCapacity(raw)<need||env->GetDirectBufferCapacity(output)<bytes)return JNI_FALSE;
  auto src=static_cast<const unsigned short*>(env->GetDirectBufferAddress(raw));
  auto dst=static_cast<float*>(env->GetDirectBufferAddress(output));
  const uintptr_t a=(uintptr_t)src,b=(uintptr_t)dst;
  if(!a||!b||a%2||b%4||(a<=b?b-a<(uint64_t)need:a-b<(uint64_t)bytes))return JNI_FALSE;
  float levels[4];
  env->GetFloatArrayRegion(black,0,4,levels);
  if(env->ExceptionCheck())return JNI_FALSE;
  for(int y=0;y<h;y+=2){
    const auto row=src+(jlong)y*(stride/2);
    if(!sid_rows(row,row+stride/2,w,levels,white,ratio,dst+y*w))return JNI_FALSE;
  }
  return JNI_TRUE;
}
