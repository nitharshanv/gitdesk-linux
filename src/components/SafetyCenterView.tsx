import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  GitBranch,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
  AlertCircle,
} from 'lucide-react';
import { gitApi } from '../lib/gitApi';
import type { LinuxDiagnostics, ReflogEntry } from '../types/git';

interface SafetyCenterViewProps {
  repoId: string;
  repoName: string;
  refreshTick: number;
  onRecoverAsBranch: (sha: string) => void;
  onOpenSafeReset: (sha: string, subject: string) => void;
}

export const SafetyCenterView: React.FC<SafetyCenterViewProps> = ({
  repoId,
  repoName,
  refreshTick,
  onRecoverAsBranch,
  onOpenSafeReset,
}) => {
  const [entries, setEntries] = useState<ReflogEntry[]>([]);
  const [diagnostics, setDiagnostics] = useState<LinuxDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [reflogRes, diagRes] = await Promise.all([
        gitApi.getReflog(repoId, 60),
        gitApi.getLinuxDiagnostics(),
      ]);
      setEntries(reflogRes.entries);
      setDiagnostics(diagRes.diagnostics);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [repoId, refreshTick]);

  return (
    <section className="flex-1 min-w-0 h-full overflow-y-auto bg-white dark:bg-[#0d1117]">
      <div className="max-w-6xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#d0d7de] dark:border-[#30363d] pb-4">
          <div>
            <h1 className="text-[18px] font-bold tracking-tight text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#1a7f37] dark:text-[#3fb950]" />
              Safety &amp; Recovery Center · <span className="font-mono">{repoName}</span>
            </h1>
            <p className="text-[13px] text-[#656d76] dark:text-[#8b949e] mt-1">
              Recover lost commits from the Git Reflog and verify your Linux Git, SSH, GitHub CLI, and VS Code environment.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Checks
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Reflog Time-Machine (2 columns) */}
          <div className="xl:col-span-2 border border-[#d0d7de] dark:border-[#30363d] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f6f8fa] dark:bg-[#161b22] border-b border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                <History className="w-4 h-4 text-[#2f81f7]" />
                <span>Reflog Recovery Timeline</span>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-[#656d76] dark:text-[#8b949e]">
                {entries.length} snapshots
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-[13px] text-[#656d76] dark:text-[#8b949e]">
                Reading Git reflog...
              </div>
            ) : entries.length === 0 ? (
              <div className="p-6 text-[13px] text-[#656d76] dark:text-[#8b949e]">
                No reflog entries recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-[#eaeef2] dark:divide-[#21262d] max-h-[540px] overflow-y-auto">
                {entries.map((entry, idx) => (
                  <div
                    key={`${entry.selector}-${idx}`}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#f6f8fa] dark:hover:bg-[#161b22]/60 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[12px]">
                        <span className="font-mono font-semibold text-[#0969da] dark:text-[#58a6ff] tabular-nums shrink-0">
                          {entry.selector}
                        </span>
                        <span className="font-mono text-[#656d76] dark:text-[#8b949e] tabular-nums shrink-0">
                          {entry.shortSha}
                        </span>
                        <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                          {entry.action}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#57606a] dark:text-[#8b949e] truncate">
                        {entry.subject} · {entry.relativeDate}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRecoverAsBranch(entry.sha)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded flex items-center gap-1 whitespace-nowrap"
                        title="Safely recover this snapshot into a new branch without modifying current HEAD"
                      >
                        <GitBranch className="w-3 h-3 text-[#2f81f7]" />
                        Recover Branch
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSafeReset(entry.sha, `${entry.action}: ${entry.subject}`)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#9a6700] dark:text-[#d29922] bg-white dark:bg-[#21262d] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset...
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Linux Environment Diagnostics (1 column) */}
          <div className="border border-[#d0d7de] dark:border-[#30363d] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f6f8fa] dark:bg-[#161b22] border-b border-[#d0d7de] dark:border-[#30363d] flex items-center gap-2 text-[13px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
              <Terminal className="w-4 h-4 text-[#2f81f7]" />
              <span>Linux Environment</span>
            </div>

            {!diagnostics ? (
              <div className="p-5 text-[12px] text-[#656d76] dark:text-[#8b949e]">
                Inspecting host environment...
              </div>
            ) : (
              <div className="divide-y divide-[#eaeef2] dark:divide-[#21262d] text-[12px]">
                <DiagnosticRow
                  label="Git Binary"
                  ok={diagnostics.gitInstalled}
                  value={diagnostics.gitVersion}
                />
                <DiagnosticRow
                  label="GitHub CLI (gh)"
                  ok={diagnostics.ghAuthenticated}
                  value={
                    diagnostics.ghAuthenticated
                      ? `Signed in${diagnostics.ghAccount ? ` (${diagnostics.ghAccount})` : ''}`
                      : diagnostics.ghInstalled
                        ? 'Installed · run gh auth login'
                        : 'Not installed'
                  }
                />
                <DiagnosticRow
                  label="SSH Keys (~/.ssh)"
                  ok={diagnostics.sshKeys.length > 0}
                  value={
                    diagnostics.sshKeys.length > 0
                      ? diagnostics.sshKeys.join(', ')
                      : 'No .pub keys detected'
                  }
                />
                <DiagnosticRow
                  label="SSH Agent"
                  ok={diagnostics.sshAgentActive}
                  value={diagnostics.sshAgentActive ? 'Active (SSH_AUTH_SOCK)' : 'Not running'}
                />
                <DiagnosticRow
                  label="Credential Helper"
                  ok={diagnostics.credentialHelper !== 'None configured'}
                  value={diagnostics.credentialHelper}
                />
                <DiagnosticRow
                  label="VS Code Launcher"
                  ok={Boolean(diagnostics.vscodeBinary)}
                  value={diagnostics.vscodeBinary ? `Found (${diagnostics.vscodeBinary})` : 'Not in PATH'}
                />
                <DiagnosticRow
                  label="GPG Signing"
                  ok={diagnostics.gpgInstalled}
                  value={diagnostics.gpgInstalled ? 'gpg available' : 'gpg not installed'}
                />
                <DiagnosticRow
                  label="Display Server"
                  ok={true}
                  value={`${diagnostics.displayServer} · ${diagnostics.platform}`}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

const DiagnosticRow: React.FC<{ label: string; ok: boolean; value: string }> = ({
  label,
  ok,
  value,
}) => (
  <div className="px-4 py-2.5 flex items-start justify-between gap-3">
    <div className="flex items-center gap-2 shrink-0">
      {ok ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-[#1a7f37] dark:text-[#3fb950] shrink-0" />
      ) : (
        <AlertCircle className="w-3.5 h-3.5 text-[#9a6700] dark:text-[#d29922] shrink-0" />
      )}
      <span className="font-medium text-[#1f2328] dark:text-[#e6edf3]">{label}</span>
    </div>
    <span className="font-mono text-[11px] text-[#656d76] dark:text-[#8b949e] text-right truncate">
      {value}
    </span>
  </div>
);
