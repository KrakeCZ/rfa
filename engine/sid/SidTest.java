import cz.krake.vision.Sid;
import cz.krake.vision.Zero;
import java.nio.*;
class SidTest {
    static ByteBuffer alloc(int n){return ByteBuffer.allocateDirect(n).order(ByteOrder.nativeOrder());}
    public static void main(String[] args){
        try{Zero.load(new byte[336156]);throw new AssertionError();}catch(IllegalArgumentException ok){}
        try{Zero.enhance(alloc(64),4,4,16,16);throw new AssertionError();}catch(IllegalStateException ok){}
        ByteBuffer raw=alloc(12),out=alloc(16);
        raw.putShort(0,(short)10).putShort(2,(short)40).putShort(8,(short)110).putShort(10,(short)55);
        float[] black={10,20,30,40};
        Sid.pack(raw,2,2,8,black,100,2,out);
        float[] expected={0,.5f,.5f,1};
        for(int i=0;i<4;i++)if(Math.abs(out.getFloat(4*i)-expected[i])>1e-6)throw new AssertionError();
        for(ByteBuffer bad:new ByteBuffer[]{alloc(15),raw,out.asReadOnlyBuffer()}){
            try{Sid.pack(raw,2,2,8,black,100,2,bad);throw new AssertionError();}
            catch(IllegalArgumentException ok){}
        }
        System.out.println("JNI SID rows, padding, clipping and invalid buffers passed");
    }
}
