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

## Build & Run Standalone Electron App Locally

```bash
npm run electron:start
```

## Package Linux Installers (`.AppImage`, `.deb`, `.rpm`, `.tar.gz`)

```bash
# Build all Linux targets into ./release
npm run dist:linux

# Or build a single target
npm run dist:linux:appimage
npm run dist:linux:deb
```

Installers will be output to the `release/` directory:
- **AppImage**: `chmod +x release/GitDesk*.AppImage && ./release/GitDesk*.AppImage`
- **Debian / Ubuntu**: `sudo apt install ./release/gitdesk-linux_*.deb`
- **Fedora / RHEL**: `sudo dnf install ./release/gitdesk-linux-*.rpm`

## Run as Local Web App (Browser Mode)

```bash
npm run dev
```

Then open `http://localhost:3000`.
