#!/usr/bin/env bash
#
# build_unsigned_ipa.sh —— 编译「未签名」IPA
# 产物：Billiards.ipa（用 AltStore / Sideloadly / esign / TrollStore 自签安装）
# 用法：cd ios && bash build_unsigned_ipa.sh
#
set -euo pipefail
cd "$(dirname "$0")"

echo "==> [0/5] 检查网页资源"
if [ ! -f ../www/index.html ]; then
  echo "     www/index.html 不存在，先打包网页："
  (cd .. && python3 build.py)
fi
ls -lh ../www/index.html

echo "==> [1/5] 准备 XcodeGen"
if ! command -v xcodegen >/dev/null 2>&1; then
  echo "    未检测到 xcodegen，尝试 brew install ..."
  brew install xcodegen
fi

echo "==> [2/5] 生成 Xcode 工程"
xcodegen generate

echo "==> [3/5] 编译并归档（跳过签名）"
rm -rf build
xcodebuild archive \
  -project Billiards.xcodeproj \
  -scheme Billiards \
  -archivePath build/Billiards.xcarchive \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  CODE_SIGN_IDENTITY="" \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGNING_ALLOWED=NO \
  OTHER_CODE_SIGN_FLAGS="--timestamp=none" \
  ONLY_ACTIVE_ARCH=YES \
  ARCHS="arm64" \
  VALID_ARCHS="arm64" \
  ENABLE_BITCODE=NO \
  ASSETCATALOG_COMPILER_GENERATE_ASSET_SYMBOLS=NO \
  ENABLE_ASSET_SYMBOL_GENERATION=NO \
  ENABLE_ON_DEMAND_RESOURCES=NO \
  ENABLE_ONLY_ACTIVE_RESOURCES=YES

APP="build/Billiards.xcarchive/Products/Applications/Billiards.app"
if [ ! -d "$APP" ]; then
  echo "ERROR: 找不到编译产物 $APP"
  ls -R build | head -50
  exit 1
fi
if [ ! -f "$APP/www/index.html" ]; then
  echo "ERROR: www/index.html 没被打进 App 包"
  ls -la "$APP" | head -30
  exit 1
fi
echo "资源校验通过：$(du -h "$APP/www/index.html" | cut -f1) / www/index.html"

echo "==> [4/5] 打包成未签名 IPA"
rm -rf Payload Billiards.ipa
mkdir -p Payload
cp -R "$APP" Payload/
rm -rf "Payload/Billiards.app/_CodeSignature" 2>/dev/null || true
rm -f  "Payload/Billiards.app/embedded.mobileprovision" 2>/dev/null || true
rm -f  "Payload/Billiards.app/CodeResources" 2>/dev/null || true
chmod +x "Payload/Billiards.app/Billiards" 2>/dev/null || true

python3 - <<'PY'
import os, zipfile
with zipfile.ZipFile('Billiards.ipa', 'w', zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk('Payload'):
        for f in files:
            p = os.path.join(root, f)
            z.write(p, os.path.relpath(p, '.'))
PY

echo "==> [5/5] 完成"
echo "    产物：$(pwd)/Billiards.ipa （$(du -h Billiards.ipa | cut -f1)，未签名）"
