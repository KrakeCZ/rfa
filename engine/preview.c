// Same seven convolution layers and weights as the photo engine. Estimate
// the curves at preview size, then apply them to the SAME full camera frame.
#define CAMERA
#include "zero.c"

#define MAX_SIDE 640
static ALIGN byte image[MAX_SIDE * MAX_SIDE * 4];
byte *image_ptr(void) { return image; }

static int clamp_index(int pos, int last) {
    return pos<0 ? 0 : (pos>last ? last : pos);
}

int preview(int w, int h, int edge) {
    if (w<1 || h<1 || w>MAX_SIDE || h>MAX_SIDE || edge<16 || edge>SIDE) return 0;
    int longest=w>h?w:h;
    net_w=(w*edge+longest/2)/longest;
    net_h=(h*edge+longest/2)/longest;
    if (!net_w || !net_h) return 0;
    // Average each source rectangle to limit aliasing at low resolutions.
    for (int y=0;y<net_h;y++) {
        int startY=y*h/net_h,endY=(y+1)*h/net_h;
        if(endY<=startY) endY=startY+1;
        for(int x=0;x<net_w;x++) {
            int startX=x*w/net_w,endX=(x+1)*w/net_w;
            if(endX<=startX) endX=startX+1;
            int count=(endY-startY)*(endX-startX);
            int sum[3]={0,0,0};
            for(int j=startY;j<endY;j++) for(int k=startX;k<endX;k++)
                for(int c=0;c<3;c++) sum[c]+=image[(j*w+k)*4+c];
            for(int c=0;c<3;c++) frame[y][x][c]=(sum[c]+count/2)/count;
        }
    }
    for (int y=0;y<net_h;y+=TILE)
        for (int x=0;x<net_w;x+=TILE)
            tile((y/TILE)*(SIDE/TILE)+x/TILE);

    // Bilinearly interpolate each of the 24 predicted coefficients.
    for (int y=0;y<h;y++) {
        float fy=(y+.5f)*net_h/h-.5f;
        int j=(int)__builtin_floorf(fy);
        int y0=clamp_index(j,net_h-1),y1=clamp_index(j+1,net_h-1);
        float ty=fy-j;
        for (int x=0;x<w;x++) {
            float fx=(x+.5f)*net_w/w-.5f;
            int k=(int)__builtin_floorf(fx);
            int x0=clamp_index(k,net_w-1),x1=clamp_index(k+1,net_w-1);
            float tx=fx-k;
            const float *a=curves[y0][x0],*b=curves[y0][x1];
            const float *c=curves[y1][x0],*d=curves[y1][x1];
            byte *pixel=image+4*(y*w+x);
            float v[3]={pixel[0]/255.f,pixel[1]/255.f,pixel[2]/255.f};
            for(int i=0;i<24;i+=3) {
                for(int channel=0;channel<3;channel++) {
                    int q=i+channel;
                    float top=a[q]+tx*(b[q]-a[q]);
                    float bottom=c[q]+tx*(d[q]-c[q]);
                    float val=v[channel];
                    v[channel]=val+(top+ty*(bottom-top))*(val*val-val);
                }
            }
            for(int i=0;i<3;i++) {
                float val=v[i]*255.f+.5f;
                pixel[i]=(byte)(val<0?0:val>255?255:val);
            }
        }
    }
    return 1;
}
