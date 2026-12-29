// Planar input in groups of 512 pixels. Reject a whole sample if any
// channel fails the median absolute deviation test. Keep RGB in lockstep.
using V = float __attribute__((vector_size(16)));
static float src[64][3][512];
static V dst[512];
extern "C" float* source(){ return &src[0][0][0]; }
extern "C" V* result(){ return dst; }
static double median(double *a,int n){
  for(int i=1;i<n;i++){
    double x=a[i];
    int j=i;
    while(j && a[j-1]>x){ a[j]=a[j-1]; j--; }
    a[j]=x;
  }
  return (a[(n-1)/2]+a[n/2])*.5;
}
extern "C" void clip(int frames,int length){
  if(frames<1||frames>64||length<1||length>512)return;
  for(int i=0;i<length;i++){
    V values[64],sum={};
    int n=0;
    for(int f=0;f<frames;f++){
      auto &p=src[f];
      if(__builtin_isfinite(p[0][i])&&__builtin_isfinite(p[1][i])&&__builtin_isfinite(p[2][i]))
        values[n++]=V{p[0][i],p[1][i],p[2][i],1};
    }
    bool skip[64]={};
    if(n>=5)for(int c=0;c<3;c++){
      double a[64];
      for(int j=0;j<n;j++)a[j]=values[j][c];
      double m=median(a,n);
      for(int j=0;j<n;j++)a[j]=__builtin_fabs(a[j]-m);
      double threshold=(3*1.4826)*median(a,n);
      for(int j=0;j<n;j++)skip[j]|=__builtin_fabs(values[j][c]-m)>threshold;
    }
    for(int j=0;j<n;j++)if(!skip[j])sum+=values[j];
    dst[i]=sum;
  }
}
