import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  Check,
  Columns2,
  Copy,
  GitBranch,
  GitCompareArrows,
  RotateCcw,
  Rows2,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { gitApi } from '../lib/gitApi';
import type { CommitCompareResult, CommitDetail, CommitEntry, FileDiff } from '../types/git';
import { DiffRenderer } from './DiffRenderer';

interface GitGraphViewProps {
  repoId: string;
  currentBranch: string;
  diffViewMode: 'unified' | 'split';
  onDiffViewModeChange: (mode: 'unified' | 'split') => void;
  onCherryPick: (sha: string) => void;
  onRevert: (sha: string) => void;
  onBranchFromCommit: (sha: string) => void;
  onTagCommit: (sha: string) => void;
  onOpenSafeReset: (sha: string, subject: string) => void;
  refreshTick: number;
}

const LANE_COLORS = [
  '#2f81f7',
  '#3fb950',
  '#d29922',
  '#a371f7',
  '#f778ba',
  '#39c5cf',
];

const ROW_HEIGHT = 44;
const LANE_WIDTH = 18;
const GRAPH_PAD_X = 14;

interface GraphRowLayout {
  commit: CommitEntry;
  lane: number;
  color: string;
  activeLanesBefore: number[];
  connections: Array<{
    fromLane: number;
    toLane: number;
    color: string;
    isMerge: boolean;
  }>;
  maxLanes: number;
}

function computeGraphLayout(commits: CommitEntry[]): { rows: GraphRowLayout[]; width: number } {
  const active: (string | null)[] = [];
  const rows: GraphRowLayout[] = [];
  let maxCols = 1;

  for (const commit of commits) {
    let lane = active.indexOf(commit.sha);
    if (lane === -1) {
      lane = active.indexOf(null);
      if (lane === -1) {
        lane = active.length;
        active.push(commit.sha);
      } else {
        active[lane] = commit.sha;
      }
    }

    const activeLanesBefore: number[] = [];
    for (let i = 0; i < active.length; i++) {
      if (active[i] !== null) activeLanesBefore.push(i);
    }

    const color = LANE_COLORS[lane % LANE_COLORS.length];
    const connections: GraphRowLayout['connections'] = [];

    // Replace current commit slot with first parent (or free it)
    const [firstParent, ...extraParents] = commit.parents;
    if (firstParent) {
      const existingParentLane = active.indexOf(firstParent);
      if (existingParentLane !== -1 && existingParentLane !== lane) {
        // Merge into existing lane
        active[lane] = null;
        connections.push({
          fromLane: lane,
          toLane: existingParentLane,
          color,
          isMerge: true,
        });
      } else {
        active[lane] = firstParent;
        connections.push({
          fromLane: lane,
          toLane: lane,
          color,
          isMerge: false,
        });
      }
    } else {
      active[lane] = null;
    }

    // Extra parents (merge commits)
    for (const parentSha of extraParents) {
      let pLane = active.indexOf(parentSha);
      if (pLane === -1) {
        pLane = active.indexOf(null);
        if (pLane === -1) {
          pLane = active.length;
          active.push(parentSha);
        } else {
          active[pLane] = parentSha;
        }
      }
      connections.push({
        fromLane: lane,
        toLane: pLane,
        color: LANE_COLORS[pLane % LANE_COLORS.length],
        isMerge: true,
      });
    }

    // Trim trailing null slots
    while (active.length > 0 && active[active.length - 1] === null) {
      active.pop();
    }

    const rowMax = Math.max(lane + 1, active.length, ...activeLanesBefore.map((l) => l + 1));
    if (rowMax > maxCols) maxCols = rowMax;

    rows.push({
      commit,
      lane,
      color,
      activeLanesBefore,
      connections,
      maxLanes: rowMax,
    });
  }

  return {
    rows,
    width: Math.max(56, GRAPH_PAD_X * 2 + maxCols * LANE_WIDTH),
  };
}

export const GitGraphView: React.FC<GitGraphViewProps> = ({
  repoId,
  currentBranch,
  diffViewMode,
  onDiffViewModeChange,
  onCherryPick,
  onRevert,
  onBranchFromCommit,
  onTagCommit,
  onOpenSafeReset,
  refreshTick,
}) => {
  const [commits, setCommits] = useState<CommitEntry[]>([]);
  const [allBranches, setAllBranches] = useState(true);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileDiff, setFileDiff] = useState<FileDiff | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);

  // Compare two commits mode
  const [compareBaseSha, setCompareBaseSha] = useState<string | null>(null);
  const [compareHeadSha, setCompareHeadSha] = useState<string | null>(null);
  const [compareResult, setCompareResult] = useState<CommitCompareResult | null>(null);
  const [compareFile, setCompareFile] = useState<string | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    gitApi
      .getHistory(repoId, 120, allBranches)
      .then(({ commits: list }) => {
        if (cancelled) return;
        setCommits(list);
        setSelectedSha((prev) =>
          prev && list.some((c) => c.sha === prev) ? prev : list[0]?.sha || null
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repoId, allBranches, refreshTick]);

  useEffect(() => {
    if (!selectedSha || compareResult) return;
    let cancelled = false;
    gitApi
      .getCommitDetail(repoId, selectedSha)
      .then(({ commit }) => {
        if (cancelled) return;
        setDetail(commit);
        setSelectedFile(commit.files[0]?.path || null);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [repoId, selectedSha, compareResult]);

  useEffect(() => {
    if (!selectedSha || !selectedFile || compareResult) {
      setFileDiff(null);
      return;
    }
    let cancelled = false;
    gitApi
      .getCommitFileDiff(repoId, selectedSha, selectedFile)
      .then(({ diff }) => {
        if (!cancelled) setFileDiff(diff);
      })
      .catch(() => {
        if (!cancelled) setFileDiff(null);
      });
    return () => {
      cancelled = true;
    };
  }, [repoId, selectedSha, selectedFile, compareResult]);

  useEffect(() => {
    if (!compareBaseSha || !compareHeadSha) {
      setCompareResult(null);
      setCompareFile(null);
      return;
    }
    let cancelled = false;
    setCompareLoading(true);
    gitApi
      .compareCommits(repoId, compareBaseSha, compareHeadSha)
      .then((res) => {
        if (cancelled) return;
        setCompareResult(res);
        setCompareFile(res.files[0]?.path || null);
      })
      .finally(() => {
        if (!cancelled) setCompareLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repoId, compareBaseSha, compareHeadSha]);

  const filteredCommits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commits;
    return commits.filter(
      (c) =>
        c.subject.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        c.shortSha.toLowerCase().includes(q) ||
        c.refs.some((r) => r.toLowerCase().includes(q))
    );
  }, [commits, query]);

  const layout = useMemo(() => computeGraphLayout(filteredCommits), [filteredCommits]);

  const handleCopySha = (sha: string) => {
    navigator.clipboard?.writeText(sha);
    setCopiedSha(true);
    setTimeout(() => setCopiedSha(false), 1500);
  };

  const activeCompareDiff = useMemo(() => {
    if (!compareResult || !compareFile) return null;
    return compareResult.diffs.find((d) => d.path === compareFile) || null;
  }, [compareResult, compareFile]);

  return (
    <section className="flex-1 min-w-0 flex h-full overflow-hidden bg-white dark:bg-[#0d1117]">
      {/* Left: Interactive SVG Commit Graph */}
      <div className="w-[52%] min-w-[420px] flex flex-col border-r border-[#d0d7de] dark:border-[#30363d] h-full overflow-hidden">
        {/* Graph Controls Header */}
        <div className="px-4 py-2.5 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#656d76] dark:text-[#8b949e]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search commits, branches, tags, SHAs..."
              className="w-full pl-8 pr-3 py-1.5 text-[12px] bg-white dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none focus:border-[#2f81f7]"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-0.5 rounded-md bg-[#eaeef2] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d]">
              <button
                type="button"
                onClick={() => setAllBranches(true)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  allBranches
                    ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                    : 'text-[#656d76] dark:text-[#8b949e]'
                }`}
              >
                All branches
              </button>
              <button
                type="button"
                onClick={() => setAllBranches(false)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  !allBranches
                    ? 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                    : 'text-[#656d76] dark:text-[#8b949e]'
                }`}
              >
                {currentBranch}
              </button>
            </div>
          </div>
        </div>

        {/* Active Compare Banner */}
        {(compareBaseSha || compareHeadSha) && (
          <div className="px-4 py-2 bg-[#ddf4ff]/70 dark:bg-[#1f6feb]/15 border-b border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between gap-2 text-[12px] shrink-0">
            <div className="flex items-center gap-2 min-w-0 font-mono text-[#0969da] dark:text-[#79c0ff]">
              <GitCompareArrows className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Comparing{' '}
                <strong>{compareBaseSha ? compareBaseSha.slice(0, 7) : 'pick base'}</strong>
                {' → '}
                <strong>{compareHeadSha ? compareHeadSha.slice(0, 7) : 'pick target commit'}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCompareBaseSha(null);
                setCompareHeadSha(null);
                setCompareResult(null);
              }}
              className="text-[11px] font-medium text-[#57606a] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] flex items-center gap-1 whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Exit compare
            </button>
          </div>
        )}

        {/* Graph Rows */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-8 text-[13px] text-[#656d76] dark:text-[#8b949e]">
              Building commit graph...
            </div>
          ) : layout.rows.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
              No commits match your filter.
            </div>
          ) : (
            <div className="divide-y divide-[#eaeef2] dark:divide-[#21262d]/70">
              {layout.rows.map((row) => {
                const { commit } = row;
                const isSelected = !compareResult && selectedSha === commit.sha;
                const isCompareBase = compareBaseSha === commit.sha;
                const isCompareHead = compareHeadSha === commit.sha;
                const cx = GRAPH_PAD_X + row.lane * LANE_WIDTH;
                const cy = ROW_HEIGHT / 2;

                return (
                  <div
                    key={commit.sha}
                    onClick={() => {
                      if (compareBaseSha && !compareHeadSha && commit.sha !== compareBaseSha) {
                        setCompareHeadSha(commit.sha);
                      } else {
                        setCompareBaseSha(null);
                        setCompareHeadSha(null);
                        setCompareResult(null);
                        setSelectedSha(commit.sha);
                      }
                    }}
                    className={`flex items-center pr-4 cursor-pointer transition-colors select-none ${
                      isSelected || isCompareBase || isCompareHead
                        ? 'bg-[#ddf4ff]/70 dark:bg-[#1f6feb]/15'
                        : 'hover:bg-[#f6f8fa] dark:hover:bg-[#161b22]'
                    }`}
                    style={{ height: ROW_HEIGHT }}
                  >
                    {/* SVG Branch Lanes */}
                    <svg
                      width={layout.width}
                      height={ROW_HEIGHT}
                      className="shrink-0 overflow-visible"
                      aria-hidden="true"
                    >
                      {/* Pass-through vertical lines */}
                      {row.activeLanesBefore.map((l) => {
                        const lx = GRAPH_PAD_X + l * LANE_WIDTH;
                        const laneColor = LANE_COLORS[l % LANE_COLORS.length];
                        if (l === row.lane) {
                          return (
                            <line
                              key={`in-${l}`}
                              x1={lx}
                              y1={0}
                              x2={lx}
                              y2={cy}
                              stroke={laneColor}
                              strokeWidth={2}
                            />
                          );
                        }
                        return (
                          <line
                            key={`pass-${l}`}
                            x1={lx}
                            y1={0}
                            x2={lx}
                            y2={ROW_HEIGHT}
                            stroke={laneColor}
                            strokeWidth={2}
                            strokeOpacity={0.75}
                          />
                        );
                      })}

                      {/* Outgoing parent connections */}
                      {row.connections.map((conn, idx) => {
                        const x1 = GRAPH_PAD_X + conn.fromLane * LANE_WIDTH;
                        const x2 = GRAPH_PAD_X + conn.toLane * LANE_WIDTH;
                        if (x1 === x2) {
                          return (
                            <line
                              key={`out-${idx}`}
                              x1={x1}
                              y1={cy}
                              x2={x2}
                              y2={ROW_HEIGHT}
                              stroke={conn.color}
                              strokeWidth={2}
                            />
                          );
                        }
                        return (
                          <path
                            key={`curve-${idx}`}
                            d={`M ${x1} ${cy} C ${x1} ${cy + 14}, ${x2} ${cy + 8}, ${x2} ${ROW_HEIGHT}`}
                            fill="none"
                            stroke={conn.color}
                            strokeWidth={2}
                          />
                        );
                      })}

                      {/* Commit Node */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={commit.parents.length > 1 ? 5.5 : 4.5}
                        fill={isSelected ? '#2f81f7' : row.color}
                        stroke="currentColor"
                        className="text-white dark:text-[#0d1117]"
                        strokeWidth={2}
                      />
                    </svg>

                    {/* Commit Info */}
                    <div className="min-w-0 flex-1 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[12px] font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                            {commit.subject}
                          </span>
                          {commit.isUnpushed && (
                            <span
                              title="Unpushed local commit"
                              className="text-[#2f81f7] shrink-0"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] text-[#656d76] dark:text-[#8b949e] truncate mt-0.5">
                          <span className="truncate">{commit.authorName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">{commit.relativeDate}</span>
                          {commit.refs.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#0969da] dark:text-[#58a6ff] truncate">
                                {commit.refs.join(' · ')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isCompareBase && (
                          <span className="text-[10px] font-mono font-semibold text-[#0969da] dark:text-[#58a6ff]">
                            BASE
                          </span>
                        )}
                        {isCompareHead && (
                          <span className="text-[10px] font-mono font-semibold text-[#1a7f37] dark:text-[#3fb950]">
                            HEAD
                          </span>
                        )}
                        <span className="font-mono tabular-nums text-[11px] text-[#656d76] dark:text-[#8b949e]">
                          {commit.shortSha}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Commit Inspector or Commit Comparison Diff */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {compareResult ? (
          <>
            <div className="px-4 py-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-[14px] font-bold text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-2">
                  <GitCompareArrows className="w-4 h-4 text-[#2f81f7]" />
                  <span>
                    Compare <span className="font-mono">{compareResult.baseSha.slice(0, 7)}</span>
                    {' → '}
                    <span className="font-mono">{compareResult.headSha.slice(0, 7)}</span>
                  </span>
                </h2>
                <div className="text-[12px] text-[#656d76] dark:text-[#8b949e] mt-0.5 tabular-nums">
                  {compareResult.files.length} changed files between commits
                </div>
              </div>

              <div className="flex items-center p-0.5 rounded-md bg-[#eaeef2] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d]">
                <button
                  type="button"
                  onClick={() => onDiffViewModeChange('unified')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 ${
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
                  className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 ${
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

            {compareLoading ? (
              <div className="p-8 text-[13px] text-[#656d76] dark:text-[#8b949e]">
                Computing diff between commits...
              </div>
            ) : (
              <div className="flex-1 flex min-h-0 overflow-hidden">
                <div className="w-[210px] shrink-0 border-r border-[#d0d7de] dark:border-[#30363d] overflow-y-auto bg-[#f6f8fa] dark:bg-[#161b22]/40 divide-y divide-[#eaeef2] dark:divide-[#21262d]">
                  {compareResult.files.map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => setCompareFile(f.path)}
                      className={`w-full px-3 py-2 text-left transition-colors ${
                        compareFile === f.path
                          ? 'bg-[#2f81f7] text-white'
                          : 'hover:bg-[#eaeef2] dark:hover:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3]'
                      }`}
                    >
                      <div className="text-[12px] font-mono truncate">{f.path}</div>
                      <div
                        className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                          compareFile === f.path ? 'text-white/80' : 'text-[#656d76] dark:text-[#8b949e]'
                        }`}
                      >
                        {f.status} · +{f.additions} -{f.deletions}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-auto">
                  {activeCompareDiff ? (
                    <DiffRenderer diff={activeCompareDiff} viewMode={diffViewMode} hunkMode="readonly" />
                  ) : (
                    <div className="p-8 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
                      No differences in selected file.
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        ) : !detail ? (
          <div className="flex-1 flex items-center justify-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
            Select any commit in the graph to inspect its diff or compare commits.
          </div>
        ) : (
          <>
            <div className="px-4 py-3.5 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-bold text-[#1f2328] dark:text-[#e6edf3] leading-snug">
                    {detail.subject}
                  </h2>
                  {detail.body && (
                    <pre className="mt-1.5 text-[12px] font-mono whitespace-pre-wrap text-[#57606a] dark:text-[#8b949e]">
                      {detail.body}
                    </pre>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#656d76] dark:text-[#8b949e]">
                    <span className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                      {detail.authorName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{detail.relativeDate}</span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => handleCopySha(detail.sha)}
                      className="inline-flex items-center gap-1 font-mono tabular-nums text-[#0969da] dark:text-[#58a6ff] hover:underline"
                    >
                      {detail.shortSha}
                      {copiedSha ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {detail.stats.filesChanged} files (+{detail.stats.additions} -{detail.stats.deletions})
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCompareBaseSha(detail.sha)}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1 whitespace-nowrap"
                >
                  <GitCompareArrows className="w-3.5 h-3.5 text-[#2f81f7]" />
                  Compare with...
                </button>
                <button
                  type="button"
                  onClick={() => onCherryPick(detail.sha)}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md whitespace-nowrap"
                >
                  Cherry-pick
                </button>
                <button
                  type="button"
                  onClick={() => onRevert(detail.sha)}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md whitespace-nowrap"
                >
                  Revert
                </button>
                <button
                  type="button"
                  onClick={() => onBranchFromCommit(detail.sha)}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1 whitespace-nowrap"
                >
                  <GitBranch className="w-3 h-3" />
                  Branch
                </button>
                <button
                  type="button"
                  onClick={() => onTagCommit(detail.sha)}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1 whitespace-nowrap"
                >
                  <Tag className="w-3 h-3" />
                  Tag
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSafeReset(detail.sha, detail.subject)}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#9a6700] dark:text-[#d29922] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Safe Reset...
                </button>
              </div>
            </div>

            {/* Changed files + Diff */}
            <div className="flex-1 flex min-h-0 overflow-hidden">
              <div className="w-[205px] shrink-0 border-r border-[#d0d7de] dark:border-[#30363d] overflow-y-auto bg-[#f6f8fa] dark:bg-[#161b22]/40 divide-y divide-[#eaeef2] dark:divide-[#21262d]">
                {detail.files.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedFile(f.path)}
                    className={`w-full px-3 py-2 text-left transition-colors ${
                      selectedFile === f.path
                        ? 'bg-[#2f81f7] text-white'
                        : 'hover:bg-[#eaeef2] dark:hover:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3]'
                    }`}
                  >
                    <div className="text-[12px] font-mono truncate">{f.path}</div>
                    <div
                      className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                        selectedFile === f.path ? 'text-white/80' : 'text-[#656d76] dark:text-[#8b949e]'
                      }`}
                    >
                      {f.status} · +{f.additions} -{f.deletions}
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                <div className="h-9 px-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-2 shrink-0">
                  <span className="text-[12px] font-mono truncate text-[#1f2328] dark:text-[#e6edf3]">
                    {selectedFile || 'Select a file'}
                  </span>
                  <div className="flex items-center p-0.5 rounded-md bg-[#eaeef2] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d]">
                    <button
                      type="button"
                      onClick={() => onDiffViewModeChange('unified')}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 ${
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
                      className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 ${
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
                  {fileDiff ? (
                    <DiffRenderer diff={fileDiff} viewMode={diffViewMode} hunkMode="readonly" />
                  ) : (
                    <div className="p-8 text-center text-[13px] text-[#656d76] dark:text-[#8b949e]">
                      Select a file to view its commit diff.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
};
