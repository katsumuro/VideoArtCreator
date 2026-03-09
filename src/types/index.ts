// ─── Effect Types ─────────────────────────────────────────────────────────────

export type EffectType =
  | 'none'
  | 'particle_morph'
  | 'flow_field'
  | 'oil_water'
  | 'mosaic_drift'
  | 'liquid_lighting'
  | 'glow_neon'
  | 'color_grade'
  | 'trail_echo';

export type TargetRegion = 'all' | 'subject' | 'background';

export type TransitionType =
  | 'crossfade'
  | 'particle_morph'
  | 'liquid_morph'
  | 'parallax'
  | 'flow_field'
  | 'light_streak'
  | 'oil_water';

// ─── Effect Parameters ────────────────────────────────────────────────────────

export interface ParticleMorphParams {
  particleCount: number;
  spawnMode: 'pixel' | 'grid' | 'edge';
  sizeMin: number;
  sizeMax: number;
  speed: number;
  lifetime: number;
  turbulence: number;
  cohesion: number;
  alignment: number;
  separation: number;
  targetAttraction: number;
  colorBlend: number;
  alphaFade: number;
  depthInfluence: number;
  trailLength: number;
  spriteMode: 'circle' | 'square' | 'star';
}

export interface FlowFieldParams {
  frequency: number;
  twist: number;
  zSpeed: number;
  forceStrength: number;
  snapToGrid: boolean;
  wrapEdges: boolean;
  driftRandomness: number;
  maskWeight: number;
  cellSize: number;
}

export interface OilWaterParams {
  viscosity: number;
  surfaceTension: number;
  phaseSeparation: number;
  densityContrast: number;
  blobScale: number;
  boundarySharpness: number;
  wobble: number;
  mergeResistance: number;
  foamAmount: number;
  smearAmount: number;
}

export interface MosaicDriftParams {
  tileSize: number;
  tileShape: 'square' | 'hex' | 'triangle';
  displacement: number;
  opacity: number;
  snap: boolean;
  cellRotation: number;
  cellScale: number;
}

export interface LiquidLightingParams {
  edgeThreshold: number;
  glowStrength: number;
  lineWidth: number;
  bleedAmount: number;
  decay: number;
  turbulence: number;
  streakLength: number;
}

export interface GlowNeonParams {
  edgeThreshold: number;
  glowStrength: number;
  lineWidth: number;
  bleedAmount: number;
  decay: number;
  emissionColor: string;
  turbulence: number;
  streakLength: number;
  neonMode: boolean;
  bloomAmount: number;
}

export interface ColorGradeParams {
  hueShift: number;
  saturation: number;
  brightness: number;
  contrast: number;
  temperature: number;
  tint: number;
  vignetteAmount: number;
  noiseGrain: number;
  filmGrain: number;
  gradientMapEnabled: boolean;
  gradientMapShadow: string;
  gradientMapHighlight: string;
}

export interface TrailEchoParams {
  trailLength: number;
  decay: number;
  blendMode: 'additive' | 'screen' | 'normal';
  echoDelay: number;
  motionBlurStrength: number;
  smearAmount: number;
}

export type AllEffectParams = Partial<
  ParticleMorphParams &
  FlowFieldParams &
  OilWaterParams &
  MosaicDriftParams &
  LiquidLightingParams &
  GlowNeonParams &
  ColorGradeParams &
  TrailEchoParams
>;

// ─── Camera ──────────────────────────────────────────────────────────────────

export interface CameraMotion {
  zoom: number;
  panX: number;
  panY: number;
  roll: number;
  parallaxStrength: number;
  focusDistance: number;
  viewAngleOffsetX: number;
  viewAngleOffsetY: number;
  dollyAmount: number;
  shake: number;
}

// ─── Mask ────────────────────────────────────────────────────────────────────

export interface MaskParams {
  maskThreshold: number;
  feather: number;
  expand: number;
  contract: number;
  invert: boolean;
  depthGateNear: number;
  depthGateFar: number;
}

// ─── Audio ───────────────────────────────────────────────────────────────────

export interface AudioMapping {
  id: string;
  sourceBand: 'subBass' | 'bass' | 'mid' | 'high' | 'onset' | 'beat';
  targetParam: string;
  multiplier: number;
  offset: number;
  smoothing: number;
  clampMin: number;
  clampMax: number;
}

export interface AudioAsset {
  assetId: string;
  path: string;
  name: string;
  duration: number;
  bpm: number | null;
  beats: number[];
  waveformData: string | null;
}

// ─── Presets ─────────────────────────────────────────────────────────────────

export type PresetCategory = 'particle' | 'flow' | 'oilwater' | 'glow' | 'colorgrade' | 'transition' | 'camera' | 'all';

export interface EffectPreset {
  id: string;
  name: string;
  category: PresetCategory;
  effectType: EffectType;
  params: AllEffectParams;
  createdAt: string;
  builtIn?: boolean;
}

// ─── Plugin ──────────────────────────────────────────────────────────────────

export interface PluginInfo {
  pluginId: string;
  name: string;
  version: string;
  entryPoint: string;
  runtimeType: 'python' | 'wasm' | 'native';
  permissions: string[];
  enabled: boolean;
  status: 'ok' | 'error' | 'loading';
  errorMsg?: string;
}

// ─── Clip / Track ─────────────────────────────────────────────────────────────

export interface EffectClip {
  id: string;
  effectType: EffectType;
  startFrame: number;
  endFrame: number;
  intensity: number;
  params: AllEffectParams;
  targetRegion: TargetRegion;
  seed: number;
  audioMappings: AudioMapping[];
}

export interface TransitionClip {
  id: string;
  sourceAssetId: string;
  targetAssetId: string;
  transitionType: TransitionType;
  durationFrames: number;
  cameraMotion: CameraMotion;
}

// ─── Asset ───────────────────────────────────────────────────────────────────

export interface Asset {
  assetId: string;
  type: 'image' | 'video';
  path: string;
  name: string;
  thumbnail: string;
  width: number;
  height: number;
  maskData: string | null;
  depthData: string | null;
  effectClip: EffectClip;
  maskParams: MaskParams;
  enabled: boolean;
  tags: string[];
  analysisResult: AssetAnalysis | null;
}

export interface AssetAnalysis {
  edgeDensity: number;
  colorVariance: number;
  brightnessAvg: number;
  hasBrightRegions: boolean;
  hasHighContrast: boolean;
  colorPalette: string[];
  dominantHue: number;
  suggestedEffects: { effectType: EffectType; reason: string; confidence: number }[];
}

// ─── Render Settings ─────────────────────────────────────────────────────────

export interface RenderSettings {
  width: number;
  height: number;
  fps: number;
  quality: 'low' | 'mid' | 'high';
  outputFormat: 'mp4' | 'png_sequence' | 'mov';
  crfValue: number;
}

// ─── Project ─────────────────────────────────────────────────────────────────

export interface Project {
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  assets: Asset[];
  transitions: TransitionClip[];
  renderSettings: RenderSettings;
  autoSavePath: string | null;
  audioAssets: AudioAsset[];
  audioMappings: AudioMapping[];
  presets: EffectPreset[];
  plugins: PluginInfo[];
}

// ─── Default Factories ───────────────────────────────────────────────────────

export function defaultEffectClip(id: string): EffectClip {
  return {
    id,
    effectType: 'none',
    startFrame: 0,
    endFrame: 60,
    intensity: 0.5,
    targetRegion: 'all',
    seed: Math.floor(Math.random() * 9999),
    audioMappings: [],
    params: {
      // Particle Morph
      particleCount: 30000,
      spawnMode: 'pixel',
      sizeMin: 1,
      sizeMax: 4,
      speed: 1.0,
      lifetime: 1.0,
      turbulence: 0.3,
      cohesion: 0.1,
      alignment: 0.1,
      separation: 0.2,
      targetAttraction: 0.8,
      colorBlend: 1.0,
      alphaFade: 0.0,
      depthInfluence: 0.3,
      trailLength: 0,
      spriteMode: 'circle',
      // Flow Field
      frequency: 2.0,
      twist: 0.5,
      zSpeed: 0.5,
      forceStrength: 1.0,
      snapToGrid: false,
      wrapEdges: true,
      driftRandomness: 0.3,
      maskWeight: 1.0,
      cellSize: 32,
      // Oil Water
      viscosity: 0.5,
      surfaceTension: 0.3,
      phaseSeparation: 0.7,
      densityContrast: 0.5,
      blobScale: 1.0,
      boundarySharpness: 0.8,
      wobble: 0.4,
      mergeResistance: 0.5,
      foamAmount: 0.1,
      smearAmount: 0.2,
      // Mosaic
      tileSize: 32,
      tileShape: 'square',
      displacement: 20,
      opacity: 0.9,
      snap: false,
      cellRotation: 0,
      cellScale: 1.0,
      // Liquid Lighting
      edgeThreshold: 0.3,
      glowStrength: 1.0,
      lineWidth: 3,
      bleedAmount: 0.3,
      decay: 0.8,
      streakLength: 10,
      // Glow Neon
      emissionColor: '#00CCFF',
      neonMode: false,
      bloomAmount: 0.4,
      // Color Grade
      hueShift: 0,
      saturation: 1.0,
      brightness: 1.0,
      contrast: 1.0,
      temperature: 0,
      tint: 0,
      vignetteAmount: 0,
      noiseGrain: 0,
      filmGrain: 0,
      gradientMapEnabled: false,
      gradientMapShadow: '#000033',
      gradientMapHighlight: '#FFCCAA',
      // Trail Echo
      blendMode: 'screen',
      echoDelay: 2,
      motionBlurStrength: 0.5,
    },
  };
}

export function defaultCameraMotion(): CameraMotion {
  return {
    zoom: 1.0,
    panX: 0,
    panY: 0,
    roll: 0,
    parallaxStrength: 0.3,
    focusDistance: 1.0,
    viewAngleOffsetX: 0,
    viewAngleOffsetY: 0,
    dollyAmount: 0,
    shake: 0,
  };
}

export function defaultTransition(id: string, srcId: string, dstId: string): TransitionClip {
  return {
    id,
    sourceAssetId: srcId,
    targetAssetId: dstId,
    transitionType: 'particle_morph',
    durationFrames: 60,
    cameraMotion: defaultCameraMotion(),
  };
}

export function defaultProject(): Project {
  return {
    projectId: crypto.randomUUID(),
    name: '新規プロジェクト',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    assets: [],
    transitions: [],
    renderSettings: {
      width: 1920,
      height: 1080,
      fps: 30,
      quality: 'mid',
      outputFormat: 'mp4',
      crfValue: 18,
    },
    autoSavePath: null,
    audioAssets: [],
    audioMappings: [],
    presets: [],
    plugins: [],
  };
}

// ─── Built-in Presets ─────────────────────────────────────────────────────────

export const BUILTIN_PRESETS: EffectPreset[] = [
  {
    id: 'builtin-electric-neon',
    name: 'Electric Neon',
    category: 'glow',
    effectType: 'glow_neon',
    params: { edgeThreshold: 0.2, glowStrength: 1.5, lineWidth: 2, emissionColor: '#00FFFF', neonMode: true, bloomAmount: 0.6, turbulence: 0.3, streakLength: 8 },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-dreamy-particles',
    name: 'Dreamy Particles',
    category: 'particle',
    effectType: 'particle_morph',
    params: { particleCount: 50000, turbulence: 0.7, targetAttraction: 0.5, colorBlend: 1.0, sizeMin: 1, sizeMax: 5, alphaFade: 0.3 },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-oil-slick',
    name: 'Oil Slick',
    category: 'oilwater',
    effectType: 'oil_water',
    params: { viscosity: 0.2, phaseSeparation: 0.9, wobble: 0.8, blobScale: 1.5, densityContrast: 0.8, foamAmount: 0.3 },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-slow-drift',
    name: 'Slow Drift',
    category: 'flow',
    effectType: 'flow_field',
    params: { frequency: 0.8, twist: 0.2, zSpeed: 0.2, forceStrength: 0.5, wrapEdges: true, driftRandomness: 0.1 },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-film-noir',
    name: 'Film Noir',
    category: 'colorgrade',
    effectType: 'color_grade',
    params: { saturation: 0.1, contrast: 1.6, brightness: 0.85, vignetteAmount: 0.6, filmGrain: 0.2, temperature: -0.1 },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-mosaic-grid',
    name: 'Mosaic Grid',
    category: 'flow',
    effectType: 'mosaic_drift',
    params: { tileSize: 48, displacement: 30, opacity: 1.0, snap: true, tileShape: 'square' },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-trail-ghost',
    name: 'Trail Ghost',
    category: 'particle',
    effectType: 'trail_echo',
    params: { trailLength: 12, decay: 0.7, blendMode: 'screen', motionBlurStrength: 0.6, smearAmount: 0.3 },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-liquid-light',
    name: 'Liquid Light',
    category: 'glow',
    effectType: 'liquid_lighting',
    params: { edgeThreshold: 0.2, glowStrength: 1.8, lineWidth: 4, streakLength: 15, bleedAmount: 0.5, decay: 0.9 },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-golden-hour',
    name: 'Golden Hour',
    category: 'colorgrade',
    effectType: 'color_grade',
    params: { temperature: 0.5, saturation: 1.3, brightness: 1.1, contrast: 1.1, vignetteAmount: 0.3, hueShift: 8 },
    createdAt: '',
    builtIn: true,
  },
  {
    id: 'builtin-cyber-pulse',
    name: 'Cyber Pulse',
    category: 'glow',
    effectType: 'glow_neon',
    params: { edgeThreshold: 0.35, glowStrength: 2.0, emissionColor: '#FF00FF', neonMode: true, bloomAmount: 0.8, turbulence: 0.5, streakLength: 12, lineWidth: 2 },
    createdAt: '',
    builtIn: true,
  },
];
