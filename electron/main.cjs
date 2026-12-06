const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const isDev = process.env.GITDESK_ELECTRON_DEV === '1';
const localAuthToken = crypto.randomBytes(32).toString('hex');

let mainWindow = null;
let serverHandle = null;
let activeOrigin = '';

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for GitDesk backend at ${url}`));
        } else {
          setTimeout(attempt, 200);
        }
      });
    };
    attempt();
  });
}

async function startEmbeddedBackend() {
  if (isDev) {
    const devPort = Number(process.env.GITDESK_DEV_PORT || 3000);
    activeOrigin = `http://127.0.0.1:${devPort}`;
    await waitForServer(`${activeOrigin}/api/repos`);
    return;
  }

  const port = await findFreePort();
  process.env.NODE_ENV = 'production';
  process.env.GITDESK_ELECTRON = '1';
  process.env.GITDESK_LOCAL_TOKEN = localAuthToken;
  process.env.GITDESK_WORKSPACE_ROOT = path.join(app.getPath('userData'), 'workspace');
  process.env.GITDESK_DIST_DIR = path.join(app.getAppPath(), 'dist');

  const bundledServerPath = path.join(app.getAppPath(), 'dist-electron', 'server.mjs');
  const serverModule = await import(pathToFileURL(bundledServerPath).href);
  serverHandle = await serverModule.startServer({
    host: '127.0.0.1',
    port,
    distDir: process.env.GITDESK_DIST_DIR,
  });
  activeOrigin = `http://127.0.0.1:${port}`;
}

function sendMenuAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('gitdesk:menu-action', action);
  }
}

function buildLinuxMenu() {
  const template = [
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
          label: 'Open / New File...',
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
      label: 'View',
      submenu: [
        {
          label: 'Changes',
          accelerator: 'CmdOrCtrl+1',
          click: () => sendMenuAction('tab-changes'),
        },
        {
          label: 'History',
          accelerator: 'CmdOrCtrl+2',
          click: () => sendMenuAction('tab-history'),
        },
        { type: 'separator' },
        {
          label: 'Toggle Git Console',
          accelerator: 'CmdOrCtrl+`',
          click: () => sendMenuAction('toggle-console'),
        },
        {
          label: 'Toggle Light / Dark Theme',
          accelerator: 'CmdOrCtrl+Shift+L',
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
      label: 'Repository',
      submenu: [
        {
          label: 'Switch Repository...',
          accelerator: 'CmdOrCtrl+T',
          click: () => sendMenuAction('open-repo-menu'),
        },
        { type: 'separator' },
        {
          label: 'Fetch / Sync Origin',
          accelerator: 'CmdOrCtrl+Shift+P',
          click: () => sendMenuAction('sync-origin'),
        },
        {
          label: 'Repository Settings...',
          accelerator: 'CmdOrCtrl+,',
          click: () => sendMenuAction('open-settings'),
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
          label: 'Switch Branch...',
          accelerator: 'CmdOrCtrl+B',
          click: () => sendMenuAction('open-branch-menu'),
        },
        { type: 'separator' },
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
      label: 'Help',
      submenu: [
        {
          label: 'Keyboard Shortcuts',
          click: () => sendMenuAction('shortcuts'),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpcHandlers() {
  ipcMain.handle('gitdesk:pick-local-repo', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select a local Git repository folder',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    const chosenDir = result.filePaths[0];
    const hasGit = fs.existsSync(path.join(chosenDir, '.git'));
    if (!hasGit) {
      throw new Error(`The selected folder "${chosenDir}" is not a Git repository (.git folder not found).`);
    }
    return {
      path: chosenDir,
      token: localAuthToken,
    };
  });

  ipcMain.handle('gitdesk:open-path', async (_event, targetPath) => {
    if (typeof targetPath !== 'string' || !path.isAbsolute(targetPath)) {
      return false;
    }
    if (!fs.existsSync(targetPath)) {
      return false;
    }
    await shell.openPath(targetPath);
    return true;
  });
}

async function createMainWindow() {
  const iconPath = path.join(app.getAppPath(), 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    title: 'GitDesk for Linux',
    backgroundColor: '#0d1117',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Restrict navigation strictly to our local origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(activeOrigin)) {
      event.preventDefault();
    }
  });

  // Open only safe external https URLs in the user's Linux default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:') {
        shell.openExternal(parsed.toString());
      }
    } catch {
      // ignore invalid URLs
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(activeOrigin);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.setName('GitDesk for Linux');

app.whenReady().then(async () => {
  registerIpcHandlers();
  buildLinuxMenu();

  try {
    await startEmbeddedBackend();
    await createMainWindow();
  } catch (err) {
    dialog.showErrorBox(
      'GitDesk Startup Error',
      err instanceof Error ? err.message : String(err)
    );
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (serverHandle && typeof serverHandle.close === 'function') {
    serverHandle.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
