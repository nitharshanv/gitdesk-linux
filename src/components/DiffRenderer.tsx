import React from 'react';
import type { DiffHunk, DiffLine, FileDiff } from '../types/git';

interface DiffRendererProps {
  diff: FileDiff;
  viewMode: 'unified' | 'split';
  hunkMode?: 'unstaged' | 'staged' | 'readonly';
  onHunkAction?: (action: 'stage' | 'unstage' | 'discard', fileHeader: string, hunkPatch: string) => void;
}

interface SplitRow {
  left: DiffLine | null;
  right: DiffLine | null;
}

interface WordSpan {
  text: string;
  changed: boolean;
}

function computeWordDiff(oldText: string, newText: string): { oldSpans: WordSpan[]; newSpans: WordSpan[] } {
  if (oldText === newText) {
    return {
      oldSpans: [{ text: oldText, changed: false }],
      newSpans: [{ text: newText, changed: false }],
    };
  }
  let prefix = 0;
  const minLen = Math.min(oldText.length, newText.length);
  while (prefix < minLen && oldText[prefix] === newText[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]
  ) {
    suffix++;
  }

  const makeSpans = (str: string): WordSpan[] => {
    const out: WordSpan[] = [];
    const midEnd = str.length - suffix;
    if (prefix > 0) out.push({ text: str.slice(0, prefix), changed: false });
    if (midEnd > prefix) out.push({ text: str.slice(prefix, midEnd), changed: true });
    if (suffix > 0) out.push({ text: str.slice(midEnd), changed: false });
    return out;
  };

  return { oldSpans: makeSpans(oldText), newSpans: makeSpans(newText) };
}

function renderSpans(spans: WordSpan[], kind: 'add' | 'del') {
  const highlightClass =
    kind === 'add'
      ? 'bg-[#abf2bc] dark:bg-[#2ea043]/45 rounded-[2px]'
      : 'bg-[#ff8182]/45 dark:bg-[#f85149]/45 rounded-[2px]';
  return spans.map((s, idx) =>
    s.changed ? (
      <span key={idx} className={highlightClass}>
        {s.text}
      </span>
    ) : (
      <React.Fragment key={idx}>{s.text}</React.Fragment>
    )
  );
}

function buildUnifiedWordHighlights(lines: DiffLine[]): Map<number, WordSpan[]> {
  const map = new Map<number, WordSpan[]>();
  let i = 0;
  while (i < lines.length) {
    if (lines[i].type === 'del') {
      const delStart = i;
      while (i < lines.length && lines[i].type === 'del') i++;
      const addStart = i;
      while (i < lines.length && lines[i].type === 'add') i++;
      const pairCount = Math.min(addStart - delStart, i - addStart);
      for (let k = 0; k < pairCount; k++) {
        const { oldSpans, newSpans } = computeWordDiff(
          lines[delStart + k].content,
          lines[addStart + k].content
        );
        map.set(delStart + k, oldSpans);
        map.set(addStart + k, newSpans);
      }
    } else {
      i++;
    }
  }
  return map;
}

function buildSplitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.type === 'context' || line.type === 'meta') {
      rows.push({ left: line, right: line });
      i++;
      continue;
    }

    const dels: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (i < lines.length && lines[i].type === 'del') {
      dels.push(lines[i]);
      i++;
    }
    while (i < lines.length && lines[i].type === 'add') {
      adds.push(lines[i]);
      i++;
    }

    const maxLen = Math.max(dels.length, adds.length);
    for (let k = 0; k < maxLen; k++) {
      rows.push({
        left: dels[k] || null,
        right: adds[k] || null,
      });
    }
  }

  return rows;
}

const HunkHeaderBar: React.FC<{
  hunk: DiffHunk;
  fileHeader: string;
  hunkMode: 'unstaged' | 'staged' | 'readonly';
  onHunkAction?: DiffRendererProps['onHunkAction'];
}> = ({ hunk, fileHeader, hunkMode, onHunkAction }) => {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-1.5 bg-[#ddf4ff]/70 dark:bg-[#1f6feb]/15 border-y border-[#d0d7de] dark:border-[#30363d] text-[11px] font-mono text-[#0969da] dark:text-[#79c0ff]">
      <span className="truncate">{hunk.header}</span>
      {hunkMode !== 'readonly' && onHunkAction && fileHeader && (
        <div className="flex items-center gap-1.5 shrink-0 font-sans">
          {hunkMode === 'unstaged' ? (
            <>
              <button
                type="button"
                onClick={() => onHunkAction('stage', fileHeader, hunk.rawPatch)}
                className="px-2 py-0.5 text-[11px] font-medium rounded bg-white dark:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3] border border-[#d0d7de] dark:border-[#30363d] hover:border-[#2f81f7] transition-colors whitespace-nowrap"
              >
                Stage hunk
              </button>
              <button
                type="button"
                onClick={() => onHunkAction('discard', fileHeader, hunk.rawPatch)}
                className="px-2 py-0.5 text-[11px] font-medium rounded bg-white dark:bg-[#21262d] text-[#cf222e] dark:text-[#f85149] border border-[#d0d7de] dark:border-[#30363d] hover:border-[#f85149] transition-colors whitespace-nowrap"
              >
                Discard
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onHunkAction('unstage', fileHeader, hunk.rawPatch)}
              className="px-2 py-0.5 text-[11px] font-medium rounded bg-white dark:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3] border border-[#d0d7de] dark:border-[#30363d] hover:border-[#2f81f7] transition-colors whitespace-nowrap"
            >
              Unstage hunk
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const DiffRenderer: React.FC<DiffRendererProps> = ({
  diff,
  viewMode,
  hunkMode = 'readonly',
  onHunkAction,
}) => {
  if (diff.isBinary) {
    return (
      <div className="p-10 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
        Binary file changed — text diff preview is unavailable.
      </div>
    );
  }

  if (diff.isEmptyNewFile) {
    return (
      <div className="p-10 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
        Empty new file created. Click <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">Edit File</span> to add content.
      </div>
    );
  }

  if (diff.hunks.length === 0) {
    return (
      <div className="p-10 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
        No line changes to display in this diff scope.
      </div>
    );
  }

  return (
    <div className="font-mono text-[12px] leading-[20px] select-text">
      {diff.hunks.map((hunk) => {
        const unifiedHighlights =
          viewMode === 'unified' ? buildUnifiedWordHighlights(hunk.lines) : null;

        return (
          <div key={hunk.id} className="mb-1">
            <HunkHeaderBar
              hunk={hunk}
              fileHeader={diff.fileHeader}
              hunkMode={hunkMode}
              onHunkAction={onHunkAction}
            />

            {viewMode === 'unified' ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <tbody>
                    {hunk.lines.map((line, idx) => {
                      const rowBg =
                        line.type === 'add'
                          ? 'bg-[#e6ffec] dark:bg-[#2ea043]/15'
                          : line.type === 'del'
                            ? 'bg-[#ffebe9] dark:bg-[#f85149]/15'
                            : '';
                      const gutterBg =
                        line.type === 'add'
                          ? 'bg-[#ccffd8] dark:bg-[#2ea043]/25 text-[#1a7f37] dark:text-[#3fb950]'
                          : line.type === 'del'
                            ? 'bg-[#ffd7d5] dark:bg-[#f85149]/25 text-[#cf222e] dark:text-[#f85149]'
                            : 'text-[#656d76] dark:text-[#6e7681]';
                      const marker =
                        line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' ';
                      const markerColor =
                        line.type === 'add'
                          ? 'text-[#1a7f37] dark:text-[#3fb950]'
                          : line.type === 'del'
                            ? 'text-[#cf222e] dark:text-[#f85149]'
                            : 'text-[#656d76] dark:text-[#6e7681]';
                      const spans = unifiedHighlights?.get(idx);

                      return (
                        <tr key={idx} className={rowBg}>
                          <td
                            className={`w-12 px-2 text-right select-none tabular-nums border-r border-[#eaeef2] dark:border-[#21262d] align-top ${gutterBg}`}
                          >
                            {line.oldLineNumber ?? ''}
                          </td>
                          <td
                            className={`w-12 px-2 text-right select-none tabular-nums border-r border-[#eaeef2] dark:border-[#21262d] align-top ${gutterBg}`}
                          >
                            {line.newLineNumber ?? ''}
                          </td>
                          <td className={`w-6 text-center select-none align-top ${markerColor}`}>
                            {marker}
                          </td>
                          <td className="pr-4 whitespace-pre text-[#1f2328] dark:text-[#e6edf3] align-top">
                            {spans && (line.type === 'add' || line.type === 'del')
                              ? renderSpans(spans, line.type)
                              : line.content}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse table-fixed">
                  <colgroup>
                    <col className="w-11" />
                    <col className="w-5" />
                    <col className="w-[calc(50%-64px)]" />
                    <col className="w-11" />
                    <col className="w-5" />
                    <col className="w-[calc(50%-64px)]" />
                  </colgroup>
                  <tbody>
                    {buildSplitRows(hunk.lines).map((row, idx) => {
                      const leftBg =
                        row.left?.type === 'del'
                          ? 'bg-[#ffebe9] dark:bg-[#f85149]/15'
                          : !row.left
                            ? 'bg-[#f6f8fa] dark:bg-[#161b22]/50'
                            : '';
                      const rightBg =
                        row.right?.type === 'add'
                          ? 'bg-[#e6ffec] dark:bg-[#2ea043]/15'
                          : !row.right
                            ? 'bg-[#f6f8fa] dark:bg-[#161b22]/50'
                            : '';
                      const paired =
                        row.left?.type === 'del' && row.right?.type === 'add'
                          ? computeWordDiff(row.left.content, row.right.content)
                          : null;

                      return (
                        <tr key={idx}>
                          <td
                            className={`px-2 text-right select-none tabular-nums border-r border-[#eaeef2] dark:border-[#21262d] text-[#656d76] dark:text-[#6e7681] align-top ${
                              row.left?.type === 'del'
                                ? 'bg-[#ffd7d5] dark:bg-[#f85149]/25 text-[#cf222e] dark:text-[#f85149]'
                                : leftBg
                            }`}
                          >
                            {row.left?.oldLineNumber ?? ''}
                          </td>
                          <td
                            className={`text-center select-none align-top ${leftBg} ${
                              row.left?.type === 'del' ? 'text-[#cf222e] dark:text-[#f85149]' : ''
                            }`}
                          >
                            {row.left?.type === 'del' ? '-' : ''}
                          </td>
                          <td
                            className={`pr-3 whitespace-pre-wrap break-all border-r border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] align-top ${leftBg}`}
                          >
                            {paired
                              ? renderSpans(paired.oldSpans, 'del')
                              : row.left?.content ?? ''}
                          </td>

                          <td
                            className={`px-2 text-right select-none tabular-nums border-r border-[#eaeef2] dark:border-[#21262d] text-[#656d76] dark:text-[#6e7681] align-top ${
                              row.right?.type === 'add'
                                ? 'bg-[#ccffd8] dark:bg-[#2ea043]/25 text-[#1a7f37] dark:text-[#3fb950]'
                                : rightBg
                            }`}
                          >
                            {row.right?.newLineNumber ?? ''}
                          </td>
                          <td
                            className={`text-center select-none align-top ${rightBg} ${
                              row.right?.type === 'add' ? 'text-[#1a7f37] dark:text-[#3fb950]' : ''
                            }`}
                          >
                            {row.right?.type === 'add' ? '+' : ''}
                          </td>
                          <td
                            className={`pr-3 whitespace-pre-wrap break-all text-[#1f2328] dark:text-[#e6edf3] align-top ${rightBg}`}
                          >
                            {paired
                              ? renderSpans(paired.newSpans, 'add')
                              : row.right?.content ?? ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
