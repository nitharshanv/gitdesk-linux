import type {
  CommitCompareResult,
  CommitDetail,
  CommitEntry,
  ConflictFileDetail,
  FileDiff,
  GitCommandLogEntry,
  LinuxDiagnostics,
  ReflogEntry,
  RepoStatusPayload,
  RepoSummary,
  WorktreeInfo,
} from '../types/git';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const gitApi = {
  listRepos: () => apiFetch<{ repos: RepoSummary[] }>('/api/repos'),

  createRepo: (payload: {
    name: string;
    description?: string;
    initReadme?: boolean;
    gitignore?: string;
    license?: string;
    defaultBranch?: string;
  }) =>
    apiFetch<{ repo: RepoSummary }>('/api/repos/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cloneRepo: (url: string, folderName?: string) =>
    apiFetch<{ repo: RepoSummary }>('/api/repos/clone', {
      method: 'POST',
      body: JSON.stringify({ url, folderName }),
    }),

  addLocalRepo: (localPath: string) =>
    apiFetch<{ repo: RepoSummary }>('/api/repos/add-local', {
      method: 'POST',
      body: JSON.stringify({ localPath }),
    }),

  removeRepo: (repoId: string, deleteFiles = false) =>
    apiFetch<{ ok: boolean; removedId: string; deletedFromDisk: boolean }>(
      `/api/repos/${encodeURIComponent(repoId)}?deleteFiles=${deleteFiles ? 'true' : 'false'}`,
      { method: 'DELETE' }
    ),

  toggleFavorite: (repoId: string) =>
    apiFetch<{ isFavorite: boolean }>(
      `/api/repos/${encodeURIComponent(repoId)}/favorite`,
      { method: 'POST' }
    ),

  openInVSCode: (repoId: string) =>
    apiFetch<{ ok: boolean; binary: string | null; command: string; message: string }>(
      `/api/repos/${encodeURIComponent(repoId)}/open-vscode`,
      { method: 'POST' }
    ),

  getStatus: (repoId: string) =>
    apiFetch<RepoStatusPayload>(`/api/repos/${encodeURIComponent(repoId)}/status`),

  getDiff: (
    repoId: string,
    filePath: string,
    mode: 'combined' | 'unstaged' | 'staged' = 'combined',
    ignoreWhitespace = false
  ) =>
    apiFetch<{ diff: FileDiff }>(
      `/api/repos/${encodeURIComponent(repoId)}/diff?path=${encodeURIComponent(filePath)}&mode=${mode}&ignoreWhitespace=${ignoreWhitespace ? 'true' : 'false'}`
    ),

  stage: (repoId: string, paths: string[] | 'all') =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/stage`, {
      method: 'POST',
      body: JSON.stringify({ paths }),
    }),

  unstage: (repoId: string, paths: string[] | 'all') =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/unstage`, {
      method: 'POST',
      body: JSON.stringify({ paths }),
    }),

  hunkAction: (
    repoId: string,
    action: 'stage' | 'unstage' | 'discard',
    fileHeader: string,
    hunkPatch: string
  ) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/hunk`, {
      method: 'POST',
      body: JSON.stringify({ action, fileHeader, hunkPatch }),
    }),

  discardFile: (repoId: string, filePath: string) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/discard`, {
      method: 'POST',
      body: JSON.stringify({ path: filePath }),
    }),

  commit: (
    repoId: string,
    summary: string,
    description: string,
    options?: { amend?: boolean; signoff?: boolean }
  ) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/commit`, {
      method: 'POST',
      body: JSON.stringify({ summary, description, ...options }),
    }),

  undoCommit: (repoId: string) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/undo-commit`, {
      method: 'POST',
    }),

  getHistory: (repoId: string, limit = 80, allBranches = false) =>
    apiFetch<{ commits: CommitEntry[] }>(
      `/api/repos/${encodeURIComponent(repoId)}/history?limit=${limit}&allBranches=${allBranches ? 'true' : 'false'}`
    ),

  compareCommits: (repoId: string, base: string, head: string) =>
    apiFetch<CommitCompareResult>(
      `/api/repos/${encodeURIComponent(repoId)}/compare?base=${encodeURIComponent(base)}&head=${encodeURIComponent(head)}`
    ),

  getCommitDetail: (repoId: string, sha: string) =>
    apiFetch<{ commit: CommitDetail }>(
      `/api/repos/${encodeURIComponent(repoId)}/commits/${encodeURIComponent(sha)}`
    ),

  getCommitFileDiff: (repoId: string, sha: string, filePath: string) =>
    apiFetch<{ diff: FileDiff }>(
      `/api/repos/${encodeURIComponent(repoId)}/commits/${encodeURIComponent(sha)}/diff?path=${encodeURIComponent(filePath)}`
    ),

  revertCommit: (repoId: string, sha: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/repos/${encodeURIComponent(repoId)}/commits/${encodeURIComponent(sha)}/revert`,
      { method: 'POST' }
    ),

  cherryPickCommit: (repoId: string, sha: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/repos/${encodeURIComponent(repoId)}/commits/${encodeURIComponent(sha)}/cherry-pick`,
      { method: 'POST' }
    ),

  checkoutBranch: (repoId: string, name: string) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/branches/checkout`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  createBranch: (repoId: string, name: string, baseRef?: string) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/branches/create`, {
      method: 'POST',
      body: JSON.stringify({ name, baseRef }),
    }),

  deleteBranch: (repoId: string, name: string, force = false) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/branches/delete`, {
      method: 'POST',
      body: JSON.stringify({ name, force }),
    }),

  mergeBranch: (repoId: string, sourceBranch: string) =>
    apiFetch<{ ok: boolean; message: string }>(
      `/api/repos/${encodeURIComponent(repoId)}/branches/merge`,
      {
        method: 'POST',
        body: JSON.stringify({ sourceBranch }),
      }
    ),

  rebaseBranch: (repoId: string, ontoBranch: string) =>
    apiFetch<{ ok: boolean; message: string }>(
      `/api/repos/${encodeURIComponent(repoId)}/branches/rebase`,
      {
        method: 'POST',
        body: JSON.stringify({ ontoBranch }),
      }
    ),

  createTag: (repoId: string, name: string, targetSha?: string, message?: string) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/tags`, {
      method: 'POST',
      body: JSON.stringify({ name, targetSha, message }),
    }),

  fetchOrigin: (repoId: string) =>
    apiFetch<{ ok: boolean; message: string }>(`/api/repos/${encodeURIComponent(repoId)}/fetch`, {
      method: 'POST',
    }),

  pullOrigin: (repoId: string) =>
    apiFetch<{ ok: boolean; message: string }>(`/api/repos/${encodeURIComponent(repoId)}/pull`, {
      method: 'POST',
    }),

  pushOrigin: (repoId: string) =>
    apiFetch<{ ok: boolean; message: string }>(`/api/repos/${encodeURIComponent(repoId)}/push`, {
      method: 'POST',
    }),

  simulateUpstream: (repoId: string) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/simulate-upstream`, {
      method: 'POST',
    }),

  stash: (repoId: string, message?: string, includeUntracked = true) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/stash`, {
      method: 'POST',
      body: JSON.stringify({ message, includeUntracked }),
    }),

  stashAction: (repoId: string, index: number, action: 'pop' | 'apply' | 'drop') =>
    apiFetch<{ ok: boolean }>(
      `/api/repos/${encodeURIComponent(repoId)}/stash/${index}/${action}`,
      { method: 'POST' }
    ),

  getStashDiff: (repoId: string, index: number) =>
    apiFetch<{ diffs: FileDiff[] }>(`/api/repos/${encodeURIComponent(repoId)}/stash/${index}/diff`),

  readFile: (repoId: string, filePath: string) =>
    apiFetch<{ content: string }>(
      `/api/repos/${encodeURIComponent(repoId)}/file?path=${encodeURIComponent(filePath)}`
    ),

  writeFile: (repoId: string, filePath: string, content: string) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/file`, {
      method: 'PUT',
      body: JSON.stringify({ path: filePath, content }),
    }),

  updateConfig: (
    repoId: string,
    payload: { userName?: string; userEmail?: string; description?: string; remoteUrl?: string }
  ) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/config`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getConflictFile: (repoId: string, filePath: string) =>
    apiFetch<{ detail: ConflictFileDetail }>(
      `/api/repos/${encodeURIComponent(repoId)}/conflicts/file?path=${encodeURIComponent(filePath)}`
    ),

  resolveConflictFile: (repoId: string, filePath: string, content: string, markStaged = true) =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/conflicts/resolve`, {
      method: 'POST',
      body: JSON.stringify({ path: filePath, content, markStaged }),
    }),

  mergeStateAction: (repoId: string, action: 'continue' | 'abort') =>
    apiFetch<{ ok: boolean; message: string }>(
      `/api/repos/${encodeURIComponent(repoId)}/merge-state/${action}`,
      { method: 'POST' }
    ),

  listWorktrees: (repoId: string) =>
    apiFetch<{ worktrees: WorktreeInfo[] }>(`/api/repos/${encodeURIComponent(repoId)}/worktrees`),

  addWorktree: (
    repoId: string,
    payload: { branchName: string; folderName?: string; createNewBranch?: boolean }
  ) =>
    apiFetch<{ worktrees: WorktreeInfo[] }>(`/api/repos/${encodeURIComponent(repoId)}/worktrees`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  removeWorktree: (repoId: string, worktreePath: string, force = false) =>
    apiFetch<{ worktrees: WorktreeInfo[] }>(`/api/repos/${encodeURIComponent(repoId)}/worktrees`, {
      method: 'DELETE',
      body: JSON.stringify({ worktreePath, force }),
    }),

  getReflog: (repoId: string, limit = 50) =>
    apiFetch<{ entries: ReflogEntry[] }>(
      `/api/repos/${encodeURIComponent(repoId)}/reflog?limit=${limit}`
    ),

  resetToCommit: (repoId: string, targetSha: string, mode: 'soft' | 'mixed' | 'hard') =>
    apiFetch<{ ok: boolean }>(`/api/repos/${encodeURIComponent(repoId)}/reset`, {
      method: 'POST',
      body: JSON.stringify({ targetSha, mode }),
    }),

  getBranchSafetyCheck: (repoId: string, branchName: string) =>
    apiFetch<{ unmergedCommits: number; commits: string[] }>(
      `/api/repos/${encodeURIComponent(repoId)}/branches/safety?name=${encodeURIComponent(branchName)}`
    ),

  getLinuxDiagnostics: () => apiFetch<{ diagnostics: LinuxDiagnostics }>('/api/diagnostics/linux'),

  getLogs: (repoId: string) =>
    apiFetch<{ logs: GitCommandLogEntry[] }>(`/api/repos/${encodeURIComponent(repoId)}/logs`),

  runConsole: (repoId: string, command: string) =>
    apiFetch<{ output: string; exitCode: number; command: string }>(
      `/api/repos/${encodeURIComponent(repoId)}/console`,
      {
        method: 'POST',
        body: JSON.stringify({ command }),
      }
    ),
};
