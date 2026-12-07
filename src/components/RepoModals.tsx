import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileCode2,
  FolderGit2,
  GitBranch,
  GitMerge,
  Globe,
  Keyboard,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { BranchInfo, RepoSummary } from '../types/git';

export type ActiveModal =
  | null
  | { type: 'create-repo' }
  | { type: 'clone-repo' }
  | { type: 'create-branch'; baseRef?: string }
  | { type: 'merge-branch' }
  | { type: 'rebase-branch' }
  | { type: 'settings' }
  | { type: 'open-file' }
  | { type: 'create-tag'; targetSha?: string }
  | { type: 'shortcuts' }
  | { type: 'remove-repo'; repo: RepoSummary }
  | { type: 'safe-reset'; sha: string; subject: string }
  | {
      type: 'confirm';
      title: string;
      message: string;
      confirmLabel: string;
      destructive?: boolean;
      onConfirm: () => Promise<void>;
    };

interface RepoModalsProps {
  modal: ActiveModal;
  onClose: () => void;
  currentBranch: string;
  branches: BranchInfo[];
  trackedFiles: string[];
  repoConfig: {
    userName: string;
    userEmail: string;
    remoteUrl: string;
    defaultBranch: string;
  };
  repoDescription: string;
  onCreateRepo: (payload: {
    name: string;
    description: string;
    initReadme: boolean;
    gitignore: string;
    license: string;
    defaultBranch: string;
  }) => Promise<void>;
  onCloneRepo: (url: string, folderName?: string) => Promise<void>;
  onCreateBranch: (name: string, baseRef?: string) => Promise<void>;
  onMergeBranch: (sourceBranch: string) => Promise<void>;
  onRebaseBranch: (ontoBranch: string) => Promise<void>;
  onSaveSettings: (payload: {
    userName: string;
    userEmail: string;
    description: string;
    remoteUrl?: string;
  }) => Promise<void>;
  onOpenExistingFile: (filePath: string) => Promise<void>;
  onCreateNewFile: (filePath: string) => Promise<void>;
  onCreateTag: (name: string, targetSha?: string, message?: string) => Promise<void>;
  activeRepo?: RepoSummary | null;
  onRemoveRepo: (repoId: string, deleteFiles: boolean) => Promise<void>;
  onRequestRemoveActiveRepo?: () => void;
  onResetToCommit: (sha: string, mode: 'soft' | 'mixed' | 'hard') => Promise<void>;
}

const ModalFrame: React.FC<{
  title: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ title, icon, onClose, children, maxWidthClass = 'max-w-md' }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    onMouseDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      className={`w-full ${maxWidthClass} bg-white dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d] rounded-lg shadow-2xl overflow-hidden`}
    >
      <div className="px-4 py-3 border-b border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between gap-2 bg-[#f6f8fa] dark:bg-[#161b22]">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
          {icon}
          <span>{title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="p-1 rounded text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4">{children}</div>
    </div>
  </div>
);

export const RepoModals: React.FC<RepoModalsProps> = ({
  modal,
  onClose,
  currentBranch,
  branches,
  trackedFiles,
  repoConfig,
  repoDescription,
  onCreateRepo,
  onCloneRepo,
  onCreateBranch,
  onMergeBranch,
  onRebaseBranch,
  onSaveSettings,
  onOpenExistingFile,
  onCreateNewFile,
  onCreateTag,
  activeRepo,
  onRemoveRepo,
  onRequestRemoveActiveRepo,
  onResetToCommit,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteFilesOnRemove, setDeleteFilesOnRemove] = useState(false);
  const [resetMode, setResetMode] = useState<'soft' | 'mixed' | 'hard'>('soft');

  // Create Repo form state
  const [repoName, setRepoName] = useState('');
  const [description, setDescription] = useState('');
  const [initReadme, setInitReadme] = useState(true);
  const [gitignore, setGitignore] = useState('Rust');
  const [license, setLicense] = useState('MIT');
  const [defaultBranch, setDefaultBranch] = useState('main');

  // Clone Repo form state
  const [cloneUrl, setCloneUrl] = useState('');
  const [cloneFolder, setCloneFolder] = useState('');

  // Branch form state
  const [branchName, setBranchName] = useState('');
  const [selectedSourceBranch, setSelectedSourceBranch] = useState('');

  // Settings form state
  const [userName, setUserName] = useState(repoConfig.userName);
  const [userEmail, setUserEmail] = useState(repoConfig.userEmail);
  const [editDesc, setEditDesc] = useState(repoDescription);
  const [editRemoteUrl, setEditRemoteUrl] = useState(repoConfig.remoteUrl);

  // File opener state
  const [fileQuery, setFileQuery] = useState('');
  const [newFilePath, setNewFilePath] = useState('');

  // Tag state
  const [tagName, setTagName] = useState('');
  const [tagMessage, setTagMessage] = useState('');

  const otherLocalBranches = useMemo(
    () => branches.filter((b) => !b.isRemote && b.name !== currentBranch),
    [branches, currentBranch]
  );

  const filteredTrackedFiles = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    if (!q) return trackedFiles;
    return trackedFiles.filter((f) => f.toLowerCase().includes(q));
  }, [trackedFiles, fileQuery]);

  React.useEffect(() => {
    setError(null);
    setBusy(false);
    if (modal?.type === 'settings') {
      setUserName(repoConfig.userName);
      setUserEmail(repoConfig.userEmail);
      setEditDesc(repoDescription);
      setEditRemoteUrl(repoConfig.remoteUrl);
    }
    if (modal?.type === 'merge-branch' || modal?.type === 'rebase-branch') {
      setSelectedSourceBranch(otherLocalBranches[0]?.name || '');
    }
    if (modal?.type === 'create-branch') {
      setBranchName('');
    }
    if (modal?.type === 'create-tag') {
      setTagName('');
      setTagMessage('');
    }
    if (modal?.type === 'open-file') {
      setFileQuery('');
      setNewFilePath('');
    }
    if (modal?.type === 'create-repo') {
      setRepoName('');
      setDescription('');
    }
    if (modal?.type === 'clone-repo') {
      setCloneUrl('');
      setCloneFolder('');
    }
    if (modal?.type === 'remove-repo') {
      setDeleteFilesOnRemove(false);
    }
    if (modal?.type === 'safe-reset') {
      setResetMode('soft');
    }
  }, [modal, repoConfig.userName, repoConfig.userEmail, repoConfig.remoteUrl, repoDescription, otherLocalBranches]);

  if (!modal) return null;

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed');
    } finally {
      setBusy(false);
    }
  };

  if (modal.type === 'create-repo') {
    return (
      <ModalFrame
        title="Create a new repository"
        icon={<FolderGit2 className="w-4 h-4 text-[#2f81f7]" />}
        onClose={onClose}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() =>
              onCreateRepo({
                name: repoName,
                description,
                initReadme,
                gitignore,
                license,
                defaultBranch,
              })
            );
          }}
        >
          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={repoName}
              onChange={(e) => setRepoName(e.target.value)}
              placeholder="systemd-watchdog"
              className="w-full px-3 py-1.5 text-[13px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
            />
            <div className="mt-1 text-[11px] font-mono text-[#656d76] dark:text-[#8b949e]">
              Local path: ~/projects/{repoName || 'new-repository'}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional repository summary"
              className="w-full px-3 py-1.5 text-[13px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                Git ignore
              </label>
              <select
                value={gitignore}
                onChange={(e) => setGitignore(e.target.value)}
                className="w-full px-2.5 py-1.5 text-[12px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
              >
                <option>None</option>
                <option>Rust</option>
                <option>C / Linux Kernel</option>
                <option>Node / TypeScript</option>
                <option>Python</option>
                <option>Go</option>
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                License
              </label>
              <select
                value={license}
                onChange={(e) => setLicense(e.target.value)}
                className="w-full px-2.5 py-1.5 text-[12px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
              >
                <option>None</option>
                <option>MIT</option>
                <option>GPL-3.0</option>
                <option>Apache-2.0</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 text-[12px] text-[#1f2328] dark:text-[#e6edf3] cursor-pointer">
              <input
                type="checkbox"
                checked={initReadme}
                onChange={(e) => setInitReadme(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-[#2f81f7]"
              />
              Initialize with a README.md
            </label>

            <input
              type="text"
              value={defaultBranch}
              onChange={(e) => setDefaultBranch(e.target.value)}
              aria-label="Default branch"
              className="w-24 px-2 py-1 text-[11px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded text-[#1f2328] dark:text-[#e6edf3]"
            />
          </div>

          {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !repoName.trim()}
              className="px-4 py-1.5 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-50 text-white rounded-md"
            >
              {busy ? 'Creating...' : 'Create repository'}
            </button>
          </div>
        </form>
      </ModalFrame>
    );
  }

  if (modal.type === 'clone-repo') {
    return (
      <ModalFrame
        title="Clone a repository"
        icon={<Globe className="w-4 h-4 text-[#2f81f7]" />}
        onClose={onClose}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => onCloneRepo(cloneUrl, cloneFolder || undefined));
          }}
        >
          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              HTTPS or SSH Repository URL
            </label>
            <input
              type="text"
              required
              autoFocus
              value={cloneUrl}
              onChange={(e) => setCloneUrl(e.target.value)}
              placeholder="https://github.com/owner/repo.git or git@github.com:owner/repo.git"
              className="w-full px-3 py-1.5 text-[13px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
            />
            <div className="mt-1 text-[11px] text-[#656d76] dark:text-[#8b949e]">
              Supports HTTPS and SSH URLs for GitHub, GitLab, Codeberg, Bitbucket, and SourceHut.
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Local folder name (optional)
            </label>
            <input
              type="text"
              value={cloneFolder}
              onChange={(e) => setCloneFolder(e.target.value)}
              placeholder="Auto-detected from URL"
              className="w-full px-3 py-1.5 text-[13px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
            />
          </div>

          {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !cloneUrl.trim()}
              className="px-4 py-1.5 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-50 text-white rounded-md"
            >
              {busy ? 'Cloning...' : 'Clone'}
            </button>
          </div>
        </form>
      </ModalFrame>
    );
  }

  if (modal.type === 'create-branch') {
    return (
      <ModalFrame
        title="Create a branch"
        icon={<GitBranch className="w-4 h-4 text-[#2f81f7]" />}
        onClose={onClose}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => onCreateBranch(branchName, modal.baseRef));
          }}
        >
          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Branch name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="feat/wayland-clipboard"
              className="w-full px-3 py-1.5 text-[13px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
            />
            <div className="mt-1.5 text-[11px] text-[#656d76] dark:text-[#8b949e]">
              Created from{' '}
              <span className="font-mono text-[#1f2328] dark:text-[#e6edf3]">
                {modal.baseRef || currentBranch}
              </span>
            </div>
          </div>

          {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !branchName.trim()}
              className="px-4 py-1.5 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-50 text-white rounded-md"
            >
              {busy ? 'Creating...' : 'Create branch'}
            </button>
          </div>
        </form>
      </ModalFrame>
    );
  }

  if (modal.type === 'merge-branch' || modal.type === 'rebase-branch') {
    const isMerge = modal.type === 'merge-branch';
    return (
      <ModalFrame
        title={isMerge ? `Merge into ${currentBranch}` : `Rebase ${currentBranch}`}
        icon={<GitMerge className="w-4 h-4 text-[#2f81f7]" />}
        onClose={onClose}
      >
        {otherLocalBranches.length === 0 ? (
          <div className="text-[13px] text-[#656d76] dark:text-[#8b949e] py-3">
            No other local branches exist to {isMerge ? 'merge' : 'rebase onto'}.
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() =>
                isMerge
                  ? onMergeBranch(selectedSourceBranch)
                  : onRebaseBranch(selectedSourceBranch)
              );
            }}
          >
            <div>
              <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                {isMerge ? 'Select branch to merge into' : 'Select base branch to rebase onto'}{' '}
                <span className="font-mono">{currentBranch}</span>
              </label>
              <select
                value={selectedSourceBranch}
                onChange={(e) => setSelectedSourceBranch(e.target.value)}
                className="w-full px-3 py-2 text-[13px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
              >
                {otherLocalBranches.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name} — {b.lastCommitSubject}
                  </option>
                ))}
              </select>
            </div>

            {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !selectedSourceBranch}
                className="px-4 py-1.5 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-50 text-white rounded-md"
              >
                {busy
                  ? isMerge
                    ? 'Merging...'
                    : 'Rebasing...'
                  : isMerge
                    ? `Merge ${selectedSourceBranch} into ${currentBranch}`
                    : `Rebase onto ${selectedSourceBranch}`}
              </button>
            </div>
          </form>
        )}
      </ModalFrame>
    );
  }

  if (modal.type === 'settings') {
    return (
      <ModalFrame
        title="Repository settings & .gitconfig"
        icon={<Settings className="w-4 h-4 text-[#2f81f7]" />}
        onClose={onClose}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const remoteChanged = editRemoteUrl.trim() !== repoConfig.remoteUrl.trim();
            runAction(() =>
              onSaveSettings({
                userName,
                userEmail,
                description: editDesc,
                remoteUrl: remoteChanged ? editRemoteUrl.trim() : undefined,
              })
            );
          }}
        >
          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Git Author Name (user.name)
            </label>
            <input
              type="text"
              required
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              className="w-full px-3 py-1.5 text-[13px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Git Author Email (user.email)
            </label>
            <input
              type="email"
              required
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              className="w-full px-3 py-1.5 text-[13px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Repository Description
            </label>
            <input
              type="text"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full px-3 py-1.5 text-[13px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3]">
                Primary Remote (origin)
              </label>
              {editRemoteUrl.startsWith('https://github.com/') && (
                <button
                  type="button"
                  onClick={() => {
                    const pathPart = editRemoteUrl.replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
                    setEditRemoteUrl(`git@github.com:${pathPart.endsWith('.git') ? pathPart : `${pathPart}.git`}`);
                  }}
                  className="text-[11px] font-medium text-[#2f81f7] hover:underline"
                >
                  Convert to SSH
                </button>
              )}
            </div>
            <input
              type="text"
              value={editRemoteUrl}
              onChange={(e) => setEditRemoteUrl(e.target.value)}
              placeholder="git@github.com:owner/repo.git"
              className="w-full px-3 py-1.5 text-[12px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
            />
            <div className="mt-1 text-[11px] text-[#656d76] dark:text-[#8b949e]">
              For HTTPS push on Linux, run <span className="font-mono">gh auth login &amp;&amp; gh auth setup-git</span> or switch origin to SSH.
            </div>
          </div>

          {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}

          <div className="pt-2 flex items-center justify-between gap-2">
            {activeRepo && onRequestRemoveActiveRepo ? (
              <button
                type="button"
                onClick={onRequestRemoveActiveRepo}
                className="px-3 py-1.5 text-[12px] font-medium text-[#cf222e] dark:text-[#f85149] hover:bg-[#ffebe9] dark:hover:bg-[#f85149]/15 border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove repository...
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-50 text-white rounded-md"
              >
                {busy ? 'Saving...' : 'Save settings'}
              </button>
            </div>
          </div>
        </form>
      </ModalFrame>
    );
  }

  if (modal.type === 'open-file') {
    return (
      <ModalFrame
        title="Open or create repository file"
        icon={<FileCode2 className="w-4 h-4 text-[#2f81f7]" />}
        onClose={onClose}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newFilePath.trim()) return;
              runAction(() => onCreateNewFile(newFilePath.trim()));
            }}
          >
            <input
              type="text"
              value={newFilePath}
              onChange={(e) => setNewFilePath(e.target.value)}
              placeholder="New file path (e.g. scripts/backup.sh)"
              className="flex-1 px-3 py-1.5 text-[12px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
            />
            <button
              type="submit"
              disabled={busy || !newFilePath.trim()}
              className="px-3 py-1.5 text-[12px] font-medium bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-45 text-white rounded-md flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Create & Edit
            </button>
          </form>

          <div className="border-t border-[#d0d7de] dark:border-[#30363d] pt-3">
            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#656d76]" />
              <input
                type="text"
                autoFocus
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                placeholder="Filter existing files to edit..."
                className="w-full pl-8 pr-3 py-1.5 text-[12px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#2f81f7]"
              />
            </div>

            <div className="max-h-56 overflow-y-auto border border-[#d0d7de] dark:border-[#30363d] rounded-md divide-y divide-[#eaeef2] dark:divide-[#21262d]">
              {filteredTrackedFiles.length === 0 ? (
                <div className="p-4 text-center text-[12px] text-[#656d76] dark:text-[#8b949e]">
                  No matching files
                </div>
              ) : (
                filteredTrackedFiles.map((filePath) => (
                  <button
                    key={filePath}
                    type="button"
                    onClick={() => runAction(() => onOpenExistingFile(filePath))}
                    className="w-full px-3 py-2 text-left text-[12px] font-mono text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] truncate transition-colors"
                  >
                    {filePath}
                  </button>
                ))
              )}
            </div>
          </div>

          {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}
        </div>
      </ModalFrame>
    );
  }

  if (modal.type === 'create-tag') {
    return (
      <ModalFrame
        title="Create tag"
        icon={<Tag className="w-4 h-4 text-[#2f81f7]" />}
        onClose={onClose}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => onCreateTag(tagName, modal.targetSha, tagMessage));
          }}
        >
          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Tag name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={tagName}
              onChange={(e) => setTagName(e.target.value)}
              placeholder="v1.3.0"
              className="w-full px-3 py-1.5 text-[13px] font-mono bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Annotation message (optional)
            </label>
            <input
              type="text"
              value={tagMessage}
              onChange={(e) => setTagMessage(e.target.value)}
              placeholder="Release notes summary"
              className="w-full px-3 py-1.5 text-[13px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded-md text-[#1f2328] dark:text-[#e6edf3]"
            />
          </div>
          {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !tagName.trim()}
              className="px-4 py-1.5 text-[12px] font-semibold bg-[#2f81f7] hover:bg-[#1f6feb] disabled:opacity-50 text-white rounded-md"
            >
              {busy ? 'Creating...' : 'Create tag'}
            </button>
          </div>
        </form>
      </ModalFrame>
    );
  }

  if (modal.type === 'confirm') {
    return (
      <ModalFrame
        title={modal.title}
        icon={<FolderGit2 className="w-4 h-4 text-[#d29922]" />}
        onClose={onClose}
      >
        <p className="text-[13px] text-[#57606a] dark:text-[#8b949e] leading-relaxed">
          {modal.message}
        </p>
        {error && <div className="mt-2 text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}
        <div className="pt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction(modal.onConfirm)}
            className={`px-4 py-1.5 text-[12px] font-semibold text-white rounded-md disabled:opacity-50 ${
              modal.destructive
                ? 'bg-[#cf222e] hover:bg-[#a40e26]'
                : 'bg-[#2f81f7] hover:bg-[#1f6feb]'
            }`}
          >
            {busy ? 'Working...' : modal.confirmLabel}
          </button>
        </div>
      </ModalFrame>
    );
  }

  if (modal.type === 'remove-repo') {
    const { repo } = modal;
    const isExternal = Boolean(repo.isExternal);
    return (
      <ModalFrame
        title={`Remove "${repo.name}"`}
        icon={<Trash2 className="w-4 h-4 text-[#cf222e] dark:text-[#f85149]" />}
        onClose={onClose}
      >
        <div className="space-y-3">
          <p className="text-[13px] text-[#57606a] dark:text-[#8b949e] leading-relaxed">
            Remove <span className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3]">{repo.name}</span>{' '}
            (<span className="font-mono text-[12px]">{repo.displayPath}</span>) from GitDesk?
          </p>

          {isExternal ? (
            <div className="p-3 rounded-md bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] text-[12px] text-[#57606a] dark:text-[#8b949e]">
              Your files on disk will <strong className="text-[#1f2328] dark:text-[#e6edf3]">not</strong> be deleted. You can re-add this local folder anytime.
            </div>
          ) : (
            <label className="flex items-start gap-2.5 p-3 rounded-md bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] cursor-pointer">
              <input
                type="checkbox"
                checked={deleteFilesOnRemove}
                onChange={(e) => setDeleteFilesOnRemove(e.target.checked)}
                className="mt-0.5 w-3.5 h-3.5 rounded accent-[#cf222e]"
              />
              <span className="text-[12px] text-[#1f2328] dark:text-[#e6edf3] leading-snug">
                Also permanently delete repository files from{' '}
                <span className="font-mono">{repo.displayPath}</span>
                <span className="block text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                  Leave unchecked to only remove it from the GitDesk list without deleting files.
                </span>
              </span>
            </label>
          )}

          {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(() => onRemoveRepo(repo.id, !isExternal && deleteFilesOnRemove))}
              className="px-4 py-1.5 text-[12px] font-semibold bg-[#cf222e] hover:bg-[#a40e26] disabled:opacity-50 text-white rounded-md"
            >
              {busy ? 'Removing...' : deleteFilesOnRemove && !isExternal ? 'Remove & Delete Files' : 'Remove Repository'}
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (modal.type === 'safe-reset') {
    const modeOptions: Array<{
      mode: 'soft' | 'mixed' | 'hard';
      title: string;
      desc: string;
    }> = [
      {
        mode: 'soft',
        title: 'Soft reset (--soft) · Safest',
        desc: 'Moves HEAD only. Keeps all your changes staged in the index.',
      },
      {
        mode: 'mixed',
        title: 'Mixed reset (--mixed) · Default',
        desc: 'Moves HEAD and unstages files, but preserves all working tree edits on disk.',
      },
      {
        mode: 'hard',
        title: 'Hard reset (--hard) · Destructive',
        desc: 'Discards all staged and unstaged changes after this commit permanently.',
      },
    ];

    return (
      <ModalFrame
        title={`Safe Reset to ${modal.sha.slice(0, 7)}`}
        icon={<RotateCcw className="w-4 h-4 text-[#d29922]" />}
        onClose={onClose}
      >
        <div className="space-y-3">
          <div className="p-2.5 rounded-md bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] text-[12px]">
            <div className="font-mono text-[#0969da] dark:text-[#58a6ff]">{modal.sha.slice(0, 7)}</div>
            <div className="text-[#1f2328] dark:text-[#e6edf3] font-medium truncate mt-0.5">
              {modal.subject}
            </div>
          </div>

          <div className="space-y-2">
            {modeOptions.map((opt) => (
              <label
                key={opt.mode}
                className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition-colors ${
                  resetMode === opt.mode
                    ? 'border-[#2f81f7] bg-[#ddf4ff]/40 dark:bg-[#1f6feb]/15'
                    : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117]'
                }`}
              >
                <input
                  type="radio"
                  name="resetMode"
                  checked={resetMode === opt.mode}
                  onChange={() => setResetMode(opt.mode)}
                  className="mt-0.5 accent-[#2f81f7]"
                />
                <div className="text-[12px]">
                  <div className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">{opt.title}</div>
                  <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">{opt.desc}</div>
                </div>
              </label>
            ))}
          </div>

          {resetMode === 'hard' && (
            <div className="p-2.5 rounded-md bg-[#ffebe9] dark:bg-[#f85149]/15 border border-[#cf222e]/30 text-[12px] text-[#cf222e] dark:text-[#f85149] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Uncommitted edits will be lost. Committed snapshots remain recoverable via Reflog.</span>
            </div>
          )}

          {error && <div className="text-[12px] text-[#cf222e] dark:text-[#f85149]">{error}</div>}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-[12px] font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(() => onResetToCommit(modal.sha, resetMode))}
              className={`px-4 py-1.5 text-[12px] font-semibold text-white rounded-md disabled:opacity-50 ${
                resetMode === 'hard'
                  ? 'bg-[#cf222e] hover:bg-[#a40e26]'
                  : 'bg-[#2f81f7] hover:bg-[#1f6feb]'
              }`}
            >
              {busy ? 'Resetting...' : `Reset (${resetMode})`}
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (modal.type === 'shortcuts') {
    const shortcuts = [
      ['Ctrl + K', 'Open Command Palette'],
      ['Ctrl + T', 'Switch repository'],
      ['Ctrl + B', 'Switch or create branch'],
      ['Ctrl + Shift + A', 'Open active repository in VS Code'],
      ['Ctrl + Enter', 'Commit staged changes'],
      ['Ctrl + Shift + P', 'Sync with origin (Fetch / Pull / Push)'],
      ['Ctrl + `', 'Toggle Git Console drawer'],
      ['Ctrl + S', 'Save file in inline editor'],
      ['1 – 5', 'Switch workspace (Changes, Graph, Worktrees, Safety, Repos)'],
    ];
    return (
      <ModalFrame
        title="Linux Keyboard Shortcuts"
        icon={<Keyboard className="w-4 h-4 text-[#2f81f7]" />}
        onClose={onClose}
      >
        <div className="divide-y divide-[#eaeef2] dark:divide-[#21262d]">
          {shortcuts.map(([keys, label]) => (
            <div key={keys} className="py-2 flex items-center justify-between text-[12px]">
              <span className="text-[#57606a] dark:text-[#8b949e]">{label}</span>
              <kbd className="px-2 py-0.5 font-mono text-[11px] bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] rounded text-[#1f2328] dark:text-[#e6edf3]">
                {keys}
              </kbd>
            </div>
          ))}
        </div>
      </ModalFrame>
    );
  }

  return null;
};
