import { create } from 'zustand';
import {
  Project, Asset, TransitionClip, EffectClip, RenderSettings,
  AudioMapping, AudioAsset, EffectPreset, PluginInfo,
  defaultProject, defaultEffectClip, defaultTransition, BUILTIN_PRESETS,
} from '../types';

// ─── History for Undo/Redo ───────────────────────────────────────────────────

const MAX_HISTORY = 30;

interface HistoryEntry {
  project: Project;
  label: string;
}

interface ProjectState {
  project: Project;
  selectedAssetId: string | null;
  playbackFrame: number;
  isPlaying: boolean;
  previewQuality: 'low' | 'mid' | 'high';
  showMaskOverlay: boolean;
  showDepthOverlay: boolean;
  totalFrames: number;
  // Undo/Redo
  history: HistoryEntry[];
  historyIndex: number;
  // Audio
  audioEnabled: boolean;
  currentBands: { subBass: number; bass: number; mid: number; high: number };
  // UI state
  leftPanelTab: 'assets' | 'layers';
  rightPanelTab: 'params' | 'presets' | 'debug';
  bottomPanelMode: 'timeline' | 'nodes';

  // ── Project ──
  newProject: () => void;
  loadProject: (p: Project) => void;
  setProjectName: (name: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  pushHistory: (label: string) => void;

  // ── Assets ──
  addAsset: (asset: Asset) => void;
  removeAsset: (id: string) => void;
  reorderAssets: (from: number, to: number) => void;
  updateAsset: (id: string, patch: Partial<Asset>) => void;
  setSelectedAsset: (id: string | null) => void;
  toggleAssetEnabled: (id: string) => void;

  // ── Effects ──
  updateEffectClip: (assetId: string, patch: Partial<EffectClip>) => void;
  updateEffectParams: (assetId: string, params: Partial<EffectClip['params']>) => void;

  // ── Transitions ──
  setTransition: (t: TransitionClip) => void;
  updateTransition: (id: string, patch: Partial<TransitionClip>) => void;
  rebuildTransitions: () => void;

  // ── Render Settings ──
  setRenderSettings: (patch: Partial<RenderSettings>) => void;

  // ── Playback ──
  setPlaybackFrame: (f: number) => void;
  setIsPlaying: (v: boolean) => void;
  setPreviewQuality: (q: 'low' | 'mid' | 'high') => void;
  setShowMaskOverlay: (v: boolean) => void;
  setShowDepthOverlay: (v: boolean) => void;

  // ── Audio ──
  setAudioEnabled: (v: boolean) => void;
  setCurrentBands: (b: { subBass: number; bass: number; mid: number; high: number }) => void;
  addAudioAsset: (a: AudioAsset) => void;
  removeAudioAsset: (id: string) => void;
  addAudioMapping: (m: AudioMapping) => void;
  removeAudioMapping: (id: string) => void;
  updateAudioMapping: (id: string, patch: Partial<AudioMapping>) => void;

  // ── Presets ──
  savePreset: (preset: EffectPreset) => void;
  deletePreset: (id: string) => void;
  applyPreset: (preset: EffectPreset) => void;

  // ── Plugins ──
  addPlugin: (p: PluginInfo) => void;
  removePlugin: (id: string) => void;
  updatePlugin: (id: string, patch: Partial<PluginInfo>) => void;

  // ── UI ──
  setLeftPanelTab: (t: 'assets' | 'layers') => void;
  setRightPanelTab: (t: 'params' | 'presets' | 'debug') => void;
  setBottomPanelMode: (m: 'timeline' | 'nodes') => void;

  // ── Helpers ──
  computeTotalFrames: () => void;
}

function cloneProject(p: Project): Project {
  return JSON.parse(JSON.stringify(p)) as Project;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: defaultProject(),
  selectedAssetId: null,
  playbackFrame: 0,
  isPlaying: false,
  previewQuality: 'mid',
  showMaskOverlay: false,
  showDepthOverlay: false,
  totalFrames: 0,
  history: [],
  historyIndex: -1,
  audioEnabled: false,
  currentBands: { subBass: 0, bass: 0, mid: 0, high: 0 },
  leftPanelTab: 'assets',
  rightPanelTab: 'params',
  bottomPanelMode: 'timeline',

  // ── Undo/Redo ──

  pushHistory: (label) => {
    const { project, history, historyIndex } = get();
    const entry: HistoryEntry = { project: cloneProject(project), label };
    const trimmed = history.slice(0, historyIndex + 1);
    const newHistory = [...trimmed, entry].slice(-MAX_HISTORY);
    set({ history: newHistory, historyIndex: newHistory.length - 1 });
  },

  canUndo: () => get().historyIndex > 0,
  canRedo: () => get().historyIndex < get().history.length - 1,

  undo: () => {
    const { history, historyIndex } = get();
    if (historyIndex <= 0) return;
    const prev = history[historyIndex - 1];
    set({ project: cloneProject(prev.project), historyIndex: historyIndex - 1 });
    get().computeTotalFrames();
  },

  redo: () => {
    const { history, historyIndex } = get();
    if (historyIndex >= history.length - 1) return;
    const next = history[historyIndex + 1];
    set({ project: cloneProject(next.project), historyIndex: historyIndex + 1 });
    get().computeTotalFrames();
  },

  // ── Project ──

  newProject: () => {
    const p = defaultProject();
    set({ project: p, selectedAssetId: null, playbackFrame: 0, isPlaying: false, history: [], historyIndex: -1 });
    get().pushHistory('新規プロジェクト');
  },

  loadProject: (p) => {
    set({ project: p, selectedAssetId: null, playbackFrame: 0, history: [], historyIndex: -1 });
    get().pushHistory('プロジェクト読み込み');
    get().computeTotalFrames();
  },

  setProjectName: (name) => {
    set((s) => ({ project: { ...s.project, name, updatedAt: new Date().toISOString() } }));
  },

  // ── Assets ──

  addAsset: (asset) => {
    get().pushHistory('素材追加');
    set((s) => ({ project: { ...s.project, assets: [...s.project.assets, asset], updatedAt: new Date().toISOString() } }));
  },

  removeAsset: (id) => {
    get().pushHistory('素材削除');
    set((s) => ({
      project: {
        ...s.project,
        assets: s.project.assets.filter((a) => a.assetId !== id),
        transitions: s.project.transitions.filter((t) => t.sourceAssetId !== id && t.targetAssetId !== id),
        updatedAt: new Date().toISOString(),
      },
    }));
  },

  reorderAssets: (from, to) => {
    get().pushHistory('素材並び替え');
    set((s) => {
      const assets = [...s.project.assets];
      const [moved] = assets.splice(from, 1);
      assets.splice(to, 0, moved);
      return { project: { ...s.project, assets, updatedAt: new Date().toISOString() } };
    });
  },

  updateAsset: (id, patch) =>
    set((s) => ({
      project: {
        ...s.project,
        assets: s.project.assets.map((a) => (a.assetId === id ? { ...a, ...patch } : a)),
        updatedAt: new Date().toISOString(),
      },
    })),

  setSelectedAsset: (id) => set({ selectedAssetId: id }),

  toggleAssetEnabled: (id) => {
    get().pushHistory('素材有効/無効');
    set((s) => ({
      project: {
        ...s.project,
        assets: s.project.assets.map((a) => (a.assetId === id ? { ...a, enabled: !a.enabled } : a)),
      },
    }));
  },

  // ── Effects ──

  updateEffectClip: (assetId, patch) => {
    set((s) => ({
      project: {
        ...s.project,
        assets: s.project.assets.map((a) =>
          a.assetId === assetId ? { ...a, effectClip: { ...a.effectClip, ...patch } } : a
        ),
        updatedAt: new Date().toISOString(),
      },
    }));
  },

  updateEffectParams: (assetId, params) => {
    set((s) => ({
      project: {
        ...s.project,
        assets: s.project.assets.map((a) =>
          a.assetId === assetId
            ? { ...a, effectClip: { ...a.effectClip, params: { ...a.effectClip.params, ...params } } }
            : a
        ),
        updatedAt: new Date().toISOString(),
      },
    }));
  },

  // ── Transitions ──

  setTransition: (t) =>
    set((s) => {
      const existing = s.project.transitions.findIndex((tr) => tr.id === t.id);
      const transitions =
        existing >= 0
          ? s.project.transitions.map((tr) => (tr.id === t.id ? t : tr))
          : [...s.project.transitions, t];
      return { project: { ...s.project, transitions, updatedAt: new Date().toISOString() } };
    }),

  updateTransition: (id, patch) =>
    set((s) => ({
      project: {
        ...s.project,
        transitions: s.project.transitions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        updatedAt: new Date().toISOString(),
      },
    })),

  rebuildTransitions: () =>
    set((s) => {
      const assets = s.project.assets.filter((a) => a.enabled);
      const transitions: TransitionClip[] = [];
      for (let i = 0; i < assets.length - 1; i++) {
        const existing = s.project.transitions.find(
          (t) => t.sourceAssetId === assets[i].assetId && t.targetAssetId === assets[i + 1].assetId
        );
        if (existing) transitions.push(existing);
        else transitions.push(defaultTransition(crypto.randomUUID(), assets[i].assetId, assets[i + 1].assetId));
      }
      return { project: { ...s.project, transitions, updatedAt: new Date().toISOString() } };
    }),

  // ── Render Settings ──

  setRenderSettings: (patch) =>
    set((s) => ({
      project: { ...s.project, renderSettings: { ...s.project.renderSettings, ...patch }, updatedAt: new Date().toISOString() },
    })),

  // ── Playback ──

  setPlaybackFrame: (f) => set({ playbackFrame: f }),
  setIsPlaying: (v) => set({ isPlaying: v }),
  setPreviewQuality: (q) => set({ previewQuality: q }),
  setShowMaskOverlay: (v) => set({ showMaskOverlay: v }),
  setShowDepthOverlay: (v) => set({ showDepthOverlay: v }),

  // ── Audio ──

  setAudioEnabled: (v) => set({ audioEnabled: v }),
  setCurrentBands: (b) => set({ currentBands: b }),

  addAudioAsset: (a) =>
    set((s) => ({ project: { ...s.project, audioAssets: [...s.project.audioAssets, a] } })),

  removeAudioAsset: (id) =>
    set((s) => ({ project: { ...s.project, audioAssets: s.project.audioAssets.filter((a) => a.assetId !== id) } })),

  addAudioMapping: (m) =>
    set((s) => ({ project: { ...s.project, audioMappings: [...s.project.audioMappings, m] } })),

  removeAudioMapping: (id) =>
    set((s) => ({ project: { ...s.project, audioMappings: s.project.audioMappings.filter((m) => m.id !== id) } })),

  updateAudioMapping: (id, patch) =>
    set((s) => ({
      project: {
        ...s.project,
        audioMappings: s.project.audioMappings.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      },
    })),

  // ── Presets ──

  savePreset: (preset) =>
    set((s) => ({
      project: {
        ...s.project,
        presets: s.project.presets.some((p) => p.id === preset.id)
          ? s.project.presets.map((p) => (p.id === preset.id ? preset : p))
          : [...s.project.presets, preset],
      },
    })),

  deletePreset: (id) =>
    set((s) => ({ project: { ...s.project, presets: s.project.presets.filter((p) => p.id !== id) } })),

  applyPreset: (preset) => {
    const { selectedAssetId, updateEffectClip, updateEffectParams } = get();
    if (!selectedAssetId) return;
    get().pushHistory(`プリセット適用: ${preset.name}`);
    updateEffectClip(selectedAssetId, { effectType: preset.effectType });
    updateEffectParams(selectedAssetId, preset.params);
  },

  // ── Plugins ──

  addPlugin: (p) =>
    set((s) => ({ project: { ...s.project, plugins: [...s.project.plugins, p] } })),

  removePlugin: (id) =>
    set((s) => ({ project: { ...s.project, plugins: s.project.plugins.filter((p) => p.pluginId !== id) } })),

  updatePlugin: (id, patch) =>
    set((s) => ({
      project: {
        ...s.project,
        plugins: s.project.plugins.map((p) => (p.pluginId === id ? { ...p, ...patch } : p)),
      },
    })),

  // ── UI ──

  setLeftPanelTab: (t) => set({ leftPanelTab: t }),
  setRightPanelTab: (t) => set({ rightPanelTab: t }),
  setBottomPanelMode: (m) => set({ bottomPanelMode: m }),

  // ── Helpers ──

  computeTotalFrames: () => {
    const { project } = get();
    const assets = project.assets.filter((a) => a.enabled);
    let total = 0;
    for (const a of assets) total += a.effectClip.endFrame - a.effectClip.startFrame;
    for (const t of project.transitions) total += t.durationFrames;
    set({ totalFrames: Math.max(1, total) });
  },
}));
