import React, { useState, useCallback } from 'react';
import { useProjectStore } from '../../store/useProjectStore';

// ─── Types ────────────────────────────────────────────────────────────────────

export type PresetCategory =
  | 'particle'
  | 'flow'
  | 'oilwater'
  | 'glow'
  | 'colorgrade'
  | 'transition'
  | 'camera';

export interface EffectPreset {
  id: string;
  name: string;
  category: PresetCategory;
  effectType: string;
  params: Record<string, unknown>;
  createdAt: string;
  builtin?: boolean;
}

// ─── Built-in presets ─────────────────────────────────────────────────────────

const BUILTIN_PRESETS: EffectPreset[] = [
  {
    id: 'builtin-electric-neon',
    name: 'Electric Neon',
    category: 'glow',
    effectType: 'glow_neon',
    params: { emissionColor: '#00FFFF', intensity: 1.8, glowWidth: 8, bloom: 0.9 },
    createdAt: '2025-01-01T00:00:00Z',
    builtin: true,
  },
  {
    id: 'builtin-dreamy-particles',
    name: 'Dreamy Particles',
    category: 'particle',
    effectType: 'particle_morph',
    params: { turbulence: 0.85, velocity: 0.4, colorBlend: 0.9, particleCount: 50000 },
    createdAt: '2025-01-01T00:00:00Z',
    builtin: true,
  },
  {
    id: 'builtin-oil-slick',
    name: 'Oil Slick',
    category: 'oilwater',
    effectType: 'oil_water',
    params: { phaseSeparation: 0.95, blobScale: 1.4, wobble: 0.7, rainbowColors: true },
    createdAt: '2025-01-01T00:00:00Z',
    builtin: true,
  },
  {
    id: 'builtin-slow-drift',
    name: 'Slow Drift',
    category: 'flow',
    effectType: 'flow_field',
    params: { frequency: 0.6, forceStrength: 0.3, zSpeed: 0.15, twist: 0.1 },
    createdAt: '2025-01-01T00:00:00Z',
    builtin: true,
  },
  {
    id: 'builtin-film-noir',
    name: 'Film Noir',
    category: 'colorgrade',
    effectType: 'color_grade',
    params: { contrast: 1.7, saturation: 0.1, brightness: 0.85, vignette: 0.6 },
    createdAt: '2025-01-01T00:00:00Z',
    builtin: true,
  },
  {
    id: 'builtin-mosaic-grid',
    name: 'Mosaic Grid',
    category: 'particle',
    effectType: 'mosaic_drift',
    params: { tileSize: 64, displacement: 40, opacity: 0.95, snap: true },
    createdAt: '2025-01-01T00:00:00Z',
    builtin: true,
  },
  {
    id: 'builtin-trail-ghost',
    name: 'Trail Ghost',
    category: 'transition',
    effectType: 'trail_echo',
    params: { trailLength: 40, opacity: 0.6, blur: 4, fadeSpeed: 0.05 },
    createdAt: '2025-01-01T00:00:00Z',
    builtin: true,
  },
  {
    id: 'builtin-liquid-light',
    name: 'Liquid Light',
    category: 'glow',
    effectType: 'liquid_lighting',
    params: { edgeThreshold: 0.2, glowWidth: 8, flowSpeed: 1.8, trailLength: 20 },
    createdAt: '2025-01-01T00:00:00Z',
    builtin: true,
  },
];

// ─── Constants ────────────────────────────────────────────────────────────────

const CATEGORY_TABS: Array<{ key: PresetCategory | 'all'; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'particle', label: 'Particle' },
  { key: 'glow', label: 'Glow' },
  { key: 'flow', label: 'Flow' },
  { key: 'camera', label: 'Camera' },
];

const CATEGORY_COLORS: Record<PresetCategory, string> = {
  particle: '#7B2FBE',
  flow: '#0066FF',
  oilwater: '#00ACC1',
  glow: '#FF9800',
  colorgrade: '#9E9E9E',
  transition: '#00C853',
  camera: '#F44336',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

interface PresetItemProps {
  preset: EffectPreset;
  onApply: () => void;
  onDelete: (() => void) | null;
}

const PresetItem: React.FC<PresetItemProps> = ({ preset, onApply, onDelete }) => {
  const color = CATEGORY_COLORS[preset.category] ?? 'var(--accent)';
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 8px',
        borderRadius: 'var(--radius)',
        background: 'var(--surface2)',
        border: '1px solid var(--border)',
        marginBottom: 4,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--text)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {preset.name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
          <span
            className="tag"
            style={{
              background: `${color}22`,
              color,
              fontSize: 9,
              padding: '1px 5px',
            }}
          >
            {preset.category}
          </span>
          {preset.builtin && (
            <span style={{ fontSize: 9, color: 'var(--text-light)' }}>built-in</span>
          )}
        </div>
      </div>
      <button
        className="btn btn-primary"
        onClick={onApply}
        style={{ fontSize: 11, padding: '3px 8px' }}
      >
        Apply
      </button>
      {onDelete && (
        <button
          className="btn-icon"
          onClick={onDelete}
          title="Delete preset"
          style={{ fontSize: 12 }}
        >
          🗑
        </button>
      )}
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const PresetPanel: React.FC = () => {
  const { selectedAssetId, project, updateEffectParams } = useProjectStore();

  const [activeTab, setActiveTab] = useState<PresetCategory | 'all'>('all');
  const [userPresets, setUserPresets] = useState<EffectPreset[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');

  const selectedAsset = project.assets.find((a) => a.assetId === selectedAssetId);

  const allPresets = [...BUILTIN_PRESETS, ...userPresets];
  const filtered = activeTab === 'all'
    ? allPresets
    : allPresets.filter((p) => p.category === activeTab);

  const handleApply = useCallback(
    (preset: EffectPreset) => {
      if (!selectedAssetId) return;
      updateEffectParams(selectedAssetId, preset.params as Parameters<typeof updateEffectParams>[1]);
    },
    [selectedAssetId, updateEffectParams]
  );

  const handleSaveCurrent = () => {
    if (!selectedAsset || !newPresetName.trim()) return;

    const clip = selectedAsset.effectClip;
    const category = ((): PresetCategory => {
      switch (clip.effectType) {
        case 'particle_morph': return 'particle';
        case 'flow_field': return 'flow';
        case 'oil_water': return 'oilwater';
        case 'liquid_lighting': return 'glow';
        case 'mosaic_drift': return 'particle';
        default: return 'particle';
      }
    })();

    const preset: EffectPreset = {
      id: crypto.randomUUID(),
      name: newPresetName.trim(),
      category,
      effectType: clip.effectType,
      params: { ...clip.params },
      createdAt: new Date().toISOString(),
    };

    setUserPresets((prev) => [...prev, preset]);
    setNewPresetName('');
    setIsSaving(false);
  };

  const handleDelete = (id: string) => {
    setUserPresets((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <div className="panel-header">
        <h3>Presets</h3>
        <button
          className={`btn${selectedAsset ? ' btn-primary' : ''}`}
          onClick={() => setIsSaving(!isSaving)}
          disabled={!selectedAsset}
          style={{ fontSize: 11, padding: '3px 8px' }}
        >
          + Save Current
        </button>
      </div>

      {/* Save form */}
      {isSaving && (
        <div
          style={{
            padding: '8px 12px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--accent-light)',
            display: 'flex',
            gap: 6,
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            placeholder="Preset name..."
            value={newPresetName}
            onChange={(e) => setNewPresetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveCurrent();
              if (e.key === 'Escape') setIsSaving(false);
            }}
            autoFocus
            style={{ flex: 1, fontSize: 12 }}
          />
          <button
            className="btn btn-primary"
            onClick={handleSaveCurrent}
            disabled={!newPresetName.trim()}
            style={{ fontSize: 11, padding: '3px 8px' }}
          >
            Save
          </button>
          <button
            className="btn-icon"
            onClick={() => setIsSaving(false)}
            style={{ fontSize: 13 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Category tabs */}
      <div
        style={{
          display: 'flex',
          borderBottom: '1px solid var(--border)',
          padding: '0 8px',
          gap: 0,
          flexShrink: 0,
          overflowX: 'auto',
        }}
      >
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '6px 10px',
              fontSize: 11,
              fontWeight: activeTab === tab.key ? 600 : 400,
              color: activeTab === tab.key ? 'var(--accent)' : 'var(--text-muted)',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === tab.key ? '2px solid var(--accent)' : '2px solid transparent',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Preset list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px' }}>
        {!selectedAsset && (
          <div
            style={{
              fontSize: 11,
              color: 'var(--text-muted)',
              background: '#FFF8E1',
              border: '1px solid #FFE082',
              borderRadius: 'var(--radius)',
              padding: '6px 10px',
              marginBottom: 8,
            }}
          >
            Select an asset to apply presets.
          </div>
        )}

        {filtered.length === 0 && (
          <div className="empty-state" style={{ paddingTop: 32 }}>
            <div className="empty-state-icon">🎛</div>
            <div>No presets in this category.</div>
          </div>
        )}

        {filtered.map((preset) => (
          <PresetItem
            key={preset.id}
            preset={preset}
            onApply={() => handleApply(preset)}
            onDelete={preset.builtin ? null : () => handleDelete(preset.id)}
          />
        ))}
      </div>
    </div>
  );
};

export default PresetPanel;
