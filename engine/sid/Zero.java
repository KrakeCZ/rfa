package cz.krake.vision;

import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** Synchronous, in-place RGBA8888. Call on the camera's analysis thread. */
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
    private static native void install(byte[] model);
    private static native boolean process(ByteBuffer rgba, int w, int h, int stride, int edge);
}
