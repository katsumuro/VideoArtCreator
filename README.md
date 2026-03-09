# 映像アート制作ソフト (VideoArtCreator)

映像アーティスト向けのデスクトップアプリケーションです。複数の静止画・動画を素材として、パーティクル変換・流体・発光・モザイク・カラーグレード・音連動などのエフェクトを組み合わせ、映像作品として書き出すことができます。

## 動作環境

- macOS (Apple Silicon / Intel)
- Node.js 18+
- Python 3.10+ (miniconda 推奨)
- FFmpeg (`/opt/homebrew/bin/ffmpeg`)

## インストール

### 1. 依存パッケージのインストール

```bash
cd VideoArtCreator
npm install
```

### 2. Python バックエンドのセットアップ

被写体抽出 (rembg) のために Python 環境を用意します。

```bash
pip install flask flask-cors pillow
pip install "rembg[cpu]"   # Apple Silicon の場合
# または
pip install "rembg[gpu]"   # NVIDIA GPU がある場合
```

### 3. FFmpeg のインストール

```bash
brew install ffmpeg
```

## 起動

```bash
# ビルドしてから起動
npm run build
npm start

# または開発時はビルドと起動をまとめて
npm run build && npm start
```

起動すると Python バックエンド (ポート 5050) が自動的に起動します。

## 機能概要

### エフェクト (8種類)

| エフェクト | 説明 |
|-----------|------|
| Particle Morph | ピクセルを粒子化し、群れ挙動で変形・遷移 |
| Flow Field | パーリンノイズのベクトル場で素材をドリフト |
| Oil Water | 油と水の相分離風の流体表現 |
| Mosaic Drift | セル単位で変位・回転するモザイク |
| Liquid Lighting | 輪郭発光・発光線・リキッドライティング |
| Glow / Neon | Sobel エッジ検出 + ネオン/グロー合成 |
| Color Grade | 色相・彩度・コントラスト・ビネット・フィルムグレイン |
| Trail Echo | リングバッファで残像・エコー効果 |

### 遷移 (7種類)

`crossfade` / `particle_morph` / `liquid_morph` / `parallax` / `flow_field` / `light_streak` / `oil_water`

### その他の機能

- **Undo / Redo**: `⌘Z` / `⌘⇧Z` (最大30ステップ)
- **被写体抽出**: rembg による自動マスク生成
- **音連動**: オーディオの周波数帯域をエフェクトパラメータにマッピング
- **プリセット**: 内蔵10種 + カスタム保存
- **書き出し**: FFmpeg 経由で MP4 / MOV / PNG シーケンス
- **デバッグパネル**: FPS・メモリ・バックエンド状態・ログ表示

## 画面構成

```
┌─────────────────────────────────────────────────────┐
│  タイトルバー (新規 / 開く / 保存 / ↩↪ / Audio / 書き出し) │
├──────────┬──────────────────────────┬───────────────┤
│ 左パネル   │       ビューア             │  右パネル      │
│ 素材タブ   │    (プレビュー表示)         │  パラメータ /  │
│ レイヤータブ│                           │  プリセット /  │
│          │                           │  デバッグ      │
│          ├──────────────────────────┤               │
│          │      タイムライン           │               │
└──────────┴──────────────────────────┴───────────────┘
```

## ショートカットキー

| キー | 操作 |
|------|------|
| `⌘Z` | Undo |
| `⌘⇧Z` | Redo |
| `⌘S` | 保存 |

## プロジェクトファイル

プロジェクトは `.vac` 形式 (JSON) で保存されます。

## 技術スタック

- **フレームワーク**: Electron 28 + React 18 + TypeScript
- **状態管理**: Zustand
- **描画**: Canvas 2D API
- **バックエンド**: Python (Flask) + rembg + ONNX Runtime
- **動画書き出し**: FFmpeg
- **ビルド**: Webpack 5

## ディレクトリ構成

```
VideoArtCreator/
├── electron/
│   ├── main.ts          # Electron メインプロセス
│   └── preload.ts       # IPC ブリッジ
├── src/
│   ├── App.tsx          # ルートコンポーネント
│   ├── types/           # 型定義
│   ├── store/           # Zustand ストア
│   ├── engine/
│   │   ├── RenderEngine.ts   # フレームレンダラ
│   │   ├── AudioEngine.ts    # 音声解析
│   │   └── AutoSuggest.ts    # エフェクト自動提案
│   ├── effects/
│   │   ├── ParticleMorph.ts
│   │   ├── FlowField.ts
│   │   ├── OilWater.ts
│   │   ├── MosaicDrift.ts
│   │   ├── LiquidLighting.ts
│   │   ├── GlowNeon.ts
│   │   ├── ColorGrade.ts
│   │   └── TrailEcho.ts
│   └── components/
│       ├── AssetBrowser/    # 素材管理
│       ├── Viewer/          # プレビュー
│       ├── ParameterPanel/  # パラメータ編集
│       ├── PresetPanel/     # プリセット管理
│       ├── AudioPanel/      # 音連動設定
│       ├── DebugPanel/      # デバッグ情報
│       └── Timeline/        # タイムライン
├── python/
│   └── backend.py       # 被写体抽出サーバー
└── dist/                # ビルド出力
```
