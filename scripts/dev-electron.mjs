import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';

const DEV_URL = 'http://127.0.0.1:3000';

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/repos`);
      if (res.ok) return;
    } catch {
      // server still booting
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for GitDesk dev server at ${url}`);
}

async function run() {
  console.log('[GitDesk Electron] Building Electron main & preload bundles...');
  execFileSync('npm', ['run', 'electron:build:main'], { stdio: 'inherit' });

  console.log('[GitDesk Electron] Starting local Git backend + Vite dev server...');
  const serverProc = spawn('npx', ['tsx', 'server.ts'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      GITDESK_ELECTRON: '1',
    },
  });

  const cleanup = () => {
    if (!serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  await waitForServer(DEV_URL);

  console.log('[GitDesk Electron] Launching native Linux Electron window...');
  const electronProc = spawn('npx', ['electron', 'dist-electron/main.cjs'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      GITDESK_ELECTRON: '1',
      GITDESK_DEV_URL: DEV_URL,
    },
  });

  electronProc.on('close', (code) => {
    cleanup();
    process.exit(code ?? 0);
  });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
