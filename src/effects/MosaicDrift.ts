/**
 * Mosaic / Tile Drift Effect
 * Divides image into tiles and displaces each tile independently.
 */

function seededRng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

export interface MosaicDriftOptions {
  tileSize: number;
  displacement: number;
  opacity: number;
  snap: boolean;
  intensity: number;
  seed: number;
}

export class MosaicDriftEngine {
  render(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    progress: number,
    opts: MosaicDriftOptions
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const ts = Math.max(4, opts.tileSize);
    const rng = seededRng(opts.seed);
    const disp = opts.displacement * opts.intensity;

    dstCtx.clearRect(0, 0, w, h);
    dstCtx.drawImage(srcCanvas, 0, 0);

    const cols = Math.ceil(w / ts);
    const rows = Math.ceil(h / ts);

    dstCtx.globalAlpha = opts.opacity;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const sx = col * ts;
        const sy = row * ts;
        const sw = Math.min(ts, w - sx);
        const sh = Math.min(ts, h - sy);

        let dx = (rng() - 0.5) * 2 * disp * Math.sin(progress * Math.PI * 2 + rng() * Math.PI);
        let dy = (rng() - 0.5) * 2 * disp * Math.cos(progress * Math.PI * 2 + rng() * Math.PI);

        if (opts.snap) {
          dx = Math.round(dx / ts) * ts;
          dy = Math.round(dy / ts) * ts;
        }

        dstCtx.drawImage(srcCanvas, sx, sy, sw, sh, sx + dx, sy + dy, sw, sh);
      }
    }
    dstCtx.globalAlpha = 1;
  }
}
