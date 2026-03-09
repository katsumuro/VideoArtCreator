import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useProjectStore } from '../../store/useProjectStore';
import { RenderEngine } from '../../engine/RenderEngine';

let renderEngine: RenderEngine | null = null;
let animFrameId = 0;

export const Viewer: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const {
    project, playbackFrame, isPlaying, setPlaybackFrame, setIsPlaying,
    showMaskOverlay, selectedAssetId, computeTotalFrames,
  } = useProjectStore();

  const [totalFrames, setTotalFrames] = useState(1);
  const [preloaded, setPreloaded] = useState(false);
  const [isRendering, setIsRendering] = useState(false);

  const settings = project.renderSettings;

  // Initialize or update render engine
  useEffect(() => {
    if (!renderEngine) {
      renderEngine = new RenderEngine(settings);
    } else {
      renderEngine.updateSettings(settings);
    }
  }, [settings.width, settings.height, settings.fps]);

  // Preload images when assets change
  useEffect(() => {
    setPreloaded(false);
    computeTotalFrames();
    const assets = project.assets.filter((a) => a.enabled);
    if (assets.length === 0) { setPreloaded(true); return; }

    renderEngine!.clearCache();

    // Preload using thumbnail data URLs
    const preloadAssets = assets.map((a) => ({
      ...a,
      thumbnail: a.thumbnail, // full data URL
    }));

    setIsRendering(true);
    renderEngine!.preload(preloadAssets).then(() => {
      setPreloaded(true);
      setIsRendering(false);
      computeTotalFrames();
    });
  }, [project.assets, project.transitions]);

  // Compute total frames
  useEffect(() => {
    if (!preloaded) return;
    const assets = project.assets.filter((a) => a.enabled);
    let total = 0;
    for (const a of assets) total += a.effectClip.endFrame - a.effectClip.startFrame;
    for (const t of project.transitions) total += t.durationFrames;
    setTotalFrames(Math.max(1, total));
  }, [preloaded, project.assets, project.transitions]);

  // Render current frame
  const renderCurrentFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preloaded || !renderEngine) return;

    const assets = project.assets.filter((a) => a.enabled);
    if (assets.length === 0) {
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#666';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('素材を追加してください', canvas.width / 2, canvas.height / 2);
      return;
    }

    const segments = renderEngine.buildSegments(assets, project.transitions);
    renderEngine.renderFrame(playbackFrame, assets, project.transitions, segments, canvas);

    // Mask overlay
    if (showMaskOverlay && selectedAssetId) {
      const asset = project.assets.find((a) => a.assetId === selectedAssetId);
      if (asset?.maskData) {
        const ctx = canvas.getContext('2d')!;
        const img = new Image();
        img.onload = () => {
          ctx.save();
          ctx.globalAlpha = 0.4;
          ctx.globalCompositeOperation = 'source-over';
          // Draw mask in magenta
          const tmp = document.createElement('canvas');
          tmp.width = canvas.width; tmp.height = canvas.height;
          const tCtx = tmp.getContext('2d')!;
          tCtx.drawImage(img, 0, 0, tmp.width, tmp.height);
          const id = tCtx.getImageData(0, 0, tmp.width, tmp.height);
          for (let i = 0; i < id.data.length; i += 4) {
            const a = id.data[i + 3];
            if (a > 128) {
              id.data[i] = 255; id.data[i + 1] = 0; id.data[i + 2] = 200;
            } else {
              id.data[i + 3] = 0;
            }
          }
          tCtx.putImageData(id, 0, 0);
          ctx.drawImage(tmp, 0, 0);
          ctx.restore();
        };
        img.src = asset.maskData;
      }
    }
  }, [playbackFrame, preloaded, project, showMaskOverlay, selectedAssetId]);

  useEffect(() => {
    renderCurrentFrame();
  }, [renderCurrentFrame]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying) {
      cancelAnimationFrame(animFrameId);
      return;
    }
    let last = performance.now();
    const fps = settings.fps;
    let currentFrame = playbackFrame;
    const loop = (now: number) => {
      if (now - last >= 1000 / fps) {
        last = now;
        currentFrame += 1;
        if (currentFrame >= totalFrames) {
          setIsPlaying(false);
          setPlaybackFrame(0);
          return;
        }
        setPlaybackFrame(currentFrame);
      }
      animFrameId = requestAnimationFrame(loop);
    };
    animFrameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animFrameId);
  }, [isPlaying, totalFrames, settings.fps]);

  // Canvas display size (fit container)
  const [displaySize, setDisplaySize] = useState({ w: 960, h: 540 });
  useEffect(() => {
    const obs = new ResizeObserver(() => {
      if (!wrapRef.current) return;
      const { width, height } = wrapRef.current.getBoundingClientRect();
      const aspect = settings.width / settings.height;
      let w = width - 24;
      let h = w / aspect;
      if (h > height - 24) { h = height - 24; w = h * aspect; }
      setDisplaySize({ w: Math.floor(w), h: Math.floor(h) });
    });
    if (wrapRef.current) obs.observe(wrapRef.current);
    return () => obs.disconnect();
  }, [settings.width, settings.height]);

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPlaybackFrame(Number(e.target.value));
    setIsPlaying(false);
  };

  const formatFrame = (f: number) => {
    const secs = f / settings.fps;
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = Math.floor(secs % 60).toString().padStart(2, '0');
    const fr = (f % settings.fps).toString().padStart(2, '0');
    return `${m}:${s}:${fr}`;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="viewer-wrap" ref={wrapRef}>
        {isRendering && (
          <div style={{ position: 'absolute', top: 8, right: 8, zIndex: 5, display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.9)', padding: '4px 8px', borderRadius: 6, fontSize: 12, color: '#666' }}>
            <div className="spinner" style={{ width: 12, height: 12 }} />
            読み込み中...
          </div>
        )}
        <div className="viewer-canvas-wrap checkerboard">
          <canvas
            ref={canvasRef}
            width={settings.width}
            height={settings.height}
            style={{ width: displaySize.w, height: displaySize.h }}
          />
        </div>
      </div>

      <div className="viewer-controls">
        <button
          className="btn-icon"
          onClick={() => { setPlaybackFrame(0); setIsPlaying(false); }}
          title="先頭へ"
          style={{ fontSize: 14 }}
        >⏮</button>
        <button
          className="btn-icon"
          onClick={() => setIsPlaying(!isPlaying)}
          title={isPlaying ? '一時停止' : '再生'}
          style={{ fontSize: 14 }}
        >
          {isPlaying ? '⏸' : '▶'}
        </button>
        <button
          className="btn-icon"
          onClick={() => { setPlaybackFrame(Math.max(0, playbackFrame - 1)); setIsPlaying(false); }}
          title="1フレーム戻る"
          style={{ fontSize: 11 }}
        >◀</button>
        <button
          className="btn-icon"
          onClick={() => { setPlaybackFrame(Math.min(totalFrames - 1, playbackFrame + 1)); setIsPlaying(false); }}
          title="1フレーム進む"
          style={{ fontSize: 11 }}
        >▶</button>

        <input
          type="range"
          className="viewer-scrubber"
          min={0}
          max={totalFrames - 1}
          value={playbackFrame}
          onChange={handleScrub}
          style={{ flex: 1 }}
        />

        <span className="frame-counter">
          {formatFrame(playbackFrame)} / {formatFrame(totalFrames - 1)}
        </span>

        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {settings.width}×{settings.height} · {settings.fps}fps
        </span>
      </div>
    </div>
  );
};
