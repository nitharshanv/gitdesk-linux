import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  GitMerge,
  RotateCcw,
  X,
} from 'lucide-react';
import { gitApi } from '../lib/gitApi';
import type { ConflictFileDetail, MergeOperationState } from '../types/git';

interface ConflictResolverViewProps {
  repoId: string;
  mergeState: MergeOperationState;
  onResolved: (message: string) => Promise<void>;
  onClose: () => void;
}

function replaceConflictBlock(
  raw: string,
  blockIndex: number,
  choice: 'current' | 'incoming' | 'both'
): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let found = 0;
  let i = 0;
  const output: string[] = [];

  while (i < lines.length) {
    if (lines[i].startsWith('<<<<<<<')) {
      const currentLines: string[] = [];
      const incomingLines: string[] = [];
      let state: 'current' | 'base' | 'incoming' = 'current';
      const rawBlock: string[] = [lines[i]];
      i++;
      while (i < lines.length) {
        const line = lines[i];
        rawBlock.push(line);
        if (line.startsWith('|||||||')) {
          state = 'base';
        } else if (line.startsWith('=======')) {
          state = 'incoming';
        } else if (line.startsWith('>>>>>>>')) {
          break;
        } else if (state === 'current') {
          currentLines.push(line);
        } else if (state === 'incoming') {
          incomingLines.push(line);
        }
        i++;
      }

      if (found === blockIndex) {
        if (choice === 'current') output.push(...currentLines);
        else if (choice === 'incoming') output.push(...incomingLines);
        else output.push(...currentLines, ...incomingLines);
      } else {
        output.push(...rawBlock);
      }
      found++;
    } else {
      output.push(lines[i]);
    }
    i++;
  }

  return output.join('\n');
}

export const ConflictResolverView: React.FC<ConflictResolverViewProps> = ({
  repoId,
  mergeState,
  onResolved,
  onClose,
}) => {
  const [selectedFile, setSelectedFile] = useState<string | null>(
    mergeState.conflictFiles[0] || null
  );
  const [detail, setDetail] = useState<ConflictFileDetail | null>(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (
      mergeState.conflictFiles.length > 0 &&
      (!selectedFile || !mergeState.conflictFiles.includes(selectedFile))
    ) {
      setSelectedFile(mergeState.conflictFiles[0]);
    }
  }, [mergeState.conflictFiles, selectedFile]);

  useEffect(() => {
    if (!selectedFile) {
      setDetail(null);
      setDraft('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    gitApi
      .getConflictFile(repoId, selectedFile)
      .then(({ detail: d }) => {
        if (cancelled) return;
        setDetail(d);
        setDraft(d.rawContent);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load conflict file');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repoId, selectedFile]);

  const remainingMarkers = (draft.match(/^<{7}/gm) || []).length;
  const opLabel = mergeState.inRebase
    ? 'Rebase'
    : mergeState.inCherryPick
      ? 'Cherry-pick'
      : 'Merge';

  const handleSaveAndStage = async () => {
    if (!selectedFile) return;
    setSaving(true);
    setError(null);
    try {
      await gitApi.resolveConflictFile(repoId, selectedFile, draft, true);
      await onResolved(`Resolved & staged ${selectedFile}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save resolved file');
    } finally {
      setSaving(false);
    }
  };

  const handleMergeAction = async (action: 'continue' | 'abort') => {
    setSaving(true);
    setError(null);
    try {
      const res = await gitApi.mergeStateAction(repoId, action);
      await onResolved(res.message);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} ${opLabel.toLowerCase()}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full overflow-hidden bg-white dark:bg-[#0d1117]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <GitMerge className="w-4 h-4 text-[#d29922] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-[14px] font-bold text-[#1f2328] dark:text-[#e6edf3] truncate">
              3-Way Merge Conflict Resolver · {opLabel} in progress
            </h2>
            <p className="text-[12px] text-[#656d76] dark:text-[#8b949e] tabular-nums">
              {mergeState.conflictFiles.length === 0
                ? `All conflicts resolved — click Continue ${opLabel} to finish.`
                : `${mergeState.conflictFiles.length} conflicted ${mergeState.conflictFiles.length === 1 ? 'file' : 'files'} remaining`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving || mergeState.conflictFiles.length > 0}
            onClick={() => handleMergeAction('continue')}
            className="px-3 py-1.5 text-[12px] font-semibold bg-[#1a7f37] hover:bg-[#166d2f] disabled:opacity-45 text-white rounded-md flex items-center gap-1.5 whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Continue {opLabel}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleMergeAction('abort')}
            className="px-3 py-1.5 text-[12px] font-medium text-[#cf222e] dark:text-[#f85149] bg-white dark:bg-[#21262d] hover:bg-[#ffebe9] dark:hover:bg-[#f85149]/15 border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Abort {opLabel}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close conflict resolver"
            className="p-1.5 rounded text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2 bg-[#ffebe9] dark:bg-[#f85149]/15 border-b border-[#cf222e]/30 text-[12px] text-[#cf222e] dark:text-[#f85149] flex items-center gap-2 shrink-0">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Conflicted Files List */}
        <aside className="w-[220px] shrink-0 border-r border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22]/50 overflow-y-auto">
          <div className="px-3 py-2 text-[11px] font-semibold text-[#656d76] dark:text-[#8b949e] border-b border-[#eaeef2] dark:border-[#21262d]">
            Conflicted files ({mergeState.conflictFiles.length})
          </div>
          {mergeState.conflictFiles.length === 0 ? (
            <div className="p-4 text-[12px] text-[#1a7f37] dark:text-[#3fb950] flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>Ready to continue</span>
            </div>
          ) : (
            <ul className="divide-y divide-[#eaeef2] dark:divide-[#21262d]">
              {mergeState.conflictFiles.map((fp) => (
                <li key={fp}>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(fp)}
                    className={`w-full px-3 py-2 text-left text-[12px] font-mono truncate transition-colors ${
                      selectedFile === fp
                        ? 'bg-[#2f81f7] text-white'
                        : 'hover:bg-[#eaeef2] dark:hover:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3]'
                    }`}
                  >
                    {fp}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* 3-Way Reference + Interactive Resolution Output */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {loading ? (
            <div className="p-8 text-[13px] text-[#656d76] dark:text-[#8b949e]">
              Loading 3-way conflict versions...
            </div>
          ) : !detail ? (
            <div className="flex-1 flex items-center justify-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
              Select a conflicted file to resolve it.
            </div>
          ) : (
            <>
              {/* 3-Way Columns: Current | Base | Incoming */}
              <div className="grid grid-cols-3 border-b border-[#d0d7de] dark:border-[#30363d] h-[40%] min-h-[180px] divide-x divide-[#d0d7de] dark:divide-[#30363d] shrink-0">
                <div className="flex flex-col min-h-0 overflow-hidden">
                  <div className="px-3 py-1.5 bg-[#ddf4ff]/60 dark:bg-[#1f6feb]/15 border-b border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between text-[11px] font-semibold text-[#0969da] dark:text-[#79c0ff]">
                    <span>Current (HEAD)</span>
                    <button
                      type="button"
                      onClick={() => setDraft(detail.currentFileContent)}
                      className="underline hover:no-underline font-medium"
                    >
                      Use entire Current
                    </button>
                  </div>
                  <pre className="flex-1 p-2.5 text-[11px] font-mono overflow-auto whitespace-pre text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#0d1117]">
                    {detail.currentFileContent || '(empty)'}
                  </pre>
                </div>

                <div className="flex flex-col min-h-0 overflow-hidden">
                  <div className="px-3 py-1.5 bg-[#f6f8fa] dark:bg-[#161b22] border-b border-[#d0d7de] dark:border-[#30363d] text-[11px] font-semibold text-[#656d76] dark:text-[#8b949e]">
                    Base (Common Ancestor)
                  </div>
                  <pre className="flex-1 p-2.5 text-[11px] font-mono overflow-auto whitespace-pre text-[#57606a] dark:text-[#8b949e] bg-white dark:bg-[#0d1117]">
                    {detail.baseFileContent || '(not in common ancestor)'}
                  </pre>
                </div>

                <div className="flex flex-col min-h-0 overflow-hidden">
                  <div className="px-3 py-1.5 bg-[#e6ffec]/70 dark:bg-[#2ea043]/15 border-b border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between text-[11px] font-semibold text-[#1a7f37] dark:text-[#3fb950]">
                    <span>Incoming</span>
                    <button
                      type="button"
                      onClick={() => setDraft(detail.incomingFileContent)}
                      className="underline hover:no-underline font-medium"
                    >
                      Use entire Incoming
                    </button>
                  </div>
                  <pre className="flex-1 p-2.5 text-[11px] font-mono overflow-auto whitespace-pre text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#0d1117]">
                    {detail.incomingFileContent || '(empty)'}
                  </pre>
                </div>
              </div>

              {/* Per-hunk quick actions + Output Editor */}
              <div className="px-4 py-2 bg-[#f6f8fa] dark:bg-[#161b22] border-b border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 text-[12px]">
                  <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Resolved output · <span className="font-mono">{detail.path}</span>
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      remainingMarkers > 0
                        ? 'text-[#cf222e] dark:text-[#f85149]'
                        : 'text-[#1a7f37] dark:text-[#3fb950]'
                    }`}
                  >
                    {remainingMarkers > 0
                      ? `${remainingMarkers} unresolved conflict ${remainingMarkers === 1 ? 'block' : 'blocks'}`
                      : 'No conflict markers remaining'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {remainingMarkers > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDraft((d) => replaceConflictBlock(d, 0, 'current'))}
                        className="px-2 py-1 text-[11px] font-medium text-[#0969da] dark:text-[#58a6ff] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded hover:border-[#2f81f7] whitespace-nowrap"
                      >
                        Accept Current (Next)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft((d) => replaceConflictBlock(d, 0, 'incoming'))}
                        className="px-2 py-1 text-[11px] font-medium text-[#1a7f37] dark:text-[#3fb950] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded hover:border-[#3fb950] whitespace-nowrap"
                      >
                        Accept Incoming (Next)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft((d) => replaceConflictBlock(d, 0, 'both'))}
                        className="px-2 py-1 text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded hover:border-[#2f81f7] whitespace-nowrap"
                      >
                        Accept Both (Next)
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={saving || remainingMarkers > 0}
                    onClick={handleSaveAndStage}
                    className="px-3 py-1 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-45 text-white rounded-md whitespace-nowrap"
                  >
                    {saving ? 'Staging...' : 'Mark Resolved & Stage'}
                  </button>
                </div>
              </div>

              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                spellCheck={false}
                className="flex-1 p-3.5 font-mono text-[12px] leading-[20px] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none resize-none overflow-auto whitespace-pre"
              />
            </>
          )}
        </div>
      </div>
    </section>
  );
};
