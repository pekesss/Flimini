import { useEffect, useRef, useState } from "react";
import { hasColorEdits, PhotoEditParams } from "../types";
import { WebGLColorRenderer } from "../utils/webglColorEngine";
import ColorGradeFilter from "./ColorGradeFilter";

interface GradedImageProps {
  src: string;
  edit: PhotoEditParams;
  filterId: string;
  bypass?: boolean;
  preferGpu?: boolean;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  onImageReady?: (w: number, h: number) => void;
  onGpuStatusChange?: (mode: "webgl2" | "webgl" | "svg") => void;
}

/**
 * Unified single-source-of-truth photo rendering component.
 * Uses WebGL2 GPU shader LUT rendering when `preferGpu` is enabled and supported,
 * seamlessly falling back to the mathematically identical SVG `<ColorGradeFilter />`
 * if CORS/asset protocol prevents `texImage2D` or WebGL context is unavailable.
 */
export default function GradedImage({
  src,
  edit,
  filterId,
  bypass = false,
  preferGpu = false,
  alt = "",
  className = "",
  style,
  onImageReady,
  onGpuStatusChange,
}: GradedImageProps) {
  const graded = !bypass && hasColorEdits(edit);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebGLColorRenderer | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const [gpuFailed, setGpuFailed] = useState(false);
  const [paintedSrc, setPaintedSrc] = useState<string | null>(null);
  const [imgVersion, setImgVersion] = useState(0);

  // Reset GPU fallback and painted state when image source changes
  useEffect(() => {
    setGpuFailed(false);
    setPaintedSrc(null);
    loadedImgRef.current = null;
  }, [src]);

  // Clean up WebGL resources on unmount
  useEffect(() => {
    return () => {
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
    };
  }, []);

  const useGpu = preferGpu && graded && !gpuFailed;

  // Dispose renderer when GPU mode is turned off
  useEffect(() => {
    if (!useGpu) {
      setPaintedSrc(null);
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
    }
  }, [useGpu]);

  // Load image via Image() for WebGL texture upload without hiding visible fallback
  useEffect(() => {
    if (!useGpu) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      loadedImgRef.current = img;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        onImageReady?.(img.naturalWidth, img.naturalHeight);
      }
      setImgVersion((v) => v + 1);
    };
    img.onerror = () => {
      if (cancelled) return;
      setGpuFailed(true);
      onGpuStatusChange?.("svg");
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [useGpu, src, onImageReady, onGpuStatusChange]);

  // Render on WebGL whenever edit or loaded image changes
  useEffect(() => {
    if (!useGpu) return;
    const canvas = canvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img || img.naturalWidth === 0) return;

    try {
      if (rendererRef.current && rendererRef.current.canvas !== canvas) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
      if (!rendererRef.current) {
        rendererRef.current = new WebGLColorRenderer(canvas);
      }
      const ok = rendererRef.current.render(img, src, edit);
      if (ok) {
        setPaintedSrc(src);
        onGpuStatusChange?.(rendererRef.current.isWebGL2 ? "webgl2" : "webgl");
      } else {
        setPaintedSrc(null);
        setGpuFailed(true);
        onGpuStatusChange?.("svg");
      }
    } catch {
      setPaintedSrc(null);
      setGpuFailed(true);
      onGpuStatusChange?.("svg");
    }
  }, [useGpu, src, edit, imgVersion, onGpuStatusChange]);

  useEffect(() => {
    if (graded && (!preferGpu || gpuFailed)) {
      onGpuStatusChange?.("svg");
    }
  }, [graded, preferGpu, gpuFailed, onGpuStatusChange]);

  const showGpuCanvas = useGpu && paintedSrc === src;

  return (
    <>
      {!showGpuCanvas && graded && <ColorGradeFilter id={filterId} edit={edit} />}
      {!showGpuCanvas && (
        <img
          src={src}
          alt={alt}
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              onImageReady?.(img.naturalWidth, img.naturalHeight);
            }
          }}
          style={{
            ...style,
            filter: graded ? `url(#${filterId})` : style?.filter,
          }}
          className={className}
        />
      )}
      {useGpu && (
        <canvas
          ref={canvasRef}
          aria-hidden={!showGpuCanvas || undefined}
          style={showGpuCanvas ? style : { display: "none" }}
          className={showGpuCanvas ? className : undefined}
        />
      )}
    </>
  );
}
