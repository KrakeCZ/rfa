package cz.krake.vision;

import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** Synchronous RGBA8888 or YUV_420_888 preview. Call on the camera's analysis thread. */
public final class Zero {
    private Zero() {}
    static { System.loadLibrary("vision_sid"); }
    private static boolean ready;

    public static synchronized void load(byte[] tflite) {
        if (tflite.length != 336156) throw new IllegalArgumentException("Expected Zero-DCE FP32");
        byte[] copy = tflite.clone();
        try {
            StringBuilder digest = new StringBuilder();
            for (byte b : MessageDigest.getInstance("SHA-256").digest(copy))
                digest.append(Integer.toHexString(256 + (b & 255)).substring(1));
            if (!digest.toString().equals("5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1"))
                throw new IllegalArgumentException("Unknown Zero-DCE model");
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
        install(copy);
        ready = true;
    }

    public static synchronized void enhance(ByteBuffer rgba, int w, int h, int stride, int edge) {
        if (!ready) throw new IllegalStateException("Load Zero-DCE first");
        if (!rgba.isDirect() || rgba.isReadOnly() || !process(rgba.slice(),w,h,stride,edge))
            throw new IllegalArgumentException("Invalid RGBA preview");
    }
    public enum Color {
        BT601_LIMITED(0), BT601_FULL(1), BT709_LIMITED(2);
        private final int code;
        Color(int code){this.code=code;}
    }

    /** Planes start at the current positions, in Android Y, U, V order.
     *  Use a separate direct RGBA buffer. No rotation or crop is applied. */
    public static synchronized void enhanceYuv(ByteBuffer y, ByteBuffer u, ByteBuffer v,
            int yStride, int uvStride, int uvStep, int w, int h, Color color,
            ByteBuffer rgba, int outStride, int edge) {
        if (!ready) throw new IllegalStateException("Load Zero-DCE first");
        if (color==null || !y.isDirect() || !u.isDirect() || !v.isDirect()
                || !rgba.isDirect() || rgba.isReadOnly()
                || !processYuv(y.slice(),u.slice(),v.slice(),yStride,uvStride,uvStep,
                               w,h,color.code,rgba.slice(),outStride,edge))
            throw new IllegalArgumentException("Invalid YUV preview");
    }
    private static native boolean processYuv(ByteBuffer y, ByteBuffer u, ByteBuffer v,
            int yStride, int uvStride, int uvStep, int w, int h, int color,
            ByteBuffer rgba, int outStride, int edge);
    private static native void install(byte[] model);
    private static native boolean process(ByteBuffer rgba, int w, int h, int stride, int edge);
}
