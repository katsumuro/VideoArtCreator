/**
 * Liquid Lighting Effect
 * Extracts edges and brightens/glows them with a flowing animation.
 */

function hash(n: number): number {
  const x = Math.sin(n) * 43758.5453123;
  return x - Math.floor(x);
}

export interface LiquidLightingOptions {
  edgeThreshold: number;
  glowWidth: number;
  flowSpeed: number;
  trailLength: number;
  intensity: number;
  seed: number;
}

export class LiquidLightingEngine {
  render(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    progress: number,
    opts: LiquidLightingOptions
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcData = srcCtx.getImageData(0, 0, w, h).data;

    // Edge detect using Sobel
    const edges = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const gray = (row: number, col: number) => {
          const i = (row * w + col) * 4;
          return (srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114) / 255;
        };
        const gx =
          -gray(y - 1, x - 1) - 2 * gray(y, x - 1) - gray(y + 1, x - 1) +
          gray(y - 1, x + 1) + 2 * gray(y, x + 1) + gray(y + 1, x + 1);
        const gy =
          -gray(y - 1, x - 1) - 2 * gray(y - 1, x) - gray(y - 1, x + 1) +
          gray(y + 1, x - 1) + 2 * gray(y + 1, x) + gray(y + 1, x + 1);
        edges[y * w + x] = Math.sqrt(gx * gx + gy * gy);
      }
    }

    // Draw base image
    dstCtx.drawImage(srcCanvas, 0, 0);

    // Overlay flowing edge glow
    const flowOffset = progress * opts.flowSpeed * 100;
    const threshold = opts.edgeThreshold;
    const glowData = dstCtx.getImageData(0, 0, w, h);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const e = edges[y * w + x];
        if (e < threshold) continue;

        // Flowing hue
        const hue = ((x + y + flowOffset) * 0.5) % 360;
        const brightness = Math.min(1, e / threshold) * opts.intensity;
        const trail = Math.sin((x + y + flowOffset * opts.trailLength * 0.1) * 0.05) * 0.5 + 0.5;
        const alpha = brightness * trail;

        // Hue to RGB
        const h6 = hue / 60;
        const sector = Math.floor(h6) % 6;
        const f = h6 - Math.floor(h6);
        const p = 0, q = 1 - f, t2 = f;
        const rgb = [
          [1, t2, p], [q, 1, p], [p, 1, t2], [p, q, 1], [t2, p, 1], [1, p, q],
        ][sector];

        const gw = opts.glowWidth;
        for (let dy = -gw; dy <= gw; dy++) {
          for (let dx = -gw; dx <= gw; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const dist = Math.sqrt(dx * dx + dy * dy) / gw;
            const falloff = Math.max(0, 1 - dist);
            const i = (ny * w + nx) * 4;
            const a = alpha * falloff;
            glowData.data[i] = Math.min(255, glowData.data[i] + rgb[0] * 255 * a);
            glowData.data[i + 1] = Math.min(255, glowData.data[i + 1] + rgb[1] * 255 * a);
            glowData.data[i + 2] = Math.min(255, glowData.data[i + 2] + rgb[2] * 255 * a);
          }
        }
      }
    }

    dstCtx.putImageData(glowData, 0, 0);
  }
}
