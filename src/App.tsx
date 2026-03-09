import React, { useRef, useState, useCallback, useEffect } from 'react';
import { AssetBrowser } from './components/AssetBrowser';
import { Viewer } from './components/Viewer';
import { ParameterPanel } from './components/ParameterPanel';
import { PresetPanel } from './components/PresetPanel';
import { DebugPanel } from './components/DebugPanel';
import { AudioPanel } from './components/AudioPanel';
import { Timeline } from './components/Timeline';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useProjectStore } from './store/useProjectStore';
import { RenderEngine } from './engine/RenderEngine';
import { Project } from './types';
// electron global types loaded via src/types/electron.d.ts

interface Toast { id: string; msg: string; type: 'info' | 'success' | 'error' }
interface ExportProgress { current: number; total: number }

export const App: React.FC = () => {
  const {
    project, newProject, loadProject, setProjectName,
    undo, redo, canUndo, canRedo,
    rightPanelTab, setRightPanelTab,
    bottomPanelMode, setBottomPanelMode,
    audioEnabled, setAudioEnabled,
  } = useProjectStore();
  const [editingName, setEditingName] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [showAudioPanel, setShowAudioPanel] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const addToast = useCallback((msg: string, type: Toast['type'] = 'info') => {
    const id = crypto.randomUUID();
    setToasts((t) => [...t, { id, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (canUndo()) { undo(); addToast('元に戻した', 'info'); }
      } else if ((e.key === 'z' && e.shiftKey) || e.key === 'y') {
        e.preventDefault();
        if (canRedo()) { redo(); addToast('やり直した', 'info'); }
      } else if (e.key === 's') {
        e.preventDefault();
        handleSaveProject();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canUndo, canRedo, undo, redo]);

  const handleNewProject = () => {
    if (project.assets.length > 0 && !window.confirm('現在のプロジェクトを破棄して新規作成しますか？')) return;
    newProject();
    addToast('新規プロジェクトを作成しました', 'info');
  };

  const handleSaveProject = async () => {
    const path = await window.electronAPI.saveFile(
      [{ name: 'VAC プロジェクト', extensions: ['vac'] }],
      `${project.name}.vac`
    );
    if (!path) return;
    const json = JSON.stringify(project, null, 2);
    const res = await window.electronAPI.writeText(path, json);
    if (res.ok) addToast('保存しました', 'success');
    else addToast('保存に失敗しました', 'error');
  };

  const handleOpenProject = async () => {
    const paths = await window.electronAPI.openFiles([{ name: 'VAC プロジェクト', extensions: ['vac'] }]);
    if (paths.length === 0) return;
    const res = await window.electronAPI.readText(paths[0]);
    if (!res.ok) { addToast('読み込み失敗', 'error'); return; }
    try {
      const p: Project = JSON.parse(res.text);
      loadProject(p);
      addToast(`"${p.name}" を読み込みました`, 'success');
    } catch {
      addToast('プロジェクトファイルが無効です', 'error');
    }
  };

  const handleExport = useCallback(async () => {
    const { project } = useProjectStore.getState();
    const assets = project.assets.filter((a) => a.enabled);
    if (assets.length === 0) { addToast('素材がありません', 'error'); return; }

    const outputPath = await window.electronAPI.saveFile(
      [{ name: '動画ファイル', extensions: ['mp4'] }],
      `${project.name}_export.mp4`
    );
    if (!outputPath) return;

    const { renderSettings } = project;
    const engine = new RenderEngine(renderSettings);

    addToast('書き出し準備中...', 'info');

    await engine.preload(assets);
    const segments = engine.buildSegments(assets, project.transitions);
    const totalFrames = segments.reduce((acc, s) => acc + (s.endFrame - s.startFrame), 0);

    if (totalFrames === 0) { addToast('フレームが0です', 'error'); return; }

    const canvas = document.createElement('canvas');
    canvas.width = renderSettings.width;
    canvas.height = renderSettings.height;

    const frames: string[] = [];
    setExportProgress({ current: 0, total: totalFrames });

    const BATCH = 10;
    for (let f = 0; f < totalFrames; f++) {
      engine.renderFrame(f, assets, project.transitions, segments, canvas);
      frames.push(canvas.toDataURL('image/png'));
      if (f % BATCH === 0) {
        setExportProgress({ current: f, total: totalFrames });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    setExportProgress({ current: totalFrames, total: totalFrames });
    addToast('フレームをFFmpegで合成中...', 'info');

    const result = await window.electronAPI.exportVideo(frames, outputPath, renderSettings.fps);
    setExportProgress(null);

    if (result.ok) {
      addToast('書き出し完了！', 'success');
      window.electronAPI.openInFinder(outputPath);
    } else {
      addToast(`書き出し失敗: ${result.error}`, 'error');
    }
  }, [addToast]);

  return (
    <div className="app-shell">
      {/* Titlebar */}
      <div className="titlebar">
        <div className="titlebar-actions">
          <button className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={handleNewProject}>新規</button>
          <button className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={handleOpenProject}>開く</button>
          <button className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={handleSaveProject}>保存</button>
          <div style={{ width: 1, height: 16, background: 'var(--border)', margin: '0 4px' }} />
          <button
            className="btn"
            style={{ fontSize: 11, padding: '2px 6px', opacity: canUndo() ? 1 : 0.35 }}
            onClick={() => { if (canUndo()) { undo(); addToast('元に戻した', 'info'); } }}
            title="元に戻す (⌘Z)"
          >↩</button>
          <button
            className="btn"
            style={{ fontSize: 11, padding: '2px 6px', opacity: canRedo() ? 1 : 0.35 }}
            onClick={() => { if (canRedo()) { redo(); addToast('やり直した', 'info'); } }}
            title="やり直す (⌘⇧Z)"
          >↪</button>
        </div>

        {editingName ? (
          <input
            ref={nameInputRef}
            type="text"
            value={project.name}
            onChange={(e) => setProjectName(e.target.value)}
            onBlur={() => setEditingName(false)}
            onKeyDown={(e) => { if (e.key === 'Enter') setEditingName(false); }}
            style={{ flex: 1, textAlign: 'center', border: '1px solid var(--accent)', borderRadius: 4, fontSize: 13, padding: '1px 6px', fontWeight: 500 }}
            autoFocus
          />
        ) : (
          <div className="titlebar-title" onDoubleClick={() => setEditingName(true)} title="ダブルクリックで編集">
            {project.name}
          </div>
        )}

        <div className="titlebar-actions">
          <button
            className={`btn${showAudioPanel ? ' btn-primary' : ''}`}
            style={{ fontSize: 11, padding: '2px 8px' }}
            onClick={() => setShowAudioPanel((v) => !v)}
            title="オーディオパネル"
          >♪ Audio</button>
          <button
            className="btn btn-primary"
            style={{ fontSize: 11, padding: '2px 10px' }}
            onClick={handleExport}
            disabled={!!exportProgress}
          >
            {exportProgress ? `書き出し中 ${Math.round((exportProgress.current / exportProgress.total) * 100)}%` : '書き出し'}
          </button>
        </div>
      </div>

      {/* Audio Panel (collapsible) */}
      {showAudioPanel && (
        <div style={{ borderBottom: '1px solid var(--border)', maxHeight: 200, overflow: 'auto' }}>
          <ErrorBoundary>
            <AudioPanel />
          </ErrorBoundary>
        </div>
      )}

      {/* Main layout */}
      <div className="main-layout">
        <div className="left-panel">
          <ErrorBoundary>
            <AssetBrowser />
          </ErrorBoundary>
        </div>

        <div className="center-panel">
          <ErrorBoundary>
            <Viewer />
          </ErrorBoundary>
          <div className="bottom-panel">
            {/* Bottom panel mode switcher */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderBottom: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
              <button
                className={`btn${bottomPanelMode === 'timeline' ? ' btn-primary' : ''}`}
                style={{ fontSize: 10, padding: '2px 8px' }}
                onClick={() => setBottomPanelMode('timeline')}
              >タイムライン</button>
            </div>
            <ErrorBoundary>
              <Timeline />
            </ErrorBoundary>
          </div>
        </div>

        <div className="right-panel">
          {/* Right panel tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
            {(['params', 'presets', 'debug'] as const).map((tab) => (
              <button
                key={tab}
                className={`tab-btn${rightPanelTab === tab ? ' active' : ''}`}
                onClick={() => setRightPanelTab(tab)}
                style={{ flex: 1, fontSize: 11, padding: '6px 4px', border: 'none', background: 'transparent', cursor: 'pointer', borderBottom: rightPanelTab === tab ? '2px solid var(--accent)' : '2px solid transparent', color: rightPanelTab === tab ? 'var(--accent)' : 'var(--text-muted)', fontWeight: rightPanelTab === tab ? 600 : 400 }}
              >
                {tab === 'params' ? 'パラメータ' : tab === 'presets' ? 'プリセット' : 'デバッグ'}
              </button>
            ))}
          </div>
          <div style={{ flex: 1, overflow: 'auto' }}>
            <ErrorBoundary>
              {rightPanelTab === 'params' && <ParameterPanel />}
              {rightPanelTab === 'presets' && <PresetPanel />}
              {rightPanelTab === 'debug' && <DebugPanel />}
            </ErrorBoundary>
          </div>
        </div>
      </div>

      {/* Export progress bar */}
      {exportProgress && (
        <div className="export-progress">
          <div className="spinner" />
          <div>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>書き出し中...</div>
            <div className="progress-bar-wrap">
              <div
                className="progress-bar"
                style={{ width: `${Math.round((exportProgress.current / exportProgress.total) * 100)}%` }}
              />
            </div>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {exportProgress.current} / {exportProgress.total}
          </span>
        </div>
      )}

      {/* Toasts */}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.type === 'success' && '✓ '}
            {t.type === 'error' && '✕ '}
            {t.type === 'info' && '• '}
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
};
