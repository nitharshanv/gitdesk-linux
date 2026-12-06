# GitDesk for Linux

A lightweight, standalone Electron GitHub Desktop clone built for Linux with real native `git` execution, unified & split diffs, hunk-level staging, branch management, stashing, commit history inspection, inline file editing, and an integrated Git console.

## Prerequisites

- **Linux** (X11 or Wayland — Ozone Wayland auto-detection is enabled out of the box)
- **Node.js 20+** and **npm**
- **Git 2.30+** installed on `PATH`

## Run as Standalone Electron App (Development)

```bash
npm install
npm run electron:dev
```

## Build Linux Installers Locally

Use the included build script (uses `electron-builder.yml`):

```bash
chmod +x build-linux.sh

# Build all targets (AppImage, deb, rpm, tar.gz) into ./release
./build-linux.sh

# Or build a specific package format
./build-linux.sh appimage
./build-linux.sh deb
./build-linux.sh rpm
```

Or via npm scripts:

```bash
npm run dist:linux
npm run dist:linux:appimage
npm run dist:linux:deb
npm run dist:linux:rpm
```

Installers will be output to `release/`:
- **AppImage**: `chmod +x release/GitDesk*.AppImage && ./release/GitDesk*.AppImage`
- **Debian / Ubuntu**: `sudo apt install ./release/gitdesk-linux_*.deb`
- **Fedora / RHEL**: `sudo dnf install ./release/gitdesk-linux-*.rpm`

## Automated GitHub Actions Builds

Pushing to `main` (or manually triggering the workflow under **Actions → Build Linux Electron App**) automatically builds and attaches `.AppImage`, `.deb`, `.rpm`, and `.tar.gz` artifacts ready to download directly from GitHub.

## Run as Local Web App (Browser Mode)

```bash
npm run dev
```

Then open `http://localhost:3000`.
