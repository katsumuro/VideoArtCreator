/**
 * Trail / Echo Effect Engine
 * Maintains a ring-buffer of recent frames and blends them back onto the
 * current frame to create motion trails, echo ghosts, and motion blur.
 */

export interface TrailEchoOptions {
  /** Number of past frames to retain in the trail (1–20) */
  trailLength: number;
  /** Decay factor per frame (0 = instant disappear, 1 = never disappear) */
  decay: number;
  /** How pixel values from trail frames are composited */
  blendMode: 'additive' | 'screen' | 'normal';
  /** Additional frame offset before trail begins (integer frames) */
  echoDelay: number;
  /** 0–1 strength of motion blur blending between adjacent frames */
  motionBlurStrength: number;
  /** 0–1 directional smear based on detected frame difference */
  smearAmount: number;
  /** Master intensity (0–1) */
  intensity: number;
  /** RNG seed (available for deterministic noise) */
  seed: number;
}

export class TrailEchoEngine {
  private ringBuffer: Uint8ClampedArray[] = [];
  private ringHead = 0;
  private bufWidth = 0;
  private bufHeight = 0;

  /** Must be called before the first render call, or when dimensions change. */
  init(width: number, height: number): void {
    if (this.bufWidth === width && this.bufHeight === height) return;
    this.bufWidth = width;
    this.bufHeight = height;
    this.ringBuffer = [];
    this.ringHead = 0;
  }

  render(
    srcCanvas: HTMLCanvasElement,
    dstCtx: CanvasRenderingContext2D,
    progress: number,
    opts: TrailEchoOptions
  ): void {
    const w = srcCanvas.width;
    const h = srcCanvas.height;

    // Re-initialise if dimensions changed
    if (this.bufWidth !== w || this.bufHeight !== h) {
      this.init(w, h);
    }

    const srcCtx = srcCanvas.getContext('2d')!;
    const currentData = srcCtx.getImageData(0, 0, w, h);
    const cur = currentData.data;

    // Push current frame into ring buffer
    const frameCopy = new Uint8ClampedArray(cur);
    const maxFrames = Math.max(1, Math.min(20, opts.trailLength)) + Math.max(0, opts.echoDelay);

    if (this.ringBuffer.length < maxFrames) {
      this.ringBuffer.push(frameCopy);
    } else {
      this.ringBuffer[this.ringHead] = frameCopy;
    }
    this.ringHead = (this.ringHead + 1) % Math.max(1, this.ringBuffer.length);

    // Start with base image
    dstCtx.drawImage(srcCanvas, 0, 0);

    const numFrames = this.ringBuffer.length;
    if (numFrames <= 1) return; // Not enough history yet

    const outImgData = dstCtx.getImageData(0, 0, w, h);
    const out = outImgData.data;

    const effectiveTrail = Math.min(opts.trailLength, numFrames - 1);
    const delay = Math.max(0, opts.echoDelay);

    for (let t = 1; t <= effectiveTrail; t++) {
      const frameAge = t + delay;
      if (frameAge >= numFrames) break;

      // Index into ring buffer going backwards from head
      const idx = ((this.ringHead - 1 - frameAge) + numFrames * 2) % numFrames;
      const pastFrame = this.ringBuffer[idx];
      if (!pastFrame) continue;

      // Weight for this trail frame: exponential decay
      const weight = Math.pow(opts.decay, t) * opts.intensity * (1 - t / (effectiveTrail + 1));

      for (let i = 0; i < w * h; i++) {
        const p = i * 4;
        const pR = pastFrame[p];
        const pG = pastFrame[p + 1];
        const pB = pastFrame[p + 2];
        const pA = pastFrame[p + 3];
        if (pA === 0) continue;

        const cR = out[p];
        const cG = out[p + 1];
        const cB = out[p + 2];

        let blendedR: number;
        let blendedG: number;
        let blendedB: number;

        switch (opts.blendMode) {
          case 'additive':
            // Add trail luminance directly – brighter where motion has been
            blendedR = Math.min(255, cR + pR * weight);
            blendedG = Math.min(255, cG + pG * weight);
            blendedB = Math.min(255, cB + pB * weight);
            break;

          case 'screen':
            // Screen blend: result = 1 - (1-a)(1-b), scaled by weight
            blendedR = Math.min(255, 255 - (255 - cR) * (255 - pR * weight) / 255);
            blendedG = Math.min(255, 255 - (255 - cG) * (255 - pG * weight) / 255);
            blendedB = Math.min(255, 255 - (255 - cB) * (255 - pB * weight) / 255);
            break;

          case 'normal':
          default:
            // Standard alpha blend of past frame over current
            blendedR = cR + (pR - cR) * weight;
            blendedG = cG + (pG - cG) * weight;
            blendedB = cB + (pB - cB) * weight;
            break;
        }

        out[p]     = Math.round(blendedR);
        out[p + 1] = Math.round(blendedG);
        out[p + 2] = Math.round(blendedB);
      }
    }

    // --- Motion blur: blend current frame with the immediately previous frame ---
    if (opts.motionBlurStrength > 0 && numFrames >= 2) {
      const prevIdx = ((this.ringHead - 2) + numFrames) % numFrames;
      const prevFrame = this.ringBuffer[prevIdx];
      if (prevFrame) {
        const mbStrength = opts.motionBlurStrength * opts.intensity;
        for (let i = 0; i < w * h; i++) {
          const p = i * 4;
          out[p]     = Math.round(out[p]     + (prevFrame[p]     - out[p])     * mbStrength * 0.5);
          out[p + 1] = Math.round(out[p + 1] + (prevFrame[p + 1] - out[p + 1]) * mbStrength * 0.5);
          out[p + 2] = Math.round(out[p + 2] + (prevFrame[p + 2] - out[p + 2]) * mbStrength * 0.5);
        }
      }
    }

    // --- Smear: directional offset based on frame difference magnitude ---
    if (opts.smearAmount > 0 && numFrames >= 2) {
      const prevIdx = ((this.ringHead - 2) + numFrames) % numFrames;
      const prevFrame = this.ringBuffer[prevIdx];
      if (prevFrame) {
        const smearStrength = opts.smearAmount * opts.intensity;
        const smearPixels = Math.round(smearStrength * 8);
        if (smearPixels > 0) {
          // Compute an approximate horizontal motion vector from difference
          // by summing where the positive diff is concentrated
          let motionX = 0, motionY = 0, diffTotal = 0;
          const step = 8; // sample every Nth pixel for speed
          for (let y = step; y < h - step; y += step) {
            for (let x = step; x < w - step; x += step) {
              const p = (y * w + x) * 4;
              const diff = Math.abs(cur[p] - prevFrame[p])
                         + Math.abs(cur[p + 1] - prevFrame[p + 1])
                         + Math.abs(cur[p + 2] - prevFrame[p + 2]);
              motionX += diff * (x - w / 2);
              motionY += diff * (y - h / 2);
              diffTotal += diff;
            }
          }
          if (diffTotal > 0) {
            motionX /= diffTotal * w;
            motionY /= diffTotal * h;
          }
          const smearDx = Math.round(motionX * smearPixels * 20);
          const smearDy = Math.round(motionY * smearPixels * 20);

          if (smearDx !== 0 || smearDy !== 0) {
            const smearAlpha = smearStrength * 0.4;
            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                const sx = x - smearDx;
                const sy = y - smearDy;
                if (sx < 0 || sx >= w || sy < 0 || sy >= h) continue;
                const p = (y * w + x) * 4;
                const sp = (sy * w + sx) * 4;
                out[p]     = Math.round(out[p]     + (out[sp]     - out[p])     * smearAlpha);
                out[p + 1] = Math.round(out[p + 1] + (out[sp + 1] - out[p + 1]) * smearAlpha);
                out[p + 2] = Math.round(out[p + 2] + (out[sp + 2] - out[p + 2]) * smearAlpha);
              }
            }
          }
        }
      }
    }

    dstCtx.putImageData(outImgData, 0, 0);
  }
}
