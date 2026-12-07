import React, { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  FolderGit2,
  GitBranch,
  GitGraph,
  Layers,
  LayoutGrid,
  Moon,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { BranchInfo, RepoSummary } from '../types/git';

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  repos: RepoSummary[];
  activeRepo: RepoSummary | null;
  branches: BranchInfo[];
  onSelectRepo: (repoId: string) => void;
  onCheckoutBranch: (branchName: string) => void;
  onSwitchWorkspace: (view: 'changes' | 'graph' | 'worktrees' | 'safety' | 'dashboard') => void;
  onOpenInVSCode: (repoId: string) => void;
  onRequestRemoveRepo: (repo: RepoSummary) => void;
  onFetch: () => void;
  onToggleConsole: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenCreateBranch: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  repos,
  activeRepo,
  branches,
  onSelectRepo,
  onCheckoutBranch,
  onSwitchWorkspace,
  onOpenInVSCode,
  onRequestRemoveRepo,
  onFetch,
  onToggleConsole,
  onToggleTheme,
  onOpenSettings,
  onOpenCreateBranch,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const items: PaletteCommand[] = [
      {
        id: 'view-changes',
        label: 'Go to Changes & Diffs',
        category: 'Workspace',
        shortcut: '1',
        icon: <FolderGit2 className="w-3.5 h-3.5 text-[#2f81f7]" />,
        run: () => onSwitchWorkspace('changes'),
      },
      {
        id: 'view-graph',
        label: 'Go to Interactive Git Graph',
        category: 'Workspace',
        shortcut: '2',
        icon: <GitGraph className="w-3.5 h-3.5 text-[#2f81f7]" />,
        run: () => onSwitchWorkspace('graph'),
      },
      {
        id: 'view-worktrees',
        label: 'Go to Git Worktrees',
        category: 'Workspace',
        shortcut: '3',
        icon: <Layers className="w-3.5 h-3.5 text-[#2f81f7]" />,
        run: () => onSwitchWorkspace('worktrees'),
      },
      {
        id: 'view-safety',
        label: 'Go to Safety & Reflog Recovery Center',
        category: 'Workspace',
        shortcut: '4',
        icon: <ShieldCheck className="w-3.5 h-3.5 text-[#1a7f37] dark:text-[#3fb950]" />,
        run: () => onSwitchWorkspace('safety'),
      },
      {
        id: 'view-dashboard',
        label: 'Go to Repositories Dashboard',
        category: 'Workspace',
        shortcut: '5',
        icon: <LayoutGrid className="w-3.5 h-3.5 text-[#2f81f7]" />,
        run: () => onSwitchWorkspace('dashboard'),
      },
    ];

    if (activeRepo) {
      items.push(
        {
          id: 'open-vscode',
          label: `Open "${activeRepo.name}" in Visual Studio Code`,
          category: 'Repository',
          shortcut: 'Ctrl+Shift+A',
          icon: <Code2 className="w-3.5 h-3.5 text-[#2f81f7]" />,
          run: () => onOpenInVSCode(activeRepo.id),
        },
        {
          id: 'fetch-origin',
          label: `Fetch origin (${activeRepo.name})`,
          category: 'Repository',
          icon: <RefreshCw className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />,
          run: onFetch,
        },
        {
          id: 'new-branch',
          label: 'Create new branch...',
          category: 'Branch',
          icon: <GitBranch className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />,
          run: onOpenCreateBranch,
        },
        {
          id: 'repo-settings',
          label: 'Open Repository Settings & .gitconfig',
          category: 'Repository',
          icon: <Settings className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />,
          run: onOpenSettings,
        },
        {
          id: 'remove-repo',
          label: `Remove repository "${activeRepo.name}"...`,
          category: 'Repository',
          icon: <Trash2 className="w-3.5 h-3.5 text-[#cf222e] dark:text-[#f85149]" />,
          run: () => onRequestRemoveRepo(activeRepo),
        }
      );
    }

    items.push(
      {
        id: 'toggle-console',
        label: 'Toggle Git Console drawer',
        category: 'Tools',
        shortcut: 'Ctrl+`',
        icon: <Terminal className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />,
        run: onToggleConsole,
      },
      {
        id: 'toggle-theme',
        label: 'Toggle Light / Dark theme',
        category: 'Appearance',
        icon: <Moon className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />,
        run: onToggleTheme,
      }
    );

    for (const r of repos) {
      if (r.id === activeRepo?.id) continue;
      items.push({
        id: `switch-repo-${r.id}`,
        label: `Switch repository: ${r.name}`,
        category: 'Switch Repo',
        icon: <FolderGit2 className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />,
        run: () => onSelectRepo(r.id),
      });
    }

    for (const b of branches) {
      if (b.isCurrent || b.isRemote) continue;
      items.push({
        id: `switch-branch-${b.name}`,
        label: `Checkout branch: ${b.name}`,
        category: 'Switch Branch',
        icon: <GitBranch className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />,
        run: () => onCheckoutBranch(b.name),
      });
    }

    return items;
  }, [
    repos,
    activeRepo,
    branches,
    onSelectRepo,
    onCheckoutBranch,
    onSwitchWorkspace,
    onOpenInVSCode,
    onRequestRemoveRepo,
    onFetch,
    onToggleConsole,
    onToggleTheme,
    onOpenSettings,
    onOpenCreateBranch,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      filtered[selectedIndex].run();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/55 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl bg-white dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d] rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-[#d0d7de] dark:border-[#30363d] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, repository, or branch..."
            className="flex-1 bg-transparent text-[13px] text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-[#656d76] dark:text-[#8b949e] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded">
            ESC
          </kbd>
        </div>

        <div className="max-h-[360px] overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12px] text-[#656d76] dark:text-[#8b949e]">
              No matching commands
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    cmd.run();
                    onClose();
                  }}
                  className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                    active
                      ? 'bg-[#2f81f7] text-white'
                      : 'text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={active ? 'text-white' : ''}>{cmd.icon}</span>
                    <span className="text-[12px] font-medium truncate">{cmd.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[11px] ${
                        active ? 'text-white/75' : 'text-[#656d76] dark:text-[#8b949e]'
                      }`}
                    >
                      {cmd.category}
                    </span>
                    {cmd.shortcut && (
                      <kbd
                        className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${
                          active
                            ? 'bg-white/15 border-white/30 text-white'
                            : 'bg-[#f6f8fa] dark:bg-[#0d1117] border-[#d0d7de] dark:border-[#30363d] text-[#656d76] dark:text-[#8b949e]'
                        }`}
                      >
                        {cmd.shortcut}
                      </kbd>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
