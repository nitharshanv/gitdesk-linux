import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  shell,
  type MenuItemConstructorOptions,
} from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createGitDeskApp } from '../server/app.ts';
import { getVerifiedRepoFolderPath, openRepositoryInVSCode } from '../server/gitEngine.ts';

// Enable native Wayland/X11 Ozone detection on Linux desktops (GNOME, KDE, Hyprland, Sway)
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  app.commandLine.appendSwitch('enable-features', 'WaylandWindowDecorations');
}
// Ensure Linux desktop proxy settings never intercept the embedded 127.0.0.1 backend
app.commandLine.appendSwitch('proxy-bypass-list', '127.0.0.1;localhost;::1;<local>');

app.setName('GitDesk for Linux');

let mainWindow: BrowserWindow | null = null;
let embeddedServer: http.Server | null = null;
let appOrigin = 'http://127.0.0.1:3000';

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function sendMenuAction(action: string) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('menu:action', action);
  }
}

function buildNativeLinuxMenu() {
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New Repository...',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendMenuAction('create-repo'),
        },
        {
          label: 'Add Local Repository...',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendMenuAction('add-local-repo'),
        },
        {
          label: 'Clone Repository...',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendMenuAction('clone-repo'),
        },
        { type: 'separator' },
        {
          label: 'Open or Create File...',
          accelerator: 'CmdOrCtrl+P',
          click: () => sendMenuAction('open-file'),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Quit GitDesk' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Repository',
      submenu: [
        {
          label: 'Push Origin',
          click: () => sendMenuAction('push'),
        },
        {
          label: 'Pull Origin',
          click: () => sendMenuAction('pull'),
        },
        {
          label: 'Fetch Origin',
          accelerator: 'CmdOrCtrl+Shift+F',
          click: () => sendMenuAction('fetch'),
        },
        { type: 'separator' },
        {
          label: 'Open in Visual Studio Code',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => sendMenuAction('open-in-vscode'),
        },
        {
          label: 'Open in File Manager',
          click: () => sendMenuAction('open-in-fm'),
        },
        {
          label: 'Repository Settings...',
          click: () => sendMenuAction('settings'),
        },
        { type: 'separator' },
        {
          label: 'Remove Repository...',
          click: () => sendMenuAction('remove-repo'),
        },
      ],
    },
    {
      label: 'Branch',
      submenu: [
        {
          label: 'New Branch...',
          accelerator: 'CmdOrCtrl+Shift+N',
          click: () => sendMenuAction('create-branch'),
        },
        {
          label: 'Merge into Current Branch...',
          click: () => sendMenuAction('merge-branch'),
        },
        {
          label: 'Rebase Current Branch...',
          click: () => sendMenuAction('rebase-branch'),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Command Palette...',
          accelerator: 'CmdOrCtrl+K',
          click: () => sendMenuAction('command-palette'),
        },
        { type: 'separator' },
        {
          label: 'Changes',
          accelerator: 'CmdOrCtrl+1',
          click: () => sendMenuAction('tab-changes'),
        },
        {
          label: 'Interactive Git Graph',
          accelerator: 'CmdOrCtrl+2',
          click: () => sendMenuAction('tab-graph'),
        },
        {
          label: 'Git Worktrees',
          accelerator: 'CmdOrCtrl+3',
          click: () => sendMenuAction('tab-worktrees'),
        },
        {
          label: 'Safety & Reflog Center',
          accelerator: 'CmdOrCtrl+4',
          click: () => sendMenuAction('tab-safety'),
        },
        {
          label: 'Repositories Dashboard',
          accelerator: 'CmdOrCtrl+5',
          click: () => sendMenuAction('tab-dashboard'),
        },
        { type: 'separator' },
        {
          label: 'Toggle Git Console',
          accelerator: 'CmdOrCtrl+`',
          click: () => sendMenuAction('toggle-console'),
        },
        {
          label: 'Toggle Light / Dark Theme',
          click: () => sendMenuAction('toggle-theme'),
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Keyboard Shortcuts',
          click: () => sendMenuAction('shortcuts'),
        },
        {
          label: 'About GitDesk for Linux',
          click: () => {
            if (!mainWindow) return;
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About GitDesk for Linux',
              message: 'GitDesk for Linux',
              detail: `Version ${app.getVersion()}\nStandalone Linux Visual Git Client powered by Electron & native Git.`,
            });
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function resolveStaticDistDir(): string {
  const appPath = app.getAppPath();
  const candidates = [
    // Prefer unpacked dist folder when asarUnpack is used
    appPath.endsWith('app.asar')
      ? path.join(appPath.replace(/app\.asar$/, 'app.asar.unpacked'), 'dist')
      : '',
    path.join(appPath, 'dist'),
    path.resolve(__dirname, '..', 'dist'),
    path.resolve(process.cwd(), 'dist'),
  ].filter(Boolean);

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return path.join(appPath, 'dist');
}

function waitForBackendReady(url: string, timeoutMs = 6000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const probe = () => {
      const req = http.get(`${url}/api/runtime`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else if (Date.now() < deadline) {
          setTimeout(probe, 100);
        } else {
          reject(new Error(`Embedded server responded with HTTP ${res.statusCode}`));
        }
      });
      req.on('error', (err) => {
        if (Date.now() < deadline) {
          setTimeout(probe, 100);
        } else {
          reject(err);
        }
      });
      req.setTimeout(1500, () => {
        req.destroy();
      });
    };
    probe();
  });
}

async function startEmbeddedBackend(): Promise<string> {
  const devUrl = process.env.GITDESK_DEV_URL;
  if (devUrl) {
    return devUrl;
  }

  process.env.GITDESK_ELECTRON = '1';
  process.env.GITDESK_WORKSPACE_DIR = path.join(app.getPath('userData'), 'workspace');

  const staticDir = resolveStaticDistDir();
  const expressApp = await createGitDeskApp({ staticDir, devVite: false });

  const baseUrl = await new Promise<string>((resolve, reject) => {
    const server = expressApp.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Failed to bind local loopback port for GitDesk backend.'));
        return;
      }
      embeddedServer = server;
      resolve(`http://127.0.0.1:${address.port}`);
    });
    server.on('error', reject);
  });

  await waitForBackendReady(baseUrl);
  return baseUrl;
}

function registerIpcHandlers() {
  ipcMain.handle('dialog:openDirectory', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Local Git Repository Folder',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('shell:openRepoFolder', async (_event, repoId: unknown) => {
    if (typeof repoId !== 'string' || !repoId.trim()) {
      throw new Error('Invalid repository identifier.');
    }
    const dir = await getVerifiedRepoFolderPath(repoId);
    const errMsg = await shell.openPath(dir);
    if (errMsg) {
      throw new Error(errMsg);
    }
    return true;
  });

  ipcMain.handle('shell:openInVSCode', async (_event, repoId: unknown) => {
    if (typeof repoId !== 'string' || !repoId.trim()) {
      throw new Error('Invalid repository identifier.');
    }
    const result = await openRepositoryInVSCode(repoId);
    if (!result.ok) {
      throw new Error(result.message);
    }
    return { ok: true, binary: result.binary || 'code' };
  });
}

async function createMainWindow(url: string) {
  appOrigin = new URL(url).origin;
  const iconCandidate = path.join(app.getAppPath(), 'build', 'icon.png');
  const iconPath = fs.existsSync(iconCandidate) ? iconCandidate : undefined;

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    title: 'GitDesk for Linux',
    backgroundColor: '#0d1117',
    ...(iconPath ? { icon: iconPath } : {}),
    show: false,
    webPreferences: {
      preload: path.join(app.getAppPath(), 'dist-electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Bypass any Linux system proxy so Chromium always connects directly to 127.0.0.1
  await mainWindow.webContents.session.setProxy({ mode: 'direct' });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Security: keep renderer navigation locked to the local GitDesk server origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      if (new URL(targetUrl).origin !== appOrigin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  // Security: open only verified HTTPS links externally in the user's Linux browser
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol === 'https:') {
        shell.openExternal(parsed.toString());
      }
    } catch {
      // ignore malformed URLs
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const targetUrl = url.endsWith('/') ? url : `${url}/`;
  try {
    await mainWindow.loadURL(targetUrl);
  } catch {
    // Retry once after a brief delay in case Chromium's network service was still initializing
    await new Promise((r) => setTimeout(r, 350));
    await mainWindow.loadURL(targetUrl);
  }
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  try {
    process.env.GITDESK_ELECTRON = '1';
    if (!process.env.GITDESK_WORKSPACE_DIR) {
      process.env.GITDESK_WORKSPACE_DIR = path.join(app.getPath('userData'), 'workspace');
    }
    buildNativeLinuxMenu();
    registerIpcHandlers();
    const url = await startEmbeddedBackend();
    await createMainWindow(url);
  } catch (err) {
    console.error('Failed to launch GitDesk for Linux:', err);
    dialog.showErrorBox(
      'GitDesk Startup Error',
      err instanceof Error ? err.message : 'Unable to start GitDesk backend.'
    );
    app.quit();
  }
});

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    const url = process.env.GITDESK_DEV_URL || appOrigin;
    await createMainWindow(url);
  }
});

app.on('window-all-closed', () => {
  if (embeddedServer) {
    embeddedServer.close();
    embeddedServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
