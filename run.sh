#!/bin/sh
cd "$(dirname "$0")"
export PORT=3000
export HOST=0.0.0.0
export DB_DIR="${TMPDIR:-/tmp}/saas-data"
mkdir -p "$DB_DIR"
export NODE_ENV=production
# 如果有 node_modules 直接跑（本地），否则提示先 build
if [ -d "node_modules" ]; then
  node server.js
else
  echo "❌ 先运行 sh build.sh 生成 dist/"
  exit 1
fi
