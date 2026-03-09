/**
 * AudioEngine
 * Full audio analysis pipeline using only the Web Audio API.
 * Performs BPM detection via onset-envelope autocorrelation,
 * beat/onset extraction, frequency-band analysis, and waveform/spectrum visualisation.
 */

export interface FrequencyBands {
  /** 20–60 Hz */
  subBass: number;
  /** 60–250 Hz */
  bass: number;
  /** 250–4000 Hz */
  mid: number;
  /** 4000–20000 Hz */
  high: number;
  /** 2000–6000 Hz presence peak */
  presence: number;
  /** 6000–20000 Hz air/sparkle */
  brilliance: number;
}

export class AudioEngine {
  audioBuffer: AudioBuffer | null = null;
  analyser: AnalyserNode | null = null;

  bpm = 0;
  beats: number[] = [];       // beat timestamps in seconds
  onsetTimes: number[] = [];  // onset timestamps in seconds
  currentBeat = false;

  freqBands: FrequencyBands = {
    subBass: 0, bass: 0, mid: 0, high: 0, presence: 0, brilliance: 0,
  };

  // --- Internal analysis data ---
  private sampleRate = 44100;
  private onsetEnvelope: Float32Array = new Float32Array(0);
  private envelopeHopSec = 0.01; // 10 ms hops for envelope

  // -------------------------------------------------------------------------
  // File loading
  // -------------------------------------------------------------------------

  async loadFile(file: File | string): Promise<void> {
    const ctx = new AudioContext();
    this.sampleRate = ctx.sampleRate;

    let arrayBuffer: ArrayBuffer;
    if (typeof file === 'string') {
      const resp = await fetch(file);
      arrayBuffer = await resp.arrayBuffer();
    } else {
      arrayBuffer = await file.arrayBuffer();
    }

    this.audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    await ctx.close();
  }

  // -------------------------------------------------------------------------
  // Full analysis pipeline
  // -------------------------------------------------------------------------

  async analyze(): Promise<void> {
    if (!this.audioBuffer) throw new Error('AudioEngine: no audio loaded. Call loadFile() first.');

    this.onsetEnvelope = this._computeOnsetEnvelope();
    this._extractOnsets();
    this.bpm = this.estimateBPM();
    this._extractBeats();
  }

  // -------------------------------------------------------------------------
  // BPM estimation via autocorrelation of onset envelope
  // -------------------------------------------------------------------------

  estimateBPM(): number {
    const env = this.onsetEnvelope;
    if (env.length < 2) return 120;

    const hopSec = this.envelopeHopSec;
    const minBpm = 60;
    const maxBpm = 200;

    // Convert BPM range to lag range in envelope frames
    const maxLag = Math.floor(60 / minBpm / hopSec);
    const minLag = Math.floor(60 / maxBpm / hopSec);

    let bestLag = minLag;
    let bestScore = -Infinity;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let score = 0;
      const n = env.length - lag;
      for (let i = 0; i < n; i++) {
        score += env[i] * env[i + lag];
      }
      score /= n;
      if (score > bestScore) {
        bestScore = score;
        bestLag = lag;
      }
    }

    const bpm = 60 / (bestLag * hopSec);
    // Round to sensible value
    this.bpm = Math.round(bpm * 10) / 10;
    return this.bpm;
  }

  // -------------------------------------------------------------------------
  // Per-frame band levels (real-time from stored buffer data)
  // -------------------------------------------------------------------------

  getFrequencyBands(frame: number, fps: number): FrequencyBands {
    if (!this.audioBuffer) return { ...this.freqBands };

    const timeSec = frame / fps;
    const sr = this.audioBuffer.sampleRate;
    const fftSize = 2048;
    const halfFFT = fftSize / 2;

    // Extract a window of samples centred on the target time
    const startSample = Math.max(0, Math.round(timeSec * sr) - fftSize / 2);
    const chData = this.audioBuffer.getChannelData(0);
    const window = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      const s = startSample + i;
      // Hann window
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
      window[i] = (s < chData.length ? chData[s] : 0) * hann;
    }

    // Compute magnitude spectrum via DFT (simplified – O(N log N) via manual radix-2 FFT)
    const mag = this._fftMagnitude(window);

    // Hz per bin
    const hzPerBin = sr / fftSize;

    const bandEnergy = (loHz: number, hiHz: number): number => {
      const loBin = Math.max(0, Math.floor(loHz / hzPerBin));
      const hiBin = Math.min(halfFFT - 1, Math.ceil(hiHz / hzPerBin));
      let sum = 0;
      for (let b = loBin; b <= hiBin; b++) sum += mag[b] * mag[b];
      const count = Math.max(1, hiBin - loBin + 1);
      return Math.sqrt(sum / count);
    };

    // Normalise energy values to approximate 0–1
    const norm = (v: number) => Math.min(1, v * 8);

    return {
      subBass:   norm(bandEnergy(20,   60)),
      bass:      norm(bandEnergy(60,   250)),
      mid:       norm(bandEnergy(250,  4000)),
      high:      norm(bandEnergy(4000, 20000)),
      presence:  norm(bandEnergy(2000, 6000)),
      brilliance:norm(bandEnergy(6000, 20000)),
    };
  }

  // -------------------------------------------------------------------------
  // Beat detection helpers
  // -------------------------------------------------------------------------

  getBeatAt(frame: number, fps: number): boolean {
    const timeSec = frame / fps;
    const windowSec = 0.5 / fps; // half-frame tolerance
    return this.beats.some((bt) => Math.abs(bt - timeSec) <= windowSec);
  }

  getOnsetStrength(frame: number, fps: number): number {
    if (this.onsetEnvelope.length === 0) return 0;
    const timeSec = frame / fps;
    const envIdx = Math.round(timeSec / this.envelopeHopSec);
    if (envIdx < 0 || envIdx >= this.onsetEnvelope.length) return 0;
    return this.onsetEnvelope[envIdx];
  }

  // -------------------------------------------------------------------------
  // Visualisation
  // -------------------------------------------------------------------------

  getWaveformData(width: number, height: number): ImageData {
    const img = new ImageData(width, height);
    const data = img.data;
    const half = height / 2;

    // White background
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 20; data[i + 1] = 20; data[i + 2] = 30; data[i + 3] = 255;
    }

    if (!this.audioBuffer) return img;

    const chData = this.audioBuffer.getChannelData(0);
    const total = chData.length;

    for (let x = 0; x < width; x++) {
      const startI = Math.floor((x / width) * total);
      const endI = Math.floor(((x + 1) / width) * total);
      let min = 1, max = -1;
      for (let s = startI; s < endI; s++) {
        if (chData[s] < min) min = chData[s];
        if (chData[s] > max) max = chData[s];
      }
      const yTop    = Math.round(half - max * half);
      const yBottom = Math.round(half - min * half);
      for (let y = yTop; y <= yBottom; y++) {
        if (y < 0 || y >= height) continue;
        const p = (y * width + x) * 4;
        data[p]     = 0;
        data[p + 1] = 200;
        data[p + 2] = 255;
        data[p + 3] = 255;
      }
    }

    // Draw beat markers
    for (const bt of this.beats) {
      const x = Math.round((bt / this.audioBuffer.duration) * width);
      if (x < 0 || x >= width) continue;
      for (let y = 0; y < height; y++) {
        const p = (y * width + x) * 4;
        data[p]     = 255;
        data[p + 1] = 60;
        data[p + 2] = 60;
        data[p + 3] = 200;
      }
    }

    return img;
  }

  getSpectrumData(width: number, height: number): ImageData {
    const img = new ImageData(width, height);
    const data = img.data;

    // Dark background
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 10; data[i + 1] = 10; data[i + 2] = 20; data[i + 3] = 255;
    }

    if (!this.audioBuffer) return img;

    const fftSize = 2048;
    const halfFFT = fftSize / 2;
    const chData = this.audioBuffer.getChannelData(0);
    const window = new Float32Array(fftSize);
    const mid = Math.floor(chData.length / 2);

    for (let i = 0; i < fftSize; i++) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
      const s = mid + i - fftSize / 2;
      window[i] = (s >= 0 && s < chData.length ? chData[s] : 0) * hann;
    }

    const mag = this._fftMagnitude(window);

    // Log-frequency axis
    const logMin = Math.log2(20);
    const logMax = Math.log2(this.audioBuffer.sampleRate / 2);
    const sr = this.audioBuffer.sampleRate;

    for (let x = 0; x < width; x++) {
      const freq = Math.pow(2, logMin + (x / width) * (logMax - logMin));
      const bin = Math.round(freq / (sr / fftSize));
      if (bin >= halfFFT) continue;
      const val = Math.min(1, mag[bin] * 6);
      const barH = Math.round(val * height);

      for (let dy = 0; dy < barH; dy++) {
        const y = height - 1 - dy;
        const p = (y * width + x) * 4;
        // Hue shifts from blue (low) to red (high) based on x position
        const t = x / width;
        data[p]     = Math.round(t * 200 + 55);
        data[p + 1] = Math.round((1 - Math.abs(t - 0.5) * 2) * 180 + 30);
        data[p + 2] = Math.round((1 - t) * 200 + 55);
        data[p + 3] = 255;
      }
    }

    return img;
  }

  // =========================================================================
  // Private helpers
  // =========================================================================

  /** Compute spectral-flux onset envelope at ~10 ms hops. */
  private _computeOnsetEnvelope(): Float32Array {
    if (!this.audioBuffer) return new Float32Array(0);

    const sr = this.audioBuffer.sampleRate;
    const chData = this.audioBuffer.getChannelData(0);
    const fftSize = 512;
    const hopSize = Math.round(sr * this.envelopeHopSec);
    const halfFFT = fftSize / 2;
    const numHops = Math.ceil((chData.length - fftSize) / hopSize);
    const envelope = new Float32Array(Math.max(0, numHops));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let prevMag: Float32Array<ArrayBuffer> = new Float32Array(halfFFT) as Float32Array<ArrayBuffer>;

    for (let hop = 0; hop < numHops; hop++) {
      const start = hop * hopSize;
      const window = new Float32Array(fftSize);
      for (let i = 0; i < fftSize; i++) {
        const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
        const s = start + i;
        window[i] = (s < chData.length ? chData[s] : 0) * hann;
      }

      const mag = this._fftMagnitude(window);

      // Spectral flux: sum of positive magnitude differences
      let flux = 0;
      for (let b = 0; b < halfFFT; b++) {
        const diff = mag[b] - prevMag[b];
        if (diff > 0) flux += diff;
      }
      envelope[hop] = flux;
      prevMag = mag as Float32Array<ArrayBuffer>;
    }

    // Normalise envelope to 0–1
    let maxVal = 0;
    for (let i = 0; i < envelope.length; i++) if (envelope[i] > maxVal) maxVal = envelope[i];
    if (maxVal > 0) for (let i = 0; i < envelope.length; i++) envelope[i] /= maxVal;

    return envelope;
  }

  /** Peak-pick the onset envelope to find onset times in seconds. */
  private _extractOnsets(): void {
    const env = this.onsetEnvelope;
    const hopSec = this.envelopeHopSec;
    const threshold = 0.35;
    const minGap = 5; // minimum frames between onsets

    this.onsetTimes = [];
    let lastOnset = -minGap;

    for (let i = 1; i < env.length - 1; i++) {
      if (
        env[i] > threshold &&
        env[i] >= env[i - 1] &&
        env[i] >= env[i + 1] &&
        i - lastOnset >= minGap
      ) {
        this.onsetTimes.push(i * hopSec);
        lastOnset = i;
      }
    }
  }

  /**
   * Derive beats from onsets using the estimated BPM.
   * Snaps onsets to a regular grid whose period matches the BPM.
   */
  private _extractBeats(): void {
    if (!this.audioBuffer) return;
    const bpm = this.bpm > 0 ? this.bpm : 120;
    const beatPeriod = 60 / bpm;
    const duration = this.audioBuffer.duration;

    this.beats = [];
    if (this.onsetTimes.length === 0) {
      // Fall back to regular grid
      for (let t = 0; t < duration; t += beatPeriod) this.beats.push(t);
      return;
    }

    // Find phase offset from first strong onset
    const phase = this.onsetTimes[0] % beatPeriod;
    for (let t = phase; t < duration; t += beatPeriod) this.beats.push(t);
  }

  /**
   * Radix-2 Cooley-Tukey FFT (in-place, power-of-2 length required).
   * Returns magnitude spectrum (first N/2 bins).
   */
  private _fftMagnitude(signal: Float32Array): Float32Array {
    const N = signal.length;
    // Zero-pad to next power of 2 if necessary
    const n = Math.pow(2, Math.ceil(Math.log2(N)));
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    for (let i = 0; i < N; i++) re[i] = signal[i];

    // Bit-reversal permutation
    let j = 0;
    for (let i = 1; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }

    // Cooley-Tukey butterfly
    for (let len = 2; len <= n; len <<= 1) {
      const angle = (-2 * Math.PI) / len;
      const wRe = Math.cos(angle);
      const wIm = Math.sin(angle);
      for (let i = 0; i < n; i += len) {
        let curRe = 1, curIm = 0;
        for (let k = 0; k < len / 2; k++) {
          const uRe = re[i + k];
          const uIm = im[i + k];
          const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
          const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
          re[i + k]           = uRe + vRe;
          im[i + k]           = uIm + vIm;
          re[i + k + len / 2] = uRe - vRe;
          im[i + k + len / 2] = uIm - vIm;
          const nextRe = curRe * wRe - curIm * wIm;
          curIm = curRe * wIm + curIm * wRe;
          curRe = nextRe;
        }
      }
    }

    const half = n / 2;
    const mag = new Float32Array(half);
    for (let i = 0; i < half; i++) {
      mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]) / n;
    }
    return mag;
  }
}
