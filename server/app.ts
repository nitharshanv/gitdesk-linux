import express from 'express';
import path from 'node:path';
import {
  applyHunkAction,
  cherryPickCommit,
  cloneRepository,
  createBranch,
  createCommit,
  createNewRepository,
  createTag,
  deleteBranch,
  discardFileChanges,
  ensureWorkspaceReady,
  fetchOrigin,
  getCommandLogs,
  getCommitDetail,
  getCommitFileDiff,
  getCommitHistory,
  getFileDiff,
  getRepoStatus,
  getStashDiff,
  getWorkspaceRoot,
  isElectronMode,
  listRepositories,
  mergeBranch,
  pullOrigin,
  pushOrigin,
  readRepoFile,
  rebaseBranch,
  registerLocalRepository,
  revertCommit,
  runSafeGitConsoleCommand,
  simulateUpstreamCommit,
  stageFiles,
  stashAction,
  stashChanges,
  switchBranch,
  undoLastCommit,
  unstageFiles,
  updateRepoConfig,
  writeRepoFile,
} from './gitEngine.ts';

function sendError(res: express.Response, err: unknown, status = 400) {
  const message = err instanceof Error ? err.message : 'Unexpected Git operation error';
  res.status(status).json({ error: message });
}

export async function createGitDeskApp(options?: {
  staticDir?: string;
  devVite?: boolean;
}): Promise<express.Express> {
  await ensureWorkspaceReady();

  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/runtime', (_req, res) => {
    res.json({
      isElectron: isElectronMode(),
      platform: process.platform,
      workspaceDir: getWorkspaceRoot(),
    });
  });

  // Preview route for the standalone GitHub Pages publishing HTML site
  const docsDir = path.resolve(process.cwd(), 'docs');
  app.use('/publish', express.static(docsDir));
  app.get('/publish', (_req, res) => {
    res.sendFile(path.join(docsDir, 'index.html'));
  });

  // Repositories
  app.get('/api/repos', async (_req, res) => {
    try {
      const repos = await listRepositories();
      res.json({ repos });
    } catch (err) {
      sendError(res, err, 500);
    }
  });

  app.post('/api/repos/create', async (req, res) => {
    try {
      const repo = await createNewRepository(req.body || {});
      res.json({ repo });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/clone', async (req, res) => {
    try {
      const { url, folderName } = req.body || {};
      const repo = await cloneRepository(
        String(url || ''),
        folderName ? String(folderName) : undefined
      );
      res.json({ repo });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/add-local', async (req, res) => {
    try {
      const { localPath } = req.body || {};
      const repo = await registerLocalRepository(String(localPath || ''));
      res.json({ repo });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Status & Diffs
  app.get('/api/repos/:repoId/status', async (req, res) => {
    try {
      const status = await getRepoStatus(req.params.repoId);
      res.json(status);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get('/api/repos/:repoId/diff', async (req, res) => {
    try {
      const filePath = String(req.query.path || '');
      const modeParam = String(req.query.mode || 'combined');
      const mode =
        modeParam === 'staged' || modeParam === 'unstaged' ? modeParam : 'combined';
      const diff = await getFileDiff(req.params.repoId, filePath, mode);
      res.json({ diff });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Stage / Unstage / Hunk / Discard
  app.post('/api/repos/:repoId/stage', async (req, res) => {
    try {
      const { paths } = req.body || {};
      await stageFiles(
        req.params.repoId,
        paths === 'all' ? 'all' : Array.isArray(paths) ? paths : []
      );
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/unstage', async (req, res) => {
    try {
      const { paths } = req.body || {};
      await unstageFiles(
        req.params.repoId,
        paths === 'all' ? 'all' : Array.isArray(paths) ? paths : []
      );
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/hunk', async (req, res) => {
    try {
      const { action, fileHeader, hunkPatch } = req.body || {};
      if (action !== 'stage' && action !== 'unstage' && action !== 'discard') {
        throw new Error('Invalid hunk action.');
      }
      await applyHunkAction(
        req.params.repoId,
        action,
        String(fileHeader || ''),
        String(hunkPatch || '')
      );
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/discard', async (req, res) => {
    try {
      const { path: filePath } = req.body || {};
      await discardFileChanges(req.params.repoId, String(filePath || ''));
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Commit & Undo
  app.post('/api/repos/:repoId/commit', async (req, res) => {
    try {
      const { summary, description, amend, signoff } = req.body || {};
      await createCommit(req.params.repoId, String(summary || ''), String(description || ''), {
        amend: Boolean(amend),
        signoff: Boolean(signoff),
      });
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/undo-commit', async (req, res) => {
    try {
      await undoLastCommit(req.params.repoId);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  // History & Commit Details
  app.get('/api/repos/:repoId/history', async (req, res) => {
    try {
      const limit = parseInt(String(req.query.limit || '60'), 10) || 60;
      const commits = await getCommitHistory(req.params.repoId, limit);
      res.json({ commits });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get('/api/repos/:repoId/commits/:sha', async (req, res) => {
    try {
      const commit = await getCommitDetail(req.params.repoId, req.params.sha);
      res.json({ commit });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get('/api/repos/:repoId/commits/:sha/diff', async (req, res) => {
    try {
      const filePath = String(req.query.path || '');
      const diff = await getCommitFileDiff(req.params.repoId, req.params.sha, filePath);
      res.json({ diff });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/commits/:sha/revert', async (req, res) => {
    try {
      await revertCommit(req.params.repoId, req.params.sha);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/commits/:sha/cherry-pick', async (req, res) => {
    try {
      await cherryPickCommit(req.params.repoId, req.params.sha);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Branches & Tags
  app.post('/api/repos/:repoId/branches/checkout', async (req, res) => {
    try {
      const { name } = req.body || {};
      await switchBranch(req.params.repoId, String(name || ''));
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/branches/create', async (req, res) => {
    try {
      const { name, baseRef } = req.body || {};
      await createBranch(
        req.params.repoId,
        String(name || ''),
        baseRef ? String(baseRef) : undefined
      );
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/branches/delete', async (req, res) => {
    try {
      const { name, force } = req.body || {};
      await deleteBranch(req.params.repoId, String(name || ''), Boolean(force));
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/branches/merge', async (req, res) => {
    try {
      const { sourceBranch } = req.body || {};
      const message = await mergeBranch(req.params.repoId, String(sourceBranch || ''));
      res.json({ ok: true, message });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/branches/rebase', async (req, res) => {
    try {
      const { ontoBranch } = req.body || {};
      const message = await rebaseBranch(req.params.repoId, String(ontoBranch || ''));
      res.json({ ok: true, message });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/tags', async (req, res) => {
    try {
      const { name, targetSha, message } = req.body || {};
      await createTag(
        req.params.repoId,
        String(name || ''),
        targetSha ? String(targetSha) : undefined,
        message ? String(message) : undefined
      );
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Remote operations
  app.post('/api/repos/:repoId/fetch', async (req, res) => {
    try {
      const message = await fetchOrigin(req.params.repoId);
      res.json({ ok: true, message });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/pull', async (req, res) => {
    try {
      const message = await pullOrigin(req.params.repoId);
      res.json({ ok: true, message });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/push', async (req, res) => {
    try {
      const message = await pushOrigin(req.params.repoId);
      res.json({ ok: true, message });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/simulate-upstream', async (req, res) => {
    try {
      await simulateUpstreamCommit(req.params.repoId);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Stashes
  app.post('/api/repos/:repoId/stash', async (req, res) => {
    try {
      const { message, includeUntracked } = req.body || {};
      await stashChanges(
        req.params.repoId,
        message ? String(message) : undefined,
        includeUntracked !== false
      );
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/repos/:repoId/stash/:index/:action', async (req, res) => {
    try {
      const index = parseInt(req.params.index, 10);
      const action = req.params.action;
      if (action !== 'pop' && action !== 'apply' && action !== 'drop') {
        throw new Error('Invalid stash action.');
      }
      await stashAction(req.params.repoId, index, action);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get('/api/repos/:repoId/stash/:index/diff', async (req, res) => {
    try {
      const index = parseInt(req.params.index, 10);
      const diffs = await getStashDiff(req.params.repoId, index);
      res.json({ diffs });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Files & Config
  app.get('/api/repos/:repoId/file', async (req, res) => {
    try {
      const filePath = String(req.query.path || '');
      const content = await readRepoFile(req.params.repoId, filePath);
      res.json({ content });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put('/api/repos/:repoId/file', async (req, res) => {
    try {
      const { path: filePath, content } = req.body || {};
      await writeRepoFile(req.params.repoId, String(filePath || ''), String(content ?? ''));
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put('/api/repos/:repoId/config', async (req, res) => {
    try {
      await updateRepoConfig(req.params.repoId, req.body || {});
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Safe Git Console & Logs
  app.get('/api/repos/:repoId/logs', (req, res) => {
    res.json({ logs: getCommandLogs(req.params.repoId) });
  });

  app.post('/api/repos/:repoId/console', async (req, res) => {
    try {
      const { command } = req.body || {};
      const result = await runSafeGitConsoleCommand(req.params.repoId, String(command || ''));
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  if (options?.devVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = options?.staticDir || path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
