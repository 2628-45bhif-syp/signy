import type { TrackingDelegate } from './types';

/**
 * WebGL2 renderers where MediaPipe's WebGL2 `glFinish`/`readPixels` sync
 * barriers are empirically slower than single-threaded WASM SIMD XNNPACK CPU.
 *
 * Measured on Intel Iris Xe (ADL GT2, Mesa/ANGLE OpenGL 4.6):
 * - Holistic GPU: ~108 ms vs CPU: ~68 ms (-37%)
 * - SwiftShader software GL: ~542 ms vs CPU: ~68 ms (-87%)
 */
const SLOW_WEBGL_RENDERER_PATTERN =
  /swiftshader|llvmpipe|softpipe|software rasterizer|mesa intel|intel\(r\)\s*(iris|uhd|hd|arc)|angle\s*\(intel/i;

/** Returns true when the detected WebGL renderer is known to be slower than WASM SIMD CPU. */
export function shouldPreferCpuForRenderer(renderer: string | null): boolean {
  if (!renderer) return false;
  return SLOW_WEBGL_RENDERER_PATTERN.test(renderer);
}

/** Probe the active WebGL2 unmasked renderer string, or null if unavailable. */
export function detectWebGlRenderer(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return null;
    const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    return typeof renderer === 'string' ? renderer : null;
  } catch {
    return null;
  }
}

/** Optional URL query override (`?delegate=cpu` or `?delegate=gpu`) for manual benchmarking. */
export function readDelegateOverride(): TrackingDelegate | null {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  const raw = new URLSearchParams(window.location.search).get('delegate')?.toUpperCase();
  if (raw === 'CPU' || raw === 'GPU') return raw;
  return null;
}

/**
 * Pick the fastest local delegate for the current device.
 *
 * - Respects explicit `?delegate=cpu|gpu` URL override if present.
 * - Prefers `CPU` (WASM SIMD XNNPACK) on software renderers and Intel Mesa/ANGLE iGPUs
 *   where WebGL2 readback stalls make GPU slower than CPU.
 * - Prefers `GPU` on discrete GPUs / Apple Metal / mobile GPUs (and when renderer info
 *   is unavailable, preserving GPU-first behavior with CPU fallback on init error).
 */
export function selectPreferredDelegate(
  renderer: string | null = detectWebGlRenderer(),
  override: TrackingDelegate | null = readDelegateOverride(),
): TrackingDelegate {
  if (override) return override;
  return shouldPreferCpuForRenderer(renderer) ? 'CPU' : 'GPU';
}
