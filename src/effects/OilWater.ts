/**
 * Oil & Water Effect
 * Creates phase-separated blob-like movement using blob detection simulation.
 */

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

export interface OilWaterOptions {
  viscosity: number;
  surfaceTension: number;
  phaseSeparation: number;
  blobScale: number;
  boundarySharpness: number;
  wobble: number;
  intensity: number;
  seed: number;
}

export class OilWaterEngine {
  render(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    progress: number,
    opts: OilWaterOptions
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcData = srcCtx.getImageData(0, 0, w, h);
    const out = dstCtx.createImageData(w, h);

    const z = progress * (1 - opts.viscosity * 0.5) + opts.seed * 0.3;
    const blobFreq = (1 / opts.blobScale) * 0.02;
    const sep = opts.phaseSeparation;
    const sharp = opts.boundarySharpness * 10;
    const wob = opts.wobble * opts.intensity * 20;
    const str = opts.intensity * 25;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;

        const phase = noise2D(x * blobFreq, y * blobFreq + z * 0.5);
        const boundary = Math.tanh((phase - sep) * sharp);

        // Two phase displacement
        const dx1 = noise2D(x * blobFreq * 2, y * blobFreq * 2 + z) * 2 - 1;
        const dy1 = noise2D(x * blobFreq * 2 + 50, y * blobFreq * 2 + z + 50) * 2 - 1;
        const dx2 = noise2D(x * blobFreq * 2 + 100, y * blobFreq * 2 - z) * 2 - 1;
        const dy2 = noise2D(x * blobFreq * 2 + 150, y * blobFreq * 2 - z + 150) * 2 - 1;

        // Blend phase 1 and phase 2 based on boundary
        const blend = (boundary + 1) * 0.5;
        const wobX = Math.sin(y * 0.1 + z * 3) * wob;
        const wobY = Math.cos(x * 0.1 + z * 3) * wob;

        let sx = x + (dx1 * blend + dx2 * (1 - blend)) * str + wobX;
        let sy = y + (dy1 * blend + dy2 * (1 - blend)) * str + wobY;

        sx = Math.max(0, Math.min(w - 1, Math.round(sx)));
        sy = Math.max(0, Math.min(h - 1, Math.round(sy)));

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
