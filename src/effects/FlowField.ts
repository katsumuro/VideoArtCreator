/**
 * Flow Field / Drift Effect
 * Displaces image pixels using a Perlin-like noise vector field.
 */

// Simple value noise
function hash(n: number): number {
  const x = Math.sin(n) * 43758.5453123;
  return x - Math.floor(x);
}

function noise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash(ix + iy * 57);
  const b = hash(ix + 1 + iy * 57);
  const c = hash(ix + (iy + 1) * 57);
  const d = hash(ix + 1 + (iy + 1) * 57);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export interface FlowFieldOptions {
  frequency: number;
  twist: number;
  zSpeed: number;
  forceStrength: number;
  snapToGrid: boolean;
  wrapEdges: boolean;
  intensity: number;
  seed: number;
}

export class FlowFieldEngine {
  render(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    progress: number,
    opts: FlowFieldOptions,
    maskCanvas?: HTMLCanvasElement | null,
    targetRegion?: 'all' | 'subject' | 'background'
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcData = srcCtx.getImageData(0, 0, w, h);
    const out = dstCtx.createImageData(w, h);

    let maskData: Uint8ClampedArray | null = null;
    if (maskCanvas) {
      const mCtx = maskCanvas.getContext('2d')!;
      maskData = mCtx.getImageData(0, 0, w, h).data;
    }

    const z = progress * opts.zSpeed + opts.seed * 0.1;
    const freq = opts.frequency * 0.01;
    const str = opts.forceStrength * opts.intensity * 30;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;

        // Mask check
        if (maskData && targetRegion !== 'all') {
          const maskAlpha = maskData[i + 3];
          const inSubject = maskAlpha >= 128;
          if (targetRegion === 'subject' && !inSubject) {
            // passthrough
            out.data[i] = srcData.data[i];
            out.data[i + 1] = srcData.data[i + 1];
            out.data[i + 2] = srcData.data[i + 2];
            out.data[i + 3] = srcData.data[i + 3];
            continue;
          }
          if (targetRegion === 'background' && inSubject) {
            out.data[i] = srcData.data[i];
            out.data[i + 1] = srcData.data[i + 1];
            out.data[i + 2] = srcData.data[i + 2];
            out.data[i + 3] = srcData.data[i + 3];
            continue;
          }
        }

        const nx = noise2D(x * freq, y * freq + z);
        const ny = noise2D(x * freq + z * 1.3 + 100, y * freq + 200);
        const angle = (nx * 2 - 1 + opts.twist) * Math.PI * 2;
        const magnitude = (ny * 2 - 1) * str;

        let sx = Math.round(x + Math.cos(angle) * magnitude);
        let sy = Math.round(y + Math.sin(angle) * magnitude);

        if (opts.wrapEdges) {
          sx = ((sx % w) + w) % w;
          sy = ((sy % h) + h) % h;
        } else {
          sx = Math.max(0, Math.min(w - 1, sx));
          sy = Math.max(0, Math.min(h - 1, sy));
        }

        if (opts.snapToGrid) {
          const snap = 8;
          sx = Math.round(sx / snap) * snap;
          sy = Math.round(sy / snap) * snap;
          sx = Math.max(0, Math.min(w - 1, sx));
          sy = Math.max(0, Math.min(h - 1, sy));
        }

        const si = (sy * w + sx) * 4;
        out.data[i] = srcData.data[si];
        out.data[i + 1] = srcData.data[si + 1];
        out.data[i + 2] = srcData.data[si + 2];
        out.data[i + 3] = srcData.data[si + 3];
      }
    }

    dstCtx.putImageData(out, 0, 0);
  }
}
