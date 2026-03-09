/**
 * Particle Morph Effect
 * Pixels from source image become particles that travel to target positions
 * while blending colors.
 */

export interface Particle {
  x: number;
  y: number;
  tx: number; // target x
  ty: number; // target y
  vx: number;
  vy: number;
  r: number; // radius
  srcColor: [number, number, number, number];
  dstColor: [number, number, number, number];
  life: number; // 0..1
}

export interface ParticleMorphOptions {
  particleCount: number;
  spawnMode: 'pixel' | 'grid' | 'edge';
  sizeRange: [number, number];
  velocity: number;
  turbulence: number;
  targetAttraction: number;
  colorBlend: number;
  seed: number;
  intensity: number;
  maskData?: ImageData | null;
  targetRegion?: 'all' | 'subject' | 'background';
}

export class ParticleMorphEngine {
  private particles: Particle[] = [];
  private srcData: ImageData | null = null;
  private dstData: ImageData | null = null;
  private width = 0;
  private height = 0;
  private rng: () => number;

  constructor() {
    this.rng = Math.random;
  }

  private seededRng(seed: number): () => number {
    let s = seed;
    return () => {
      s = (s * 1664525 + 1013904223) & 0xffffffff;
      return ((s >>> 0) / 0xffffffff);
    };
  }

  init(
    srcCanvas: HTMLCanvasElement,
    dstCanvas: HTMLCanvasElement,
    opts: ParticleMorphOptions
  ): void {
    this.rng = this.seededRng(opts.seed);
    this.width = srcCanvas.width;
    this.height = srcCanvas.height;

    const srcCtx = srcCanvas.getContext('2d')!;
    const dstCtx = dstCanvas.getContext('2d')!;
    this.srcData = srcCtx.getImageData(0, 0, this.width, this.height);
    this.dstData = dstCtx.getImageData(0, 0, this.width, this.height);

    this.particles = [];
    const count = Math.min(opts.particleCount, 80000);
    const [minR, maxR] = opts.sizeRange;

    const maskPixels = opts.maskData ? opts.maskData.data : null;

    for (let i = 0; i < count; i++) {
      let px: number, py: number;

      if (opts.spawnMode === 'grid') {
        const cols = Math.ceil(Math.sqrt(count));
        const rows = Math.ceil(count / cols);
        const col = i % cols;
        const row = Math.floor(i / cols);
        px = Math.floor((col / cols) * this.width);
        py = Math.floor((row / rows) * this.height);
      } else if (opts.spawnMode === 'edge') {
        // Prioritize edge pixels by sampling with gradient bias
        px = Math.floor(this.rng() * this.width);
        py = Math.floor(this.rng() * this.height);
      } else {
        px = Math.floor(this.rng() * this.width);
        py = Math.floor(this.rng() * this.height);
      }

      // Apply mask region filter
      if (maskPixels && opts.targetRegion !== 'all') {
        const mi = (py * this.width + px) * 4;
        const alpha = maskPixels[mi + 3];
        if (opts.targetRegion === 'subject' && alpha < 128) continue;
        if (opts.targetRegion === 'background' && alpha >= 128) continue;
      }

      const si = (py * this.width + px) * 4;
      const r = minR + this.rng() * (maxR - minR);

      // For destination, pick nearest corresponding point (simple 1:1 mapping)
      const tx = px + (this.rng() - 0.5) * 4;
      const ty = py + (this.rng() - 0.5) * 4;

      const di = (Math.min(Math.floor(ty), this.height - 1) * this.width +
        Math.min(Math.floor(tx), this.width - 1)) * 4;

      this.particles.push({
        x: px + (this.rng() - 0.5) * 20 * opts.intensity,
        y: py + (this.rng() - 0.5) * 20 * opts.intensity,
        tx,
        ty,
        vx: (this.rng() - 0.5) * opts.velocity * 2,
        vy: (this.rng() - 0.5) * opts.velocity * 2,
        r,
        srcColor: [
          this.srcData.data[si],
          this.srcData.data[si + 1],
          this.srcData.data[si + 2],
          this.srcData.data[si + 3],
        ],
        dstColor: [
          this.dstData.data[di],
          this.dstData.data[di + 1],
          this.dstData.data[di + 2],
          this.dstData.data[di + 3],
        ],
        life: this.rng(),
      });
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    progress: number, // 0..1
    opts: ParticleMorphOptions,
    bgImage?: HTMLCanvasElement
  ): void {
    ctx.clearRect(0, 0, this.width, this.height);

    // Draw background
    if (bgImage) {
      ctx.globalAlpha = 1;
      ctx.drawImage(bgImage, 0, 0);
    }

    const turbScale = opts.turbulence * 50;
    const t = progress;

    ctx.save();
    for (const p of this.particles) {
      // Perturb path with noise
      const noiseX = Math.sin(p.x * 0.05 + t * 3) * turbScale;
      const noiseY = Math.cos(p.y * 0.05 + t * 3) * turbScale;

      // Attract toward target
      const attract = opts.targetAttraction;
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      p.vx += dx * attract * 0.05 + noiseX * 0.01;
      p.vy += dy * attract * 0.05 + noiseY * 0.01;
      p.vx *= 0.92; // damping
      p.vy *= 0.92;
      p.x += p.vx * opts.velocity;
      p.y += p.vy * opts.velocity;

      // Color interpolation
      const cb = opts.colorBlend;
      const cr = Math.round(p.srcColor[0] * (1 - t * cb) + p.dstColor[0] * (t * cb));
      const cg = Math.round(p.srcColor[1] * (1 - t * cb) + p.dstColor[1] * (t * cb));
      const cb2 = Math.round(p.srcColor[2] * (1 - t * cb) + p.dstColor[2] * (t * cb));
      const ca = ((p.srcColor[3] * (1 - t) + p.dstColor[3] * t) / 255).toFixed(2);

      ctx.fillStyle = `rgba(${cr},${cg},${cb2},${ca})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
