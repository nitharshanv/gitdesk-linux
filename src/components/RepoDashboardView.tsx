import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Code2,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Globe,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type { RepoSummary } from '../types/git';

interface RepoDashboardViewProps {
  repos: RepoSummary[];
  activeRepoId: string | null;
  isElectron: boolean;
  onOpenRepo: (repoId: string) => void;
  onToggleFavorite: (repoId: string) => void;
  onOpenInVSCode: (repoId: string) => void;
  onFetchRepo: (repoId: string) => void;
  onRequestRemoveRepo: (repo: RepoSummary) => void;
  onOpenCreateRepo: () => void;
  onOpenCloneRepo: () => void;
  onAddLocalRepo: () => void;
}

export const RepoDashboardView: React.FC<RepoDashboardViewProps> = ({
  repos,
  activeRepoId,
  isElectron,
  onOpenRepo,
  onToggleFavorite,
  onOpenInVSCode,
  onFetchRepo,
  onRequestRemoveRepo,
  onOpenCreateRepo,
  onOpenCloneRepo,
  onAddLocalRepo,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites' | 'dirty' | 'sync'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return repos.filter((r) => {
      if (filter === 'favorites' && !r.isFavorite) return false;
      if (filter === 'dirty' && r.changedCount === 0) return false;
      if (filter === 'sync' && r.ahead === 0 && r.behind === 0) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.branch.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.displayPath.toLowerCase().includes(q)
      );
    });
  }, [repos, query, filter]);

  const dirtyCount = repos.filter((r) => r.changedCount > 0).length;
  const syncCount = repos.filter((r) => r.ahead > 0 || r.behind > 0).length;
  const favCount = repos.filter((r) => r.isFavorite).length;

  return (
    <section className="flex-1 min-w-0 h-full overflow-y-auto bg-white dark:bg-[#0d1117]">
      <div className="max-w-6xl mx-auto p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#d0d7de] dark:border-[#30363d] pb-4">
          <div>
            <h1 className="text-[18px] font-bold tracking-tight text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-2">
              <FolderGit2 className="w-5 h-5 text-[#2f81f7]" />
              Repositories Dashboard
            </h1>
            <p className="text-[13px] text-[#656d76] dark:text-[#8b949e] mt-1 tabular-nums">
              {repos.length} repositories · {dirtyCount} with local changes · {syncCount} pending sync
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isElectron && (
              <button
                type="button"
                onClick={onAddLocalRepo}
                className="px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#2f81f7]" />
                Add Local
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCloneRepo}
              className="px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              Clone
            </button>
            <button
              type="button"
              onClick={onOpenCreateRepo}
              className="px-3.5 py-1.5 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] text-white rounded-md flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Repository
            </button>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#656d76] dark:text-[#8b949e]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search repositories by name, branch, or path..."
              className="w-full pl-9 pr-3 py-1.5 text-[12px] bg-[#f6f8fa] dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none focus:border-[#2f81f7]"
            />
          </div>

          <div className="flex items-center p-0.5 rounded-md bg-[#eaeef2] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d]">
            {([
              ['all', `All (${repos.length})`],
              ['favorites', `Favorites (${favCount})`],
              ['dirty', `Uncommitted (${dirtyCount})`],
              ['sync', `Ahead / Behind (${syncCount})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap tabular-nums ${
                  filter === key
                    ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                    : 'text-[#656d76] dark:text-[#8b949e]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Repository List Table */}
        <div className="border border-[#d0d7de] dark:border-[#30363d] rounded-lg overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
              No repositories match the current filter.
            </div>
          ) : (
            <div className="divide-y divide-[#eaeef2] dark:divide-[#21262d]">
              {filtered.map((repo) => {
                const isActive = repo.id === activeRepoId;
                return (
                  <div
                    key={repo.id}
                    className={`px-4 py-3.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-4 transition-colors ${
                      isActive
                        ? 'bg-[#ddf4ff]/45 dark:bg-[#1f6feb]/10'
                        : 'hover:bg-[#f6f8fa] dark:hover:bg-[#161b22]/60'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(repo.id)}
                        aria-label={repo.isFavorite ? `Unpin ${repo.name}` : `Favorite ${repo.name}`}
                        className="mt-0.5 p-1 rounded text-[#656d76] hover:text-[#d29922] transition-colors shrink-0"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            repo.isFavorite ? 'fill-[#d29922] text-[#d29922]' : ''
                          }`}
                        />
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenRepo(repo.id)}
                            className="text-[14px] font-bold text-[#1f2328] dark:text-[#e6edf3] hover:text-[#2f81f7] truncate text-left"
                          >
                            {repo.name}
                          </button>
                          {isActive && (
                            <span className="text-[11px] font-medium text-[#2f81f7]">
                              · Active
                            </span>
                          )}
                          {repo.hasConflicts && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#cf222e] dark:text-[#f85149]">
                              <AlertTriangle className="w-3 h-3" />
                              Conflicts
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#656d76] dark:text-[#8b949e]">
                          <span className="font-mono text-[11px]">{repo.displayPath}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#1f2328] dark:text-[#e6edf3]">
                            <GitBranch className="w-3 h-3 text-[#656d76] dark:text-[#8b949e]" />
                            {repo.branch}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-md">
                            {repo.lastCommitMessage} ({repo.lastCommitTime})
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Status Counters + Actions */}
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-[#656d76] dark:text-[#8b949e] pr-1">
                        {repo.changedCount > 0 ? (
                          <span className="text-[#9a6700] dark:text-[#d29922] font-medium">
                            {repo.changedCount} changed
                          </span>
                        ) : (
                          <span>Clean</span>
                        )}
                        {repo.behind > 0 && (
                          <span className="inline-flex items-center text-[#2f81f7]">
                            <ArrowDown className="w-3 h-3" />
                            {repo.behind}
                          </span>
                        )}
                        {repo.ahead > 0 && (
                          <span className="inline-flex items-center text-[#1a7f37] dark:text-[#3fb950]">
                            <ArrowUp className="w-3 h-3" />
                            {repo.ahead}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenRepo(repo.id)}
                          className="px-2.5 py-1.5 text-[12px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] text-white rounded-md whitespace-nowrap"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInVSCode(repo.id)}
                          title="Open repository in Visual Studio Code"
                          className="px-2.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Code2 className="w-3.5 h-3.5 text-[#2f81f7]" />
                          VS Code
                        </button>
                        <button
                          type="button"
                          onClick={() => onFetchRepo(repo.id)}
                          title="Fetch origin"
                          className="p-1.5 text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestRemoveRepo(repo)}
                          title={`Remove ${repo.name} from GitDesk`}
                          className="p-1.5 text-[#656d76] dark:text-[#8b949e] hover:text-[#cf222e] dark:hover:text-[#f85149] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
