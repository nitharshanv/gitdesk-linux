import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUp,
  ChevronRight,
  Code2,
  RotateCcw,
  Search,
  Undo2,
} from 'lucide-react';
import type {
  ChangedFile,
  CommitEntry,
  FileStatusCode,
  StashEntry,
} from '../types/git';

const AVATAR_SRC = '/src/assets/images/avatar_linux_dev_1796516986226.jpg';

interface LeftSidebarProps {
  activeTab: 'changes' | 'history';
  onTabChange: (tab: 'changes' | 'history') => void;
  branchName: string;
  files: ChangedFile[];
  selectedFilePath: string | null;
  onSelectFile: (filePath: string) => void;
  onToggleStageFile: (file: ChangedFile) => void;
  onToggleStageAll: () => void;
  onDiscardFile: (filePath: string) => void;
  onEditFile: (filePath: string) => void;
  stashes: StashEntry[];
  selectedStashIndex: number | null;
  onSelectStash: (index: number) => void;
  onStashAll: () => void;
  onCommit: (summary: string, description: string, options: { amend: boolean; signoff: boolean }) => Promise<void>;
  committing: boolean;
  lastCommit: CommitEntry | null;
  canUndoLastCommit: boolean;
  onUndoLastCommit: () => void;
  commits: CommitEntry[];
  selectedCommitSha: string | null;
  onSelectCommit: (sha: string) => void;
  userName: string;
}

function getStatusMeta(status: FileStatusCode): { label: string; title: string; colorClass: string } {
  switch (status) {
    case 'A':
      return { label: 'A', title: 'Added', colorClass: 'text-[#1a7f37] dark:text-[#3fb950]' };
    case 'D':
      return { label: 'D', title: 'Deleted', colorClass: 'text-[#cf222e] dark:text-[#f85149]' };
    case 'U':
      return { label: 'U', title: 'Untracked (New)', colorClass: 'text-[#1a7f37] dark:text-[#3fb950]' };
    case 'R':
      return { label: 'R', title: 'Renamed', colorClass: 'text-[#0969da] dark:text-[#58a6ff]' };
    case '!':
      return { label: '!', title: 'Conflict', colorClass: 'text-[#cf222e] dark:text-[#f85149]' };
    default:
      return { label: 'M', title: 'Modified', colorClass: 'text-[#9a6700] dark:text-[#d29922]' };
  }
}

function splitFilePath(fullPath: string): { dir: string; name: string } {
  const idx = fullPath.lastIndexOf('/');
  if (idx === -1) return { dir: '', name: fullPath };
  return { dir: fullPath.slice(0, idx + 1), name: fullPath.slice(idx + 1) };
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  activeTab,
  onTabChange,
  branchName,
  files,
  selectedFilePath,
  onSelectFile,
  onToggleStageFile,
  onToggleStageAll,
  onDiscardFile,
  onEditFile,
  stashes,
  selectedStashIndex,
  onSelectStash,
  onStashAll,
  onCommit,
  committing,
  lastCommit,
  canUndoLastCommit,
  onUndoLastCommit,
  commits,
  selectedCommitSha,
  onSelectCommit,
  userName,
}) => {
  const [fileFilter, setFileFilter] = useState('');
  const [historyFilter, setHistoryFilter] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [amend, setAmend] = useState(false);
  const [signoff, setSignoff] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [stashesExpanded, setStashesExpanded] = useState(false);

  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [files, fileFilter]);

  const filteredCommits = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return commits;
    return commits.filter(
      (c) =>
        c.subject.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        c.shortSha.toLowerCase().includes(q)
    );
  }, [commits, historyFilter]);

  const stagedCount = files.filter((f) => f.staged).length;
  const allStaged = files.length > 0 && stagedCount === files.length;
  const someStaged = stagedCount > 0 && stagedCount < files.length;

  const canSubmitCommit =
    !committing &&
    summary.trim().length > 0 &&
    (amend || stagedCount > 0 || files.length > 0);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canSubmitCommit) return;
    await onCommit(summary, description, { amend, signoff });
    setSummary('');
    setDescription('');
    setAmend(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canSubmitCommit) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleToggleAmend = (checked: boolean) => {
    setAmend(checked);
    if (checked && !summary.trim() && lastCommit) {
      setSummary(lastCommit.subject);
      if (lastCommit.body) setDescription(lastCommit.body);
    }
  };

  const initials = userName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <aside className="w-[310px] xl:w-[328px] shrink-0 flex flex-col bg-[#f6f8fa] dark:bg-[#161b22] border-r border-[#d0d7de] dark:border-[#30363d] select-none h-full overflow-hidden">
      {/* Segmented Tabs: Changes | History */}
      <div className="grid grid-cols-2 border-b border-[#d0d7de] dark:border-[#30363d] shrink-0 bg-[#f6f8fa] dark:bg-[#161b22]">
        <button
          type="button"
          onClick={() => onTabChange('changes')}
          className={`h-10 text-[12px] font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'changes'
              ? 'border-[#2f81f7] text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#0d1117]'
              : 'border-transparent text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
          }`}
        >
          <span>Changes</span>
          <span className="font-mono tabular-nums text-[11px] text-[#656d76] dark:text-[#8b949e]">
            {files.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('history')}
          className={`h-10 text-[12px] font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'history'
              ? 'border-[#2f81f7] text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#0d1117]'
              : 'border-transparent text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
          }`}
        >
          <span>History</span>
          <span className="font-mono tabular-nums text-[11px] text-[#656d76] dark:text-[#8b949e]">
            {commits.length}
          </span>
        </button>
      </div>

      {activeTab === 'changes' ? (
        <>
          {/* File Filter + Stage All Header */}
          <div className="px-3 py-2 border-b border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allStaged}
                  ref={(el) => {
                    if (el) el.indeterminate = someStaged;
                  }}
                  disabled={files.length === 0}
                  onChange={onToggleStageAll}
                  className="w-3.5 h-3.5 rounded accent-[#2f81f7]"
                />
                <span className="tabular-nums">
                  {files.length} changed {files.length === 1 ? 'file' : 'files'}
                </span>
              </label>

              {files.length > 0 && (
                <button
                  type="button"
                  onClick={onStashAll}
                  className="text-[11px] font-medium text-[#656d76] dark:text-[#8b949e] hover:text-[#2f81f7] transition-colors whitespace-nowrap"
                  title="Stash all working tree changes"
                >
                  Stash all
                </button>
              )}
            </div>

            {files.length > 3 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#656d76] dark:text-[#8b949e]" />
                <input
                  type="text"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder="Filter changed files..."
                  className="w-full pl-8 pr-2.5 py-1 text-[12px] bg-[#f6f8fa] dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d] rounded text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none focus:border-[#2f81f7]"
                />
              </div>
            )}
          </div>

          {/* Changed Files List */}
          <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0d1117]">
            {filteredFiles.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12px] text-[#656d76] dark:text-[#8b949e]">
                {files.length === 0
                  ? 'Working tree is clean'
                  : 'No files match your filter'}
              </div>
            ) : (
              <ul className="divide-y divide-[#eaeef2] dark:divide-[#21262d]/80">
                {filteredFiles.map((file) => {
                  const isSelected = selectedStashIndex === null && selectedFilePath === file.path;
                  const { dir, name } = splitFilePath(file.path);
                  const meta = getStatusMeta(file.status);

                  return (
                    <li
                      key={file.path}
                      className={`group flex items-center gap-2 px-3 h-9 transition-colors ${
                        isSelected
                          ? 'bg-[#2f81f7] text-white'
                          : 'hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={file.staged}
                        ref={(el) => {
                          if (el) el.indeterminate = file.partiallyStaged;
                        }}
                        onChange={() => onToggleStageFile(file)}
                        aria-label={`Stage ${file.path}`}
                        className="w-3.5 h-3.5 rounded accent-[#2f81f7] shrink-0"
                      />

                      <button
                        type="button"
                        onClick={() => onSelectFile(file.path)}
                        className="min-w-0 flex-1 text-left flex items-baseline gap-1 truncate h-full"
                        title={file.path}
                      >
                        <span className="text-[12px] font-medium truncate shrink-0 max-w-[65%]">
                          {name}
                        </span>
                        {dir && (
                          <span
                            className={`text-[11px] font-mono truncate ${
                              isSelected
                                ? 'text-white/75'
                                : 'text-[#656d76] dark:text-[#8b949e]'
                            }`}
                          >
                            {dir}
                          </span>
                        )}
                      </button>

                      {/* Hover Quick Actions */}
                      <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                        {file.status !== 'D' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditFile(file.path);
                            }}
                            title="Edit file"
                            className={`p-1 rounded ${
                              isSelected
                                ? 'hover:bg-white/20 text-white'
                                : 'hover:bg-[#eaeef2] dark:hover:bg-[#30363d] text-[#656d76] dark:text-[#8b949e]'
                            }`}
                          >
                            <Code2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDiscardFile(file.path);
                          }}
                          title="Discard changes"
                          className={`p-1 rounded ${
                            isSelected
                              ? 'hover:bg-white/20 text-white'
                              : 'hover:bg-[#eaeef2] dark:hover:bg-[#30363d] text-[#656d76] dark:text-[#8b949e] hover:text-[#cf222e] dark:hover:text-[#f85149]'
                          }`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span
                        title={meta.title}
                        className={`text-[11px] font-mono font-semibold w-4 text-center shrink-0 ${
                          isSelected ? 'text-white' : meta.colorClass
                        }`}
                      >
                        {meta.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Stashed Changes Accordion */}
          {stashes.length > 0 && (
            <div className="border-t border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] shrink-0">
              <button
                type="button"
                onClick={() => setStashesExpanded((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Archive className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />
                  <span>Stashed changes</span>
                  <span className="font-mono tabular-nums text-[11px] text-[#656d76] dark:text-[#8b949e]">
                    {stashes.length}
                  </span>
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[#656d76] transition-transform ${
                    stashesExpanded ? 'rotate-90' : ''
                  }`}
                />
              </button>

              {stashesExpanded && (
                <div className="max-h-32 overflow-y-auto border-t border-[#eaeef2] dark:border-[#21262d] divide-y divide-[#eaeef2] dark:divide-[#21262d]">
                  {stashes.map((s) => (
                    <button
                      key={s.ref}
                      type="button"
                      onClick={() => onSelectStash(s.index)}
                      className={`w-full px-3 py-2 text-left transition-colors ${
                        selectedStashIndex === s.index
                          ? 'bg-[#2f81f7] text-white'
                          : 'hover:bg-[#eaeef2] dark:hover:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3]'
                      }`}
                    >
                      <div className="text-[12px] font-medium truncate">{s.message}</div>
                      <div
                        className={`text-[11px] mt-0.5 truncate ${
                          selectedStashIndex === s.index
                            ? 'text-white/80'
                            : 'text-[#656d76] dark:text-[#8b949e]'
                        }`}
                      >
                        {s.ref} · {s.relativeDate}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Pinned Commit Composer */}
          <form
            onSubmit={handleSubmit}
            onKeyDown={handleKeyDown}
            className="p-3 border-t border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-2 shrink-0"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full overflow-hidden border border-[#d0d7de] dark:border-[#30363d] bg-[#21262d] shrink-0 flex items-center justify-center text-[10px] font-semibold text-[#e6edf3]">
                {!avatarFailed ? (
                  <img
                    src={AVATAR_SRC}
                    alt={userName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials || 'DV'}</span>
                )}
              </div>

              <div className="relative flex-1">
                <input
                  type="text"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Summary (required)"
                  maxLength={120}
                  className="w-full px-2.5 py-1.5 pr-9 text-[12px] bg-white dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none focus:border-[#2f81f7]"
                />
                {summary.length > 0 && (
                  <span
                    className={`absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono tabular-nums ${
                      summary.length > 50
                        ? 'text-[#d29922]'
                        : 'text-[#656d76] dark:text-[#8b949e]'
                    }`}
                  >
                    {50 - summary.length}
                  </span>
                )}
              </div>
            </div>

            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description"
              className="w-full px-2.5 py-1.5 text-[12px] bg-white dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] resize-none focus:outline-none focus:border-[#2f81f7]"
            />

            <div className="flex items-center justify-between text-[11px] text-[#656d76] dark:text-[#8b949e]">
              <label className="flex items-center gap-1.5 cursor-pointer hover:text-[#1f2328] dark:hover:text-[#e6edf3]">
                <input
                  type="checkbox"
                  checked={amend}
                  onChange={(e) => handleToggleAmend(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#2f81f7]"
                />
                <span>Amend</span>
              </label>
              <label
                className="flex items-center gap-1.5 cursor-pointer hover:text-[#1f2328] dark:hover:text-[#e6edf3]"
                title="Add Signed-off-by trailer (git commit -s)"
              >
                <input
                  type="checkbox"
                  checked={signoff}
                  onChange={(e) => setSignoff(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#2f81f7]"
                />
                <span>Sign-off (-s)</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!canSubmitCommit}
              className="w-full py-2 px-3 rounded-md text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-45 text-white transition-colors truncate"
              title="Commit changes (Ctrl+Enter)"
            >
              {committing
                ? 'Committing...'
                : amend
                  ? `Amend commit on ${branchName}`
                  : stagedCount > 0
                    ? `Commit ${stagedCount} staged to ${branchName}`
                    : files.length > 0
                      ? `Stage all & commit to ${branchName}`
                      : `Commit to ${branchName}`}
            </button>

            {canUndoLastCommit && lastCommit && (
              <div className="pt-1.5 mt-1 border-t border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate">
                    Committed {lastCommit.relativeDate}
                  </div>
                  <div className="text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] truncate">
                    {lastCommit.subject}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onUndoLastCommit}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded transition-colors flex items-center gap-1 shrink-0"
                >
                  <Undo2 className="w-3 h-3" />
                  Undo
                </button>
              </div>
            )}
          </form>
        </>
      ) : (
        /* History Tab */
        <>
          <div className="p-2.5 border-b border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#656d76] dark:text-[#8b949e]" />
              <input
                type="text"
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
                placeholder="Search commits, authors, SHAs..."
                className="w-full pl-8 pr-2.5 py-1.5 text-[12px] bg-[#f6f8fa] dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none focus:border-[#2f81f7]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0d1117] divide-y divide-[#eaeef2] dark:divide-[#21262d]">
            {filteredCommits.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12px] text-[#656d76] dark:text-[#8b949e]">
                No commits found
              </div>
            ) : (
              filteredCommits.map((commit) => {
                const isSelected = selectedCommitSha === commit.sha;
                return (
                  <button
                    key={commit.sha}
                    type="button"
                    onClick={() => onSelectCommit(commit.sha)}
                    className={`w-full px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#2f81f7] text-white'
                        : 'hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[12px] font-semibold leading-snug line-clamp-2">
                        {commit.subject}
                      </span>
                      {commit.isUnpushed && (
                        <span
                          title="Unpushed local commit"
                          className={`shrink-0 pt-0.5 ${
                            isSelected ? 'text-white' : 'text-[#2f81f7]'
                          }`}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>

                    <div
                      className={`mt-1 flex items-center gap-1.5 text-[11px] truncate ${
                        isSelected ? 'text-white/80' : 'text-[#656d76] dark:text-[#8b949e]'
                      }`}
                    >
                      <span className="truncate">{commit.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{commit.relativeDate}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">{commit.shortSha}</span>
                    </div>

                    {commit.refs.length > 0 && (
                      <div
                        className={`mt-1 text-[10px] font-mono truncate ${
                          isSelected ? 'text-white/90' : 'text-[#0969da] dark:text-[#58a6ff]'
                        }`}
                      >
                        {commit.refs.join(' · ')}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </>
      )}
    </aside>
  );
};
