/**
 * Color Grade Effect Engine
 * Non-destructive colour grading pipeline: hue shift, saturation, brightness,
 * contrast, temperature, tint, vignette, noise grain, and gradient map.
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

/** Convert normalised RGB (0–1) to HSL. Returns [h°, s 0–1, l 0–1]. */
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  switch (max) {
    case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
    case g: h = ((b - r) / d + 2) / 6; break;
    default: h = ((r - g) / d + 4) / 6; break;
  }
  return [h * 360, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

/** Convert HSL (h°, s 0–1, l 0–1) to normalised RGB (0–1). */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360 / 360; // normalise to 0–1
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
}

/** Fast LCG pseudo-random for noise grain. */
function lcg(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

export interface ColorGradeOptions {
  /** Hue rotation in degrees, -180 to 180 */
  hueShift: number;
  /** Saturation multiplier, 0 (greyscale) to 2 (vivid) */
  saturation: number;
  /** Brightness multiplier, 0 (black) to 2 (double bright) */
  brightness: number;
  /** Contrast multiplier, 0 (flat) to 2 (high contrast) */
  contrast: number;
  /** Colour temperature: -1 (cool/blue) to 1 (warm/amber) */
  temperature: number;
  /** Tint: -1 (green) to 1 (magenta) */
  tint: number;
  /** Vignette darkening at corners, 0–1 */
  vignetteAmount: number;
  /** Random pixel noise strength, 0–1 */
  noiseGrain: number;
  /** Film grain (larger clumps) strength, 0–1 */
  filmGrain: number;
  /** Enable gradient map (luminance → two-colour ramp) */
  gradientMapEnabled: boolean;
  /** [shadowHex, highlightHex] for gradient map */
  gradientMapColors: [string, string];
  /** Master intensity blend factor (0 = no effect, 1 = full effect) */
  intensity: number;
  /** RNG seed for noise/grain */
  seed: number;
}

export class ColorGradeEngine {
  render(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    progress: number,
    opts: ColorGradeOptions
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcImgData = srcCtx.getImageData(0, 0, w, h);
    const src = srcImgData.data;

    // Draw base image and get writable pixel buffer
    dstCtx.drawImage(srcCanvas, 0, 0);
    const outImgData = dstCtx.getImageData(0, 0, w, h);
    const out = outImgData.data;

    // Pre-parse gradient map colours
    const [gmShadowR, gmShadowG, gmShadowB] = hexToRgb(opts.gradientMapColors[0]);
    const [gmHighR,   gmHighG,   gmHighB]   = hexToRgb(opts.gradientMapColors[1]);

    // Blend between shadow and highlight in gradient map
    const lerpGM = (t: number, a: number, b: number) => a + (b - a) * t;

    // Noise generators seeded per-frame to make grain dynamic
    const rand = lcg(opts.seed + Math.round(progress * 10000));

    const cx = w / 2;
    const cy = h / 2;
    const maxDist = Math.sqrt(cx * cx + cy * cy);

    // Contrast uses: out = (in - 0.5) * contrast + 0.5
    const contrastFactor = opts.contrast;

    // Animate subtle grain oscillation
    const grainScale = 0.8 + 0.2 * Math.sin(progress * Math.PI * 4);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;

        // Normalise to 0–1
        let r = src[p]     / 255;
        let g = src[p + 1] / 255;
        let b = src[p + 2] / 255;
        const a = src[p + 3];

        // --- Temperature: warms add red/reduce blue, cool add blue/reduce red ---
        const temp = opts.temperature;
        if (temp > 0) {
          r = Math.min(1, r + temp * 0.15);
          g = Math.min(1, g + temp * 0.05);
          b = Math.max(0, b - temp * 0.15);
        } else if (temp < 0) {
          r = Math.max(0, r + temp * 0.15);
          g = Math.min(1, g - temp * 0.02);
          b = Math.min(1, b - temp * 0.15);
        }

        // --- Tint: positive = magenta (boost R+B, reduce G), negative = green ---
        const tnt = opts.tint;
        if (tnt > 0) {
          r = Math.min(1, r + tnt * 0.08);
          g = Math.max(0, g - tnt * 0.08);
          b = Math.min(1, b + tnt * 0.06);
        } else if (tnt < 0) {
          r = Math.max(0, r + tnt * 0.06);
          g = Math.min(1, g - tnt * 0.08);
          b = Math.max(0, b + tnt * 0.04);
        }

        // --- Convert to HSL for hue/sat adjustments ---
        let [hue, sat, lum] = rgbToHsl(r, g, b);

        // Hue shift
        hue = hue + opts.hueShift;

        // Saturation
        sat = Math.min(1, Math.max(0, sat * opts.saturation));

        // Back to RGB
        [r, g, b] = hslToRgb(hue, sat, lum);

        // --- Brightness ---
        r = Math.min(1, r * opts.brightness);
        g = Math.min(1, g * opts.brightness);
        b = Math.min(1, b * opts.brightness);

        // --- Contrast: pivot at 0.5 ---
        r = Math.min(1, Math.max(0, (r - 0.5) * contrastFactor + 0.5));
        g = Math.min(1, Math.max(0, (g - 0.5) * contrastFactor + 0.5));
        b = Math.min(1, Math.max(0, (b - 0.5) * contrastFactor + 0.5));

        // --- Gradient map (luminance remap) ---
        if (opts.gradientMapEnabled) {
          const lVal = r * 0.299 + g * 0.587 + b * 0.114;
          const gmR = lerpGM(lVal, gmShadowR, gmHighR) / 255;
          const gmG = lerpGM(lVal, gmShadowG, gmHighG) / 255;
          const gmB = lerpGM(lVal, gmShadowB, gmHighB) / 255;
          // Blend luminance-preserving
          const blend = 0.6;
          r = r * (1 - blend) + gmR * blend;
          g = g * (1 - blend) + gmG * blend;
          b = b * (1 - blend) + gmB * blend;
        }

        // --- Noise grain ---
        if (opts.noiseGrain > 0) {
          const n = (rand() - 0.5) * opts.noiseGrain * grainScale * 0.4;
          r = Math.min(1, Math.max(0, r + n));
          g = Math.min(1, Math.max(0, g + n));
          b = Math.min(1, Math.max(0, b + n));
        }

        // --- Film grain (coarser, per-block) ---
        if (opts.filmGrain > 0) {
          const blockSize = 3;
          const bx = Math.floor(x / blockSize);
          const by = Math.floor(y / blockSize);
          const grainVal = (hash(bx * 127.1 + by * 311.7 + opts.seed + progress * 50) - 0.5)
            * opts.filmGrain * grainScale * 0.3;
          r = Math.min(1, Math.max(0, r + grainVal));
          g = Math.min(1, Math.max(0, g + grainVal));
          b = Math.min(1, Math.max(0, b + grainVal));
        }

        // --- Vignette: cosine-falloff from centre ---
        if (opts.vignetteAmount > 0) {
          const dx = (x - cx) / maxDist;
          const dy = (y - cy) / maxDist;
          const dist = Math.sqrt(dx * dx + dy * dy);
          // Smooth vignette using cos curve
          const vigFactor = Math.pow(Math.cos(dist * Math.PI * 0.5), 2);
          const vigMult = 1 - opts.vignetteAmount * (1 - vigFactor);
          r *= vigMult;
          g *= vigMult;
          b *= vigMult;
        }

        // --- Blend graded pixel with original at intensity ---
        const blend = opts.intensity;
        const oR = src[p]     / 255;
        const oG = src[p + 1] / 255;
        const oB = src[p + 2] / 255;
        out[p]     = Math.round((oR + (r - oR) * blend) * 255);
        out[p + 1] = Math.round((oG + (g - oG) * blend) * 255);
        out[p + 2] = Math.round((oB + (b - oB) * blend) * 255);
        out[p + 3] = a;
      }
    }

    dstCtx.putImageData(outImgData, 0, 0);
  }
}

/** Internal hash helper (kept private to module) */
function hash(n: number): number {
  const x = Math.sin(n) * 43758.5453123;
  return x - Math.floor(x);
}
