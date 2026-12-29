// Fixed graph for the Zero-DCE parameters verified in assets/live/models.js.
// No parsing of arbitrary model files. The worker checks length AND digest first.
// Compile with a freestanding clang targeting wasm32 + SIMD. See scripts/wasm.sh.
#ifdef __wasm__
#include <wasm_simd128.h>
#endif

#define SIDE 512
#define TILE 64
#define HALO 7
#define ROW (TILE + 2 * HALO)
#define CHANNELS 32
#define ALIGN __attribute__((aligned(16)))
typedef unsigned char byte;
typedef struct { float v[ROW][ROW][CHANNELS]; } Map;
static ALIGN byte model[336156];
static ALIGN byte frame[SIDE][SIDE][4];
#ifdef CAMERA
// A reduced, aspect-preserving canvas for live curve estimation.
static int net_w,net_h;
#define ACTIVE_W net_w
#define ACTIVE_H net_h
#else
#define ACTIVE_W SIDE
#define ACTIVE_H SIDE
#endif
static ALIGN Map maps[5];
static ALIGN float filters[7][9][64][32];
static ALIGN float biases[7][32];

// Offsets in the little-endian parameter buffer (OHWI). Pack output channels together
// so one multiply-add updates four different filters in parallel.
static const int weights[] = {13624,17272,54328,91384,128440,202360,276280};
static const int bias[] = {13304,332008,332568,333128,333688,334248,334556};

byte *model_ptr(void) { return model; }
byte *frame_ptr(void) { return (byte *)frame; }

void prepare(void) {
    for (int l=0; l<7; ++l) {
        int n = (l==0 ? 3 : (l<4 ? 32 : 64));
        int m = l==6 ? 24 : 32;
        for (int j=0; j<m; ++j) {
            biases[l][j] = ((const float *)(model+bias[l]))[j];
            for (int k=0;k<9;k++)
                for (int i=0;i<n;i++)
                    {
                        float f=((const float *)(model+weights[l]))[(j*9+k)*n+i];
                        // Tiny weights can trigger very slow denormal arithmetic on CPUs.
                        filters[l][k][i][j]=__builtin_fabsf(f) < 1e-30f ? 0 : f;
                    }
        }
    }
}

// Input tiles overlap by seven pixels. Shrink the valid area by one pixel
// after each 3x3 convolution. Clear the halo OUTSIDE the full image on each
// layer to reproduce SAME padding, including at the four image corners.
static void conv(int layer,int ox,int oy,Map *a, Map *b,Map *out) {
    int radius = layer+1;
    int n = layer==0 ? 3 : 32;
    int blocks = layer==6 ? 6 : 8;
    for (int y=radius;y<ROW-radius;y++) {
        for (int x=radius;x<ROW-radius;x++) {
            float *target=out->v[y][x];
            if ((unsigned)(ox+x-HALO)>=ACTIVE_W || (unsigned)(oy+y-HALO)>=ACTIVE_H) {
                for (int j=0;j<32;j++) target[j]=0;
                continue;
            }
            v128_t acc[8];
            for (int j=0;j<8;j++) acc[j]=wasm_v128_load(biases[layer]+4*j);
            for (int k=0;k<9;k++) {
                int row=y+k/3-1, col=x+k%3-1;
                for (int bank=0;bank<(b?2:1);bank++) {
                    const float *p=(bank?b:a)->v[row][col];
                    const float *w=filters[layer][k][32*bank];
                    for (int i=0;i<n;i++, w+=32) {
                        v128_t t=wasm_f32x4_splat(p[i]);
                        #pragma unroll
                        for (int j=0;j<8;j++)
                            acc[j]=wasm_f32x4_add(acc[j],wasm_f32x4_mul(t,wasm_v128_load(w+4*j)));
                    }
                }
            }
            for (int j=0;j<blocks;j++) {
                v128_t v=acc[j];
                if (layer<6) v=wasm_f32x4_max(v,wasm_f32x4_splat(0));
                wasm_v128_store(target+4*j,v);
            }
        }
    }
}

// Restrict the argument, approximate tanh(x/16) by a short Taylor polynomial,
// then apply the double angle identity four times.
static float curve(float x) {
    if (x>9) return 1;
    if (x< -9) return -1;
    float z=x/16, s=z*z;
    float t=z*(1+s*(-1.0f/3+s*(2.0f/15+s*(-17.0f/315+s*(62.0f/2835-s*1382.0f/155925)))));
    for(int i=0;i<4;i++) t=2*t/(1+t*t);
    return t;
}

#ifdef CAMERA
static ALIGN float curves[SIDE][SIDE][24];
#else
static ALIGN byte result[SIDE][SIDE][4];
byte *result_ptr(void) { return (byte*)result; }
#endif

void tile(int id) {
    if ((unsigned)id>=64) return;
    int ox=(id%8)*TILE,oy=(id/8)*TILE;
    Map *a=maps,*b=maps+1,*c=maps+2,*d=maps+3,*e=maps+4;
    for (int y=0;y<ROW;y++) for(int x=0;x<ROW;x++) {
        int yy=oy+y-HALO,xx=ox+x-HALO;
        for(int i=0;i<3;i++)
            e->v[y][x][i]=((unsigned)yy<ACTIVE_H && (unsigned)xx<ACTIVE_W) ? frame[yy][xx][i]/255.f : 0;
    }
    conv(0,ox,oy,e,0,a);
    conv(1,ox,oy,a,0,b);
    conv(2,ox,oy,b,0,c);
    conv(3,ox,oy,c,0,d);
    conv(4,ox,oy,c,d,e);
    conv(5,ox,oy,b,e,d);
    conv(6,ox,oy,a,d,c);
    for(int y=0;y<TILE;y++) for(int x=0;x<TILE;x++) {
        const float *r=c->v[HALO+y][HALO+x];
#ifdef CAMERA
        if(ox+x<net_w && oy+y<net_h)
            for(int j=0;j<24;j++) curves[oy+y][ox+x][j]=curve(r[j]);
#else
        byte *dest=result[oy+y][ox+x];
        for(int i=0;i<3;i++) {
            float v=frame[oy+y][ox+x][i]/255.f;
            for(int j=0;j<8;j++) v+=curve(r[j*3+i])*(v*v-v);
            dest[i]=(byte)(v*255.f+0.5f);
        }
        dest[3]=255;
#endif
    }
}
