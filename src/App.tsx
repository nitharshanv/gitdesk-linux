import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Command,
  FileDiff as FileDiffIcon,
  GitGraph,
  Layers,
  LayoutGrid,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { CommandPalette } from './components/CommandPalette';
import { ConflictResolverView } from './components/ConflictResolverView';
import { GitConsoleDrawer } from './components/GitConsoleDrawer';
import { GitGraphView } from './components/GitGraphView';
import { LeftSidebar } from './components/LeftSidebar';
import { MainViewport } from './components/MainViewport';
import { RepoDashboardView } from './components/RepoDashboardView';
import { type ActiveModal, RepoModals } from './components/RepoModals';
import { SafetyCenterView } from './components/SafetyCenterView';
import { TopToolbar } from './components/TopToolbar';
import { WorktreesView } from './components/WorktreesView';
import { gitApi } from './lib/gitApi';
import type {
  ChangedFile,
  CommitDetail,
  CommitEntry,
  FileDiff,
  GitCommandLogEntry,
  RepoStatusPayload,
  RepoSummary,
} from './types/git';

type WorkspaceView = 'changes' | 'graph' | 'worktrees' | 'safety' | 'dashboard';

interface ToastNotice {
  id: number;
  kind: 'success' | 'error';
  message: string;
}

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [activeRepoId, setActiveRepoId] = useState<string | null>(null);
  const [status, setStatus] = useState<RepoStatusPayload | null>(null);
  const [commits, setCommits] = useState<CommitEntry[]>([]);
  const [logs, setLogs] = useState<GitCommandLogEntry[]>([]);

  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('changes');
  const [activeTab, setActiveTab] = useState<'changes' | 'history'>('changes');
  const [openMenu, setOpenMenu] = useState<'repo' | 'branch' | 'sync' | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [conflictResolverOpen, setConflictResolverOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Working tree diff state
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [diffScope, setDiffScope] = useState<'combined' | 'unstaged' | 'staged'>('combined');
  const [diffViewMode, setDiffViewMode] = useState<'unified' | 'split'>('unified');
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [fileDiff, setFileDiff] = useState<FileDiff | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);

  // Inline editor state
  const [editingFilePath, setEditingFilePath] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [editingOriginalContent, setEditingOriginalContent] = useState('');
  const [savingFile, setSavingFile] = useState(false);

  // Stash preview state
  const [selectedStashIndex, setSelectedStashIndex] = useState<number | null>(null);
  const [stashDiffs, setStashDiffs] = useState<FileDiff[]>([]);

  // Commit history inspector state
  const [selectedCommitSha, setSelectedCommitSha] = useState<string | null>(null);
  const [commitDetail, setCommitDetail] = useState<CommitDetail | null>(null);
  const [selectedCommitFile, setSelectedCommitFile] = useState<string | null>(null);
  const [commitFileDiff, setCommitFileDiff] = useState<FileDiff | null>(null);
  const [commitLoading, setCommitLoading] = useState(false);

  // Action busy states
  const [syncing, setSyncing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [consoleRunning, setConsoleRunning] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    const id = Date.now();
    setToast({ id, kind, message });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, kind === 'error' ? 8500 : 3600);
  }, []);

  // Sync Tailwind v4 .dark class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const refreshRepo = useCallback(
    async (repoId: string, preserveSelection = true) => {
      const [reposRes, statusRes, historyRes, logsRes] = await Promise.all([
        gitApi.listRepos(),
        gitApi.getStatus(repoId),
        gitApi.getHistory(repoId),
        gitApi.getLogs(repoId),
      ]);
      setRepos(reposRes.repos);
      setStatus(statusRes);
      setCommits(historyRes.commits);
      setLogs(logsRes.logs);

      setSelectedFilePath((prev) => {
        if (preserveSelection && prev && statusRes.files.some((f) => f.path === prev)) {
          return prev;
        }
        return statusRes.files[0]?.path || null;
      });

      setSelectedCommitSha((prev) => {
        if (preserveSelection && prev && historyRes.commits.some((c) => c.sha === prev)) {
          return prev;
        }
        return historyRes.commits[0]?.sha || null;
      });

      setRefreshTick((t) => t + 1);
    },
    []
  );

  // Initial load
  useEffect(() => {
    gitApi
      .listRepos()
      .then(({ repos: list }) => {
        setRepos(list);
        if (list.length > 0) {
          const initial = list.find((r) => r.id === 'hyprland-dots') || list[0];
          setActiveRepoId(initial.id);
        } else {
          setWorkspaceView('dashboard');
        }
      })
      .catch((err) => showToast('error', err.message));
  }, [showToast]);

  // Load selected repo
  useEffect(() => {
    if (!activeRepoId) return;
    setEditingFilePath(null);
    setSelectedStashIndex(null);
    setConflictResolverOpen(false);
    refreshRepo(activeRepoId, false).catch((err) => showToast('error', err.message));
  }, [activeRepoId, refreshRepo, showToast]);

  // Load diff for active changed file
  useEffect(() => {
    if (
      !activeRepoId ||
      !selectedFilePath ||
      workspaceView !== 'changes' ||
      activeTab !== 'changes' ||
      selectedStashIndex !== null ||
      conflictResolverOpen
    ) {
      setFileDiff(null);
      return;
    }
    let cancelled = false;
    setDiffLoading(true);
    gitApi
      .getDiff(activeRepoId, selectedFilePath, diffScope, ignoreWhitespace)
      .then(({ diff }) => {
        if (!cancelled) setFileDiff(diff);
      })
      .catch(() => {
        if (!cancelled) setFileDiff(null);
      })
      .finally(() => {
        if (!cancelled) setDiffLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeRepoId,
    selectedFilePath,
    diffScope,
    ignoreWhitespace,
    workspaceView,
    activeTab,
    selectedStashIndex,
    conflictResolverOpen,
    status,
  ]);

  // Load commit detail when selected in History
  useEffect(() => {
    if (!activeRepoId || !selectedCommitSha || activeTab !== 'history') return;
    let cancelled = false;
    setCommitLoading(true);
    gitApi
      .getCommitDetail(activeRepoId, selectedCommitSha)
      .then(({ commit }) => {
        if (cancelled) return;
        setCommitDetail(commit);
        setSelectedCommitFile(commit.files[0]?.path || null);
      })
      .catch(() => {
        if (!cancelled) {
          setCommitDetail(null);
          setSelectedCommitFile(null);
        }
      })
      .finally(() => {
        if (!cancelled) setCommitLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRepoId, selectedCommitSha, activeTab]);

  // Load commit file diff
  useEffect(() => {
    if (!activeRepoId || !selectedCommitSha || !selectedCommitFile || activeTab !== 'history') {
      setCommitFileDiff(null);
      return;
    }
    let cancelled = false;
    gitApi
      .getCommitFileDiff(activeRepoId, selectedCommitSha, selectedCommitFile)
      .then(({ diff }) => {
        if (!cancelled) setCommitFileDiff(diff);
      })
      .catch(() => {
        if (!cancelled) setCommitFileDiff(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRepoId, selectedCommitSha, selectedCommitFile, activeTab]);

  // Global Linux desktop keyboard shortcuts
  const handleSyncOrigin = useCallback(async () => {
    if (!activeRepoId || !status) return;
    setSyncing(true);
    try {
      if (status.repo.behind > 0) {
        const res = await gitApi.pullOrigin(activeRepoId);
        showToast('success', res.message || 'Pulled latest commits from origin');
      } else if (status.repo.ahead > 0) {
        const res = await gitApi.pushOrigin(activeRepoId);
        showToast('success', res.message || 'Pushed commits to origin');
      } else {
        const res = await gitApi.fetchOrigin(activeRepoId);
        showToast('success', res.message || 'Fetched latest refs from origin');
      }
      await refreshRepo(activeRepoId);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }, [activeRepoId, status, refreshRepo, showToast]);

  const handleOpenInVSCode = useCallback(
    async (repoId?: string | null) => {
      const targetId = repoId || activeRepoId;
      if (!targetId) return;
      try {
        if (window.gitdeskElectron?.openInVSCode) {
          const res = await window.gitdeskElectron.openInVSCode(targetId);
          showToast('success', `Opened repository in Visual Studio Code (${res.binary})`);
          return;
        }
        const res = await gitApi.openInVSCode(targetId);
        if (res.ok) {
          showToast('success', res.message || `Opened repository in ${res.binary || 'VS Code'}`);
        } else {
          if (res.command) {
            navigator.clipboard?.writeText(res.command).catch(() => {});
          }
          showToast(
            'error',
            res.command
              ? `${res.message} — copied "${res.command}" to clipboard`
              : res.message
          );
        }
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Could not launch VS Code');
      }
    },
    [activeRepoId, showToast]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpenMenu(null);
        setCommandPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleOpenInVSCode();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setOpenMenu((m) => (m === 'repo' ? null : 'repo'));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setOpenMenu((m) => (m === 'branch' ? null : 'branch'));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setConsoleOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handleSyncOrigin();
      } else if (!inInput && !commandPaletteOpen && e.key === '?') {
        e.preventDefault();
        setModal({ type: 'shortcuts' });
      } else if (!inInput && !commandPaletteOpen && e.key === '1') {
        setWorkspaceView('changes');
        setActiveTab('changes');
        setConflictResolverOpen(false);
      } else if (!inInput && !commandPaletteOpen && e.key === '2') {
        setWorkspaceView('changes');
        setActiveTab('history');
        setConflictResolverOpen(false);
      } else if (!inInput && !commandPaletteOpen && e.key === '3') {
        setWorkspaceView('graph');
      } else if (!inInput && !commandPaletteOpen && e.key === '4') {
        setWorkspaceView('worktrees');
      } else if (!inInput && !commandPaletteOpen && e.key === '5') {
        setWorkspaceView('safety');
      } else if (!inInput && !commandPaletteOpen && e.key === '6') {
        setWorkspaceView('dashboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSyncOrigin, handleOpenInVSCode, commandPaletteOpen]);

  // Handlers
  const handleToggleStageFile = async (file: ChangedFile) => {
    if (!activeRepoId) return;
    try {
      if (file.staged && !file.partiallyStaged) {
        await gitApi.unstage(activeRepoId, [file.path]);
      } else {
        await gitApi.stage(activeRepoId, [file.path]);
      }
      await refreshRepo(activeRepoId);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Stage toggle failed');
    }
  };

  const handleToggleStageAll = async () => {
    if (!activeRepoId || !status) return;
    const allStaged = status.files.length > 0 && status.files.every((f) => f.staged);
    try {
      if (allStaged) {
        await gitApi.unstage(activeRepoId, 'all');
      } else {
        await gitApi.stage(activeRepoId, 'all');
      }
      await refreshRepo(activeRepoId);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update index');
    }
  };

  const handleHunkAction = async (
    action: 'stage' | 'unstage' | 'discard',
    fileHeader: string,
    hunkPatch: string
  ) => {
    if (!activeRepoId) return;
    try {
      await gitApi.hunkAction(activeRepoId, action, fileHeader, hunkPatch);
      await refreshRepo(activeRepoId);
      showToast(
        'success',
        action === 'stage'
          ? 'Staged hunk'
          : action === 'unstage'
            ? 'Unstaged hunk'
            : 'Discarded hunk'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Hunk patch failed');
    }
  };

  const handleDiscardFile = (filePath: string) => {
    if (!activeRepoId) return;
    setModal({
      type: 'confirm',
      title: 'Discard changes',
      message: `Are you sure you want to permanently discard all local changes in "${filePath}"? This cannot be undone.`,
      confirmLabel: 'Discard changes',
      destructive: true,
      onConfirm: async () => {
        await gitApi.discardFile(activeRepoId, filePath);
        await refreshRepo(activeRepoId);
        showToast('success', `Discarded changes in ${filePath}`);
      },
    });
  };

  const handleCommit = async (
    summary: string,
    description: string,
    options: { amend: boolean; signoff: boolean }
  ) => {
    if (!activeRepoId || !status) return;
    setCommitting(true);
    try {
      const stagedCount = status.files.filter((f) => f.staged).length;
      if (!options.amend && stagedCount === 0 && status.files.length > 0) {
        await gitApi.stage(activeRepoId, 'all');
      }
      await gitApi.commit(activeRepoId, summary, description, options);
      await refreshRepo(activeRepoId);
      showToast('success', options.amend ? 'Amended last commit' : `Committed to ${status.repo.branch}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Commit failed');
      throw err;
    } finally {
      setCommitting(false);
    }
  };

  const handleUndoLastCommit = async () => {
    if (!activeRepoId) return;
    try {
      await gitApi.undoCommit(activeRepoId);
      await refreshRepo(activeRepoId);
      showToast('success', 'Undid last commit — changes restored to staged index');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Undo failed');
    }
  };

  const handleStartEditFile = async (filePath: string) => {
    if (!activeRepoId) return;
    try {
      const { content } = await gitApi.readFile(activeRepoId, filePath);
      setEditingFilePath(filePath);
      setEditingContent(content);
      setEditingOriginalContent(content);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not open file');
    }
  };

  const handleSaveFile = async () => {
    if (!activeRepoId || !editingFilePath) return;
    setSavingFile(true);
    try {
      await gitApi.writeFile(activeRepoId, editingFilePath, editingContent);
      setEditingOriginalContent(editingContent);
      await refreshRepo(activeRepoId);
      setSelectedFilePath(editingFilePath);
      setActiveTab('changes');
      showToast('success', `Saved ${editingFilePath}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save file');
    } finally {
      setSavingFile(false);
    }
  };

  const handleSelectStash = async (index: number) => {
    if (!activeRepoId) return;
    setSelectedStashIndex(index);
    setEditingFilePath(null);
    try {
      const { diffs } = await gitApi.getStashDiff(activeRepoId, index);
      setStashDiffs(diffs);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not load stash diff');
    }
  };

  const handleStashAll = async () => {
    if (!activeRepoId) return;
    try {
      await gitApi.stash(activeRepoId, `Changes on ${status?.repo.branch || 'branch'}`, true);
      await refreshRepo(activeRepoId);
      showToast('success', 'Stashed working tree changes');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Stash failed');
    }
  };

  const handleStashAction = async (index: number, action: 'pop' | 'apply' | 'drop') => {
    if (!activeRepoId) return;
    try {
      await gitApi.stashAction(activeRepoId, index, action);
      setSelectedStashIndex(null);
      setStashDiffs([]);
      await refreshRepo(activeRepoId);
      showToast(
        'success',
        action === 'pop' ? 'Restored & popped stash' : action === 'apply' ? 'Applied stash' : 'Dropped stash'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Stash operation failed');
    }
  };

  const handleCheckoutBranch = async (branchName: string) => {
    if (!activeRepoId) return;
    try {
      await gitApi.checkoutBranch(activeRepoId, branchName);
      setSelectedStashIndex(null);
      await refreshRepo(activeRepoId, false);
      showToast('success', `Switched to branch ${branchName}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Branch switch failed');
    }
  };

  const handleDeleteBranch = async (branchName: string) => {
    if (!activeRepoId) return;
    let message = `Delete local branch "${branchName}"?`;
    try {
      const check = await gitApi.getBranchSafetyCheck(activeRepoId, branchName);
      if (check.unmergedCommits > 0) {
        const preview = check.commits.slice(0, 3).join('; ');
        message = `Branch "${branchName}" has ${check.unmergedCommits} unmerged commit${check.unmergedCommits === 1 ? '' : 's'} not in HEAD (${preview}${check.unmergedCommits > 3 ? '...' : ''}). Force deleting will remove this branch ref (recoverable temporarily via Reflog).`;
      } else {
        message = `Branch "${branchName}" is fully merged into HEAD. Delete this local branch?`;
      }
    } catch {
      message = `Delete local branch "${branchName}"? Unmerged commits on this branch will be detached if forced.`;
    }
    setModal({
      type: 'confirm',
      title: 'Delete branch',
      message,
      confirmLabel: 'Delete branch',
      destructive: true,
      onConfirm: async () => {
        await gitApi.deleteBranch(activeRepoId, branchName, true);
        await refreshRepo(activeRepoId);
        showToast('success', `Deleted branch ${branchName}`);
      },
    });
  };

  const handleToggleFavoriteRepo = useCallback(
    async (repoId: string) => {
      try {
        await gitApi.toggleFavorite(repoId);
        const { repos: nextRepos } = await gitApi.listRepos();
        setRepos(nextRepos);
        if (repoId === activeRepoId) {
          setStatus((prev) =>
            prev
              ? {
                  ...prev,
                  repo: {
                    ...prev.repo,
                    isFavorite: nextRepos.find((r) => r.id === repoId)?.isFavorite ?? prev.repo.isFavorite,
                  },
                }
              : prev
          );
        }
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Failed to update favorite');
      }
    },
    [activeRepoId, showToast]
  );

  const handleRemoveRepo = useCallback(
    async (repoId: string, deleteFiles: boolean) => {
      const res = await gitApi.removeRepo(repoId, deleteFiles);
      const { repos: nextRepos } = await gitApi.listRepos();
      setRepos(nextRepos);
      if (activeRepoId === repoId) {
        if (nextRepos.length > 0) {
          setActiveRepoId(nextRepos[0].id);
        } else {
          setActiveRepoId(null);
          setStatus(null);
          setCommits([]);
          setWorkspaceView('dashboard');
        }
      }
      showToast(
        'success',
        res.deletedFromDisk
          ? 'Removed repository and deleted workspace files'
          : 'Removed repository from GitDesk (files kept on disk)'
      );
    },
    [activeRepoId, showToast]
  );

  const handleResetToCommit = useCallback(
    async (sha: string, mode: 'soft' | 'mixed' | 'hard') => {
      if (!activeRepoId) return;
      await gitApi.resetToCommit(activeRepoId, sha, mode);
      await refreshRepo(activeRepoId);
      showToast('success', `Reset HEAD (--${mode}) to ${sha.slice(0, 7)}`);
    },
    [activeRepoId, refreshRepo, showToast]
  );

  const handleFetchSpecificRepo = useCallback(
    async (repoId: string) => {
      try {
        const res = await gitApi.fetchOrigin(repoId);
        if (repoId === activeRepoId) {
          await refreshRepo(repoId);
        } else {
          const { repos: nextRepos } = await gitApi.listRepos();
          setRepos(nextRepos);
        }
        showToast('success', res.message || 'Fetched origin');
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Fetch failed');
      }
    },
    [activeRepoId, refreshRepo, showToast]
  );

  const handleFetch = async () => {
    if (!activeRepoId) return;
    setSyncing(true);
    try {
      const res = await gitApi.fetchOrigin(activeRepoId);
      await refreshRepo(activeRepoId);
      showToast('success', res.message || 'Fetched origin');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Fetch failed');
    } finally {
      setSyncing(false);
    }
  };

  const handlePull = async () => {
    if (!activeRepoId) return;
    setSyncing(true);
    try {
      const res = await gitApi.pullOrigin(activeRepoId);
      await refreshRepo(activeRepoId);
      showToast('success', res.message || 'Pulled from origin');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Pull failed');
    } finally {
      setSyncing(false);
    }
  };

  const handlePush = async () => {
    if (!activeRepoId) return;
    setSyncing(true);
    try {
      const res = await gitApi.pushOrigin(activeRepoId);
      await refreshRepo(activeRepoId);
      showToast('success', res.message || 'Pushed to origin');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Push failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleSimulateUpstream = async () => {
    if (!activeRepoId) return;
    setSyncing(true);
    try {
      await gitApi.simulateUpstream(activeRepoId);
      await gitApi.fetchOrigin(activeRepoId);
      await refreshRepo(activeRepoId);
      showToast('success', 'New remote commit pushed to origin — ready to pull');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSyncing(false);
    }
  };

  const isElectron = Boolean(window.gitdeskElectron?.isElectron);

  const handleAddLocalRepo = useCallback(async () => {
    const bridge = window.gitdeskElectron;
    if (!bridge) return;
    try {
      const selectedPath = await bridge.pickDirectory();
      if (!selectedPath) return;
      const { repo } = await gitApi.addLocalRepo(selectedPath);
      setActiveRepoId(repo.id);
      showToast('success', `Added local repository ${repo.name}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not add local repository');
    }
  }, [showToast]);

  const handleOpenInFileManager = useCallback(async () => {
    const bridge = window.gitdeskElectron;
    if (!bridge || !activeRepoId) return;
    try {
      await bridge.openRepoFolder(activeRepoId);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not open folder');
    }
  }, [activeRepoId, showToast]);

  useEffect(() => {
    const bridge = window.gitdeskElectron;
    if (!bridge) return;
    return bridge.onMenuAction((action) => {
      switch (action) {
        case 'create-repo':
          setModal({ type: 'create-repo' });
          break;
        case 'add-local-repo':
          handleAddLocalRepo();
          break;
        case 'clone-repo':
          setModal({ type: 'clone-repo' });
          break;
        case 'open-file':
          setModal({ type: 'open-file' });
          break;
        case 'open-in-vscode':
          handleOpenInVSCode();
          break;
        case 'remove-repo': {
          const current = status?.repo || repos.find((r) => r.id === activeRepoId) || null;
          if (current) setModal({ type: 'remove-repo', repo: current });
          break;
        }
        case 'command-palette':
          setCommandPaletteOpen((v) => !v);
          break;
        case 'create-branch':
          setModal({ type: 'create-branch' });
          break;
        case 'merge-branch':
          setModal({ type: 'merge-branch' });
          break;
        case 'rebase-branch':
          setModal({ type: 'rebase-branch' });
          break;
        case 'settings':
          setModal({ type: 'settings' });
          break;
        case 'shortcuts':
          setModal({ type: 'shortcuts' });
          break;
        case 'toggle-console':
          setConsoleOpen((v) => !v);
          break;
        case 'toggle-theme':
          setDarkMode((d) => !d);
          break;
        case 'tab-changes':
          setWorkspaceView('changes');
          setActiveTab('changes');
          setConflictResolverOpen(false);
          break;
        case 'tab-history':
          setWorkspaceView('changes');
          setActiveTab('history');
          setConflictResolverOpen(false);
          break;
        case 'tab-graph':
          setWorkspaceView('graph');
          break;
        case 'tab-worktrees':
          setWorkspaceView('worktrees');
          break;
        case 'tab-safety':
          setWorkspaceView('safety');
          break;
        case 'tab-dashboard':
          setWorkspaceView('dashboard');
          break;
        case 'open-in-fm':
          handleOpenInFileManager();
          break;
        case 'fetch':
          if (activeRepoId) {
            gitApi.fetchOrigin(activeRepoId).then(() => refreshRepo(activeRepoId)).catch((e) => showToast('error', e.message));
          }
          break;
        case 'pull':
          if (activeRepoId) {
            gitApi.pullOrigin(activeRepoId).then(() => refreshRepo(activeRepoId)).catch((e) => showToast('error', e.message));
          }
          break;
        case 'push':
          if (activeRepoId) {
            gitApi.pushOrigin(activeRepoId).then(() => refreshRepo(activeRepoId)).catch((e) => showToast('error', e.message));
          }
          break;
      }
    });
  }, [
    activeRepoId,
    repos,
    status,
    handleAddLocalRepo,
    handleOpenInFileManager,
    handleOpenInVSCode,
    refreshRepo,
    showToast,
  ]);

  const handleRunConsole = async (command: string) => {
    if (!activeRepoId) return;
    setConsoleRunning(true);
    try {
      await gitApi.runConsole(activeRepoId, command);
      await refreshRepo(activeRepoId);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Command rejected');
    } finally {
      setConsoleRunning(false);
    }
  };

  const activeRepoSummary =
    status?.repo || repos.find((r) => r.id === activeRepoId) || null;
  const selectedFileObj =
    status?.files.find((f) => f.path === selectedFilePath) || null;
  const selectedStashObj =
    selectedStashIndex !== null
      ? status?.stashes.find((s) => s.index === selectedStashIndex) || null
      : null;

  const hasActiveConflicts = Boolean(
    status?.mergeState &&
      (status.mergeState.conflictFiles.length > 0 ||
        status.mergeState.inMerge ||
        status.mergeState.inRebase ||
        status.mergeState.inCherryPick)
  );

  const railItems: Array<{
    id: WorkspaceView;
    label: string;
    shortcut: string;
    icon: React.ReactNode;
    badge?: boolean;
  }> = [
    {
      id: 'changes',
      label: 'Changes & History',
      shortcut: '1',
      icon: <FileDiffIcon className="w-[18px] h-[18px]" />,
      badge: hasActiveConflicts,
    },
    {
      id: 'graph',
      label: 'Interactive Git Graph',
      shortcut: '3',
      icon: <GitGraph className="w-[18px] h-[18px]" />,
    },
    {
      id: 'worktrees',
      label: 'Git Worktrees',
      shortcut: '4',
      icon: <Layers className="w-[18px] h-[18px]" />,
    },
    {
      id: 'safety',
      label: 'Safety, Reflog & Diagnostics',
      shortcut: '5',
      icon: <ShieldCheck className="w-[18px] h-[18px]" />,
    },
    {
      id: 'dashboard',
      label: 'Repositories Dashboard',
      shortcut: '6',
      icon: <LayoutGrid className="w-[18px] h-[18px]" />,
    },
  ];

  const handleRevertCommit = async (sha: string) => {
    if (!activeRepoId) return;
    try {
      await gitApi.revertCommit(activeRepoId, sha);
      await refreshRepo(activeRepoId);
      showToast('success', `Reverted commit ${sha.slice(0, 7)}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Revert failed');
    }
  };

  const handleCherryPickCommit = async (sha: string) => {
    if (!activeRepoId) return;
    try {
      await gitApi.cherryPickCommit(activeRepoId, sha);
      await refreshRepo(activeRepoId);
      showToast('success', `Cherry-picked ${sha.slice(0, 7)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cherry-pick failed';
      await refreshRepo(activeRepoId).catch(() => {});
      if (msg.toLowerCase().includes('conflict')) {
        setWorkspaceView('changes');
        setConflictResolverOpen(true);
      }
      showToast('error', msg);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]">
      <TopToolbar
        repos={repos}
        activeRepo={activeRepoSummary}
        branches={status?.branches || []}
        lastFetchedAt={status?.lastFetchedAt || null}
        syncing={syncing}
        darkMode={darkMode}
        consoleOpen={consoleOpen}
        openMenu={openMenu}
        onSetOpenMenu={setOpenMenu}
        onSelectRepo={(id) => {
          setActiveRepoId(id);
          if (workspaceView === 'dashboard') setWorkspaceView('changes');
        }}
        onToggleFavoriteRepo={handleToggleFavoriteRepo}
        onRequestRemoveRepo={(repo) => setModal({ type: 'remove-repo', repo })}
        onOpenInVSCode={(id) => handleOpenInVSCode(id)}
        onOpenDashboard={() => setWorkspaceView('dashboard')}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onCheckoutBranch={handleCheckoutBranch}
        onDeleteBranch={handleDeleteBranch}
        onOpenCreateRepo={() => setModal({ type: 'create-repo' })}
        onOpenCloneRepo={() => setModal({ type: 'clone-repo' })}
        isElectron={isElectron}
        onAddLocalRepo={handleAddLocalRepo}
        onOpenInFileManager={handleOpenInFileManager}
        onOpenCreateBranch={() => setModal({ type: 'create-branch' })}
        onOpenMergeBranch={() => setModal({ type: 'merge-branch' })}
        onOpenRebaseBranch={() => setModal({ type: 'rebase-branch' })}
        onOpenFileModal={() => setModal({ type: 'open-file' })}
        onOpenSettings={() => setModal({ type: 'settings' })}
        onOpenShortcuts={() => setModal({ type: 'shortcuts' })}
        onToggleConsole={() => setConsoleOpen((v) => !v)}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onFetch={handleFetch}
        onPull={handlePull}
        onPush={handlePush}
        onSimulateUpstream={handleSimulateUpstream}
      />

      {/* Main Desktop Split Workspace with Far-Left Activity Rail */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* 48px Linux IDE Activity Rail */}
        <nav
          aria-label="Workspace navigation"
          className="w-12 shrink-0 border-r border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex flex-col items-center justify-between py-2 select-none"
        >
          <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
            {railItems.map((item) => {
              const active = workspaceView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setWorkspaceView(item.id);
                    if (item.id === 'changes') setConflictResolverOpen(false);
                  }}
                  title={`${item.label} (${item.shortcut})`}
                  aria-label={item.label}
                  className={`relative w-9 h-9 rounded-md flex items-center justify-center transition-colors ${
                    active
                      ? 'bg-[#2f81f7] text-white'
                      : 'text-[#656d76] dark:text-[#8b949e] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
                  }`}
                >
                  {item.icon}
                  {item.badge && (
                    <span
                      title="Unresolved merge conflicts"
                      className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#d29922]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              title="Command Palette (Ctrl+K)"
              aria-label="Open Command Palette"
              className="w-9 h-9 rounded-md flex items-center justify-center text-[#656d76] dark:text-[#8b949e] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] hover:text-[#1f2328] dark:hover:text-[#e6edf3] transition-colors"
            >
              <Command className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={() => setModal({ type: 'settings' })}
              title="Repository Settings"
              aria-label="Repository Settings"
              disabled={!activeRepoId}
              className="w-9 h-9 rounded-md flex items-center justify-center text-[#656d76] dark:text-[#8b949e] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] hover:text-[#1f2328] dark:hover:text-[#e6edf3] transition-colors disabled:opacity-40"
            >
              <Settings className="w-[17px] h-[17px]" />
            </button>
          </div>
        </nav>

        {/* Active Workspace Pane + Bottom Console */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {workspaceView === 'dashboard' || !activeRepoId ? (
              <RepoDashboardView
                repos={repos}
                activeRepoId={activeRepoId}
                isElectron={isElectron}
                onOpenRepo={(id) => {
                  setActiveRepoId(id);
                  setWorkspaceView('changes');
                }}
                onToggleFavorite={handleToggleFavoriteRepo}
                onOpenInVSCode={(id) => handleOpenInVSCode(id)}
                onFetchRepo={handleFetchSpecificRepo}
                onRequestRemoveRepo={(repo) => setModal({ type: 'remove-repo', repo })}
                onOpenCreateRepo={() => setModal({ type: 'create-repo' })}
                onOpenCloneRepo={() => setModal({ type: 'clone-repo' })}
                onAddLocalRepo={handleAddLocalRepo}
              />
            ) : workspaceView === 'graph' ? (
              <GitGraphView
                repoId={activeRepoId}
                currentBranch={status?.repo.branch || 'main'}
                diffViewMode={diffViewMode}
                onDiffViewModeChange={setDiffViewMode}
                onCherryPick={handleCherryPickCommit}
                onRevert={handleRevertCommit}
                onBranchFromCommit={(sha) => setModal({ type: 'create-branch', baseRef: sha })}
                onTagCommit={(sha) => setModal({ type: 'create-tag', targetSha: sha })}
                onOpenSafeReset={(sha, subject) => setModal({ type: 'safe-reset', sha, subject })}
                refreshTick={refreshTick}
              />
            ) : workspaceView === 'worktrees' ? (
              <WorktreesView
                repoId={activeRepoId}
                repoName={status?.repo.name || activeRepoId}
                branches={status?.branches || []}
                refreshTick={refreshTick}
                onNotify={showToast}
                onRepoChanged={async () => {
                  await refreshRepo(activeRepoId);
                }}
              />
            ) : workspaceView === 'safety' ? (
              <SafetyCenterView
                repoId={activeRepoId}
                repoName={status?.repo.name || activeRepoId}
                refreshTick={refreshTick}
                onRecoverAsBranch={(sha) => setModal({ type: 'create-branch', baseRef: sha })}
                onOpenSafeReset={(sha, subject) => setModal({ type: 'safe-reset', sha, subject })}
              />
            ) : conflictResolverOpen && status?.mergeState ? (
              <ConflictResolverView
                repoId={activeRepoId}
                mergeState={status.mergeState}
                onResolved={async (message) => {
                  await refreshRepo(activeRepoId);
                  showToast('success', message);
                }}
                onClose={() => setConflictResolverOpen(false)}
              />
            ) : (
              <>
                <LeftSidebar
                  activeTab={activeTab}
                  onTabChange={(tab) => {
                    setActiveTab(tab);
                    setSelectedStashIndex(null);
                  }}
                  branchName={status?.repo.branch || 'main'}
                  files={status?.files || []}
                  selectedFilePath={selectedFilePath}
                  onSelectFile={(fp) => {
                    setSelectedStashIndex(null);
                    setEditingFilePath(null);
                    setSelectedFilePath(fp);
                  }}
                  onToggleStageFile={handleToggleStageFile}
                  onToggleStageAll={handleToggleStageAll}
                  onDiscardFile={handleDiscardFile}
                  onEditFile={handleStartEditFile}
                  stashes={status?.stashes || []}
                  selectedStashIndex={selectedStashIndex}
                  onSelectStash={handleSelectStash}
                  onStashAll={handleStashAll}
                  onCommit={handleCommit}
                  committing={committing}
                  lastCommit={status?.lastCommit || null}
                  canUndoLastCommit={Boolean(status?.canUndoLastCommit)}
                  onUndoLastCommit={handleUndoLastCommit}
                  commits={commits}
                  selectedCommitSha={selectedCommitSha}
                  onSelectCommit={(sha) => {
                    setEditingFilePath(null);
                    setSelectedCommitSha(sha);
                  }}
                  userName={status?.config.userName || 'Elena Vance'}
                />

                <MainViewport
                  repo={status?.repo || null}
                  activeTab={activeTab}
                  selectedFile={selectedFileObj}
                  fileDiff={fileDiff}
                  diffLoading={diffLoading}
                  diffScope={diffScope}
                  onDiffScopeChange={setDiffScope}
                  diffViewMode={diffViewMode}
                  onDiffViewModeChange={setDiffViewMode}
                  ignoreWhitespace={ignoreWhitespace}
                  onToggleIgnoreWhitespace={() => setIgnoreWhitespace((v) => !v)}
                  onHunkAction={handleHunkAction}
                  onDiscardFile={handleDiscardFile}
                  mergeState={status?.mergeState}
                  onOpenConflictResolver={() => setConflictResolverOpen(true)}
                  editingFilePath={editingFilePath}
                  editingContent={editingContent}
                  editingOriginalContent={editingOriginalContent}
                  savingFile={savingFile}
                  onStartEditFile={handleStartEditFile}
                  onEditingContentChange={setEditingContent}
                  onSaveFile={handleSaveFile}
                  onCloseEditor={() => setEditingFilePath(null)}
                  selectedStash={selectedStashObj}
                  stashDiffs={stashDiffs}
                  onStashAction={handleStashAction}
                  onCloseStashPreview={() => setSelectedStashIndex(null)}
                  commitDetail={commitDetail}
                  selectedCommitFile={selectedCommitFile}
                  commitFileDiff={commitFileDiff}
                  commitLoading={commitLoading}
                  onSelectCommitFile={setSelectedCommitFile}
                  onRevertCommit={handleRevertCommit}
                  onCherryPickCommit={handleCherryPickCommit}
                  onBranchFromCommit={(sha) => setModal({ type: 'create-branch', baseRef: sha })}
                  onTagCommit={(sha) => setModal({ type: 'create-tag', targetSha: sha })}
                  onOpenFileModal={() => setModal({ type: 'open-file' })}
                  onOpenInVSCode={() => handleOpenInVSCode(activeRepoId)}
                  onToggleConsole={() => setConsoleOpen((v) => !v)}
                  onSwitchToHistory={() => setActiveTab('history')}
                  onSimulateUpstream={handleSimulateUpstream}
                />
              </>
            )}
          </div>

          {/* Optional Bottom Git Console Drawer */}
          {consoleOpen && status && (
            <GitConsoleDrawer
              repoName={status.repo.name}
              branchName={status.repo.branch}
              logs={logs}
              running={consoleRunning}
              onRunCommand={handleRunConsole}
              onClose={() => setConsoleOpen(false)}
            />
          )}
        </div>
      </div>

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        repos={repos}
        activeRepo={activeRepoSummary}
        branches={status?.branches || []}
        onSelectRepo={(id) => {
          setActiveRepoId(id);
          if (workspaceView === 'dashboard') setWorkspaceView('changes');
        }}
        onCheckoutBranch={handleCheckoutBranch}
        onSwitchWorkspace={(view) => {
          setWorkspaceView(view);
          if (view === 'changes') setConflictResolverOpen(false);
        }}
        onOpenInVSCode={(id) => handleOpenInVSCode(id)}
        onRequestRemoveRepo={(repo) => setModal({ type: 'remove-repo', repo })}
        onFetch={handleFetch}
        onToggleConsole={() => setConsoleOpen((v) => !v)}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onOpenSettings={() => setModal({ type: 'settings' })}
        onOpenCreateBranch={() => setModal({ type: 'create-branch' })}
      />

      {/* Dialog Modals */}
      <RepoModals
        modal={modal}
        onClose={() => setModal(null)}
        currentBranch={status?.repo.branch || 'main'}
        branches={status?.branches || []}
        trackedFiles={status?.trackedFiles || []}
        repoConfig={
          status?.config || {
            userName: 'Elena Vance',
            userEmail: 'elena@linuxcraft.dev',
            remoteUrl: '',
            defaultBranch: 'main',
          }
        }
        repoDescription={status?.repo.description || ''}
        activeRepo={activeRepoSummary}
        onCreateRepo={async (payload) => {
          const { repo } = await gitApi.createRepo(payload);
          setActiveRepoId(repo.id);
          setWorkspaceView('changes');
          showToast('success', `Created repository ${repo.name}`);
        }}
        onCloneRepo={async (url, folderName) => {
          const { repo } = await gitApi.cloneRepo(url, folderName);
          setActiveRepoId(repo.id);
          setWorkspaceView('changes');
          showToast('success', `Cloned ${repo.name}`);
        }}
        onCreateBranch={async (name, baseRef) => {
          if (!activeRepoId) return;
          await gitApi.createBranch(activeRepoId, name, baseRef);
          await refreshRepo(activeRepoId, false);
          showToast('success', `Created & switched to branch ${name}`);
        }}
        onMergeBranch={async (sourceBranch) => {
          if (!activeRepoId) return;
          const res = await gitApi.mergeBranch(activeRepoId, sourceBranch);
          await refreshRepo(activeRepoId);
          if (res.message.toLowerCase().includes('conflict')) {
            setWorkspaceView('changes');
            setConflictResolverOpen(true);
            showToast('error', res.message);
          } else {
            showToast('success', res.message);
          }
        }}
        onRebaseBranch={async (ontoBranch) => {
          if (!activeRepoId) return;
          const res = await gitApi.rebaseBranch(activeRepoId, ontoBranch);
          await refreshRepo(activeRepoId);
          if (res.message.toLowerCase().includes('conflict')) {
            setWorkspaceView('changes');
            setConflictResolverOpen(true);
            showToast('error', res.message);
          } else {
            showToast('success', res.message);
          }
        }}
        onSaveSettings={async (payload) => {
          if (!activeRepoId) return;
          await gitApi.updateConfig(activeRepoId, payload);
          await refreshRepo(activeRepoId);
          showToast('success', 'Updated repository .gitconfig');
        }}
        onOpenExistingFile={async (filePath) => {
          setWorkspaceView('changes');
          setConflictResolverOpen(false);
          await handleStartEditFile(filePath);
        }}
        onCreateNewFile={async (filePath) => {
          if (!activeRepoId) return;
          await gitApi.writeFile(activeRepoId, filePath, '');
          await refreshRepo(activeRepoId);
          setWorkspaceView('changes');
          setConflictResolverOpen(false);
          setEditingFilePath(filePath);
          setEditingContent('');
          setEditingOriginalContent('');
          setActiveTab('changes');
          setSelectedFilePath(filePath);
          showToast('success', `Created ${filePath}`);
        }}
        onCreateTag={async (name, targetSha, message) => {
          if (!activeRepoId) return;
          await gitApi.createTag(activeRepoId, name, targetSha, message);
          await refreshRepo(activeRepoId);
          showToast('success', `Created tag ${name}`);
        }}
        onRemoveRepo={handleRemoveRepo}
        onRequestRemoveActiveRepo={() => {
          if (activeRepoSummary) {
            setModal({ type: 'remove-repo', repo: activeRepoSummary });
          }
        }}
        onResetToCommit={handleResetToCommit}
      />

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-[#161b22] dark:bg-[#21262d] text-[#e6edf3] border border-[#30363d] rounded-lg shadow-xl px-3.5 py-2.5 flex items-center gap-2.5 text-[12px]">
          {toast.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#3fb950] shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-[#f85149] shrink-0" />
          )}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-[#8b949e] hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
