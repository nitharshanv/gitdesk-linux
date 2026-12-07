import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  Command,
  Download,
  FilePlus2,
  FolderGit2,
  FolderOpen,
  GitBranch,
  GitMerge,
  Keyboard,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Star,
  Sun,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BranchInfo, RepoSummary } from '../types/git';

interface TopToolbarProps {
  repos: RepoSummary[];
  activeRepo: RepoSummary | null;
  branches: BranchInfo[];
  lastFetchedAt: string | null;
  syncing: boolean;
  darkMode: boolean;
  consoleOpen: boolean;
  openMenu: 'repo' | 'branch' | 'sync' | null;
  onSetOpenMenu: (menu: 'repo' | 'branch' | 'sync' | null) => void;
  onSelectRepo: (repoId: string) => void;
  onToggleFavoriteRepo: (repoId: string) => void;
  onRequestRemoveRepo: (repo: RepoSummary) => void;
  onOpenInVSCode: (repoId: string) => void;
  onOpenDashboard: () => void;
  onOpenCommandPalette: () => void;
  onCheckoutBranch: (branchName: string) => void;
  onDeleteBranch: (branchName: string) => void;
  onOpenCreateRepo: () => void;
  onOpenCloneRepo: () => void;
  isElectron?: boolean;
  onAddLocalRepo?: () => void;
  onOpenInFileManager?: () => void;
  onOpenCreateBranch: () => void;
  onOpenMergeBranch: () => void;
  onOpenRebaseBranch: () => void;
  onOpenFileModal: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onToggleConsole: () => void;
  onToggleTheme: () => void;
  onFetch: () => void;
  onPull: () => void;
  onPush: () => void;
  onSimulateUpstream: () => void;
}

function formatLastFetched(iso: string | null): string {
  if (!iso) return 'Never fetched';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Last fetched just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Last fetched ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `Last fetched ${hrs}h ago`;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  repos,
  activeRepo,
  branches,
  lastFetchedAt,
  syncing,
  darkMode,
  consoleOpen,
  openMenu,
  onSetOpenMenu,
  onSelectRepo,
  onToggleFavoriteRepo,
  onRequestRemoveRepo,
  onOpenInVSCode,
  onOpenDashboard,
  onOpenCommandPalette,
  onCheckoutBranch,
  onDeleteBranch,
  onOpenCreateRepo,
  onOpenCloneRepo,
  isElectron,
  onAddLocalRepo,
  onOpenInFileManager,
  onOpenCreateBranch,
  onOpenMergeBranch,
  onOpenRebaseBranch,
  onOpenFileModal,
  onOpenSettings,
  onOpenShortcuts,
  onToggleConsole,
  onToggleTheme,
  onFetch,
  onPull,
  onPush,
  onSimulateUpstream,
}) => {
  const [repoQuery, setRepoQuery] = useState('');
  const [branchQuery, setBranchQuery] = useState('');
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        onSetOpenMenu(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSetOpenMenu(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onSetOpenMenu]);

  useEffect(() => {
    if (openMenu !== 'repo') setRepoQuery('');
    if (openMenu !== 'branch') setBranchQuery('');
  }, [openMenu]);

  const filteredRepos = useMemo(() => {
    const q = repoQuery.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) => r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)
    );
  }, [repos, repoQuery]);

  const { localBranches, remoteBranches } = useMemo(() => {
    const q = branchQuery.trim().toLowerCase();
    const matched = q
      ? branches.filter((b) => b.name.toLowerCase().includes(q))
      : branches;
    return {
      localBranches: matched.filter((b) => !b.isRemote),
      remoteBranches: matched.filter((b) => b.isRemote),
    };
  }, [branches, branchQuery]);

  const syncMode = !activeRepo
    ? 'fetch'
    : activeRepo.behind > 0
      ? 'pull'
      : activeRepo.ahead > 0
        ? 'push'
        : 'fetch';

  const handlePrimarySync = () => {
    if (syncMode === 'pull') onPull();
    else if (syncMode === 'push') onPush();
    else onFetch();
  };

  return (
    <header
      ref={toolbarRef}
      className="h-[54px] shrink-0 flex items-center justify-between bg-[#f6f8fa] dark:bg-[#161b22] border-b border-[#d0d7de] dark:border-[#30363d] select-none z-30"
    >
      {/* Left GitHub Desktop 3-Selector Toolbar */}
      <div className="flex items-stretch h-full min-w-0">
        {/* Brand Emblem */}
        <div className="flex items-center gap-2.5 px-4 border-r border-[#d0d7de] dark:border-[#30363d] shrink-0">
          <div className="w-7 h-7 rounded-md bg-[#24292f] dark:bg-[#21262d] border border-[#30363d] flex items-center justify-center text-white">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="6" cy="6" r="2.5" stroke="currentColor" strokeWidth="2" />
              <circle cx="18" cy="6" r="2.5" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="18" r="2.5" stroke="currentColor" strokeWidth="2" />
              <path
                d="M6 8.5V10.5C6 12.5 12 13 12 15.5M18 8.5V10.5C18 12.5 12 13 12 15.5"
                stroke="#2f81f7"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <span className="text-[13px] font-bold tracking-tight text-[#1f2328] dark:text-[#e6edf3] whitespace-nowrap hidden xl:inline">
            GitDesk
          </span>
        </div>

        {/* 1. Current Repository Selector */}
        <div className="relative flex items-stretch border-r border-[#d0d7de] dark:border-[#30363d]">
          <button
            type="button"
            onClick={() => onSetOpenMenu(openMenu === 'repo' ? null : 'repo')}
            className={`flex items-center gap-2.5 px-3.5 w-[235px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2f81f7] ${
              openMenu === 'repo'
                ? 'bg-white dark:bg-[#0d1117]'
                : 'hover:bg-[#eaeef2] dark:hover:bg-[#1f242c]'
            }`}
            title="Switch repository (Ctrl+T)"
          >
            <FolderGit2 className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] leading-tight text-[#656d76] dark:text-[#8b949e] truncate">
                Current repository
              </div>
              <div className="text-[13px] font-semibold leading-tight text-[#1f2328] dark:text-[#e6edf3] truncate mt-0.5">
                {activeRepo ? activeRepo.name : 'Select repository'}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e] shrink-0" />
          </button>

          {openMenu === 'repo' && (
            <div className="absolute left-0 top-[54px] w-[350px] bg-white dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d] rounded-b-lg shadow-xl overflow-hidden z-50">
              <div className="p-2.5 border-b border-[#d0d7de] dark:border-[#30363d] flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#656d76] dark:text-[#8b949e]" />
                  <input
                    type="text"
                    autoFocus
                    value={repoQuery}
                    onChange={(e) => setRepoQuery(e.target.value)}
                    placeholder="Filter repositories..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-[12px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none focus:border-[#2f81f7]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSetOpenMenu(null);
                    onOpenCreateRepo();
                  }}
                  className="px-2.5 py-1.5 text-[12px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] text-white rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New
                </button>
              </div>

              <div className="max-h-[300px] overflow-y-auto divide-y divide-[#eaeef2] dark:divide-[#21262d]">
                {filteredRepos.length === 0 ? (
                  <div className="px-4 py-6 text-center text-[12px] text-[#656d76] dark:text-[#8b949e]">
                    No matching repositories
                  </div>
                ) : (
                  filteredRepos.map((repo) => {
                    const isSelected = repo.id === activeRepo?.id;
                    return (
                      <div
                        key={repo.id}
                        className={`group px-3 py-2 flex items-start gap-2 transition-colors ${
                          isSelected
                            ? 'bg-[#ddf4ff]/60 dark:bg-[#1f6feb]/15'
                            : 'hover:bg-[#f6f8fa] dark:hover:bg-[#21262d]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavoriteRepo(repo.id);
                          }}
                          title={repo.isFavorite ? 'Remove favorite' : 'Pin favorite'}
                          className="pt-0.5 text-[#656d76] hover:text-[#d29922] shrink-0"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              repo.isFavorite ? 'fill-[#d29922] text-[#d29922]' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectRepo(repo.id);
                            onSetOpenMenu(null);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate flex items-center gap-1.5">
                              {isSelected && <Check className="w-3.5 h-3.5 text-[#2f81f7] shrink-0" />}
                              <span className="truncate">{repo.name}</span>
                            </span>
                            {repo.changedCount > 0 && (
                              <span className="text-[11px] font-mono tabular-nums text-[#d29922] shrink-0">
                                {repo.changedCount} changed
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] flex items-center gap-1.5 mt-0.5 truncate font-mono">
                            <span className="truncate">{repo.displayPath}</span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">{repo.branch}</span>
                          </div>
                        </button>

                        <div className="hidden group-hover:flex items-center gap-0.5 shrink-0 pt-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSetOpenMenu(null);
                              onOpenInVSCode(repo.id);
                            }}
                            title={`Open ${repo.name} in VS Code`}
                            className="p-1 rounded text-[#656d76] hover:text-[#2f81f7] hover:bg-[#eaeef2] dark:hover:bg-[#30363d]"
                          >
                            <Code2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSetOpenMenu(null);
                              onRequestRemoveRepo(repo);
                            }}
                            title={`Remove ${repo.name}`}
                            className="p-1 rounded text-[#656d76] hover:text-[#cf222e] dark:hover:text-[#f85149] hover:bg-[#eaeef2] dark:hover:bg-[#30363d]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="p-2 bg-[#f6f8fa] dark:bg-[#0d1117] border-t border-[#d0d7de] dark:border-[#30363d] space-y-1.5">
                {isElectron && onAddLocalRepo && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetOpenMenu(null);
                      onAddLocalRepo();
                    }}
                    className="w-full px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap flex items-center justify-center gap-1.5"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#2f81f7]" />
                    Add local repository folder...
                  </button>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSetOpenMenu(null);
                      onOpenCloneRepo();
                    }}
                    className="flex-1 px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap"
                  >
                    Clone repository...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSetOpenMenu(null);
                      onOpenDashboard();
                    }}
                    className="flex-1 px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap"
                  >
                    All repositories...
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 2. Current Branch Selector */}
        <div className="relative flex items-stretch border-r border-[#d0d7de] dark:border-[#30363d]">
          <button
            type="button"
            disabled={!activeRepo}
            onClick={() => onSetOpenMenu(openMenu === 'branch' ? null : 'branch')}
            className={`flex items-center gap-2.5 px-3.5 w-[225px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2f81f7] ${
              openMenu === 'branch'
                ? 'bg-white dark:bg-[#0d1117]'
                : 'hover:bg-[#eaeef2] dark:hover:bg-[#1f242c]'
            }`}
            title="Switch branch (Ctrl+B)"
          >
            <GitBranch className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] leading-tight text-[#656d76] dark:text-[#8b949e] truncate">
                Current branch
              </div>
              <div className="text-[13px] font-semibold leading-tight text-[#1f2328] dark:text-[#e6edf3] truncate mt-0.5 font-mono">
                {activeRepo?.branch || '—'}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e] shrink-0" />
          </button>

          {openMenu === 'branch' && (
            <div className="absolute left-0 top-[54px] w-[360px] bg-white dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d] rounded-b-lg shadow-xl overflow-hidden z-50">
              <div className="p-2.5 border-b border-[#d0d7de] dark:border-[#30363d] flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#656d76] dark:text-[#8b949e]" />
                  <input
                    type="text"
                    autoFocus
                    value={branchQuery}
                    onChange={(e) => setBranchQuery(e.target.value)}
                    placeholder="Filter branches..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-[12px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none focus:border-[#2f81f7]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSetOpenMenu(null);
                    onOpenCreateBranch();
                  }}
                  className="px-2.5 py-1.5 text-[12px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] text-white rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New branch
                </button>
              </div>

              <div className="max-h-[300px] overflow-y-auto">
                {localBranches.length > 0 && (
                  <div>
                    <div className="px-3.5 py-1.5 text-[11px] font-semibold text-[#656d76] dark:text-[#8b949e] bg-[#f6f8fa] dark:bg-[#0d1117] border-b border-[#eaeef2] dark:border-[#21262d]">
                      Local branches
                    </div>
                    <div className="divide-y divide-[#eaeef2] dark:divide-[#21262d]">
                      {localBranches.map((b) => (
                        <div
                          key={b.name}
                          className={`group flex items-center justify-between px-3 py-2 transition-colors ${
                            b.isCurrent
                              ? 'bg-[#ddf4ff]/60 dark:bg-[#1f6feb]/15'
                              : 'hover:bg-[#f6f8fa] dark:hover:bg-[#21262d]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (!b.isCurrent) onCheckoutBranch(b.name);
                              onSetOpenMenu(null);
                            }}
                            className="flex items-start gap-2 min-w-0 flex-1 text-left"
                          >
                            <div className="w-4 pt-0.5 shrink-0">
                              {b.isCurrent && <Check className="w-3.5 h-3.5 text-[#2f81f7]" />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[12px] font-mono font-medium text-[#1f2328] dark:text-[#e6edf3] truncate">
                                {b.name}
                              </div>
                              <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate mt-0.5">
                                {b.lastCommitDate} · {b.lastCommitSubject}
                              </div>
                            </div>
                          </button>

                          {!b.isCurrent && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteBranch(b.name);
                              }}
                              title={`Delete branch ${b.name}`}
                              className="p-1.5 rounded text-[#656d76] hover:text-[#cf222e] dark:hover:text-[#f85149] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {remoteBranches.length > 0 && (
                  <div>
                    <div className="px-3.5 py-1.5 text-[11px] font-semibold text-[#656d76] dark:text-[#8b949e] bg-[#f6f8fa] dark:bg-[#0d1117] border-y border-[#eaeef2] dark:border-[#21262d]">
                      Remote branches
                    </div>
                    <div className="divide-y divide-[#eaeef2] dark:divide-[#21262d]">
                      {remoteBranches.map((b) => (
                        <button
                          key={b.name}
                          type="button"
                          onClick={() => {
                            onCheckoutBranch(b.name);
                            onSetOpenMenu(null);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] transition-colors"
                        >
                          <div className="w-4 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[12px] font-mono text-[#1f2328] dark:text-[#e6edf3] truncate">
                              {b.name}
                            </div>
                            <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate">
                              {b.lastCommitDate} · {b.lastCommitSha}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-2 bg-[#f6f8fa] dark:bg-[#0d1117] border-t border-[#d0d7de] dark:border-[#30363d] flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSetOpenMenu(null);
                    onOpenMergeBranch();
                  }}
                  className="flex-1 px-2.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap flex items-center justify-center gap-1.5"
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  Merge into {activeRepo?.branch}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetOpenMenu(null);
                    onOpenRebaseBranch();
                  }}
                  className="px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap"
                >
                  Rebase...
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 3. Fetch / Pull / Push Origin Split Control */}
        <div className="relative flex items-stretch border-r border-[#d0d7de] dark:border-[#30363d]">
          <button
            type="button"
            disabled={!activeRepo || syncing}
            onClick={handlePrimarySync}
            className="flex items-center gap-2.5 px-4 text-left hover:bg-[#eaeef2] dark:hover:bg-[#1f242c] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2f81f7] disabled:opacity-60"
            title="Sync with origin remote (Ctrl+Shift+P)"
          >
            {syncing ? (
              <RefreshCw className="w-4 h-4 text-[#2f81f7] animate-spin shrink-0" />
            ) : syncMode === 'pull' ? (
              <Download className="w-4 h-4 text-[#2f81f7] shrink-0" />
            ) : syncMode === 'push' ? (
              <Upload className="w-4 h-4 text-[#3fb950] shrink-0" />
            ) : (
              <RefreshCw className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] shrink-0" />
            )}

            <div className="min-w-0">
              <div className="text-[13px] font-semibold leading-tight text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-2 whitespace-nowrap">
                <span>
                  {syncing
                    ? 'Syncing origin...'
                    : syncMode === 'pull'
                      ? 'Pull origin'
                      : syncMode === 'push'
                        ? 'Push origin'
                        : 'Fetch origin'}
                </span>
                {activeRepo && (activeRepo.ahead > 0 || activeRepo.behind > 0) && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#656d76] dark:text-[#8b949e]">
                    {activeRepo.behind > 0 && (
                      <span className="inline-flex items-center text-[#2f81f7]">
                        <ArrowDown className="w-3 h-3" />
                        {activeRepo.behind}
                      </span>
                    )}
                    {activeRepo.ahead > 0 && (
                      <span className="inline-flex items-center text-[#1a7f37] dark:text-[#3fb950]">
                        <ArrowUp className="w-3 h-3" />
                        {activeRepo.ahead}
                      </span>
                    )}
                  </span>
                )}
              </div>
              <div className="text-[11px] leading-tight text-[#656d76] dark:text-[#8b949e] mt-0.5 whitespace-nowrap">
                {formatLastFetched(lastFetchedAt)}
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={!activeRepo}
            onClick={() => onSetOpenMenu(openMenu === 'sync' ? null : 'sync')}
            aria-label="More remote sync actions"
            className="px-2 border-l border-[#eaeef2] dark:border-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#1f242c] text-[#656d76] dark:text-[#8b949e] transition-colors"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {openMenu === 'sync' && (
            <div className="absolute left-0 top-[54px] w-[240px] bg-white dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d] rounded-b-lg shadow-xl py-1 z-50">
              <button
                type="button"
                onClick={() => {
                  onSetOpenMenu(null);
                  onFetch();
                }}
                className="w-full px-3.5 py-2 text-left text-[12px] text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />
                Fetch origin
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetOpenMenu(null);
                  onPull();
                }}
                className="w-full px-3.5 py-2 text-left text-[12px] text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] flex items-center gap-2"
              >
                <Download className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />
                Pull origin
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetOpenMenu(null);
                  onPush();
                }}
                className="w-full px-3.5 py-2 text-left text-[12px] text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] flex items-center gap-2"
              >
                <Upload className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />
                Push origin
              </button>
              <div className="my-1 border-t border-[#eaeef2] dark:border-[#21262d]" />
              <button
                type="button"
                onClick={() => {
                  onSetOpenMenu(null);
                  onSimulateUpstream();
                }}
                className="w-full px-3.5 py-2 text-left text-[12px] text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d]"
              >
                Simulate remote commit
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right Utility Actions */}
      <div className="flex items-center gap-1.5 px-3 shrink-0">
        <button
          type="button"
          onClick={() => activeRepo && onOpenInVSCode(activeRepo.id)}
          disabled={!activeRepo}
          className="h-8 px-2.5 rounded-md text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          title="Open active repository in Visual Studio Code (Ctrl+Shift+A)"
        >
          <Code2 className="w-3.5 h-3.5 text-[#2f81f7]" />
          <span className="hidden xl:inline">VS Code</span>
        </button>

        {isElectron && onOpenInFileManager && (
          <button
            type="button"
            onClick={onOpenInFileManager}
            disabled={!activeRepo}
            aria-label="Open repository in Linux file manager"
            title="Show in Linux file manager"
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] transition-colors"
          >
            <FolderOpen className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="h-8 px-2.5 rounded-md text-[12px] font-medium text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          title="Open Command Palette (Ctrl+K)"
        >
          <Command className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline font-mono text-[11px]">Ctrl+K</span>
        </button>

        <button
          type="button"
          onClick={onOpenFileModal}
          disabled={!activeRepo}
          className="h-8 px-2.5 rounded-md text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          title="Open or create a file in repository"
        >
          <FilePlus2 className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />
          <span className="hidden xl:inline">File</span>
        </button>

        <button
          type="button"
          onClick={onToggleConsole}
          className={`h-8 px-2.5 rounded-md text-[12px] font-medium border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
            consoleOpen
              ? 'bg-[#2f81f7] text-white border-[#2f81f7]'
              : 'text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border-[#d0d7de] dark:border-[#30363d]'
          }`}
          title="Toggle Git Console (Ctrl+`)"
        >
          <Terminal className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Console</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          disabled={!activeRepo}
          aria-label="Repository settings"
          title="Repository settings & .gitconfig"
          className="w-8 h-8 rounded-md flex items-center justify-center text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] transition-colors"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className="w-8 h-8 rounded-md flex items-center justify-center text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] transition-colors"
        >
          <Keyboard className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          title={darkMode ? 'Switch to Adwaita Light' : 'Switch to Adwaita Dark'}
          className="w-8 h-8 rounded-md flex items-center justify-center text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] transition-colors"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};
