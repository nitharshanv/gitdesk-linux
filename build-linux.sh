#!/usr/bin/env bash
set -euo pipefail

# Build GitDesk for Linux standalone Electron packages
# Usage: ./build-linux.sh [all|appimage|deb|rpm|tar.gz]

TARGET="${1:-all}"

for cmd in node npm git; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: '$cmd' is required but not installed on PATH." >&2
    exit 1
  fi
done

if [ ! -d "node_modules" ]; then
  echo "==> Installing dependencies..."
  npm install
fi

echo "==> Building frontend bundle (Vite)..."
npm run build

echo "==> Bundling Electron main & preload processes..."
npm run electron:build:main

echo "==> Packaging Linux standalone Electron build ($TARGET)..."
case "$TARGET" in
  all)
    npx electron-builder --config electron-builder.yml --linux --publish never
    ;;
  appimage|AppImage)
    npx electron-builder --config electron-builder.yml --linux AppImage --publish never
    ;;
  deb)
    npx electron-builder --config electron-builder.yml --linux deb --publish never
    ;;
  rpm)
    npx electron-builder --config electron-builder.yml --linux rpm --publish never
    ;;
  tar.gz|tar)
    npx electron-builder --config electron-builder.yml --linux tar.gz --publish never
    ;;
  *)
    echo "Usage: ./build-linux.sh [all|appimage|deb|rpm|tar.gz]" >&2
    exit 1
    ;;
esac

echo ""
echo "==> Build complete! Output files in ./release:"
ls -lh release/
