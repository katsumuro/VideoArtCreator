#!/bin/bash
# 映像アート制作ソフト 起動スクリプト
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/opt/anaconda3/bin:/usr/local/bin:$PATH"

echo "ビルド中..."
/opt/homebrew/bin/npm run build

echo "起動中..."
/opt/homebrew/bin/node node_modules/.bin/electron .
