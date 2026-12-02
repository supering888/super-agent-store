#!/bin/sh
# build.sh — Zero-Dependency FunctionWeb build
set -e
cd "$(dirname "$0")"

echo "=== Building Super Agent Store v2.0 (Zero-Dep) ==="

# 创建输出目录
rm -rf dist
mkdir -p dist

# 复制所有运行时文件
cp server.js plugins-seed.json dist/
cp -r public dist/

# 创建 run.sh
cat > dist/run.sh << 'RUNEOF'
#!/bin/sh
cd "$(dirname "$0")"
export PORT=3000
export HOST=0.0.0.0
export DB_DIR="${TMPDIR:-/tmp}/saas-data"
mkdir -p "$DB_DIR"
export NODE_ENV=production
node server.js
RUNEOF
chmod +x dist/run.sh

echo "✅ Build complete → dist/ ($(du -sh dist/ | cut -f1))"
ls dist/
