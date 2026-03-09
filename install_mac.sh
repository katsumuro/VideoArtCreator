#!/bin/bash
set -e

echo "======================================"
echo "  映像アート制作ソフト - Mac インストール"
echo "======================================"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# ── Node.js ────────────────────────────────────────────────────────────────────
echo ""
echo "▶ Node.js チェック..."
if ! command -v node &>/dev/null; then
  if command -v brew &>/dev/null; then
    echo "  Homebrew で Node.js をインストールします..."
    brew install node
  else
    echo "  エラー: Node.js が見つかりません。https://nodejs.org からインストールしてください。"
    exit 1
  fi
fi
echo "  Node.js: $(node --version)"
echo "  npm: $(npm --version)"

# ── npm dependencies ──────────────────────────────────────────────────────────
echo ""
echo "▶ Node.js 依存パッケージをインストールします..."
npm install

# ── Python ────────────────────────────────────────────────────────────────────
echo ""
echo "▶ Python バックエンドのセットアップ..."

PYTHON_CMD=""
for py in "/opt/anaconda3/bin/python3" "/opt/homebrew/bin/python3" "python3" "python"; do
  if command -v "$py" &>/dev/null; then
    PYTHON_CMD="$py"
    break
  fi
done

if [ -z "$PYTHON_CMD" ]; then
  echo "  警告: Python が見つかりません。被写体分離機能は使用できません。"
else
  echo "  Python: $($PYTHON_CMD --version)"
  echo "  Python パッケージをインストールします..."
  $PYTHON_CMD -m pip install -r python/requirements.txt --quiet || echo "  警告: 一部パッケージのインストールに失敗しました (被写体分離は制限されます)"
fi

# ── FFmpeg ────────────────────────────────────────────────────────────────────
echo ""
echo "▶ FFmpeg チェック..."
if ! command -v ffmpeg &>/dev/null; then
  if command -v brew &>/dev/null; then
    echo "  Homebrew で FFmpeg をインストールします..."
    brew install ffmpeg
  else
    echo "  警告: FFmpeg が見つかりません。動画書き出し機能は使用できません。"
    echo "  手動インストール: brew install ffmpeg"
  fi
else
  echo "  FFmpeg: $(ffmpeg -version 2>&1 | head -1)"
fi

# ── Build ─────────────────────────────────────────────────────────────────────
echo ""
echo "▶ アプリをビルドします..."
npm run build

echo ""
echo "======================================"
echo "  インストール完了！"
echo "======================================"
echo ""
echo "  起動コマンド: npm start"
echo "  または:       ./start.sh"
echo ""

# Create start script
cat > start.sh << 'EOF'
#!/bin/bash
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/opt/anaconda3/bin:$PATH"
npm start
EOF
chmod +x start.sh

echo "  start.sh を作成しました。"
