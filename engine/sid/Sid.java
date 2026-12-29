package cz.krake.vision;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Input is the cropped, unpacked RAW16 RGGB plane in native byte order.
 * Output is float32 NHWC [1,height/2,width/2,4] in R,G1,B,G2 order.
 * Buffers must have disjoint backing storage. No camera permission needed here.
 */
public final class Sid {
    private Sid() {}
    static { System.loadLibrary("vision_sid"); }

    public static void pack(ByteBuffer raw, int width, int height, int rowStrideBytes,
                            float[] black, float white, float ratio, ByteBuffer out) {
        if (!raw.isDirect() || !out.isDirect() || out.isReadOnly() || raw == out ||
            raw.order() != ByteOrder.nativeOrder() || out.order() != ByteOrder.nativeOrder() ||
            !convert(raw.slice(), width, height, rowStrideBytes, black, white, ratio, out.slice())) {
            throw new IllegalArgumentException("Invalid SID plane, calibration or output buffer");
        }
    }

    private static native boolean convert(ByteBuffer raw, int w, int h, int stride,
                                          float[] black, float white, float ratio, ByteBuffer out);
}
