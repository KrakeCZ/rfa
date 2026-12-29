// One pair of visible RGGB rows -> SID NHWC (R,G1,B,G2). Caller owns
// the buffers. Input rows must have the crop and orientation applied.
using Vec = float __attribute__((vector_size(16)));
extern "C" int sid_rows(const unsigned short *top,const unsigned short *bottom,
                       int width,const float *black,float white,float ratio,float *out){
  if(!top||!bottom||!out||!black||width<2||width>16384||(width&1)||
     !(white>0&&white<=65535&&ratio>=1&&ratio<=300))return 0;
  for(int n=0;n<4;n++)if(!(black[n]>=0&&black[n]<white))return 0;
  const Vec zero={black[0],black[1],black[3],black[2]};
  const Vec gain=ratio/(white-zero);
  const Vec lo={0,0,0,0},hi={1,1,1,1};
  for(int x=0;x<width;x+=2){
    Vec v={(float)top[x],(float)top[x+1],(float)bottom[x+1],(float)bottom[x]};
    v=(v-zero)*gain;
    v=v<lo?lo:v;
    v=v>hi?hi:v;
    __builtin_memcpy(out+2*x,&v,sizeof(v));
  }
  return 1;
}
#ifdef __wasm__
static unsigned short rows[2][16384];
static float levels[4],values[32768];
extern "C" unsigned short* source(){return rows[0];}
extern "C" float* base(){return levels;}
extern "C" float* result(){return values;}
extern "C" int pack(int w,float white,float ratio){return sid_rows(rows[0],rows[1],w,levels,white,ratio,values);}
#endif
