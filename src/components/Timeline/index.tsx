import React, { useRef, useEffect, useState } from 'react';
import { useProjectStore } from '../../store/useProjectStore';

const CLIP_PX_PER_FRAME = 2.5;
const TRANSITION_MIN_W = 60;
const CLIP_MIN_W = 80;

const EFFECT_ICONS: Record<string, string> = {
  none: '',
  particle_morph: '✦',
  flow_field: '〜',
  oil_water: '💧',
  mosaic_drift: '▦',
  liquid_lighting: '✨',
};

const TRANSITION_ICONS: Record<string, string> = {
  crossfade: '⟷',
  particle_morph: '✦',
  liquid_morph: '~',
  parallax: '↔',
};

export const Timeline: React.FC = () => {
  const {
    project, selectedAssetId, setSelectedAsset, playbackFrame, setPlaybackFrame,
    setIsPlaying, updateEffectClip, rebuildTransitions,
  } = useProjectStore();
  const trackRef = useRef<HTMLDivElement>(null);
  const [playheadX, setPlayheadX] = useState(0);

  const assets = project.assets.filter((a) => a.enabled);

  // Build segments for display
  type Seg =
    | { kind: 'clip'; assetId: string; name: string; effect: string; frames: number; thumb: string }
    | { kind: 'transition'; id: string; type: string; frames: number };

  const segments: Seg[] = [];
  for (let i = 0; i < assets.length; i++) {
    const a = assets[i];
    const dur = a.effectClip.endFrame - a.effectClip.startFrame;
    segments.push({ kind: 'clip', assetId: a.assetId, name: a.name, effect: a.effectClip.effectType, frames: dur, thumb: a.thumbnail });
    if (i < assets.length - 1) {
      const t = project.transitions.find((tr) => tr.sourceAssetId === a.assetId && tr.targetAssetId === assets[i + 1].assetId);
      if (t) {
        segments.push({ kind: 'transition', id: t.id, type: t.transitionType, frames: t.durationFrames });
      }
    }
  }

  // Compute total frames for playhead
  const totalFrames = segments.reduce((acc, s) => acc + s.frames, 0);
  useEffect(() => {
    const totalPx = segments.reduce((acc, s) => {
      if (s.kind === 'clip') return acc + Math.max(CLIP_MIN_W, s.frames * CLIP_PX_PER_FRAME);
      return acc + Math.max(TRANSITION_MIN_W, s.frames * CLIP_PX_PER_FRAME);
    }, 0);
    const ratio = totalFrames > 0 ? playbackFrame / totalFrames : 0;
    setPlayheadX(ratio * totalPx + 12); // 12 = left padding
  }, [playbackFrame, segments, totalFrames]);

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - 12;
    const totalPx = segments.reduce((acc, s) => {
      if (s.kind === 'clip') return acc + Math.max(CLIP_MIN_W, s.frames * CLIP_PX_PER_FRAME);
      return acc + Math.max(TRANSITION_MIN_W, s.frames * CLIP_PX_PER_FRAME);
    }, 0);
    const ratio = Math.max(0, Math.min(1, x / totalPx));
    setPlaybackFrame(Math.floor(ratio * totalFrames));
    setIsPlaying(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="panel-header">
        <h3>タイムライン</h3>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {assets.length} 素材 · {totalFrames} フレーム
        </span>
        <button
          className="btn"
          style={{ fontSize: 11, padding: '3px 8px', marginLeft: 'auto' }}
          onClick={rebuildTransitions}
          title="遷移を再構築"
        >
          🔄 遷移再構築
        </button>
      </div>

      <div className="timeline-scroll" onClick={handleTrackClick}>
        <div className="timeline-track" ref={trackRef} style={{ position: 'relative' }}>
          {/* Playhead */}
          {totalFrames > 0 && (
            <div className="timeline-playhead" style={{ left: playheadX }} />
          )}

          {segments.length === 0 && (
            <div style={{ color: 'var(--text-light)', fontSize: 12, padding: '0 16px' }}>
              素材を追加するとタイムラインが表示されます
            </div>
          )}

          {segments.map((seg, i) => {
            if (seg.kind === 'clip') {
              const w = Math.max(CLIP_MIN_W, seg.frames * CLIP_PX_PER_FRAME);
              const isSelected = selectedAssetId === seg.assetId;
              return (
                <div
                  key={`clip-${seg.assetId}`}
                  className={`timeline-clip timeline-clip-img${isSelected ? ' selected' : ''}`}
                  style={{ width: w }}
                  onClick={(e) => { e.stopPropagation(); setSelectedAsset(seg.assetId); }}
                >
                  <img src={seg.thumb} className="timeline-clip-thumb" alt="" />
                  <div className="timeline-clip-name" style={{ position: 'relative', zIndex: 1 }}>
                    {seg.name.replace(/\.[^.]+$/, '')}
                  </div>
                  <div className="timeline-clip-effect" style={{ position: 'relative', zIndex: 1 }}>
                    {EFFECT_ICONS[seg.effect] || ''} {seg.effect !== 'none' ? seg.effect.replace('_', ' ') : ''}
                  </div>
                  <div style={{ position: 'relative', zIndex: 1, marginTop: 'auto', fontSize: 9, color: '#4a7aac' }}>
                    {seg.frames}F
                  </div>

                  {/* Resize handle */}
                  <div
                    style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 6, cursor: 'ew-resize', zIndex: 5 }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      const startX = e.clientX;
                      const startFrames = seg.frames;
                      const onMove = (me: MouseEvent) => {
                        const delta = Math.round((me.clientX - startX) / CLIP_PX_PER_FRAME);
                        const newEnd = Math.max(10, startFrames + delta);
                        const asset = project.assets.find((a) => a.assetId === seg.assetId);
                        if (asset) {
                          updateEffectClip(seg.assetId, { endFrame: asset.effectClip.startFrame + newEnd });
                        }
                      };
                      const onUp = () => {
                        window.removeEventListener('mousemove', onMove);
                        window.removeEventListener('mouseup', onUp);
                      };
                      window.addEventListener('mousemove', onMove);
                      window.addEventListener('mouseup', onUp);
                    }}
                  >
                    <div style={{ width: 2, height: '60%', background: 'rgba(255,255,255,0.5)', margin: '20% auto', borderRadius: 1 }} />
                  </div>
                </div>
              );
            } else {
              const t = project.transitions.find((tr) => tr.id === seg.id);
              const w = Math.max(TRANSITION_MIN_W, seg.frames * CLIP_PX_PER_FRAME);
              return (
                <div
                  key={`trans-${seg.id}`}
                  className="timeline-transition"
                  style={{ width: w }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="timeline-transition-gradient" style={{ width: '100%', height: '100%' }}>
                    <div>
                      <div>{TRANSITION_ICONS[seg.type] || '⟷'}</div>
                      <div>{seg.type.replace('_', ' ')}</div>
                      <div style={{ fontSize: 8, marginTop: 2 }}>{seg.frames}F</div>
                    </div>
                  </div>
                </div>
              );
            }
          })}
        </div>
      </div>
    </div>
  );
};
