import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { GitConsoleDrawer } from './components/GitConsoleDrawer';
import { LeftSidebar } from './components/LeftSidebar';
import { MainViewport } from './components/MainViewport';
import { type ActiveModal, RepoModals } from './components/RepoModals';
import { TopToolbar } from './components/TopToolbar';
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

  const [activeTab, setActiveTab] = useState<'changes' | 'history'>('changes');
  const [openMenu, setOpenMenu] = useState<'repo' | 'branch' | 'sync' | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [consoleOpen, setConsoleOpen] = useState(false);

  // Working tree diff state
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [diffScope, setDiffScope] = useState<'combined' | 'unstaged' | 'staged'>('combined');
  const [diffViewMode, setDiffViewMode] = useState<'unified' | 'split'>('unified');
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
        }
      })
      .catch((err) => showToast('error', err.message));
  }, [showToast]);

  // Load selected repo
  useEffect(() => {
    if (!activeRepoId) return;
    setEditingFilePath(null);
    setSelectedStashIndex(null);
    refreshRepo(activeRepoId, false).catch((err) => showToast('error', err.message));
  }, [activeRepoId, refreshRepo, showToast]);

  // Load diff for active changed file
  useEffect(() => {
    if (!activeRepoId || !selectedFilePath || activeTab !== 'changes' || selectedStashIndex !== null) {
      setFileDiff(null);
      return;
    }
    let cancelled = false;
    setDiffLoading(true);
    gitApi
      .getDiff(activeRepoId, selectedFilePath, diffScope)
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
  }, [activeRepoId, selectedFilePath, diffScope, activeTab, selectedStashIndex, status]);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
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
      } else if (!inInput && e.key === '?') {
        e.preventDefault();
        setModal({ type: 'shortcuts' });
      } else if (!inInput && e.key === '1') {
        setActiveTab('changes');
      } else if (!inInput && e.key === '2') {
        setActiveTab('history');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSyncOrigin]);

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

  const handleDeleteBranch = (branchName: string) => {
    if (!activeRepoId) return;
    setModal({
      type: 'confirm',
      title: 'Delete branch',
      message: `Delete local branch "${branchName}"? Unmerged commits on this branch will be lost if forced.`,
      confirmLabel: 'Delete branch',
      destructive: true,
      onConfirm: async () => {
        await gitApi.deleteBranch(activeRepoId, branchName, true);
        await refreshRepo(activeRepoId);
        showToast('success', `Deleted branch ${branchName}`);
      },
    });
  };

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
          setActiveTab('changes');
          break;
        case 'tab-history':
          setActiveTab('history');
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
  }, [activeRepoId, handleAddLocalRepo, handleOpenInFileManager, refreshRepo, showToast]);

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

  const selectedFileObj =
    status?.files.find((f) => f.path === selectedFilePath) || null;
  const selectedStashObj =
    selectedStashIndex !== null
      ? status?.stashes.find((s) => s.index === selectedStashIndex) || null
      : null;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]">
      <TopToolbar
        repos={repos}
        activeRepo={status?.repo || repos.find((r) => r.id === activeRepoId) || null}
        branches={status?.branches || []}
        lastFetchedAt={status?.lastFetchedAt || null}
        syncing={syncing}
        darkMode={darkMode}
        consoleOpen={consoleOpen}
        openMenu={openMenu}
        onSetOpenMenu={setOpenMenu}
        onSelectRepo={(id) => setActiveRepoId(id)}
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

      {/* Main Desktop Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 flex overflow-hidden">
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
            onHunkAction={handleHunkAction}
            onDiscardFile={handleDiscardFile}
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
            onRevertCommit={async (sha) => {
              if (!activeRepoId) return;
              try {
                await gitApi.revertCommit(activeRepoId, sha);
                await refreshRepo(activeRepoId);
                showToast('success', `Reverted commit ${sha.slice(0, 7)}`);
              } catch (err) {
                showToast('error', err instanceof Error ? err.message : 'Revert failed');
              }
            }}
            onCherryPickCommit={async (sha) => {
              if (!activeRepoId) return;
              try {
                await gitApi.cherryPickCommit(activeRepoId, sha);
                await refreshRepo(activeRepoId);
                showToast('success', `Cherry-picked ${sha.slice(0, 7)}`);
              } catch (err) {
                showToast('error', err instanceof Error ? err.message : 'Cherry-pick failed');
              }
            }}
            onBranchFromCommit={(sha) => setModal({ type: 'create-branch', baseRef: sha })}
            onTagCommit={(sha) => setModal({ type: 'create-tag', targetSha: sha })}
            onOpenFileModal={() => setModal({ type: 'open-file' })}
            onToggleConsole={() => setConsoleOpen((v) => !v)}
            onSwitchToHistory={() => setActiveTab('history')}
            onSimulateUpstream={handleSimulateUpstream}
          />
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
        onCreateRepo={async (payload) => {
          const { repo } = await gitApi.createRepo(payload);
          setActiveRepoId(repo.id);
          showToast('success', `Created repository ${repo.name}`);
        }}
        onCloneRepo={async (url, folderName) => {
          const { repo } = await gitApi.cloneRepo(url, folderName);
          setActiveRepoId(repo.id);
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
          showToast('success', res.message);
        }}
        onRebaseBranch={async (ontoBranch) => {
          if (!activeRepoId) return;
          const res = await gitApi.rebaseBranch(activeRepoId, ontoBranch);
          await refreshRepo(activeRepoId);
          showToast('success', res.message);
        }}
        onSaveSettings={async (payload) => {
          if (!activeRepoId) return;
          await gitApi.updateConfig(activeRepoId, payload);
          await refreshRepo(activeRepoId);
          showToast('success', 'Updated repository .gitconfig');
        }}
        onOpenExistingFile={async (filePath) => {
          await handleStartEditFile(filePath);
        }}
        onCreateNewFile={async (filePath) => {
          if (!activeRepoId) return;
          await gitApi.writeFile(activeRepoId, filePath, '');
          await refreshRepo(activeRepoId);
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
