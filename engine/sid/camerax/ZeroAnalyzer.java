package cz.krake.vision;

import android.graphics.ImageFormat;
import android.graphics.Rect;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import java.nio.ByteBuffer;
import java.util.Objects;

/** Bind to one YUV_420_888 ImageAnalysis on a serial background executor.
 * Load Zero before binding. The analyzer owns and closes each ImageProxy. */
public final class ZeroAnalyzer implements ImageAnalysis.Analyzer {
    public interface Sink {
        /** Borrowed RGBA, valid only during the call. Rotation is metadata. */
        void frame(ByteBuffer rgba, int width, int height, int rotationDegrees, long timestampNs);
        void error(RuntimeException failure);
    }

    private final Sink sink;
    private final Zero.Color color;
    private final int edge;
    private ByteBuffer output;

    public ZeroAnalyzer(int edge, Zero.Color color, Sink sink) {
        if (edge < 16 || edge > 512) throw new IllegalArgumentException("Invalid Zero-DCE edge");
        this.edge = edge;
        this.color = Objects.requireNonNull(color);
        this.sink = Objects.requireNonNull(sink);
    }

    private static ByteBuffer plane(ImageProxy.PlaneProxy p, int x, int y, int width) {
        ByteBuffer b = p.getBuffer().duplicate();
        long rowEnd = ((long)x + width - 1) * p.getPixelStride() + 1;
        long start = b.position() + (long)y * p.getRowStride() + (long)x * p.getPixelStride();
        if (rowEnd > p.getRowStride() || start >= b.limit())
            throw new IllegalArgumentException("Invalid camera plane");
        b.position((int)start);
        return b;
    }

    @Override public void analyze(ImageProxy image) {
        int w, h, rotation;
        long timestamp;
        try {
            Rect r = image.getCropRect();
            w = r.right - r.left;
            h = r.bottom - r.top;
            if (image.getFormat() != ImageFormat.YUV_420_888 || r.left < 0 || r.top < 0
                    || r.right > image.getWidth() || r.bottom > image.getHeight()
                    || ((r.left | r.top) & 1) != 0 || w < 1 || h < 1 || w > 640 || h > 640)
                throw new IllegalArgumentException("Expected YUV_420_888, even crop origin, up to 640 per side");
            ImageProxy.PlaneProxy[] p = image.getPlanes();
            if (p.length != 3 || p[0].getPixelStride() != 1
                    || p[1].getRowStride() != p[2].getRowStride()
                    || p[1].getPixelStride() != p[2].getPixelStride()
                    || (p[1].getPixelStride() != 1 && p[1].getPixelStride() != 2))
                throw new IllegalArgumentException("Unsupported YUV plane layout");
            rotation = image.getImageInfo().getRotationDegrees();
            timestamp = image.getImageInfo().getTimestamp();
            int size = w * h * 4;
            if (output == null || output.capacity() < size) output = ByteBuffer.allocateDirect(size);
            output.clear();
            output.limit(size);
            Zero.enhanceYuv(plane(p[0], r.left, r.top, w),
                    plane(p[1], r.left/2, r.top/2, (w+1)/2),
                    plane(p[2], r.left/2, r.top/2, (w+1)/2),
                    p[0].getRowStride(), p[1].getRowStride(), p[1].getPixelStride(),
                    w, h, color, output, w*4, edge);
        } catch (RuntimeException failure) {
            sink.error(failure);
            return;
        } finally {
            image.close();
        }
        sink.frame(output.asReadOnlyBuffer(), w, h, rotation, timestamp);
    }
}
