import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Code2,
  Columns2,
  Copy,
  FilePlus2,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  History,
  RefreshCw,
  RotateCcw,
  Rows2,
  Save,
  Space,
  Tag,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChangedFile,
  CommitDetail,
  FileDiff,
  MergeOperationState,
  RepoSummary,
  StashEntry,
} from '../types/git';
import { DiffRenderer } from './DiffRenderer';

interface MainViewportProps {
  repo: RepoSummary | null;
  activeTab: 'changes' | 'history';
  // Working tree diff state
  selectedFile: ChangedFile | null;
  fileDiff: FileDiff | null;
  diffLoading: boolean;
  diffScope: 'combined' | 'unstaged' | 'staged';
  onDiffScopeChange: (scope: 'combined' | 'unstaged' | 'staged') => void;
  diffViewMode: 'unified' | 'split';
  onDiffViewModeChange: (mode: 'unified' | 'split') => void;
  ignoreWhitespace: boolean;
  onToggleIgnoreWhitespace: () => void;
  onHunkAction: (action: 'stage' | 'unstage' | 'discard', fileHeader: string, hunkPatch: string) => void;
  onDiscardFile: (filePath: string) => void;
  mergeState?: MergeOperationState;
  onOpenConflictResolver: () => void;
  // Inline editor state
  editingFilePath: string | null;
  editingContent: string;
  editingOriginalContent: string;
  savingFile: boolean;
  onStartEditFile: (filePath: string) => void;
  onEditingContentChange: (content: string) => void;
  onSaveFile: () => void;
  onCloseEditor: () => void;
  // Stash preview state
  selectedStash: StashEntry | null;
  stashDiffs: FileDiff[];
  onStashAction: (index: number, action: 'pop' | 'apply' | 'drop') => void;
  onCloseStashPreview: () => void;
  // Commit history detail state
  commitDetail: CommitDetail | null;
  selectedCommitFile: string | null;
  commitFileDiff: FileDiff | null;
  commitLoading: boolean;
  onSelectCommitFile: (filePath: string) => void;
  onRevertCommit: (sha: string) => void;
  onCherryPickCommit: (sha: string) => void;
  onBranchFromCommit: (sha: string) => void;
  onTagCommit: (sha: string) => void;
  // Empty state quick actions
  onOpenFileModal: () => void;
  onOpenInVSCode: () => void;
  onToggleConsole: () => void;
  onSwitchToHistory: () => void;
  onSimulateUpstream: () => void;
}

export const MainViewport: React.FC<MainViewportProps> = ({
  repo,
  activeTab,
  selectedFile,
  fileDiff,
  diffLoading,
  diffScope,
  onDiffScopeChange,
  diffViewMode,
  onDiffViewModeChange,
  ignoreWhitespace,
  onToggleIgnoreWhitespace,
  onHunkAction,
  onDiscardFile,
  mergeState,
  onOpenConflictResolver,
  editingFilePath,
  editingContent,
  editingOriginalContent,
  savingFile,
  onStartEditFile,
  onEditingContentChange,
  onSaveFile,
  onCloseEditor,
  selectedStash,
  stashDiffs,
  onStashAction,
  onCloseStashPreview,
  commitDetail,
  selectedCommitFile,
  commitFileDiff,
  commitLoading,
  onSelectCommitFile,
  onRevertCommit,
  onCherryPickCommit,
  onBranchFromCommit,
  onTagCommit,
  onOpenFileModal,
  onOpenInVSCode,
  onToggleConsole,
  onSwitchToHistory,
  onSimulateUpstream,
}) => {
  const [copiedSha, setCopiedSha] = useState(false);

  const hasMergeOrConflict = Boolean(
    mergeState &&
      (mergeState.conflictFiles.length > 0 ||
        mergeState.inMerge ||
        mergeState.inRebase ||
        mergeState.inCherryPick)
  );

  const conflictBanner = hasMergeOrConflict && mergeState ? (
    <div className="px-4 py-2.5 border-b border-[#d29922]/40 bg-[#fff8c5]/80 dark:bg-[#d29922]/12 flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertTriangle className="w-4 h-4 text-[#9a6700] dark:text-[#d29922] shrink-0" />
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
            {mergeState.inMerge
              ? 'Merge in progress'
              : mergeState.inRebase
                ? 'Rebase in progress'
                : mergeState.inCherryPick
                  ? 'Cherry-pick in progress'
                  : 'Unresolved merge conflicts'}
          </div>
          <div className="text-[11px] text-[#57606a] dark:text-[#8b949e] tabular-nums">
            {mergeState.conflictFiles.length > 0
              ? `${mergeState.conflictFiles.length} conflicted file${mergeState.conflictFiles.length === 1 ? '' : 's'} require resolution`
              : 'All conflicts resolved — continue or abort the operation'}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onOpenConflictResolver}
        className="px-3 py-1.5 text-[12px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] text-white rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <GitMerge className="w-3.5 h-3.5" />
        Open 3-Way Conflict Resolver
      </button>
    </div>
  ) : null;

  const isDirty = editingFilePath !== null && editingContent !== editingOriginalContent;

  useEffect(() => {
    if (!editingFilePath) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onSaveFile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingFilePath, onSaveFile]);

  const handleCopySha = (sha: string) => {
    navigator.clipboard?.writeText(sha);
    setCopiedSha(true);
    setTimeout(() => setCopiedSha(false), 1500);
  };

  // 1. INLINE FILE EDITOR MODE
  if (editingFilePath) {
    const lineCount = editingContent.split('\n').length;
    return (
      <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0d1117] h-full overflow-hidden">
        <div className="h-11 px-4 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Code2 className="w-4 h-4 text-[#2f81f7] shrink-0" />
            <span className="text-[13px] font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
              {editingFilePath}
            </span>
            {isDirty && (
              <span className="text-[11px] text-[#d29922] whitespace-nowrap">· Unsaved changes</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSaveFile}
              disabled={savingFile}
              className="px-3 py-1.5 text-[12px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] text-white rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingFile ? 'Saving...' : 'Save to disk (Ctrl+S)'}
            </button>
            <button
              type="button"
              onClick={onCloseEditor}
              className="px-2.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors flex items-center gap-1 whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 flex min-h-0 overflow-hidden font-mono text-[13px] leading-[22px]">
          <div
            aria-hidden="true"
            className="w-14 py-3 pr-3 text-right select-none text-[#656d76] dark:text-[#6e7681] bg-[#f6f8fa] dark:bg-[#161b22]/60 border-r border-[#eaeef2] dark:border-[#21262d] overflow-hidden tabular-nums shrink-0"
          >
            {Array.from({ length: Math.max(lineCount, 24) }, (_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>
          <textarea
            value={editingContent}
            onChange={(e) => onEditingContentChange(e.target.value)}
            spellCheck={false}
            className="flex-1 p-3 bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none resize-none overflow-auto whitespace-pre"
          />
        </div>
      </section>
    );
  }

  // 2. STASH PREVIEW MODE
  if (activeTab === 'changes' && selectedStash) {
    return (
      <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0d1117] h-full overflow-hidden">
        <div className="px-4 py-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-[#2f81f7] shrink-0" />
              <h2 className="text-[14px] font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                {selectedStash.message}
              </h2>
            </div>
            <div className="text-[12px] text-[#656d76] dark:text-[#8b949e] mt-0.5 font-mono">
              {selectedStash.ref} · branch {selectedStash.branch} · {selectedStash.relativeDate}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onStashAction(selectedStash.index, 'pop')}
              className="px-3 py-1.5 text-[12px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] text-white rounded-md transition-colors whitespace-nowrap"
            >
              Restore & Pop
            </button>
            <button
              type="button"
              onClick={() => onStashAction(selectedStash.index, 'apply')}
              className="px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => onStashAction(selectedStash.index, 'drop')}
              className="px-2.5 py-1.5 text-[12px] font-medium text-[#cf222e] dark:text-[#f85149] bg-white dark:bg-[#21262d] hover:bg-[#ffebe9] dark:hover:bg-[#f85149]/15 border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors flex items-center gap-1 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Drop
            </button>
            <button
              type="button"
              onClick={onCloseStashPreview}
              aria-label="Close stash preview"
              className="p-1.5 rounded-md text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#d0d7de] dark:divide-[#30363d]">
          {stashDiffs.length === 0 ? (
            <div className="p-10 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
              No diff hunks in this stash entry.
            </div>
          ) : (
            stashDiffs.map((d) => (
              <div key={d.path}>
                <div className="px-4 py-2 bg-[#f6f8fa] dark:bg-[#161b22] text-[12px] font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] flex items-center justify-between">
                  <span>{d.path}</span>
                  <span className="tabular-nums text-[11px]">
                    <span className="text-[#1a7f37] dark:text-[#3fb950]">+{d.additions}</span>{' '}
                    <span className="text-[#cf222e] dark:text-[#f85149]">-{d.deletions}</span>
                  </span>
                </div>
                <DiffRenderer diff={d} viewMode={diffViewMode} hunkMode="readonly" />
              </div>
            ))
          )}
        </div>
      </section>
    );
  }

  // 3. HISTORY COMMIT INSPECTOR MODE
  if (activeTab === 'history') {
    if (commitLoading) {
      return (
        <section className="flex-1 flex items-center justify-center bg-white dark:bg-[#0d1117] text-[13px] text-[#656d76] dark:text-[#8b949e]">
          Loading commit details...
        </section>
      );
    }

    if (!commitDetail) {
      return (
        <section className="flex-1 flex items-center justify-center bg-white dark:bg-[#0d1117] text-[13px] text-[#656d76] dark:text-[#8b949e]">
          Select a commit from the history list to inspect its changes.
        </section>
      );
    }

    return (
      <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0d1117] h-full overflow-hidden">
        {/* Commit Summary Header */}
        <div className="px-5 py-4 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-bold text-[#1f2328] dark:text-[#e6edf3] leading-snug">
                {commitDetail.subject}
              </h2>
              {commitDetail.body && (
                <pre className="mt-2 text-[12px] font-mono whitespace-pre-wrap text-[#57606a] dark:text-[#8b949e] leading-relaxed">
                  {commitDetail.body}
                </pre>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#656d76] dark:text-[#8b949e]">
                <span className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                  {commitDetail.authorName}
                </span>
                <span aria-hidden="true">·</span>
                <span>{commitDetail.relativeDate}</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => handleCopySha(commitDetail.sha)}
                  className="inline-flex items-center gap-1 font-mono tabular-nums text-[#0969da] dark:text-[#58a6ff] hover:underline"
                  title="Copy full commit SHA"
                >
                  {commitDetail.shortSha}
                  {copiedSha ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {commitDetail.stats.filesChanged} files (
                  <span className="text-[#1a7f37] dark:text-[#3fb950]">
                    +{commitDetail.stats.additions}
                  </span>{' '}
                  <span className="text-[#cf222e] dark:text-[#f85149]">
                    -{commitDetail.stats.deletions}
                  </span>
                  )
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onRevertCommit(commitDetail.sha)}
                className="px-2.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap"
              >
                Revert
              </button>
              <button
                type="button"
                onClick={() => onCherryPickCommit(commitDetail.sha)}
                className="px-2.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap"
              >
                Cherry-pick
              </button>
              <button
                type="button"
                onClick={() => onBranchFromCommit(commitDetail.sha)}
                title="Create branch from this commit"
                className="p-1.5 text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors"
              >
                <GitBranch className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onTagCommit(commitDetail.sha)}
                title="Create tag at this commit"
                className="p-1.5 text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors"
              >
                <Tag className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Commit Files + Diff Split */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="w-[240px] shrink-0 border-r border-[#d0d7de] dark:border-[#30363d] overflow-y-auto bg-[#f6f8fa] dark:bg-[#161b22]/40">
            <div className="px-3 py-2 text-[11px] font-semibold text-[#656d76] dark:text-[#8b949e] border-b border-[#eaeef2] dark:border-[#21262d]">
              Changed files ({commitDetail.files.length})
            </div>
            <ul className="divide-y divide-[#eaeef2] dark:divide-[#21262d]">
              {commitDetail.files.map((f) => {
                const active = selectedCommitFile === f.path;
                return (
                  <li key={f.path}>
                    <button
                      type="button"
                      onClick={() => onSelectCommitFile(f.path)}
                      className={`w-full px-3 py-2 text-left transition-colors ${
                        active
                          ? 'bg-[#2f81f7] text-white'
                          : 'hover:bg-[#eaeef2] dark:hover:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3]'
                      }`}
                    >
                      <div className="text-[12px] font-mono truncate" title={f.path}>
                        {f.path}
                      </div>
                      <div
                        className={`mt-0.5 text-[11px] font-mono tabular-nums flex items-center gap-2 ${
                          active ? 'text-white/85' : 'text-[#656d76] dark:text-[#8b949e]'
                        }`}
                      >
                        <span>{f.status}</span>
                        <span>+{f.additions}</span>
                        <span>-{f.deletions}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <div className="h-10 px-4 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-2 shrink-0">
              <span className="text-[12px] font-mono font-medium text-[#1f2328] dark:text-[#e6edf3] truncate">
                {selectedCommitFile || 'Select a file'}
              </span>
              <div className="flex items-center p-0.5 rounded-md bg-[#eaeef2] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d]">
                <button
                  type="button"
                  onClick={() => onDiffViewModeChange('unified')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 transition-colors ${
                    diffViewMode === 'unified'
                      ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                      : 'text-[#656d76] dark:text-[#8b949e]'
                  }`}
                >
                  <Rows2 className="w-3 h-3" />
                  Unified
                </button>
                <button
                  type="button"
                  onClick={() => onDiffViewModeChange('split')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 transition-colors ${
                    diffViewMode === 'split'
                      ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                      : 'text-[#656d76] dark:text-[#8b949e]'
                  }`}
                >
                  <Columns2 className="w-3 h-3" />
                  Split
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              {commitFileDiff ? (
                <DiffRenderer diff={commitFileDiff} viewMode={diffViewMode} hunkMode="readonly" />
              ) : (
                <div className="p-8 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
                  Select a file to inspect its commit diff.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // 4. CLEAN WORKING TREE EMPTY STATE (Authentic GitHub Desktop Empty View)
  if (!selectedFile) {
    return (
      <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0d1117] h-full overflow-hidden">
        {conflictBanner}
        <div className="flex-1 flex flex-col items-center justify-center p-8 overflow-y-auto">
          <div className="max-w-lg w-full">
            <div className="flex items-center gap-3 mb-2">
              <GitCommitHorizontal className="w-6 h-6 text-[#656d76] dark:text-[#8b949e]" />
              <h1 className="text-[20px] font-bold tracking-tight text-[#1f2328] dark:text-[#e6edf3]">
                No local changes
              </h1>
            </div>
            <p className="text-[13px] text-[#656d76] dark:text-[#8b949e] leading-relaxed mb-6">
              There are no uncommitted changes in{' '}
              <span className="font-mono text-[#1f2328] dark:text-[#e6edf3]">
                {repo?.displayPath || '~/projects'}
              </span>{' '}
              on branch{' '}
              <span className="font-mono text-[#1f2328] dark:text-[#e6edf3]">
                {repo?.branch || 'main'}
              </span>
              . Here are some quick actions to continue working:
            </p>

            <div className="border border-[#d0d7de] dark:border-[#30363d] rounded-lg divide-y divide-[#d0d7de] dark:divide-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22]">
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Open in Visual Studio Code
                  </div>
                  <div className="text-[12px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                    Launch VS Code or VSCodium directly in this repository directory.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenInVSCode}
                  className="px-3.5 py-1.5 text-[12px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] text-white rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  Open in VS Code
                </button>
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Edit or create a repository file
                  </div>
                  <div className="text-[12px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                    Modify files directly on disk to inspect live diffs and stage hunks.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenFileModal}
                  className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Open / New File
                </button>
              </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Browse commit history
                </div>
                <div className="text-[12px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                  Review past diffs, cherry-pick commits, create tags, or revert changes.
                </div>
              </div>
              <button
                type="button"
                onClick={onSwitchToHistory}
                className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <History className="w-3.5 h-3.5" />
                View History
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Open integrated Git Console
                </div>
                <div className="text-[12px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                  Inspect command output and run Linux Git CLI queries inside this repo.
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleConsole}
                className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Terminal className="w-3.5 h-3.5" />
                Open Console
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Test remote Fetch & Pull workflow
                </div>
                <div className="text-[12px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                  Push a simulated upstream commit to origin so you can fetch and pull it.
                </div>
              </div>
              <button
                type="button"
                onClick={onSimulateUpstream}
                className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Simulate Remote
              </button>
            </div>
          </div>
        </div>
        </div>
      </section>
    );
  }

  // 5. WORKING TREE DIFF VIEW
  const effectiveHunkMode: 'unstaged' | 'staged' | 'readonly' =
    selectedFile.status === 'U'
      ? 'readonly'
      : diffScope === 'unstaged'
        ? 'unstaged'
        : diffScope === 'staged'
          ? 'staged'
          : !selectedFile.staged && selectedFile.unstaged
            ? 'unstaged'
            : selectedFile.staged && !selectedFile.unstaged
              ? 'staged'
              : 'readonly';

  return (
    <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0d1117] h-full overflow-hidden">
      {conflictBanner}
      {/* Diff Toolbar Header */}
      <div className="h-11 px-4 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <FolderOpen className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] shrink-0" />
          <span
            className="text-[13px] font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate"
            title={selectedFile.path}
          >
            {selectedFile.path}
          </span>
          {fileDiff && !fileDiff.isBinary && (
            <span className="text-[11px] font-mono tabular-nums shrink-0 flex items-center gap-1.5">
              <span className="text-[#1a7f37] dark:text-[#3fb950]">+{fileDiff.additions}</span>
              <span className="text-[#cf222e] dark:text-[#f85149]">-{fileDiff.deletions}</span>
            </span>
          )}
          <span className="text-[11px] text-[#656d76] dark:text-[#8b949e] hidden xl:inline whitespace-nowrap">
            · {selectedFile.partiallyStaged ? 'Partially staged' : selectedFile.staged ? 'Staged' : 'Unstaged'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Diff Scope Toggle (for tracked files) */}
          {selectedFile.status !== 'U' && (
            <div className="flex items-center p-0.5 rounded-md bg-[#eaeef2] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d]">
              {(['combined', 'unstaged', 'staged'] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => onDiffScopeChange(scope)}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded capitalize transition-colors whitespace-nowrap ${
                    diffScope === scope
                      ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                      : 'text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
                  }`}
                >
                  {scope === 'combined' ? 'All' : scope}
                </button>
              ))}
            </div>
          )}

          {/* Unified | Split Toggle */}
          <div className="flex items-center p-0.5 rounded-md bg-[#eaeef2] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d]">
            <button
              type="button"
              onClick={() => onDiffViewModeChange('unified')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 transition-colors whitespace-nowrap ${
                diffViewMode === 'unified'
                  ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                  : 'text-[#656d76] dark:text-[#8b949e]'
              }`}
            >
              <Rows2 className="w-3 h-3" />
              Unified
            </button>
            <button
              type="button"
              onClick={() => onDiffViewModeChange('split')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 transition-colors whitespace-nowrap ${
                diffViewMode === 'split'
                  ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                  : 'text-[#656d76] dark:text-[#8b949e]'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              Split
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleIgnoreWhitespace}
            title="Ignore whitespace changes (git diff -w)"
            className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors flex items-center gap-1 whitespace-nowrap ${
              ignoreWhitespace
                ? 'bg-[#2f81f7]/12 border-[#2f81f7] text-[#0969da] dark:text-[#58a6ff]'
                : 'text-[#656d76] dark:text-[#8b949e] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border-[#d0d7de] dark:border-[#30363d]'
            }`}
          >
            <Space className="w-3 h-3" />
            <span className="hidden xl:inline">Ignore whitespace</span>
          </button>

          {selectedFile.status !== 'D' && (
            <button
              type="button"
              onClick={() => onStartEditFile(selectedFile.path)}
              className="px-2.5 py-1 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" />
              Edit File
            </button>
          )}

          <button
            type="button"
            onClick={() => onDiscardFile(selectedFile.path)}
            title="Discard changes to this file"
            className="px-2.5 py-1 text-[12px] font-medium text-[#cf222e] dark:text-[#f85149] bg-white dark:bg-[#21262d] hover:bg-[#ffebe9] dark:hover:bg-[#f85149]/15 border border-[#d0d7de] dark:border-[#30363d] rounded-md transition-colors flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Discard
          </button>
        </div>
      </div>

      {/* Diff Content Area */}
      <div className="flex-1 overflow-auto bg-white dark:bg-[#0d1117]">
        {diffLoading ? (
          <div className="p-8 text-[13px] text-[#656d76] dark:text-[#8b949e]">
            Loading diff...
          </div>
        ) : fileDiff ? (
          <DiffRenderer
            diff={fileDiff}
            viewMode={diffViewMode}
            hunkMode={effectiveHunkMode}
            onHunkAction={onHunkAction}
          />
        ) : null}
      </div>
    </section>
  );
};
