/**
 * RenderEngine v2: Orchestrates all effects, transitions, and camera motion.
 */

import { Asset, TransitionClip, RenderSettings, EffectType } from '../types';
import { ParticleMorphEngine } from '../effects/ParticleMorph';
import { FlowFieldEngine } from '../effects/FlowField';
import { OilWaterEngine } from '../effects/OilWater';
import { MosaicDriftEngine } from '../effects/MosaicDrift';
import { LiquidLightingEngine } from '../effects/LiquidLighting';
// GlowNeon, ColorGrade, TrailEcho loaded dynamically to avoid import issues

export interface SegmentEntry {
  type: 'clip' | 'transition';
  assetId?: string;
  transitionId?: string;
  startFrame: number;
  endFrame: number;
}

export class RenderEngine {
  private offscreen: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private imageCache: Map<string, HTMLCanvasElement> = new Map();
  private maskCache: Map<string, HTMLCanvasElement | null> = new Map();
  private particleEngines: Map<string, ParticleMorphEngine> = new Map();
  private trailBuffers: Map<string, HTMLCanvasElement[]> = new Map();
  private flowEngine = new FlowFieldEngine();
  private oilWaterEngine = new OilWaterEngine();
  private mosaicEngine = new MosaicDriftEngine();
  private liquidEngine = new LiquidLightingEngine();

  constructor(public settings: RenderSettings) {
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = settings.width;
    this.offscreen.height = settings.height;
    this.ctx = this.offscreen.getContext('2d')!;
  }

  updateSettings(settings: RenderSettings): void {
    this.settings = settings;
    this.offscreen.width = settings.width;
    this.offscreen.height = settings.height;
    this.ctx = this.offscreen.getContext('2d')!;
    this.clearCache();
  }

  clearCache(): void {
    this.imageCache.clear();
    this.maskCache.clear();
    this.particleEngines.clear();
    this.trailBuffers.clear();
  }

  async preload(assets: Asset[]): Promise<void> {
    const promises = assets.filter((a) => a.enabled).map((a) => this.loadAsset(a));
    await Promise.all(promises);
  }

  private async loadAsset(asset: Asset): Promise<void> {
    if (this.imageCache.has(asset.assetId)) return;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = this.settings.width;
        c.height = this.settings.height;
        const ctx = c.getContext('2d')!;
        const scale = Math.max(this.settings.width / img.width, this.settings.height / img.height);
        const sw = img.width * scale;
        const sh = img.height * scale;
        const ox = (this.settings.width - sw) / 2;
        const oy = (this.settings.height - sh) / 2;
        ctx.drawImage(img, ox, oy, sw, sh);
        this.imageCache.set(asset.assetId, c);

        if (asset.maskData) {
          const maskImg = new Image();
          maskImg.onload = () => {
            const mc = document.createElement('canvas');
            mc.width = this.settings.width;
            mc.height = this.settings.height;
            const mctx = mc.getContext('2d')!;
            mctx.drawImage(maskImg, ox, oy, sw, sh);
            this.maskCache.set(asset.assetId, mc);
            resolve();
          };
          maskImg.onerror = () => { this.maskCache.set(asset.assetId, null); resolve(); };
          maskImg.src = asset.maskData;
        } else {
          this.maskCache.set(asset.assetId, null);
          resolve();
        }
      };
      img.onerror = () => resolve();
      img.src = asset.thumbnail;
    });
  }

  buildSegments(assets: Asset[], transitions: TransitionClip[]): SegmentEntry[] {
    const enabled = assets.filter((a) => a.enabled);
    const segments: SegmentEntry[] = [];
    let cursor = 0;

    for (let i = 0; i < enabled.length; i++) {
      const a = enabled[i];
      const clipDur = a.effectClip.endFrame - a.effectClip.startFrame;
      segments.push({ type: 'clip', assetId: a.assetId, startFrame: cursor, endFrame: cursor + clipDur });
      cursor += clipDur;

      if (i < enabled.length - 1) {
        const t = transitions.find(
          (tr) => tr.sourceAssetId === a.assetId && tr.targetAssetId === enabled[i + 1].assetId
        );
        if (t) {
          segments.push({ type: 'transition', transitionId: t.id, startFrame: cursor, endFrame: cursor + t.durationFrames });
          cursor += t.durationFrames;
        }
      }
    }
    return segments;
  }

  renderFrame(
    frame: number,
    assets: Asset[],
    transitions: TransitionClip[],
    segments: SegmentEntry[],
    outputCanvas: HTMLCanvasElement,
    audioBands?: { subBass: number; bass: number; mid: number; high: number }
  ): void {
    const ctx = outputCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, outputCanvas.width, outputCanvas.height);

    const seg = segments.find((s) => frame >= s.startFrame && frame < s.endFrame);
    if (!seg) {
      const enabled = assets.filter((a) => a.enabled);
      if (enabled.length > 0) {
        const last = this.imageCache.get(enabled[enabled.length - 1].assetId);
        if (last) ctx.drawImage(last, 0, 0);
      }
      return;
    }

    const localProgress = (frame - seg.startFrame) / Math.max(1, seg.endFrame - seg.startFrame);

    if (seg.type === 'clip' && seg.assetId) {
      const asset = assets.find((a) => a.assetId === seg.assetId);
      if (!asset) return;
      const img = this.imageCache.get(seg.assetId);
      if (!img) return;
      const mask = this.maskCache.get(seg.assetId) ?? null;
      this.renderClip(ctx, img, mask, asset, localProgress, outputCanvas.width, outputCanvas.height, audioBands);
    } else if (seg.type === 'transition' && seg.transitionId) {
      const t = transitions.find((tr) => tr.id === seg.transitionId);
      if (!t) return;
      const srcImg = this.imageCache.get(t.sourceAssetId);
      const dstImg = this.imageCache.get(t.targetAssetId);
      if (!srcImg || !dstImg) return;
      const srcAsset = assets.find((a) => a.assetId === t.sourceAssetId);
      this.renderTransition(ctx, srcImg, dstImg, srcAsset, t, localProgress, outputCanvas.width, outputCanvas.height, audioBands);
    }
  }

  private renderClip(
    ctx: CanvasRenderingContext2D,
    img: HTMLCanvasElement,
    mask: HTMLCanvasElement | null,
    asset: Asset,
    progress: number,
    w: number, h: number,
    audioBands?: { subBass: number; bass: number; mid: number; high: number }
  ): void {
    const effect = asset.effectClip.effectType;
    const params = asset.effectClip.params;
    // Apply audio modulation to intensity
    let intensity = asset.effectClip.intensity;
    if (audioBands) {
      for (const mapping of asset.effectClip.audioMappings) {
        if (mapping.targetParam === 'intensity') {
          const bandVal = (audioBands as Record<string, number>)[mapping.sourceBand] ?? 0;
          const mod = Math.max(mapping.clampMin, Math.min(mapping.clampMax, bandVal * mapping.multiplier + mapping.offset));
          intensity = Math.max(0, Math.min(1, intensity + mod * (1 - mapping.smoothing)));
        }
      }
    }
    const seed = asset.effectClip.seed;
    const targetRegion = asset.effectClip.targetRegion;

    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    const tmpCtx = tmp.getContext('2d')!;

    if (effect === 'none') {
      ctx.drawImage(img, 0, 0);
      return;
    }

    if (effect === 'flow_field') {
      this.flowEngine.render(img, tmpCtx, progress, {
        frequency: params.frequency ?? 2,
        twist: params.twist ?? 0.5,
        zSpeed: params.zSpeed ?? 0.5,
        forceStrength: params.forceStrength ?? 1,
        snapToGrid: params.snapToGrid ?? false,
        wrapEdges: params.wrapEdges ?? true,
        intensity,
        seed,
      }, mask, targetRegion);
      ctx.drawImage(tmp, 0, 0);
    } else if (effect === 'oil_water') {
      this.oilWaterEngine.render(img, tmpCtx, progress, {
        viscosity: params.viscosity ?? 0.5,
        surfaceTension: params.surfaceTension ?? 0.3,
        phaseSeparation: params.phaseSeparation ?? 0.7,
        blobScale: params.blobScale ?? 1,
        boundarySharpness: params.boundarySharpness ?? 0.8,
        wobble: params.wobble ?? 0.4,
        intensity,
        seed,
      });
      ctx.drawImage(tmp, 0, 0);
    } else if (effect === 'mosaic_drift') {
      this.mosaicEngine.render(img, tmpCtx, progress, {
        tileSize: params.tileSize ?? 32,
        displacement: params.displacement ?? 20,
        opacity: params.opacity ?? 0.9,
        snap: params.snap ?? false,
        intensity,
        seed,
      });
      ctx.drawImage(tmp, 0, 0);
    } else if (effect === 'liquid_lighting') {
      this.liquidEngine.render(img, tmpCtx, progress, {
        edgeThreshold: params.edgeThreshold ?? 0.3,
        glowWidth: params.lineWidth ?? 3,
        flowSpeed: 1.0,
        trailLength: params.streakLength ?? 10,
        intensity,
        seed,
      });
      ctx.drawImage(tmp, 0, 0);
    } else if (effect === 'glow_neon') {
      this.renderGlowNeon(img, tmpCtx, progress, params, intensity, seed);
      ctx.drawImage(tmp, 0, 0);
    } else if (effect === 'color_grade') {
      this.renderColorGrade(img, tmpCtx, progress, params, intensity);
      ctx.drawImage(tmp, 0, 0);
    } else if (effect === 'trail_echo') {
      const keyId = asset.assetId;
      if (!this.trailBuffers.has(keyId)) this.trailBuffers.set(keyId, []);
      const buf = this.trailBuffers.get(keyId)!;
      this.renderTrailEcho(img, tmpCtx, buf, progress, params, intensity);
      ctx.drawImage(tmp, 0, 0);
    } else if (effect === 'particle_morph') {
      // Single-image particle effect: scatter and reassemble
      ctx.drawImage(img, 0, 0);
      this.renderParticleScatter(ctx, img, progress, params, intensity, seed, w, h);
    } else {
      ctx.drawImage(img, 0, 0);
    }

    // Camera shake (handled via transition camera motion)
  }

  // ── Effect implementations ─────────────────────────────────────────────────

  private renderGlowNeon(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    progress: number,
    params: Record<string, unknown>,
    intensity: number,
    seed: number
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcData = srcCtx.getImageData(0, 0, w, h).data;

    // Edge detect (Sobel)
    const edges = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const gray = (r: number, c: number) => {
          const i = (r * w + c) * 4;
          return (srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114) / 255;
        };
        const gx = -gray(y-1,x-1) - 2*gray(y,x-1) - gray(y+1,x-1) + gray(y-1,x+1) + 2*gray(y,x+1) + gray(y+1,x+1);
        const gy = -gray(y-1,x-1) - 2*gray(y-1,x) - gray(y-1,x+1) + gray(y+1,x-1) + 2*gray(y+1,x) + gray(y+1,x+1);
        edges[y * w + x] = Math.sqrt(gx * gx + gy * gy);
      }
    }

    // Parse emission color
    const hex = (typeof params.emissionColor === 'string' ? params.emissionColor : '#00CCFF').replace('#', '');
    const er = parseInt(hex.substring(0, 2), 16) / 255;
    const eg = parseInt(hex.substring(2, 4), 16) / 255;
    const eb = parseInt(hex.substring(4, 6), 16) / 255;

    const threshold = (typeof params.edgeThreshold === 'number' ? params.edgeThreshold : 0.3) * 0.5;
    const glowW = Math.round(typeof params.lineWidth === 'number' ? params.lineWidth : 3);
    const glowStr = (typeof params.glowStrength === 'number' ? params.glowStrength : 1.0) * intensity;
    const neon = typeof params.neonMode === 'boolean' ? params.neonMode : false;
    const bloom = (typeof params.bloomAmount === 'number' ? params.bloomAmount : 0.4) * intensity;
    const flowOff = progress * 80;

    dstCtx.drawImage(srcCanvas, 0, 0);
    const glowData = dstCtx.getImageData(0, 0, w, h);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const e = edges[y * w + x];
        if (e < threshold) continue;
        const brightness = Math.min(1, e / threshold) * glowStr;
        const animPhase = neon
          ? 1.0
          : (Math.sin((x + y + flowOff) * 0.05) * 0.4 + 0.6);
        const alpha = brightness * animPhase;

        for (let dy = -glowW; dy <= glowW; dy++) {
          for (let dx = -glowW; dx <= glowW; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const dist = Math.sqrt(dx*dx + dy*dy) / (glowW + 0.001);
            const falloff = Math.max(0, 1 - dist);
            const i = (ny * w + nx) * 4;
            const a = alpha * falloff;
            if (neon) {
              glowData.data[i] = Math.min(255, glowData.data[i] + er * 255 * a * 3);
              glowData.data[i+1] = Math.min(255, glowData.data[i+1] + eg * 255 * a * 3);
              glowData.data[i+2] = Math.min(255, glowData.data[i+2] + eb * 255 * a * 3);
            } else {
              glowData.data[i] = Math.min(255, glowData.data[i] + er * 255 * a + bloom * 40 * falloff);
              glowData.data[i+1] = Math.min(255, glowData.data[i+1] + eg * 255 * a + bloom * 40 * falloff);
              glowData.data[i+2] = Math.min(255, glowData.data[i+2] + eb * 255 * a + bloom * 40 * falloff);
            }
          }
        }
      }
    }
    dstCtx.putImageData(glowData, 0, 0);
  }

  private renderColorGrade(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    _progress: number,
    params: Record<string, unknown>,
    intensity: number
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcData = srcCtx.getImageData(0, 0, w, h);
    const out = dstCtx.createImageData(w, h);

    const hueShift = ((typeof params.hueShift === 'number' ? params.hueShift : 0) * intensity) / 360;
    const sat = 1 + (((typeof params.saturation === 'number' ? params.saturation : 1) - 1) * intensity);
    const bright = 1 + (((typeof params.brightness === 'number' ? params.brightness : 1) - 1) * intensity);
    const cont = 1 + (((typeof params.contrast === 'number' ? params.contrast : 1) - 1) * intensity);
    const temp = (typeof params.temperature === 'number' ? params.temperature : 0) * intensity * 30;
    const vign = (typeof params.vignetteAmount === 'number' ? params.vignetteAmount : 0) * intensity;
    const grain = (typeof params.noiseGrain === 'number' ? params.noiseGrain : 0) * intensity;
    const cx = w / 2, cy = h / 2;
    const maxDist = Math.sqrt(cx * cx + cy * cy);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        let r = srcData.data[i] / 255;
        let g = srcData.data[i+1] / 255;
        let b = srcData.data[i+2] / 255;

        // Temperature
        r = Math.max(0, Math.min(1, r + temp / 255));
        b = Math.max(0, Math.min(1, b - temp / 255));

        // Brightness + contrast
        r = (r * bright - 0.5) * cont + 0.5;
        g = (g * bright - 0.5) * cont + 0.5;
        b = (b * bright - 0.5) * cont + 0.5;

        // Saturation (simple luma-based)
        const luma = r * 0.299 + g * 0.587 + b * 0.114;
        r = luma + (r - luma) * sat;
        g = luma + (g - luma) * sat;
        b = luma + (b - luma) * sat;

        // Hue shift (RGB ↔ HSL)
        if (hueShift !== 0) {
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          const d = max - min;
          let h2 = 0;
          if (d > 0) {
            if (max === r) h2 = ((g - b) / d) % 6;
            else if (max === g) h2 = (b - r) / d + 2;
            else h2 = (r - g) / d + 4;
            h2 = (h2 / 6 + hueShift) % 1;
            if (h2 < 0) h2 += 1;
            const s2 = d / (1 - Math.abs(2 * (max + min) / 2 - 1));
            const l2 = (max + min) / 2;
            const c2 = (1 - Math.abs(2 * l2 - 1)) * s2;
            const x2 = c2 * (1 - Math.abs((h2 * 6) % 2 - 1));
            const m2 = l2 - c2 / 2;
            const s6 = h2 * 6;
            let rr = 0, gg = 0, bb = 0;
            if (s6 < 1) { rr=c2; gg=x2; }
            else if (s6 < 2) { rr=x2; gg=c2; }
            else if (s6 < 3) { gg=c2; bb=x2; }
            else if (s6 < 4) { gg=x2; bb=c2; }
            else if (s6 < 5) { rr=x2; bb=c2; }
            else { rr=c2; bb=x2; }
            r = rr + m2; g = gg + m2; b = bb + m2;
          }
        }

        // Vignette
        if (vign > 0) {
          const dx = x - cx, dy = y - cy;
          const dist = Math.sqrt(dx*dx + dy*dy) / maxDist;
          const vf = 1 - vign * dist * dist;
          r *= vf; g *= vf; b *= vf;
        }

        // Noise grain
        if (grain > 0) {
          const n = (Math.random() - 0.5) * grain * 0.15;
          r += n; g += n; b += n;
        }

        out.data[i] = Math.max(0, Math.min(255, r * 255));
        out.data[i+1] = Math.max(0, Math.min(255, g * 255));
        out.data[i+2] = Math.max(0, Math.min(255, b * 255));
        out.data[i+3] = srcData.data[i+3];
      }
    }
    dstCtx.putImageData(out, 0, 0);
  }

  private renderTrailEcho(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    buffer: HTMLCanvasElement[],
    progress: number,
    params: Record<string, unknown>,
    intensity: number
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const trailLen = Math.max(1, Math.round(typeof params.trailLength === 'number' ? params.trailLength : 5));
    const decay = typeof params.decay === 'number' ? params.decay : 0.7;
    const blendMode = typeof params.blendMode === 'string' ? params.blendMode : 'screen';

    // Add current frame to buffer
    const frame = document.createElement('canvas');
    frame.width = w; frame.height = h;
    frame.getContext('2d')!.drawImage(srcCanvas, 0, 0);
    buffer.push(frame);
    if (buffer.length > trailLen) buffer.shift();

    // Composite
    dstCtx.clearRect(0, 0, w, h);
    for (let i = 0; i < buffer.length; i++) {
      const age = buffer.length - 1 - i;
      const alpha = Math.pow(decay, age) * intensity;
      dstCtx.globalAlpha = alpha;
      if (blendMode === 'additive') dstCtx.globalCompositeOperation = 'lighter';
      else if (blendMode === 'screen') dstCtx.globalCompositeOperation = 'screen';
      else dstCtx.globalCompositeOperation = 'source-over';
      dstCtx.drawImage(buffer[i], 0, 0);
    }
    dstCtx.globalAlpha = 1;
    dstCtx.globalCompositeOperation = 'source-over';
  }

  private renderParticleScatter(
    ctx: CanvasRenderingContext2D,
    srcCanvas: HTMLCanvasElement,
    progress: number,
    params: Record<string, unknown>,
    intensity: number,
    seed: number,
    w: number,
    h: number
  ): void {
    // Scatter effect on a single image (reassemble at progress=1)
    if (intensity < 0.05) return;
    const scatterPhase = Math.sin(progress * Math.PI) * intensity;
    if (scatterPhase < 0.01) return;
    ctx.clearRect(0, 0, w, h);
    const srcData = srcCanvas.getContext('2d')!.getImageData(0, 0, w, h);
    const count = Math.min(typeof params.particleCount === 'number' ? params.particleCount : 20000, 30000);
    let s = seed;
    const rng = () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 0xffffffff; };
    const sizeMin = typeof params.sizeMin === 'number' ? params.sizeMin : 1;
    const sizeMax = typeof params.sizeMax === 'number' ? params.sizeMax : 3;
    const step = Math.max(1, Math.floor(Math.sqrt((w * h) / count)));
    for (let py = 0; py < h; py += step) {
      for (let px = 0; px < w; px += step) {
        const i = (py * w + px) * 4;
        const r = srcData.data[i], g = srcData.data[i+1], b = srcData.data[i+2], a = srcData.data[i+3];
        if (a < 10) continue;
        const offX = (rng() - 0.5) * scatterPhase * 60;
        const offY = (rng() - 0.5) * scatterPhase * 60;
        const sz = sizeMin + rng() * (sizeMax - sizeMin);
        ctx.fillStyle = `rgba(${r},${g},${b},${a/255})`;
        ctx.beginPath();
        ctx.arc(px + offX, py + offY, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private renderTransition(
    ctx: CanvasRenderingContext2D,
    srcImg: HTMLCanvasElement,
    dstImg: HTMLCanvasElement,
    srcAsset: Asset | undefined,
    t: TransitionClip,
    progress: number,
    w: number, h: number,
    audioBands?: { subBass: number; bass: number; mid: number; high: number }
  ): void {
    const makeBlend = () => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const cc = c.getContext('2d')!;
      cc.drawImage(srcImg, 0, 0);
      cc.globalAlpha = progress;
      cc.drawImage(dstImg, 0, 0);
      cc.globalAlpha = 1;
      return c;
    };

    if (t.transitionType === 'crossfade') {
      ctx.drawImage(srcImg, 0, 0);
      ctx.globalAlpha = progress;
      ctx.drawImage(dstImg, 0, 0);
      ctx.globalAlpha = 1;
    } else if (t.transitionType === 'particle_morph') {
      const key = t.id;
      if (!this.particleEngines.has(key)) {
        const eng = new ParticleMorphEngine();
        eng.init(srcImg, dstImg, {
          particleCount: 25000,
          spawnMode: 'pixel',
          sizeRange: [1, 3],
          velocity: 1.0,
          turbulence: 0.3,
          targetAttraction: 0.8,
          colorBlend: 1.0,
          seed: srcAsset?.effectClip.seed ?? 42,
          intensity: 1.0,
          maskData: null,
          targetRegion: 'all',
        });
        this.particleEngines.set(key, eng);
      }
      const eng = this.particleEngines.get(key)!;
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      eng.render(tmp.getContext('2d')!, progress, {
        particleCount: 25000,
        spawnMode: 'pixel',
        sizeRange: [1, 3],
        velocity: 1.0,
        turbulence: 0.3,
        targetAttraction: 0.8,
        colorBlend: 1.0,
        seed: 42,
        intensity: 1.0,
      }, makeBlend());
      ctx.drawImage(tmp, 0, 0);
    } else if (t.transitionType === 'liquid_morph' || t.transitionType === 'oil_water') {
      const blend = makeBlend();
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      const wobbleIntensity = 1.0 - Math.abs(progress - 0.5) * 2;
      this.oilWaterEngine.render(blend, tmp.getContext('2d')!, progress, {
        viscosity: 0.3,
        surfaceTension: 0.5,
        phaseSeparation: 0.6,
        blobScale: 2,
        boundarySharpness: 0.5,
        wobble: 0.8,
        intensity: wobbleIntensity,
        seed: 12345,
      });
      ctx.drawImage(tmp, 0, 0);
    } else if (t.transitionType === 'flow_field') {
      const blend = makeBlend();
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      this.flowEngine.render(blend, tmp.getContext('2d')!, progress, {
        frequency: 3.0, twist: 1.0, zSpeed: 1.0, forceStrength: 1.5,
        snapToGrid: false, wrapEdges: true,
        intensity: Math.sin(progress * Math.PI),
        seed: 54321,
      });
      ctx.drawImage(tmp, 0, 0);
    } else if (t.transitionType === 'light_streak') {
      const blend = makeBlend();
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      this.renderGlowNeon(blend, tmp.getContext('2d')!, progress, {
        edgeThreshold: 0.15,
        glowStrength: 2.0 * Math.sin(progress * Math.PI),
        lineWidth: 4,
        emissionColor: '#FFFFFF',
        neonMode: false,
        bloomAmount: 0.8,
        turbulence: 0.3,
        streakLength: 15,
      }, 1.0, 0);
      ctx.drawImage(tmp, 0, 0);
    } else if (t.transitionType === 'parallax') {
      const cam = t.cameraMotion;
      const shift = (progress - 0.5) * cam.parallaxStrength * 100;
      ctx.drawImage(dstImg, 0, 0);
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.translate(shift, 0);
      ctx.drawImage(srcImg, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(srcImg, 0, 0);
      ctx.globalAlpha = progress;
      ctx.drawImage(dstImg, 0, 0);
      ctx.globalAlpha = 1;
    }

    // Camera dolly / zoom
    const cam = t.cameraMotion;
    if (cam.zoom !== 1 || cam.panX !== 0 || cam.panY !== 0 || cam.dollyAmount !== 0) {
      const snap = document.createElement('canvas');
      snap.width = w; snap.height = h;
      snap.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const z = 1 + ((cam.zoom - 1) + cam.dollyAmount * progress) * progress;
      const shakeX = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 4 : 0;
      const shakeY = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 4 : 0;
      ctx.save();
      ctx.translate(w / 2 + cam.panX * progress + shakeX, h / 2 + cam.panY * progress + shakeY);
      ctx.scale(z, z);
      ctx.rotate(cam.roll * progress * Math.PI / 180);
      ctx.translate(-w / 2, -h / 2);
      ctx.drawImage(snap, 0, 0);
      ctx.restore();
    }
  }
}
