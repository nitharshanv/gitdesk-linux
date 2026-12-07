import React, { useEffect, useState } from 'react';
import {
  FolderGit2,
  GitBranch,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { gitApi } from '../lib/gitApi';
import type { BranchInfo, WorktreeInfo } from '../types/git';

interface WorktreesViewProps {
  repoId: string;
  repoName: string;
  branches: BranchInfo[];
  refreshTick: number;
  onNotify: (kind: 'success' | 'error', message: string) => void;
  onRepoChanged: () => Promise<void>;
}

export const WorktreesView: React.FC<WorktreesViewProps> = ({
  repoId,
  repoName,
  branches,
  refreshTick,
  onNotify,
  onRepoChanged,
}) => {
  const [worktrees, setWorktrees] = useState<WorktreeInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [createNewBranch, setCreateNewBranch] = useState(true);
  const [branchName, setBranchName] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [folderName, setFolderName] = useState('');

  const availableExistingBranches = branches.filter(
    (b) => !b.isRemote && !worktrees.some((w) => w.branch === b.name)
  );

  const loadWorktrees = async () => {
    setLoading(true);
    try {
      const { worktrees: list } = await gitApi.listWorktrees(repoId);
      setWorktrees(list);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load worktrees');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorktrees();
  }, [repoId, refreshTick]);

  useEffect(() => {
    if (!selectedBranch && availableExistingBranches.length > 0) {
      setSelectedBranch(availableExistingBranches[0].name);
    }
  }, [availableExistingBranches, selectedBranch]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBranch = createNewBranch ? branchName.trim() : selectedBranch;
    if (!targetBranch) return;
    setBusy(true);
    try {
      const { worktrees: updated } = await gitApi.addWorktree(repoId, {
        branchName: targetBranch,
        folderName: folderName.trim() || undefined,
        createNewBranch,
      });
      setWorktrees(updated);
      setBranchName('');
      setFolderName('');
      await onRepoChanged();
      onNotify('success', `Created linked worktree for ${targetBranch}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not add worktree');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (wt: WorktreeInfo) => {
    setBusy(true);
    try {
      const { worktrees: updated } = await gitApi.removeWorktree(repoId, wt.path, false);
      setWorktrees(updated);
      await onRepoChanged();
      onNotify('success', `Removed worktree ${wt.branch || wt.displayPath}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not remove worktree');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex-1 min-w-0 h-full overflow-y-auto bg-white dark:bg-[#0d1117]">
      <div className="max-w-5xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#d0d7de] dark:border-[#30363d] pb-4">
          <div>
            <h1 className="text-[18px] font-bold tracking-tight text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#2f81f7]" />
              Git Worktrees · <span className="font-mono">{repoName}</span>
            </h1>
            <p className="text-[13px] text-[#656d76] dark:text-[#8b949e] mt-1">
              Check out multiple branches simultaneously in isolated folders without stashing or losing build caches.
            </p>
          </div>
          <button
            type="button"
            onClick={loadWorktrees}
            className="px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {/* Add Worktree Form */}
        <form
          onSubmit={handleCreate}
          className="p-4 border border-[#d0d7de] dark:border-[#30363d] rounded-lg bg-[#f6f8fa] dark:bg-[#161b22] space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
              Add linked worktree
            </h2>
            <div className="flex items-center p-0.5 rounded-md bg-[#eaeef2] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d]">
              <button
                type="button"
                onClick={() => setCreateNewBranch(true)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap ${
                  createNewBranch
                    ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                    : 'text-[#656d76] dark:text-[#8b949e]'
                }`}
              >
                New branch
              </button>
              <button
                type="button"
                onClick={() => setCreateNewBranch(false)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap ${
                  !createNewBranch
                    ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                    : 'text-[#656d76] dark:text-[#8b949e]'
                }`}
              >
                Existing branch
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#656d76] dark:text-[#8b949e] mb-1">
                {createNewBranch ? 'New branch name' : 'Existing branch'}
              </label>
              {createNewBranch ? (
                <input
                  type="text"
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="hotfix/systemd-timeout"
                  className="w-full px-3 py-1.5 text-[12px] font-mono bg-white dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
                />
              ) : (
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  disabled={availableExistingBranches.length === 0}
                  className="w-full px-3 py-1.5 text-[12px] font-mono bg-white dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
                >
                  {availableExistingBranches.length === 0 ? (
                    <option value="">All branches already checked out</option>
                  ) : (
                    availableExistingBranches.map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name}
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#656d76] dark:text-[#8b949e] mb-1">
                Worktree folder name (optional)
              </label>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Auto-derived from branch"
                className="w-full px-3 py-1.5 text-[12px] font-mono bg-white dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy || (createNewBranch ? !branchName.trim() : !selectedBranch)}
                className="w-full px-4 py-1.5 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-45 text-white rounded-md flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {busy ? 'Creating...' : 'Create Worktree'}
              </button>
            </div>
          </div>
        </form>

        {/* Worktree List */}
        <div className="border border-[#d0d7de] dark:border-[#30363d] rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-[#f6f8fa] dark:bg-[#161b22] border-b border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between text-[12px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
            <span>Active worktrees</span>
            <span className="font-mono tabular-nums text-[#656d76] dark:text-[#8b949e]">
              {worktrees.length}
            </span>
          </div>

          {loading ? (
            <div className="p-6 text-[13px] text-[#656d76] dark:text-[#8b949e]">
              Loading worktrees...
            </div>
          ) : worktrees.length === 0 ? (
            <div className="p-6 text-[13px] text-[#656d76] dark:text-[#8b949e]">
              No worktrees detected for this repository.
            </div>
          ) : (
            <div className="divide-y divide-[#eaeef2] dark:divide-[#21262d]">
              {worktrees.map((wt) => (
                <div
                  key={wt.path}
                  className="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-[#f6f8fa] dark:hover:bg-[#161b22]/60 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                      <GitBranch className="w-4 h-4 text-[#2f81f7] shrink-0" />
                      <span className="font-mono truncate">
                        {wt.branch || (wt.isDetached ? 'detached HEAD' : 'bare')}
                      </span>
                      <span className="text-[11px] font-normal text-[#656d76] dark:text-[#8b949e]">
                        · {wt.isMain ? 'Primary worktree' : 'Linked worktree'}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#656d76] dark:text-[#8b949e]">
                        · {wt.head}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[12px] font-mono text-[#656d76] dark:text-[#8b949e] truncate">
                      <FolderGit2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{wt.displayPath}</span>
                    </div>
                  </div>

                  {!wt.isMain && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemove(wt)}
                      className="px-2.5 py-1.5 text-[12px] font-medium text-[#cf222e] dark:text-[#f85149] bg-white dark:bg-[#21262d] hover:bg-[#ffebe9] dark:hover:bg-[#f85149]/15 border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
