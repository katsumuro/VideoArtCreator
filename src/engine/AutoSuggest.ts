/**
 * AutoSuggest Engine
 * Analyses image assets and suggests appropriate effects and transitions
 * based on visual characteristics such as edge density, colour variance,
 * brightness, and dominant hue.
 */

export type EffectType =
  | 'particle_morph'
  | 'flow_field'
  | 'oil_water'
  | 'mosaic_drift'
  | 'liquid_lighting'
  | 'glow_neon'
  | 'color_grade'
  | 'trail_echo'
  | 'none';

export type TransitionType =
  | 'particle_morph'
  | 'flow_field'
  | 'oil_water'
  | 'mosaic_drift'
  | 'liquid_morph'
  | 'crossfade'
  | 'parallax'
  | 'none';

export interface AssetAnalysis {
  /** 0–1 proportion of pixels identified as edges */
  edgeDensity: number;
  /** Variance of pixel colours across the image, normalised 0–1 */
  colorVariance: number;
  /** Average luminance of the image, 0–1 */
  brightnessAvg: number;
  /** True if a significant portion of pixels are in the bright range */
  hasBrightRegions: boolean;
  /** True if the image has high local contrast */
  hasHighContrast: boolean;
  /** Top 5 dominant colours as hex strings */
  colorPalette: string[];
  /** Dominant hue in degrees (0–360), -1 if image is largely achromatic */
  dominantHue: number;
}

export interface EffectSuggestion {
  effectType: EffectType;
  reason: string;
  confidence: number;
}

export interface TransitionSuggestion {
  transitionType: TransitionType;
  reason: string;
  confidence: number;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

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

function toHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Quantise pixel colours into a small palette by mapping each pixel to a
 * coarse bucket, then returning the top-N by frequency.
 */
function extractPalette(data: Uint8ClampedArray, topN: number): string[] {
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
  const step = 4 * 4; // sample every 4th pixel
  const shift = 4;     // bucket size = 16 per channel

  for (let i = 0; i < data.length; i += step) {
    if (data[i + 3] < 128) continue; // skip transparent pixels
    const qr = (data[i]     >> shift) << shift;
    const qg = (data[i + 1] >> shift) << shift;
    const qb = (data[i + 2] >> shift) << shift;
    const key = `${qr},${qg},${qb}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.count++;
    } else {
      buckets.set(key, { count: 1, r: qr, g: qg, b: qb });
    }
  }

  const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  return sorted.slice(0, topN).map((c) => toHex(c.r, c.g, c.b));
}

// ---------------------------------------------------------------------------

export class AutoSuggestEngine {

  // -------------------------------------------------------------------------
  // Asset analysis
  // -------------------------------------------------------------------------

  analyzeAsset(imageData: ImageData): AssetAnalysis {
    const { data, width: w, height: h } = imageData;
    const total = w * h;

    let sumR = 0, sumG = 0, sumB = 0;
    let sumRSq = 0, sumGSq = 0, sumBSq = 0;
    let brightCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      sumR += r; sumG += g; sumB += b;
      sumRSq += r * r; sumGSq += g * g; sumBSq += b * b;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      if (lum > 0.75) brightCount++;
    }

    const meanR = sumR / total;
    const meanG = sumG / total;
    const meanB = sumB / total;
    const varR = sumRSq / total - meanR * meanR;
    const varG = sumGSq / total - meanG * meanG;
    const varB = sumBSq / total - meanB * meanB;
    const colorVariance = Math.min(1, (varR + varG + varB) / 0.3);
    const brightnessAvg = meanR * 0.299 + meanG * 0.587 + meanB * 0.114;
    const hasBrightRegions = brightCount / total > 0.2;

    // Sobel edge density (sampled for performance)
    const gray = (row: number, col: number): number => {
      if (row < 0 || row >= h || col < 0 || col >= w) return 0;
      const idx = (row * w + col) * 4;
      return (data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114) / 255;
    };

    const threshold = 0.2;
    let edgeCount = 0;
    const sampleStep = 2;
    let sampleTotal = 0;

    for (let y = 1; y < h - 1; y += sampleStep) {
      for (let x = 1; x < w - 1; x += sampleStep) {
        const gx =
          -gray(y - 1, x - 1) - 2 * gray(y, x - 1) - gray(y + 1, x - 1) +
           gray(y - 1, x + 1) + 2 * gray(y, x + 1) + gray(y + 1, x + 1);
        const gy =
          -gray(y - 1, x - 1) - 2 * gray(y - 1, x) - gray(y - 1, x + 1) +
           gray(y + 1, x - 1) + 2 * gray(y + 1, x) + gray(y + 1, x + 1);
        const mag = Math.sqrt(gx * gx + gy * gy);
        if (mag > threshold) edgeCount++;
        sampleTotal++;
      }
    }
    const edgeDensity = sampleTotal > 0 ? edgeCount / sampleTotal : 0;
    const hasHighContrast = edgeDensity > 0.25;

    // Dominant hue via histogram
    const hueHist = new Array(36).fill(0);
    let achromaticCount = 0;
    for (let i = 0; i < data.length; i += 4 * 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const [hue, sat] = rgbToHsl(r, g, b);
      if (sat < 0.15) { achromaticCount++; continue; }
      const bucket = Math.floor(hue / 10) % 36;
      hueHist[bucket]++;
    }

    let dominantHue = -1;
    const chromaTotal = hueHist.reduce((a, v) => a + v, 0);
    if (chromaTotal > 0 && achromaticCount / (total / 4) < 0.7) {
      const maxBucket = hueHist.indexOf(Math.max(...hueHist));
      dominantHue = maxBucket * 10 + 5;
    }

    const colorPalette = extractPalette(data, 5);

    return {
      edgeDensity,
      colorVariance,
      brightnessAvg,
      hasBrightRegions,
      hasHighContrast,
      colorPalette,
      dominantHue,
    };
  }

  // -------------------------------------------------------------------------
  // Effect suggestion
  // -------------------------------------------------------------------------

  suggestEffect(analysis: AssetAnalysis): EffectSuggestion[] {
    const suggestions: EffectSuggestion[] = [];

    // High edge density → liquid_lighting (edges become illuminated flow)
    if (analysis.edgeDensity > 0.35) {
      suggestions.push({
        effectType: 'liquid_lighting',
        reason: 'High edge density makes illuminated edge flow visually striking.',
        confidence: Math.min(1, analysis.edgeDensity * 1.8),
      });
    }

    // High edge density also → glow_neon
    if (analysis.edgeDensity > 0.25) {
      suggestions.push({
        effectType: 'glow_neon',
        reason: 'Detailed edges produce vivid neon outlines.',
        confidence: Math.min(1, analysis.edgeDensity * 1.5),
      });
    }

    // High colour variance → particle_morph (colourful particles disperse/reform)
    if (analysis.colorVariance > 0.4) {
      suggestions.push({
        effectType: 'particle_morph',
        reason: 'High colour variance creates visually rich particle explosions.',
        confidence: Math.min(1, analysis.colorVariance * 1.4),
      });
    }

    // Bright regions → glow_neon or color_grade for bloom emphasis
    if (analysis.hasBrightRegions) {
      suggestions.push({
        effectType: 'glow_neon',
        reason: 'Bright highlight areas are enhanced by neon bloom.',
        confidence: 0.7,
      });
      suggestions.push({
        effectType: 'color_grade',
        reason: 'Bright regions benefit from contrast/vignette grading.',
        confidence: 0.55,
      });
    }

    // Low contrast, smooth gradients → flow_field
    if (!analysis.hasHighContrast && analysis.colorVariance < 0.25) {
      suggestions.push({
        effectType: 'flow_field',
        reason: 'Smooth, low-contrast imagery flows elegantly with vector field distortion.',
        confidence: 0.75 - analysis.edgeDensity,
      });
    }

    // Medium edge density, medium variance → mosaic_drift
    if (analysis.edgeDensity > 0.15 && analysis.edgeDensity < 0.4 && analysis.colorVariance > 0.2) {
      suggestions.push({
        effectType: 'mosaic_drift',
        reason: 'Moderate detail and colour make tile drift visually interesting.',
        confidence: 0.6,
      });
    }

    // Dark or moody image → color_grade with shadow-lift
    if (analysis.brightnessAvg < 0.35) {
      suggestions.push({
        effectType: 'color_grade',
        reason: 'Dark imagery benefits from a graded lift and tint adjustment.',
        confidence: 0.65,
      });
    }

    // Any image can use trail_echo for motion feel, low priority default
    suggestions.push({
      effectType: 'trail_echo',
      reason: 'Trail/echo adds temporal depth to any image sequence.',
      confidence: 0.3,
    });

    // If nothing scored highly, suggest none
    if (suggestions.every((s) => s.confidence < 0.4)) {
      suggestions.push({
        effectType: 'none',
        reason: 'No strong visual cues detected; original content is clear as-is.',
        confidence: 0.5,
      });
    }

    // Sort by confidence descending
    suggestions.sort((a, b) => b.confidence - a.confidence);
    return suggestions;
  }

  // -------------------------------------------------------------------------
  // Transition suggestion
  // -------------------------------------------------------------------------

  suggestTransition(
    srcAnalysis: AssetAnalysis,
    dstAnalysis: AssetAnalysis
  ): TransitionSuggestion[] {
    const suggestions: TransitionSuggestion[] = [];

    // Hue difference
    const hueDiff = srcAnalysis.dominantHue >= 0 && dstAnalysis.dominantHue >= 0
      ? Math.abs(srcAnalysis.dominantHue - dstAnalysis.dominantHue)
      : 180;

    // Visual similarity score (0 = very similar, 1 = very different)
    const varianceDiff = Math.abs(srcAnalysis.colorVariance - dstAnalysis.colorVariance);
    const brightnessDiff = Math.abs(srcAnalysis.brightnessAvg - dstAnalysis.brightnessAvg);
    const edgeDiff = Math.abs(srcAnalysis.edgeDensity - dstAnalysis.edgeDensity);
    const similarity = 1 - Math.min(1, (varianceDiff + brightnessDiff + edgeDiff) / 1.5);

    // Similar images → particle_morph (smooth dissolution into common colours)
    if (similarity > 0.65) {
      suggestions.push({
        transitionType: 'particle_morph',
        reason: 'Visually similar images blend seamlessly through shared particle colours.',
        confidence: similarity * 0.9,
      });
    }

    // Very different images → liquid_morph (dramatic fluid distortion)
    if (similarity < 0.4) {
      suggestions.push({
        transitionType: 'liquid_morph',
        reason: 'Contrasting imagery is softened by fluid morphing distortion.',
        confidence: (1 - similarity) * 0.85,
      });
    }

    // Similar hue → crossfade (gentle blend)
    if (hueDiff < 40) {
      suggestions.push({
        transitionType: 'crossfade',
        reason: 'Matching colour tones make a simple crossfade visually clean.',
        confidence: 0.7 - hueDiff / 200,
      });
    }

    // Both have high edge density → oil_water (boundary interference)
    if (srcAnalysis.edgeDensity > 0.3 && dstAnalysis.edgeDensity > 0.3) {
      suggestions.push({
        transitionType: 'oil_water',
        reason: 'Dense edges in both images create rich oil-water boundary interference.',
        confidence: Math.min(srcAnalysis.edgeDensity, dstAnalysis.edgeDensity) * 1.6,
      });
    }

    // Brightness difference → parallax (depth cue)
    if (brightnessDiff > 0.25) {
      suggestions.push({
        transitionType: 'parallax',
        reason: 'Brightness contrast suggests depth; parallax reinforces dimensionality.',
        confidence: brightnessDiff * 1.5,
      });
    }

    // Low edge in both → flow_field transition feels organic
    if (srcAnalysis.edgeDensity < 0.2 && dstAnalysis.edgeDensity < 0.2) {
      suggestions.push({
        transitionType: 'flow_field',
        reason: 'Smooth imagery transitions beautifully through organic flow distortion.',
        confidence: 0.65,
      });
    }

    // Default fallback
    if (suggestions.length === 0 || suggestions.every((s) => s.confidence < 0.35)) {
      suggestions.push({
        transitionType: 'crossfade',
        reason: 'Crossfade is a reliable default for any pair of images.',
        confidence: 0.4,
      });
    }

    suggestions.sort((a, b) => b.confidence - a.confidence);
    return suggestions;
  }
}
