import React, { useRef, useState, useCallback } from 'react';
import { useProjectStore } from '../../store/useProjectStore';
import { Asset, defaultEffectClip } from '../../types';

function fileToBase64(path: string, mime: string, data: string): string {
  return `data:${mime};base64,${data}`;
}

async function createThumbnail(dataUrl: string, maxSize = 200): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function getImageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.width, h: img.height });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = dataUrl;
  });
}

const SUPPORTED_IMAGES: Electron.FileFilter[] = [
  { name: '画像ファイル', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'tif'] },
];

export const AssetBrowser: React.FC = () => {
  const {
    project, selectedAssetId, addAsset, removeAsset, reorderAssets,
    setSelectedAsset, toggleAssetEnabled, rebuildTransitions,
    leftPanelTab, setLeftPanelTab,
  } = useProjectStore();
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [segmenting, setSegmenting] = useState<string | null>(null);
  const dragItem = useRef<number | null>(null);
  const dragOverItem = useRef<number | null>(null);

  const loadFiles = useCallback(async (paths: string[]) => {
    setLoading(true);
    for (const path of paths) {
      const res = await window.electronAPI.readFile(path);
      if (!res.ok) continue;
      const dataUrl = fileToBase64(path, res.mime, res.data);
      const thumb = await createThumbnail(dataUrl);
      const { w, h } = await getImageSize(dataUrl);
      const id = crypto.randomUUID();
      const asset: Asset = {
        assetId: id,
        type: 'image',
        path,
        name: path.split('/').pop() ?? path,
        thumbnail: thumb,
        width: w,
        height: h,
        maskData: null,
        depthData: null,
        effectClip: defaultEffectClip(id),
        maskParams: {
          maskThreshold: 0.5,
          feather: 0,
          expand: 0,
          contract: 0,
          invert: false,
          depthGateNear: 0,
          depthGateFar: 1,
        },
        enabled: true,
        tags: [],
        analysisResult: null,
      };
      addAsset(asset);
    }
    rebuildTransitions();
    setLoading(false);
  }, [addAsset, rebuildTransitions]);

  const handlePickFiles = async () => {
    const paths = await window.electronAPI.openFiles(SUPPORTED_IMAGES);
    if (paths.length > 0) loadFiles(paths);
  };

  const handleDropZone = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    const paths = files.map((f) => (f as unknown as { path: string }).path).filter(Boolean);
    if (paths.length > 0) loadFiles(paths);
  };

  const handleSegment = async (asset: Asset) => {
    setSegmenting(asset.assetId);
    try {
      const res = await window.electronAPI.segmentImage(asset.thumbnail);
      if (res.ok && res.result?.mask) {
        const { updateAsset } = useProjectStore.getState();
        updateAsset(asset.assetId, { maskData: res.result.mask });
      }
    } finally {
      setSegmenting(null);
    }
  };

  const handleDragStart = (i: number) => { dragItem.current = i; };
  const handleDragEnter = (i: number) => { dragOverItem.current = i; };
  const handleDragEnd = () => {
    if (dragItem.current !== null && dragOverItem.current !== null && dragItem.current !== dragOverItem.current) {
      reorderAssets(dragItem.current, dragOverItem.current);
      rebuildTransitions();
    }
    dragItem.current = null;
    dragOverItem.current = null;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Left panel tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
        {(['assets', 'layers'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setLeftPanelTab(tab)}
            style={{
              flex: 1, fontSize: 11, padding: '6px 4px', border: 'none', background: 'transparent',
              cursor: 'pointer',
              borderBottom: leftPanelTab === tab ? '2px solid var(--accent)' : '2px solid transparent',
              color: leftPanelTab === tab ? 'var(--accent)' : 'var(--text-muted)',
              fontWeight: leftPanelTab === tab ? 600 : 400,
            }}
          >
            {tab === 'assets' ? '素材' : 'レイヤー'}
          </button>
        ))}
      </div>

      {leftPanelTab === 'assets' && (
        <>
          <div className="panel-header">
            <h3>素材</h3>
            {loading && <div className="spinner" />}
            <button className="btn" style={{ fontSize: 11, padding: '3px 8px' }} onClick={handlePickFiles}>
              + 追加
            </button>
          </div>

          <div className="asset-list">
            {project.assets.length === 0 && (
              <div className="empty-state">
                <div className="empty-state-icon">🖼</div>
                <div>画像をドロップ<br />または追加ボタンで選択</div>
              </div>
            )}

            {project.assets.map((asset, i) => (
              <div
                key={asset.assetId}
                className={`asset-item${selectedAssetId === asset.assetId ? ' selected' : ''}${!asset.enabled ? ' disabled' : ''}`}
                draggable
                onClick={() => setSelectedAsset(asset.assetId)}
                onDragStart={() => handleDragStart(i)}
                onDragEnter={() => handleDragEnter(i)}
                onDragEnd={handleDragEnd}
                onDragOver={(e) => e.preventDefault()}
              >
                <img src={asset.thumbnail} alt={asset.name} className="asset-thumb" />
                <div className="asset-info">
                  <div className="asset-name">{asset.name}</div>
                  <div className="asset-meta">{asset.width}x{asset.height}</div>
                  <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginTop: 2 }}>
                    {asset.maskData && <span className="tag">マスク</span>}
                    {asset.depthData && <span className="tag">深度</span>}
                    {asset.analysisResult && <span className="tag">解析済</span>}
                    {(asset.tags ?? []).map((tag) => (
                      <span key={tag} className="tag">{tag}</span>
                    ))}
                  </div>
                </div>
                <div className="asset-actions">
                  <button
                    className="btn-icon"
                    title="被写体抽出"
                    onClick={(e) => { e.stopPropagation(); handleSegment(asset); }}
                    disabled={segmenting === asset.assetId}
                  >
                    {segmenting === asset.assetId ? <span className="spinner" style={{ width: 12, height: 12 }} /> : '✂'}
                  </button>
                  <button
                    className="btn-icon"
                    title={asset.enabled ? '無効にする' : '有効にする'}
                    onClick={(e) => { e.stopPropagation(); toggleAssetEnabled(asset.assetId); rebuildTransitions(); }}
                  >
                    {asset.enabled ? '◉' : '○'}
                  </button>
                  <button
                    className="btn-icon"
                    title="削除"
                    onClick={(e) => { e.stopPropagation(); removeAsset(asset.assetId); rebuildTransitions(); }}
                    style={{ color: 'var(--danger)' }}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div
            className={`drop-zone${dragOver ? ' drag-over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDropZone}
            onClick={handlePickFiles}
          >
            ドロップで追加
          </div>
        </>
      )}

      {leftPanelTab === 'layers' && (
        <div style={{ padding: 12 }}>
          <div className="panel-header">
            <h3>レイヤー順序</h3>
          </div>
          {project.assets.length === 0 ? (
            <div className="empty-state">
              <div>素材を追加してください</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {[...project.assets].reverse().map((asset, ri) => {
                const i = project.assets.length - 1 - ri;
                return (
                  <div
                    key={asset.assetId}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px',
                      background: selectedAssetId === asset.assetId ? 'var(--accent-light)' : 'var(--bg-card)',
                      border: `1px solid ${selectedAssetId === asset.assetId ? 'var(--accent)' : 'var(--border)'}`,
                      borderRadius: 6, cursor: 'pointer', opacity: asset.enabled ? 1 : 0.45,
                    }}
                    onClick={() => setSelectedAsset(asset.assetId)}
                    draggable
                    onDragStart={() => handleDragStart(i)}
                    onDragEnter={() => handleDragEnter(i)}
                    onDragEnd={handleDragEnd}
                    onDragOver={(e) => e.preventDefault()}
                  >
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', minWidth: 16 }}>{i + 1}</span>
                    <img src={asset.thumbnail} alt={asset.name} style={{ width: 28, height: 28, objectFit: 'cover', borderRadius: 3 }} />
                    <span style={{ fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{asset.name}</span>
                    <button
                      className="btn-icon"
                      style={{ fontSize: 10 }}
                      onClick={(e) => { e.stopPropagation(); toggleAssetEnabled(asset.assetId); rebuildTransitions(); }}
                    >
                      {asset.enabled ? '◉' : '○'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
