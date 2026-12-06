import React, { useState } from 'react';
import { CornerDownLeft, Terminal, X } from 'lucide-react';
import type { GitCommandLogEntry } from '../types/git';

interface GitConsoleDrawerProps {
  repoName: string;
  branchName: string;
  logs: GitCommandLogEntry[];
  running: boolean;
  onRunCommand: (command: string) => Promise<void>;
  onClose: () => void;
}

const QUICK_COMMANDS = [
  'git status',
  'git log --oneline -n 10',
  'git branch -vv',
  'git diff --stat',
  'git tag -l',
];

export const GitConsoleDrawer: React.FC<GitConsoleDrawerProps> = ({
  repoName,
  branchName,
  logs,
  running,
  onRunCommand,
  onClose,
}) => {
  const [input, setInput] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || running) return;
    const cmd = input.trim();
    setInput('');
    await onRunCommand(cmd);
  };

  return (
    <div className="h-[240px] shrink-0 flex flex-col border-t border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#0d1117]">
      {/* Drawer Header */}
      <div className="h-9 px-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-[#2f81f7] shrink-0" />
          <span className="text-[12px] font-semibold text-[#1f2328] dark:text-[#e6edf3] whitespace-nowrap">
            Git Console
          </span>
          <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] truncate">
            ~/projects/{repoName} ({branchName})
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden md:flex items-center gap-1">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={running}
                onClick={() => onRunCommand(cmd)}
                className="px-2 py-0.5 text-[11px] font-mono text-[#57606a] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded transition-colors whitespace-nowrap"
              >
                {cmd}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Git Console"
            className="p-1 rounded text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Command Output History */}
      <div className="flex-1 overflow-y-auto px-3.5 py-2 font-mono text-[12px] space-y-2.5 bg-white dark:bg-[#0d1117]">
        {logs.length === 0 ? (
          <div className="text-[#656d76] dark:text-[#8b949e] py-4">
            Git commands executed by the interface or typed below appear here.
          </div>
        ) : (
          logs.map((entry) => (
            <div key={entry.id} className="border-b border-[#eaeef2] dark:border-[#21262d] pb-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#0969da] dark:text-[#58a6ff] truncate">
                  $ {entry.command}
                </span>
                <span className="text-[#656d76] dark:text-[#8b949e] tabular-nums shrink-0">
                  exit {entry.exitCode} · {entry.durationMs}ms
                </span>
              </div>
              {entry.output && (
                <pre
                  className={`mt-1 whitespace-pre-wrap break-words text-[11.5px] leading-relaxed ${
                    entry.exitCode !== 0
                      ? 'text-[#cf222e] dark:text-[#f85149]'
                      : 'text-[#1f2328] dark:text-[#c9d1d9]'
                  }`}
                >
                  {entry.output}
                </pre>
              )}
            </div>
          ))
        )}
      </div>

      {/* Interactive Command Prompt */}
      <form
        onSubmit={handleSubmit}
        className="h-9 px-3 border-t border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center gap-2 shrink-0"
      >
        <span className="font-mono text-[12px] text-[#2f81f7] shrink-0">$</span>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={running}
          placeholder="Run a git command (e.g. git log --oneline -n 5, git status, git branch -a)"
          className="flex-1 bg-transparent text-[12px] font-mono text-[#1f2328] dark:text-[#e6edf3] placeholder-[#656d76] focus:outline-none"
        />
        <button
          type="submit"
          disabled={running || !input.trim()}
          className="px-2.5 py-1 text-[11px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-45 text-white rounded flex items-center gap-1 transition-colors whitespace-nowrap"
        >
          <CornerDownLeft className="w-3 h-3" />
          Run
        </button>
      </form>
    </div>
  );
};
