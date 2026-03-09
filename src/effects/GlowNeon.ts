/**
 * Glow & Neon Edge Effect Engine
 * Extracts edges via Sobel detection, then renders either neon outlines
 * or soft bloom depending on neonMode. Supports animated glow, bloom spread,
 * and directional light streaks.
 */

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return [
    isNaN(r) ? 0 : r,
    isNaN(g) ? 0 : g,
    isNaN(b) ? 0 : b,
  ];
}

function hash(n: number): number {
  const x = Math.sin(n) * 43758.5453123;
  return x - Math.floor(x);
}

export interface GlowNeonOptions {
  /** Sobel magnitude threshold (0–1) to consider a pixel an edge */
  edgeThreshold: number;
  /** Overall strength of the glow overlay */
  glowStrength: number;
  /** Width of the drawn neon line (pixels) */
  lineWidth: number;
  /** How far light bleeds beyond the edge (pixels) */
  bleedAmount: number;
  /** Decay falloff exponent for the bleed (higher = tighter glow) */
  decay: number;
  /** Base hue for the emission as a hex color string, e.g. "#00FFFF" */
  emissionColor: string;
  /** Turbulence applied to edge positions over time (0–1) */
  turbulence: number;
  /** Length of directional light streaks in pixels */
  streakLength: number;
  /** Master intensity multiplier (0–1) */
  intensity: number;
  /** RNG seed (unused directly but available for deterministic variation) */
  seed: number;
  /**
   * true  → full neon saturation: bright colored outlines, dark background preserved
   * false → soft glow/bloom: halo around bright areas, more diffuse
   */
  neonMode: boolean;
  /** Blur radius approximation for the bloom spread (pixels, integer) */
  bloomAmount: number;
}

export class GlowNeonEngine {
  render(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    progress: number,
    opts: GlowNeonOptions
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcData = srcCtx.getImageData(0, 0, w, h).data;

    // --- Sobel edge detection ---
    const edges = new Float32Array(w * h);
    const edgeAngle = new Float32Array(w * h); // gradient direction in radians

    const gray = (row: number, col: number): number => {
      if (row < 0 || row >= h || col < 0 || col >= w) return 0;
      const i = (row * w + col) * 4;
      return (srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114) / 255;
    };

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const gx =
          -gray(y - 1, x - 1) - 2 * gray(y, x - 1) - gray(y + 1, x - 1) +
           gray(y - 1, x + 1) + 2 * gray(y, x + 1) + gray(y + 1, x + 1);
        const gy =
          -gray(y - 1, x - 1) - 2 * gray(y - 1, x) - gray(y - 1, x + 1) +
           gray(y + 1, x - 1) + 2 * gray(y + 1, x) + gray(y + 1, x + 1);
        edges[y * w + x] = Math.sqrt(gx * gx + gy * gy);
        edgeAngle[y * w + x] = Math.atan2(gy, gx);
      }
    }

    // Normalise edges to 0–1
    let maxEdge = 0;
    for (let i = 0; i < edges.length; i++) if (edges[i] > maxEdge) maxEdge = edges[i];
    if (maxEdge > 0) for (let i = 0; i < edges.length; i++) edges[i] /= maxEdge;

    // Draw the base image first
    dstCtx.drawImage(srcCanvas, 0, 0);
    const outData = dstCtx.getImageData(0, 0, w, h);
    const out = outData.data;

    const [er, eg, eb] = hexToRgb(opts.emissionColor);

    // Animated pulse: smooth sinusoidal modulation of glow intensity
    const pulse = 0.75 + 0.25 * Math.sin(progress * Math.PI * 2);
    const animatedStrength = opts.glowStrength * opts.intensity * pulse;

    // Turbulence offset varies with time
    const turbOff = progress * opts.turbulence * 10;

    const bleed = Math.max(1, Math.round(opts.bleedAmount));
    const streak = Math.max(0, Math.round(opts.streakLength));

    // Accumulation buffer for additive glow contributions
    const accumR = new Float32Array(w * h);
    const accumG = new Float32Array(w * h);
    const accumB = new Float32Array(w * h);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const e = edges[y * w + x];
        if (e < opts.edgeThreshold) continue;

        // Optional turbulence: jitter edge contribution position
        const tx = opts.turbulence > 0
          ? Math.round((hash(x * 7.3 + y * 3.1 + turbOff) - 0.5) * opts.turbulence * 3)
          : 0;
        const ty = opts.turbulence > 0
          ? Math.round((hash(x * 5.1 + y * 8.7 + turbOff + 1) - 0.5) * opts.turbulence * 3)
          : 0;
        const cx = x + tx;
        const cy = y + ty;

        const edgeMag = e; // already 0–1

        if (opts.neonMode) {
          // Hard neon mode: tight, bright, saturated line
          // Spread light only by bleedAmount pixels
          for (let dy = -bleed; dy <= bleed; dy++) {
            for (let dx = -bleed; dx <= bleed; dx++) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const dist = Math.sqrt(dx * dx + dy * dy);
              const falloff = Math.pow(Math.max(0, 1 - dist / (bleed + 1)), opts.decay + 1);
              const contrib = edgeMag * animatedStrength * falloff;
              const idx = ny * w + nx;
              accumR[idx] += er * contrib;
              accumG[idx] += eg * contrib;
              accumB[idx] += eb * contrib;
            }
          }

          // Directional streak along edge gradient direction
          if (streak > 0) {
            const angle = edgeAngle[y * w + x] + Math.PI / 2; // perpendicular to gradient = along edge
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            for (let s = 1; s <= streak; s++) {
              const falloff = Math.pow(1 - s / (streak + 1), opts.decay);
              for (const dir of [1, -1]) {
                const nx = Math.round(cx + cos * s * dir);
                const ny = Math.round(cy + sin * s * dir);
                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                const contrib = edgeMag * animatedStrength * falloff * 0.6;
                const idx = ny * w + nx;
                accumR[idx] += er * contrib;
                accumG[idx] += eg * contrib;
                accumB[idx] += eb * contrib;
              }
            }
          }
        } else {
          // Soft glow mode: wider, more diffuse bloom halo
          const softBleed = bleed + 2;
          for (let dy = -softBleed; dy <= softBleed; dy++) {
            for (let dx = -softBleed; dx <= softBleed; dx++) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const dist = Math.sqrt(dx * dx + dy * dy);
              // Gaussian-like falloff for soft bloom
              const sigma = softBleed * 0.5;
              const falloff = Math.exp(-(dist * dist) / (2 * sigma * sigma));
              const contrib = edgeMag * animatedStrength * falloff * 0.7;
              const idx = ny * w + nx;
              accumR[idx] += er * contrib;
              accumG[idx] += eg * contrib;
              accumB[idx] += eb * contrib;
            }
          }
        }
      }
    }

    // Apply bloom spread via box-blur approximation on the accumulation buffer
    const bloomR = new Float32Array(w * h);
    const bloomG = new Float32Array(w * h);
    const bloomB = new Float32Array(w * h);
    const br = Math.max(0, Math.round(opts.bloomAmount));

    if (br > 0) {
      const kernelSize = 2 * br + 1;
      const invK = 1 / kernelSize;
      // Horizontal pass
      const tmpR = new Float32Array(w * h);
      const tmpG = new Float32Array(w * h);
      const tmpB = new Float32Array(w * h);
      for (let y = 0; y < h; y++) {
        let sumR = 0, sumG = 0, sumB = 0;
        for (let x = 0; x < kernelSize; x++) {
          const idx = y * w + Math.min(x, w - 1);
          sumR += accumR[idx]; sumG += accumG[idx]; sumB += accumB[idx];
        }
        for (let x = 0; x < w; x++) {
          const addIdx = y * w + Math.min(x + br + 1, w - 1);
          const removeIdx = y * w + Math.max(x - br - 1, 0);
          if (x > 0) {
            sumR += accumR[addIdx] - accumR[removeIdx];
            sumG += accumG[addIdx] - accumG[removeIdx];
            sumB += accumB[addIdx] - accumB[removeIdx];
          }
          tmpR[y * w + x] = sumR * invK;
          tmpG[y * w + x] = sumG * invK;
          tmpB[y * w + x] = sumB * invK;
        }
      }
      // Vertical pass
      for (let x = 0; x < w; x++) {
        let sumR = 0, sumG = 0, sumB = 0;
        for (let y = 0; y < kernelSize; y++) {
          const idx = Math.min(y, h - 1) * w + x;
          sumR += tmpR[idx]; sumG += tmpG[idx]; sumB += tmpB[idx];
        }
        for (let y = 0; y < h; y++) {
          const addIdx = Math.min(y + br + 1, h - 1) * w + x;
          const removeIdx = Math.max(y - br - 1, 0) * w + x;
          if (y > 0) {
            sumR += tmpR[addIdx] - tmpR[removeIdx];
            sumG += tmpG[addIdx] - tmpG[removeIdx];
            sumB += tmpB[addIdx] - tmpB[removeIdx];
          }
          bloomR[y * w + x] = sumR * invK;
          bloomG[y * w + x] = sumG * invK;
          bloomB[y * w + x] = sumB * invK;
        }
      }
    } else {
      bloomR.set(accumR);
      bloomG.set(accumG);
      bloomB.set(accumB);
    }

    // Composite accumulated glow onto the output (additive blend)
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      out[p]     = Math.min(255, out[p]     + bloomR[i]);
      out[p + 1] = Math.min(255, out[p + 1] + bloomG[i]);
      out[p + 2] = Math.min(255, out[p + 2] + bloomB[i]);
    }

    dstCtx.putImageData(outData, 0, 0);
  }
}
