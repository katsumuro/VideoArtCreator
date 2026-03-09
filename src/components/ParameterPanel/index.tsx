import React, { useState } from 'react';
import { useProjectStore } from '../../store/useProjectStore';
import { EffectType, TargetRegion, TransitionType } from '../../types';

interface AccordionProps {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  badge?: string;
}

const Accordion: React.FC<AccordionProps> = ({ title, children, defaultOpen = false, badge }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="accordion">
      <div className="accordion-header" onClick={() => setOpen(!open)}>
        <span className={`accordion-arrow${open ? ' open' : ''}`}>▶</span>
        {title}
        {badge && <span className="tag" style={{ marginLeft: 'auto', flexShrink: 0 }}>{badge}</span>}
      </div>
      {open && <div className="accordion-body">{children}</div>}
    </div>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
  digits?: number;
}

const SliderRow: React.FC<SliderRowProps> = ({ label, value, min = 0, max = 1, step = 0.01, onChange, digits = 2 }) => (
  <div className="form-row">
    <span className="form-label">{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    <input type="number" min={min} max={max} step={step} value={value.toFixed(digits)}
      onChange={(e) => onChange(Number(e.target.value))} style={{ width: 54 }} />
  </div>
);

const ToggleRow: React.FC<{ label: string; value: boolean; onChange: (v: boolean) => void }> = ({ label, value, onChange }) => (
  <div className="form-row">
    <span className="form-label">{label}</span>
    <label className="toggle">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-slider" />
    </label>
  </div>
);

const ColorRow: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <div className="form-row">
    <span className="form-label">{label}</span>
    <input type="color" value={value} onChange={(e) => onChange(e.target.value)}
      style={{ width: 36, height: 24, border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer' }} />
    <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 4 }}>{value}</span>
  </div>
);

const EFFECT_LABELS: Record<EffectType, string> = {
  none: 'なし',
  particle_morph: 'パーティクルモーフ',
  flow_field: 'フローフィールド',
  oil_water: 'オイル & ウォーター',
  mosaic_drift: 'モザイクドリフト',
  liquid_lighting: 'リキッドライティング',
  glow_neon: 'グロー / ネオン',
  color_grade: 'カラーグレード',
  trail_echo: 'トレイル / エコー',
};

const TRANSITION_LABELS: Record<TransitionType, string> = {
  crossfade: 'クロスフェード',
  particle_morph: 'パーティクルモーフ',
  liquid_morph: 'リキッドモーフ',
  parallax: 'パララックス',
  flow_field: 'フローフィールド',
  light_streak: 'ライトストリーク',
  oil_water: 'オイル & ウォーター',
};

export const ParameterPanel: React.FC = () => {
  const {
    project, selectedAssetId,
    updateEffectClip, updateEffectParams, updateTransition,
    setRenderSettings, setPreviewQuality, previewQuality,
    showMaskOverlay, setShowMaskOverlay,
    showDepthOverlay, setShowDepthOverlay,
    updateAsset,
  } = useProjectStore();

  const selectedAsset = project.assets.find((a) => a.assetId === selectedAssetId);
  const clip = selectedAsset?.effectClip;
  const params = clip?.params ?? {};
  const outTransition = selectedAsset
    ? project.transitions.find((t) => t.sourceAssetId === selectedAsset.assetId)
    : null;

  const up = (p: Partial<typeof params>) => {
    if (!selectedAssetId) return;
    updateEffectParams(selectedAssetId, p);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="panel-header">
        <h3>パラメータ</h3>
      </div>

      <div className="param-scroll">
        {!selectedAsset && (
          <div className="empty-state" style={{ paddingTop: 32 }}>
            <div className="empty-state-icon">⚙️</div>
            <div>素材を選択してください</div>
          </div>
        )}

        {selectedAsset && clip && (
          <>
            {/* ── Effect Type ── */}
            <Accordion title="エフェクト" defaultOpen badge={EFFECT_LABELS[clip.effectType]}>
              <div className="form-row">
                <span className="form-label">種類</span>
                <select value={clip.effectType} onChange={(e) => updateEffectClip(selectedAsset.assetId, { effectType: e.target.value as EffectType })}>
                  {Object.entries(EFFECT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div className="form-row">
                <span className="form-label">適用対象</span>
                <select value={clip.targetRegion} onChange={(e) => updateEffectClip(selectedAsset.assetId, { targetRegion: e.target.value as TargetRegion })}>
                  <option value="all">全体</option>
                  <option value="subject">被写体のみ</option>
                  <option value="background">背景のみ</option>
                </select>
              </div>
              <SliderRow label="強度" value={clip.intensity} onChange={(v) => updateEffectClip(selectedAsset.assetId, { intensity: v })} />
              <div className="form-row">
                <span className="form-label">シード</span>
                <input type="number" min={0} max={99999} step={1} value={clip.seed}
                  onChange={(e) => updateEffectClip(selectedAsset.assetId, { seed: Number(e.target.value) })}
                  style={{ width: 70, flex: 1 }} />
                <button className="btn-icon" title="ランダム" onClick={() => updateEffectClip(selectedAsset.assetId, { seed: Math.floor(Math.random() * 99999) })}>🎲</button>
              </div>
              <div className="form-row">
                <span className="form-label">開始F / 終了F</span>
                <input type="number" min={0} max={600} step={1} value={clip.startFrame}
                  onChange={(e) => updateEffectClip(selectedAsset.assetId, { startFrame: Number(e.target.value) })}
                  style={{ width: 54 }} />
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>〜</span>
                <input type="number" min={1} max={1200} step={1} value={clip.endFrame}
                  onChange={(e) => updateEffectClip(selectedAsset.assetId, { endFrame: Number(e.target.value) })}
                  style={{ width: 54 }} />
              </div>
            </Accordion>

            {/* ── Particle Morph ── */}
            {clip.effectType === 'particle_morph' && (
              <Accordion title="パーティクル設定">
                <div className="form-row">
                  <span className="form-label">スポーン</span>
                  <select value={params.spawnMode ?? 'pixel'} onChange={(e) => up({ spawnMode: e.target.value as 'pixel'|'grid'|'edge' })}>
                    <option value="pixel">ピクセル</option>
                    <option value="grid">グリッド</option>
                    <option value="edge">輪郭優先</option>
                  </select>
                </div>
                <div className="form-row">
                  <span className="form-label">スプライト</span>
                  <select value={params.spriteMode ?? 'circle'} onChange={(e) => up({ spriteMode: e.target.value as 'circle'|'square'|'star' })}>
                    <option value="circle">●</option>
                    <option value="square">■</option>
                    <option value="star">★</option>
                  </select>
                </div>
                <SliderRow label="粒子数" value={params.particleCount ?? 30000} min={1000} max={80000} step={500} onChange={(v) => up({ particleCount: v })} digits={0} />
                <SliderRow label="速度" value={params.speed ?? 1.0} min={0.1} max={5} step={0.05} onChange={(v) => up({ speed: v })} />
                <SliderRow label="乱流" value={params.turbulence ?? 0.3} onChange={(v) => up({ turbulence: v })} />
                <SliderRow label="引力" value={params.targetAttraction ?? 0.8} onChange={(v) => up({ targetAttraction: v })} />
                <SliderRow label="結合" value={params.cohesion ?? 0.1} onChange={(v) => up({ cohesion: v })} />
                <SliderRow label="整列" value={params.alignment ?? 0.1} onChange={(v) => up({ alignment: v })} />
                <SliderRow label="分離" value={params.separation ?? 0.2} onChange={(v) => up({ separation: v })} />
                <SliderRow label="色混合" value={params.colorBlend ?? 1.0} onChange={(v) => up({ colorBlend: v })} />
                <SliderRow label="α fade" value={params.alphaFade ?? 0} onChange={(v) => up({ alphaFade: v })} />
                <SliderRow label="深度影響" value={params.depthInfluence ?? 0.3} onChange={(v) => up({ depthInfluence: v })} />
                <SliderRow label="サイズ最小" value={params.sizeMin ?? 1} min={0.5} max={10} step={0.5} onChange={(v) => up({ sizeMin: v })} />
                <SliderRow label="サイズ最大" value={params.sizeMax ?? 4} min={1} max={20} step={0.5} onChange={(v) => up({ sizeMax: v })} />
                <SliderRow label="寿命" value={params.lifetime ?? 1.0} onChange={(v) => up({ lifetime: v })} />
                <SliderRow label="トレイル長" value={params.trailLength ?? 0} min={0} max={20} step={1} onChange={(v) => up({ trailLength: v })} digits={0} />
              </Accordion>
            )}

            {/* ── Flow Field ── */}
            {clip.effectType === 'flow_field' && (
              <Accordion title="フロー設定">
                <SliderRow label="周波数" value={params.frequency ?? 2.0} min={0.1} max={10} step={0.1} onChange={(v) => up({ frequency: v })} />
                <SliderRow label="ねじれ" value={params.twist ?? 0.5} min={-2} max={2} step={0.05} onChange={(v) => up({ twist: v })} />
                <SliderRow label="Z速度" value={params.zSpeed ?? 0.5} min={0} max={3} step={0.05} onChange={(v) => up({ zSpeed: v })} />
                <SliderRow label="力の強さ" value={params.forceStrength ?? 1.0} min={0} max={3} step={0.05} onChange={(v) => up({ forceStrength: v })} />
                <SliderRow label="ランダム" value={params.driftRandomness ?? 0.3} onChange={(v) => up({ driftRandomness: v })} />
                <SliderRow label="マスク重み" value={params.maskWeight ?? 1.0} onChange={(v) => up({ maskWeight: v })} />
                <ToggleRow label="グリッド吸着" value={params.snapToGrid ?? false} onChange={(v) => up({ snapToGrid: v })} />
                <ToggleRow label="端折り返し" value={params.wrapEdges ?? true} onChange={(v) => up({ wrapEdges: v })} />
              </Accordion>
            )}

            {/* ── Oil Water ── */}
            {clip.effectType === 'oil_water' && (
              <Accordion title="オイル & ウォーター">
                <SliderRow label="粘性" value={params.viscosity ?? 0.5} onChange={(v) => up({ viscosity: v })} />
                <SliderRow label="表面張力" value={params.surfaceTension ?? 0.3} onChange={(v) => up({ surfaceTension: v })} />
                <SliderRow label="相分離" value={params.phaseSeparation ?? 0.7} onChange={(v) => up({ phaseSeparation: v })} />
                <SliderRow label="密度差" value={params.densityContrast ?? 0.5} onChange={(v) => up({ densityContrast: v })} />
                <SliderRow label="ブロブスケール" value={params.blobScale ?? 1.0} min={0.1} max={5} step={0.1} onChange={(v) => up({ blobScale: v })} />
                <SliderRow label="境界鮮明度" value={params.boundarySharpness ?? 0.8} onChange={(v) => up({ boundarySharpness: v })} />
                <SliderRow label="揺れ" value={params.wobble ?? 0.4} onChange={(v) => up({ wobble: v })} />
                <SliderRow label="融合抵抗" value={params.mergeResistance ?? 0.5} onChange={(v) => up({ mergeResistance: v })} />
                <SliderRow label="泡量" value={params.foamAmount ?? 0.1} onChange={(v) => up({ foamAmount: v })} />
                <SliderRow label="にじみ" value={params.smearAmount ?? 0.2} onChange={(v) => up({ smearAmount: v })} />
              </Accordion>
            )}

            {/* ── Mosaic ── */}
            {clip.effectType === 'mosaic_drift' && (
              <Accordion title="モザイク設定">
                <div className="form-row">
                  <span className="form-label">タイル形状</span>
                  <select value={params.tileShape ?? 'square'} onChange={(e) => up({ tileShape: e.target.value as 'square'|'hex'|'triangle' })}>
                    <option value="square">正方形</option>
                    <option value="hex">六角形</option>
                    <option value="triangle">三角形</option>
                  </select>
                </div>
                <SliderRow label="タイルサイズ" value={params.tileSize ?? 32} min={4} max={128} step={2} onChange={(v) => up({ tileSize: v })} digits={0} />
                <SliderRow label="変位量" value={params.displacement ?? 20} min={0} max={100} step={1} onChange={(v) => up({ displacement: v })} digits={0} />
                <SliderRow label="不透明度" value={params.opacity ?? 0.9} onChange={(v) => up({ opacity: v })} />
                <SliderRow label="回転" value={params.cellRotation ?? 0} min={-45} max={45} step={1} onChange={(v) => up({ cellRotation: v })} digits={0} />
                <SliderRow label="スケール" value={params.cellScale ?? 1.0} min={0.3} max={2} step={0.05} onChange={(v) => up({ cellScale: v })} />
                <ToggleRow label="スナップ" value={params.snap ?? false} onChange={(v) => up({ snap: v })} />
              </Accordion>
            )}

            {/* ── Liquid Lighting ── */}
            {clip.effectType === 'liquid_lighting' && (
              <Accordion title="リキッドライティング">
                <SliderRow label="輪郭閾値" value={params.edgeThreshold ?? 0.3} onChange={(v) => up({ edgeThreshold: v })} />
                <SliderRow label="グロー強度" value={params.glowStrength ?? 1.0} min={0} max={3} step={0.05} onChange={(v) => up({ glowStrength: v })} />
                <SliderRow label="線幅" value={params.lineWidth ?? 3} min={1} max={12} step={1} onChange={(v) => up({ lineWidth: v })} digits={0} />
                <SliderRow label="滲み" value={params.bleedAmount ?? 0.3} onChange={(v) => up({ bleedAmount: v })} />
                <SliderRow label="減衰" value={params.decay ?? 0.8} onChange={(v) => up({ decay: v })} />
                <SliderRow label="乱流" value={params.turbulence ?? 0.2} onChange={(v) => up({ turbulence: v })} />
                <SliderRow label="ストリーク長" value={params.streakLength ?? 10} min={1} max={50} step={1} onChange={(v) => up({ streakLength: v })} digits={0} />
              </Accordion>
            )}

            {/* ── Glow Neon ── */}
            {clip.effectType === 'glow_neon' && (
              <Accordion title="グロー / ネオン">
                <ToggleRow label="ネオンモード" value={params.neonMode ?? false} onChange={(v) => up({ neonMode: v })} />
                <ColorRow label="発光色" value={params.emissionColor ?? '#00CCFF'} onChange={(v) => up({ emissionColor: v })} />
                <SliderRow label="輪郭閾値" value={params.edgeThreshold ?? 0.3} onChange={(v) => up({ edgeThreshold: v })} />
                <SliderRow label="グロー強度" value={params.glowStrength ?? 1.0} min={0} max={3} step={0.05} onChange={(v) => up({ glowStrength: v })} />
                <SliderRow label="線幅" value={params.lineWidth ?? 3} min={1} max={12} step={1} onChange={(v) => up({ lineWidth: v })} digits={0} />
                <SliderRow label="滲み" value={params.bleedAmount ?? 0.3} onChange={(v) => up({ bleedAmount: v })} />
                <SliderRow label="ブルーム" value={params.bloomAmount ?? 0.4} onChange={(v) => up({ bloomAmount: v })} />
                <SliderRow label="乱流" value={params.turbulence ?? 0.2} onChange={(v) => up({ turbulence: v })} />
                <SliderRow label="ストリーク長" value={params.streakLength ?? 10} min={1} max={50} step={1} onChange={(v) => up({ streakLength: v })} digits={0} />
              </Accordion>
            )}

            {/* ── Color Grade ── */}
            {clip.effectType === 'color_grade' && (
              <Accordion title="カラーグレード">
                <SliderRow label="色相シフト" value={params.hueShift ?? 0} min={-180} max={180} step={1} onChange={(v) => up({ hueShift: v })} digits={0} />
                <SliderRow label="彩度" value={params.saturation ?? 1.0} min={0} max={2} step={0.05} onChange={(v) => up({ saturation: v })} />
                <SliderRow label="明度" value={params.brightness ?? 1.0} min={0} max={2} step={0.05} onChange={(v) => up({ brightness: v })} />
                <SliderRow label="コントラスト" value={params.contrast ?? 1.0} min={0} max={3} step={0.05} onChange={(v) => up({ contrast: v })} />
                <SliderRow label="色温度" value={params.temperature ?? 0} min={-1} max={1} step={0.05} onChange={(v) => up({ temperature: v })} />
                <SliderRow label="緑/マゼンタ" value={params.tint ?? 0} min={-1} max={1} step={0.05} onChange={(v) => up({ tint: v })} />
                <SliderRow label="周辺減光" value={params.vignetteAmount ?? 0} onChange={(v) => up({ vignetteAmount: v })} />
                <SliderRow label="ノイズ粒子" value={params.noiseGrain ?? 0} onChange={(v) => up({ noiseGrain: v })} />
                <SliderRow label="フィルム粒子" value={params.filmGrain ?? 0} onChange={(v) => up({ filmGrain: v })} />
                <ToggleRow label="グラデマップ" value={params.gradientMapEnabled ?? false} onChange={(v) => up({ gradientMapEnabled: v })} />
                {params.gradientMapEnabled && (
                  <>
                    <ColorRow label="シャドウ色" value={params.gradientMapShadow ?? '#000033'} onChange={(v) => up({ gradientMapShadow: v })} />
                    <ColorRow label="ハイライト色" value={params.gradientMapHighlight ?? '#FFCCAA'} onChange={(v) => up({ gradientMapHighlight: v })} />
                  </>
                )}
              </Accordion>
            )}

            {/* ── Trail Echo ── */}
            {clip.effectType === 'trail_echo' && (
              <Accordion title="トレイル / エコー">
                <div className="form-row">
                  <span className="form-label">ブレンド</span>
                  <select value={params.blendMode ?? 'screen'} onChange={(e) => up({ blendMode: e.target.value as 'additive'|'screen'|'normal' })}>
                    <option value="screen">スクリーン</option>
                    <option value="additive">加算</option>
                    <option value="normal">通常</option>
                  </select>
                </div>
                <SliderRow label="トレイル長" value={params.trailLength ?? 5} min={1} max={30} step={1} onChange={(v) => up({ trailLength: v })} digits={0} />
                <SliderRow label="減衰" value={params.decay ?? 0.7} onChange={(v) => up({ decay: v })} />
                <SliderRow label="エコー遅延" value={params.echoDelay ?? 2} min={1} max={10} step={1} onChange={(v) => up({ echoDelay: v })} digits={0} />
                <SliderRow label="モーションブラー" value={params.motionBlurStrength ?? 0.5} onChange={(v) => up({ motionBlurStrength: v })} />
                <SliderRow label="にじみ" value={params.smearAmount ?? 0.2} onChange={(v) => up({ smearAmount: v })} />
              </Accordion>
            )}

            {/* ── Mask ── */}
            <Accordion title="マスク" badge={selectedAsset.maskData ? 'あり' : 'なし'}>
              <ToggleRow label="マスク表示" value={showMaskOverlay} onChange={setShowMaskOverlay} />
              <ToggleRow label="深度表示" value={showDepthOverlay} onChange={setShowDepthOverlay} />
              <SliderRow label="閾値" value={selectedAsset.maskParams.maskThreshold}
                onChange={(v) => updateAsset(selectedAsset.assetId, { maskParams: { ...selectedAsset.maskParams, maskThreshold: v } })} />
              <SliderRow label="フェザー" value={selectedAsset.maskParams.feather} min={0} max={20} step={0.5}
                onChange={(v) => updateAsset(selectedAsset.assetId, { maskParams: { ...selectedAsset.maskParams, feather: v } })} />
              <SliderRow label="膨張" value={selectedAsset.maskParams.expand} min={0} max={20} step={0.5}
                onChange={(v) => updateAsset(selectedAsset.assetId, { maskParams: { ...selectedAsset.maskParams, expand: v } })} />
              <SliderRow label="深度Near" value={selectedAsset.maskParams.depthGateNear} min={0} max={1} step={0.01}
                onChange={(v) => updateAsset(selectedAsset.assetId, { maskParams: { ...selectedAsset.maskParams, depthGateNear: v } })} />
              <SliderRow label="深度Far" value={selectedAsset.maskParams.depthGateFar} min={0} max={1} step={0.01}
                onChange={(v) => updateAsset(selectedAsset.assetId, { maskParams: { ...selectedAsset.maskParams, depthGateFar: v } })} />
              <ToggleRow label="反転" value={selectedAsset.maskParams.invert}
                onChange={(v) => updateAsset(selectedAsset.assetId, { maskParams: { ...selectedAsset.maskParams, invert: v } })} />
            </Accordion>

            {/* ── Auto Suggest ── */}
            {selectedAsset.analysisResult && (
              <Accordion title="推薦エフェクト">
                {selectedAsset.analysisResult.suggestedEffects.slice(0, 3).map((s, i) => (
                  <div key={i} className="form-row" style={{ gap: 6 }}>
                    <span style={{ fontSize: 11, flex: 1, color: 'var(--text)' }}>
                      <strong>{EFFECT_LABELS[s.effectType]}</strong>
                      <span style={{ color: 'var(--text-muted)', marginLeft: 4 }}>{s.reason}</span>
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{Math.round(s.confidence * 100)}%</span>
                    <button className="btn" style={{ fontSize: 10, padding: '2px 6px' }}
                      onClick={() => updateEffectClip(selectedAsset.assetId, { effectType: s.effectType })}>
                      適用
                    </button>
                  </div>
                ))}
              </Accordion>
            )}

            {/* ── Transition ── */}
            {outTransition && (
              <Accordion title="遷移（次の素材へ）">
                <div className="form-row">
                  <span className="form-label">タイプ</span>
                  <select value={outTransition.transitionType}
                    onChange={(e) => updateTransition(outTransition.id, { transitionType: e.target.value as TransitionType })}>
                    {Object.entries(TRANSITION_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <SliderRow label="長さ(F)" value={outTransition.durationFrames} min={10} max={300} step={1}
                  onChange={(v) => updateTransition(outTransition.id, { durationFrames: v })} digits={0} />
                <SliderRow label="ズーム" value={outTransition.cameraMotion.zoom} min={0.5} max={2} step={0.01}
                  onChange={(v) => updateTransition(outTransition.id, { cameraMotion: { ...outTransition.cameraMotion, zoom: v } })} />
                <SliderRow label="パンX" value={outTransition.cameraMotion.panX} min={-300} max={300} step={1}
                  onChange={(v) => updateTransition(outTransition.id, { cameraMotion: { ...outTransition.cameraMotion, panX: v } })} digits={0} />
                <SliderRow label="パンY" value={outTransition.cameraMotion.panY} min={-300} max={300} step={1}
                  onChange={(v) => updateTransition(outTransition.id, { cameraMotion: { ...outTransition.cameraMotion, panY: v } })} digits={0} />
                <SliderRow label="ロール" value={outTransition.cameraMotion.roll} min={-30} max={30} step={0.5}
                  onChange={(v) => updateTransition(outTransition.id, { cameraMotion: { ...outTransition.cameraMotion, roll: v } })} />
                <SliderRow label="パララックス" value={outTransition.cameraMotion.parallaxStrength} min={0} max={1} step={0.01}
                  onChange={(v) => updateTransition(outTransition.id, { cameraMotion: { ...outTransition.cameraMotion, parallaxStrength: v } })} />
                <SliderRow label="ドリー" value={outTransition.cameraMotion.dollyAmount} min={-1} max={1} step={0.01}
                  onChange={(v) => updateTransition(outTransition.id, { cameraMotion: { ...outTransition.cameraMotion, dollyAmount: v } })} />
                <SliderRow label="シェイク" value={outTransition.cameraMotion.shake} min={0} max={1} step={0.01}
                  onChange={(v) => updateTransition(outTransition.id, { cameraMotion: { ...outTransition.cameraMotion, shake: v } })} />
              </Accordion>
            )}
          </>
        )}

        {/* ── Render Settings ── */}
        <Accordion title="出力設定">
          <div className="form-row">
            <span className="form-label">解像度</span>
            <select value={`${project.renderSettings.width}x${project.renderSettings.height}`}
              onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); setRenderSettings({ width: w, height: h }); }}>
              <option value="1280x720">720p</option>
              <option value="1920x1080">1080p</option>
              <option value="2560x1440">1440p</option>
              <option value="3840x2160">4K</option>
            </select>
          </div>
          <div className="form-row">
            <span className="form-label">FPS</span>
            <select value={project.renderSettings.fps} onChange={(e) => setRenderSettings({ fps: Number(e.target.value) })}>
              <option value={24}>24 fps</option>
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
            </select>
          </div>
          <div className="form-row">
            <span className="form-label">形式</span>
            <select value={project.renderSettings.outputFormat} onChange={(e) => setRenderSettings({ outputFormat: e.target.value as 'mp4'|'mov'|'png_sequence' })}>
              <option value="mp4">MP4 (H.264)</option>
              <option value="mov">MOV</option>
              <option value="png_sequence">PNG連番</option>
            </select>
          </div>
          <SliderRow label="品質(CRF)" value={project.renderSettings.crfValue} min={0} max={51} step={1}
            onChange={(v) => setRenderSettings({ crfValue: v })} digits={0} />
          <div className="form-row">
            <span className="form-label">プレビュー</span>
            <select value={previewQuality} onChange={(e) => setPreviewQuality(e.target.value as 'low'|'mid'|'high')}>
              <option value="low">Low (高速)</option>
              <option value="mid">Mid</option>
              <option value="high">High</option>
            </select>
          </div>
        </Accordion>
      </div>
    </div>
  );
};
