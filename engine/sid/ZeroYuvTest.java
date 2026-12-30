import cz.krake.vision.Zero;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Paths;

/** Compare the camera path with an independent, per-pixel RGBA reference. */
class ZeroYuvTest {
    static ByteBuffer plane(int n) {
        ByteBuffer b=ByteBuffer.allocateDirect(n+6);
        for(int i=0;i<b.capacity();i++) b.put(i,(byte)0x55);
        b.limit(n+3);
        b.position(3);
        return b;
    }
    static int get(ByteBuffer b,int index){return b.get(b.position()+index)&255;}
    static byte clip(int x){return (byte)Math.max(0,Math.min(255,(x+128)>>8));}
    static void reject(Runnable action){
        try{action.run();throw new AssertionError("Invalid buffer accepted");}
        catch(IllegalArgumentException expected){}
    }
    static void check(int w,int h,int step,boolean vu,Zero.Color color){
        int ys=w+5,cs=(w+1)/2*step+3,os=w*4+7;
        int size=(h-1)/2*cs+(w-1)/2*step+1;
        ByteBuffer y=plane((h-1)*ys+w),u=plane(size+step-1);
        ByteBuffer v=step==1?plane(size):u.duplicate();
        if(step==2){
            (vu?u:v).position(4);
            (vu?v:u).limit(size+3);
        }
        ByteBuffer ref=plane((h-1)*os+4*w),out=plane(ref.remaining());
        for(int i=0;i<y.remaining();i++)y.put(3+i,(byte)(i*17));
        for(int i=0;i<size;i+=1){
            if(i%cs%step!=0)continue;
            u.put(u.position()+i,(byte)(100+i*29));
            v.put(v.position()+i,(byte)(39+i*13));
        }
        boolean full=color==Zero.Color.BT601_FULL,hd=color==Zero.Color.BT709_LIMITED;
        for(int j=0;j<h;j++)for(int x=0;x<w;x++){
            int p=3+j*os+x*4,k=(j/2)*cs+(x/2)*step;
            int a=get(y,j*ys+x),b=get(u,k)-128,c=get(v,k)-128;
            int l=full?a*256:(a-16)*298;
            ref.put(p,clip(l+c*(full?359:hd?459:409)));
            ref.put(p+1,clip(l-b*(full?88:hd?55:100)-c*(full?183:hd?136:208)));
            ref.put(p+2,clip(l+b*(full?454:hd?541:516)));
            ref.put(p+3,(byte)255);
        }
        Zero.enhance(ref,w,h,os,16);
        Zero.enhanceYuv(y.asReadOnlyBuffer(),u,v,ys,cs,step,w,h,color,out,os,16);
        if(!out.equals(ref)||out.position()!=3||out.get(2)!=85||out.duplicate().clear().get(out.limit())!=85)
            throw new AssertionError("YUV mismatch "+color+" "+step+" "+vu);
        ByteBuffer small=v.duplicate();
        small.limit(v.limit()-1);
        reject(()->Zero.enhanceYuv(y,u,small,ys,cs,step,w,h,color,out,os,16));
        reject(()->Zero.enhanceYuv(y,u,v,ys,cs,3,w,h,color,out,os,16));
        reject(()->Zero.enhanceYuv(y,u,v,ys,cs,step,w,h,color,out.asReadOnlyBuffer(),os,16));
        reject(()->Zero.enhanceYuv(y,u,v,ys,Integer.MAX_VALUE,step,w,h,color,out,os,16));
        reject(()->Zero.enhanceYuv(out,u,v,ys,cs,step,w,h,color,out,os,16));
        if(!out.equals(ref))throw new AssertionError("Invalid input changed output");
    }
    public static void main(String[] args)throws Exception{
        Zero.load(Files.readAllBytes(Paths.get(args[0])));
        for(Zero.Color color:Zero.Color.values()){
            check(33,19,1,false,color);
            check(32,18,2,false,color);
            check(19,33,2,true,color);
        }
        System.out.println("9 YUV previews match RGBA exactly, including padding and rejected inputs");
    }
}
