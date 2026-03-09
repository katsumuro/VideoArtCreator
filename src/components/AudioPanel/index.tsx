import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useProjectStore } from '../../store/useProjectStore';

// ─── Types ────────────────────────────────────────────────────────────────────

export type AudioSourceBand = 'subBass' | 'bass' | 'mid' | 'high' | 'onset' | 'beat';

export interface AudioMapping {
  id: string;
  sourceBand: AudioSourceBand;
  targetParam: string;
  multiplier: number;
  offset: number;
  smoothing: number;
  clampMin: number;
  clampMax: number;
}

export interface AudioState {
  bpm: number | null;
  isLoaded: boolean;
  waveformData: string | null;
}

interface AudioPanelProps {
  audioState?: AudioState;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SOURCE_BAND_LABELS: Record<AudioSourceBand, string> = {
  subBass: 'Sub Bass',
  bass: 'Bass',
  mid: 'Mid',
  high: 'High',
  onset: 'Onset',
  beat: 'Beat',
};

const BAND_COLORS: Record<string, string> = {
  subBass: '#7B2FBE',
  bass: '#0066FF',
  mid: '#00C853',
  high: '#FF9800',
};

function newMapping(): AudioMapping {
  return {
    id: crypto.randomUUID(),
    sourceBand: 'bass',
    targetParam: '',
    multiplier: 1,
    offset: 0,
    smoothing: 0.3,
    clampMin: 0,
    clampMax: 1,
  };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  digits?: number;
}

const SliderRow: React.FC<SliderRowProps> = ({ label, value, min, max, step, onChange, digits = 2 }) => (
  <div className="form-row">
    <span className="form-label" style={{ minWidth: 70, fontSize: 11 }}>{label}</span>
    <input
      type="range"
      min={min} max={max} step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
    <span className="form-value">{value.toFixed(digits)}</span>
  </div>
);

interface FreqMeterProps {
  label: string;
  colorKey: string;
  level: number; // 0–1
}

const FreqMeter: React.FC<FreqMeterProps> = ({ label, colorKey, level }) => {
  const color = BAND_COLORS[colorKey] ?? '#0066FF';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flex: 1 }}>
      <div
        style={{
          width: 24,
          height: 60,
          background: 'var(--surface2)',
          borderRadius: 4,
          position: 'relative',
          overflow: 'hidden',
          border: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: `${level * 100}%`,
            background: color,
            borderRadius: '0 0 3px 3px',
            transition: 'height 0.08s ease-out',
          }}
        />
      </div>
      <span style={{ fontSize: 9, color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.2 }}>{label}</span>
    </div>
  );
};

interface MappingRowProps {
  mapping: AudioMapping;
  onUpdate: (patch: Partial<AudioMapping>) => void;
  onRemove: () => void;
}

const MappingRow: React.FC<MappingRowProps> = ({ mapping, onUpdate, onRemove }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="accordion"
      style={{ marginBottom: 4 }}
    >
      <div
        className="accordion-header"
        onClick={() => setExpanded(!expanded)}
        style={{ fontSize: 11, padding: '6px 8px' }}
      >
        <span className={`accordion-arrow${expanded ? ' open' : ''}`}>▶</span>
        <span style={{ flex: 1 }}>
          {SOURCE_BAND_LABELS[mapping.sourceBand]}
          {mapping.targetParam && (
            <span style={{ color: 'var(--text-muted)', marginLeft: 6 }}>→ {mapping.targetParam}</span>
          )}
        </span>
        <button
          className="btn-icon"
          style={{ fontSize: 12, marginLeft: 4 }}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          title="Remove mapping"
        >
          ✕
        </button>
      </div>

      {expanded && (
        <div className="accordion-body" style={{ gap: 4 }}>
          <div className="form-row">
            <span className="form-label" style={{ minWidth: 70, fontSize: 11 }}>Source</span>
            <select
              value={mapping.sourceBand}
              onChange={(e) => onUpdate({ sourceBand: e.target.value as AudioSourceBand })}
              style={{ fontSize: 11 }}
            >
              {(Object.keys(SOURCE_BAND_LABELS) as AudioSourceBand[]).map((k) => (
                <option key={k} value={k}>{SOURCE_BAND_LABELS[k]}</option>
              ))}
            </select>
          </div>

          <div className="form-row">
            <span className="form-label" style={{ minWidth: 70, fontSize: 11 }}>Target</span>
            <input
              type="text"
              value={mapping.targetParam}
              placeholder="e.g. turbulence"
              onChange={(e) => onUpdate({ targetParam: e.target.value })}
              style={{ fontSize: 11 }}
            />
          </div>

          <SliderRow
            label="Multiplier"
            value={mapping.multiplier}
            min={0} max={4} step={0.05}
            onChange={(v) => onUpdate({ multiplier: v })}
          />
          <SliderRow
            label="Offset"
            value={mapping.offset}
            min={-1} max={1} step={0.01}
            onChange={(v) => onUpdate({ offset: v })}
          />
          <SliderRow
            label="Smoothing"
            value={mapping.smoothing}
            min={0} max={1} step={0.01}
            onChange={(v) => onUpdate({ smoothing: v })}
          />

          <div className="form-row">
            <span className="form-label" style={{ minWidth: 70, fontSize: 11 }}>Clamp</span>
            <input
              type="number" min={-10} max={10} step={0.1}
              value={mapping.clampMin}
              onChange={(e) => onUpdate({ clampMin: Number(e.target.value) })}
              style={{ width: 46, fontSize: 11 }}
            />
            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>–</span>
            <input
              type="number" min={-10} max={10} step={0.1}
              value={mapping.clampMax}
              onChange={(e) => onUpdate({ clampMax: Number(e.target.value) })}
              style={{ width: 46, fontSize: 11 }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const AudioPanel: React.FC<AudioPanelProps> = ({ audioState = { bpm: null, isLoaded: false, waveformData: null } }) => {
  const { project } = useProjectStore();

  // Local state for mappings (would be persisted to project store in a real impl)
  const [mappings, setMappings] = useState<AudioMapping[]>([]);
  const [syncEnabled, setSyncEnabled] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [bandLevels, setBandLevels] = useState({ subBass: 0, bass: 0, mid: 0, high: 0 });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number | null>(null);

  // Animate frequency meters when sync is on
  useEffect(() => {
    if (!syncEnabled) return;

    const animate = () => {
      setBandLevels({
        subBass: Math.random() * 0.8,
        bass: Math.random() * 0.9,
        mid: Math.random() * 0.7,
        high: Math.random() * 0.5,
      });
      animFrameRef.current = requestAnimationFrame(animate);
    };

    // Use interval at ~30fps to avoid excessive re-renders
    const interval = setInterval(() => {
      setBandLevels({
        subBass: 0.2 + Math.random() * 0.6,
        bass: 0.3 + Math.random() * 0.65,
        mid: 0.15 + Math.random() * 0.55,
        high: 0.1 + Math.random() * 0.4,
      });
    }, 33);

    return () => clearInterval(interval);
  }, [syncEnabled]);

  // Draw waveform on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = 'var(--surface2)';
    ctx.fillRect(0, 0, width, height);

    if (audioState.isLoaded && audioState.waveformData) {
      // Parse base64 waveform data as amplitude values
      try {
        const values = JSON.parse(atob(audioState.waveformData)) as number[];
        ctx.beginPath();
        ctx.strokeStyle = '#0066FF';
        ctx.lineWidth = 1;
        const step = width / values.length;
        values.forEach((v, i) => {
          const x = i * step;
          const y = height / 2 - (v * height) / 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      } catch {
        // Draw placeholder waveform
        drawPlaceholderWaveform(ctx, width, height, true);
      }
    } else {
      drawPlaceholderWaveform(ctx, width, height, false);
    }
  }, [audioState.isLoaded, audioState.waveformData]);

  function drawPlaceholderWaveform(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hasData: boolean
  ) {
    ctx.beginPath();
    ctx.strokeStyle = hasData ? '#0066FF' : 'var(--border)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x++) {
      const t = x / width;
      const amp = hasData ? (0.3 + 0.2 * Math.sin(t * 40)) : 0.05;
      const y = height / 2 + Math.sin(t * 60) * amp * height;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    if (!hasData) {
      ctx.fillStyle = '#999';
      ctx.font = '10px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('No audio loaded', width / 2, height / 2 - 8);
    }
  }

  const handleLoadAudio = useCallback(async () => {
    try {
      const paths = await window.electronAPI.openFiles([
        { name: 'Audio', extensions: ['mp3', 'wav', 'aac', 'ogg', 'm4a', 'flac'] },
      ]);
      if (paths.length === 0) return;
      // In a real implementation, the audio file path would be passed to the audio engine
      console.log('Audio file selected:', paths[0]);
    } catch (err) {
      console.error('Failed to open audio file:', err);
    }
  }, []);

  const handleDetectBPM = useCallback(async () => {
    if (!audioState.isLoaded) return;
    setDetecting(true);
    // Simulate BPM detection (real implementation would call audio analysis API)
    await new Promise((r) => setTimeout(r, 1200));
    setDetecting(false);
  }, [audioState.isLoaded]);

  const addMapping = () => setMappings((prev) => [...prev, newMapping()]);

  const updateMapping = (id: string, patch: Partial<AudioMapping>) => {
    setMappings((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const removeMapping = (id: string) => {
    setMappings((prev) => prev.filter((m) => m.id !== id));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <div className="panel-header">
        <h3>Audio</h3>
        <label className="toggle" title="Audio sync">
          <input
            type="checkbox"
            checked={syncEnabled}
            onChange={(e) => setSyncEnabled(e.target.checked)}
          />
          <span className="toggle-slider" />
        </label>
        <span style={{ fontSize: 11, color: syncEnabled ? 'var(--accent)' : 'var(--text-muted)' }}>
          {syncEnabled ? 'Sync ON' : 'Sync OFF'}
        </span>
      </div>

      <div className="param-scroll" style={{ flex: 1, overflow: 'auto', padding: '8px 12px' }}>

        {/* Waveform */}
        <div
          style={{
            background: 'var(--surface2)',
            borderRadius: 'var(--radius)',
            overflow: 'hidden',
            border: '1px solid var(--border)',
            marginBottom: 8,
          }}
        >
          <canvas
            ref={canvasRef}
            width={240}
            height={52}
            style={{ display: 'block', width: '100%', height: 52 }}
          />
        </div>

        {/* BPM & load */}
        <div className="form-row" style={{ marginBottom: 8 }}>
          <button className="btn" onClick={handleLoadAudio} style={{ fontSize: 11 }}>
            📂 Load Audio
          </button>
          <div
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: 13,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              color: audioState.bpm !== null ? 'var(--text)' : 'var(--text-light)',
            }}
          >
            {audioState.bpm !== null ? `${audioState.bpm} BPM` : '— BPM'}
          </div>
          <button
            className="btn"
            onClick={handleDetectBPM}
            disabled={!audioState.isLoaded || detecting}
            style={{ fontSize: 11, gap: 4 }}
          >
            {detecting ? <span className="spinner" style={{ width: 12, height: 12 }} /> : null}
            Detect
          </button>
        </div>

        {/* Frequency Band Meters */}
        <div
          style={{
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
            padding: '8px',
            marginBottom: 8,
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'var(--text-muted)',
              marginBottom: 6,
            }}
          >
            Frequency Bands
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <FreqMeter label="Sub" colorKey="subBass" level={syncEnabled ? bandLevels.subBass : 0} />
            <FreqMeter label="Bass" colorKey="bass" level={syncEnabled ? bandLevels.bass : 0} />
            <FreqMeter label="Mid" colorKey="mid" level={syncEnabled ? bandLevels.mid : 0} />
            <FreqMeter label="High" colorKey="high" level={syncEnabled ? bandLevels.high : 0} />
          </div>
        </div>

        {/* Audio Mappings */}
        <div style={{ marginBottom: 4 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              marginBottom: 6,
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-muted)',
                flex: 1,
              }}
            >
              Mappings ({mappings.length})
            </span>
            <button className="btn" onClick={addMapping} style={{ fontSize: 11, padding: '3px 8px' }}>
              + Add
            </button>
          </div>

          {mappings.length === 0 && (
            <div
              style={{
                textAlign: 'center',
                color: 'var(--text-light)',
                fontSize: 12,
                padding: '12px 0',
                border: '1px dashed var(--border)',
                borderRadius: 'var(--radius)',
              }}
            >
              No mappings. Click + Add to create one.
            </div>
          )}

          {mappings.map((m) => (
            <MappingRow
              key={m.id}
              mapping={m}
              onUpdate={(patch) => updateMapping(m.id, patch)}
              onRemove={() => removeMapping(m.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export default AudioPanel;
