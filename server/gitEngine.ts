import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  BranchInfo,
  ChangedFile,
  CommitCompareResult,
  CommitDetail,
  CommitEntry,
  ConflictBlock,
  ConflictFileDetail,
  DiffHunk,
  DiffLine,
  FileDiff,
  FileStatusCode,
  GitCommandLogEntry,
  LinuxDiagnostics,
  MergeOperationState,
  ReflogEntry,
  RepoStatusPayload,
  RepoSummary,
  StashEntry,
  WorktreeInfo,
} from '../src/types/git.ts';

import os from 'node:os';
const execFileAsync = promisify(execFile);

export function getWorkspaceRoot(): string {
  return process.env.GITDESK_WORKSPACE_DIR
    ? path.resolve(process.env.GITDESK_WORKSPACE_DIR)
    : path.resolve(process.cwd(), '.gitdesk-repos');
}

export function getReposDir(): string {
  return path.join(getWorkspaceRoot(), 'projects');
}

export function getRemotesDir(): string {
  return path.join(getWorkspaceRoot(), '.remotes');
}

function getMetadataFile(): string {
  return path.join(getWorkspaceRoot(), 'metadata.json');
}

export function isElectronMode(): boolean {
  return process.env.GITDESK_ELECTRON === '1';
}

const externalRepoPaths = new Map<string, string>();

const ALLOWED_CLONE_HOSTS = new Set([
  'github.com',
  'www.github.com',
  'gitlab.com',
  'codeberg.org',
  'bitbucket.org',
  'git.sr.ht',
]);

const SAFE_CONSOLE_SUBCOMMANDS = new Set([
  'status',
  'log',
  'branch',
  'diff',
  'show',
  'tag',
  'remote',
  'stash',
  'rev-parse',
  'shortlog',
  'ls-files',
  'blame',
  'reflog',
  'describe',
  'add',
  'restore',
  'reset',
  'checkout',
  'switch',
  'fetch',
  'pull',
  'push',
  'commit',
  'cherry-pick',
  'revert',
]);

const BLOCKED_GIT_FLAGS = [
  '--exec',
  '--exec-path',
  '--upload-pack',
  '--receive-pack',
  '--git-dir',
  '--work-tree',
  '--config-env',
  '--global',
  '--system',
  '--ext-diff',
  '--textconv',
  '--paginate',
  '--output',
  '--template',
  '--reference',
  '--separate-git-dir',
  '-o',
  '-c',
  '-C',
];

interface RepoMetaStore {
  descriptions: Record<string, string>;
  lastFetched: Record<string, string>;
  externalRepos: Record<string, string>;
  favorites: Record<string, boolean>;
  hiddenRepos: Record<string, boolean>;
}

const commandLogs: GitCommandLogEntry[] = [];

function recordCommandLog(
  repoId: string,
  args: string[],
  output: string,
  exitCode: number,
  durationMs: number
) {
  const formatted = `git ${args
    .map((a) => (/\s/.test(a) ? JSON.stringify(a) : a))
    .join(' ')}`;
  commandLogs.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    repoId,
    command: formatted,
    output: output.slice(0, 6000),
    exitCode,
    durationMs,
  });
  if (commandLogs.length > 80) {
    commandLogs.length = 80;
  }
}

export function getCommandLogs(repoId?: string): GitCommandLogEntry[] {
  if (!repoId) return commandLogs.slice(0, 40);
  return commandLogs.filter((l) => l.repoId === repoId).slice(0, 40);
}

async function readMeta(): Promise<RepoMetaStore> {
  try {
    const raw = await fs.readFile(getMetadataFile(), 'utf8');
    const parsed = JSON.parse(raw);
    const externalRepos: Record<string, string> = parsed.externalRepos || {};
    externalRepoPaths.clear();
    if (isElectronMode()) {
      for (const [id, dir] of Object.entries(externalRepos)) {
        if (typeof dir === 'string' && path.isAbsolute(dir)) {
          externalRepoPaths.set(id, path.resolve(dir));
        }
      }
    }
    return {
      descriptions: parsed.descriptions || {},
      lastFetched: parsed.lastFetched || {},
      externalRepos,
      favorites: parsed.favorites || {},
      hiddenRepos: parsed.hiddenRepos || {},
    };
  } catch {
    return { descriptions: {}, lastFetched: {}, externalRepos: {}, favorites: {}, hiddenRepos: {} };
  }
}

async function writeMeta(meta: RepoMetaStore): Promise<void> {
  await fs.mkdir(getWorkspaceRoot(), { recursive: true });
  await fs.writeFile(getMetadataFile(), JSON.stringify(meta, null, 2), 'utf8');
}

function formatLinuxDisplayPath(absPath: string, fallbackId: string): string {
  const reposDir = getReposDir();
  if (absPath.startsWith(reposDir + path.sep)) {
    return `~/projects/${fallbackId}`;
  }
  const home = os.homedir();
  if (home && (absPath === home || absPath.startsWith(home + path.sep))) {
    return `~${absPath.slice(home.length)}`;
  }
  return absPath;
}

export function validateRepoId(repoId: string): string {
  if (typeof repoId !== 'string' || !/^[a-zA-Z0-9._-]{1,80}$/.test(repoId)) {
    throw new Error('Invalid repository name. Use letters, numbers, dots, underscores, or hyphens.');
  }
  if (repoId === '.' || repoId === '..' || repoId.startsWith('.')) {
    throw new Error('Invalid repository name.');
  }
  return repoId;
}

export function resolveRepoDir(repoId: string): string {
  const cleanId = validateRepoId(repoId);
  if (isElectronMode()) {
    const external = externalRepoPaths.get(cleanId);
    if (external) {
      return external;
    }
  }
  const reposDir = getReposDir();
  const resolved = path.resolve(reposDir, cleanId);
  if (!resolved.startsWith(reposDir + path.sep)) {
    throw new Error('Repository path escapes workspace boundary.');
  }
  return resolved;
}

export async function registerLocalRepository(absDir: string): Promise<RepoSummary> {
  if (!isElectronMode()) {
    throw new Error('Adding arbitrary local directories is only available in the standalone Electron app.');
  }
  if (typeof absDir !== 'string' || !absDir.trim()) {
    throw new Error('Please choose a valid folder path.');
  }
  const resolved = path.resolve(absDir.trim());
  const gitMarker = path.join(resolved, '.git');
  try {
    await fs.access(gitMarker);
  } catch {
    throw new Error('The selected folder does not appear to be a Git repository (.git not found).');
  }

  const meta = await readMeta();
  // Return existing registration if already added
  for (const [existingId, existingPath] of Object.entries(meta.externalRepos)) {
    if (path.resolve(existingPath) === resolved) {
      const list = await listRepositories();
      const found = list.find((r) => r.id === existingId);
      if (found) return found;
    }
  }

  const baseName = path.basename(resolved).replace(/[^a-zA-Z0-9._-]/g, '-') || 'local-repo';
  let id = baseName.replace(/^\.+/, '') || 'local-repo';
  let suffix = 2;
  const existingWorkspaceEntries = new Set(await fs.readdir(getReposDir()).catch(() => []));
  while (meta.externalRepos[id] || existingWorkspaceEntries.has(id)) {
    id = `${baseName}-${suffix++}`;
  }

  meta.externalRepos[id] = resolved;
  meta.descriptions[id] = meta.descriptions[id] || 'Local Linux Git repository';
  externalRepoPaths.set(id, resolved);
  await writeMeta(meta);

  const list = await listRepositories();
  const added = list.find((r) => r.id === id);
  if (!added) throw new Error('Failed to load registered local repository.');
  return added;
}

export async function getVerifiedRepoFolderPath(repoId: string): Promise<string> {
  await readMeta();
  const dir = resolveRepoDir(repoId);
  await fs.access(path.join(dir, '.git'));
  return dir;
}

export function resolveRepoFile(repoDir: string, relPath: string): { absPath: string; normRel: string } {
  if (typeof relPath !== 'string' || relPath.trim() === '' || relPath.includes('\0')) {
    throw new Error('Invalid file path.');
  }
  const normalized = path.posix.normalize(relPath.replace(/\\/g, '/')).replace(/^\/+/, '');
  const segments = normalized.split('/');
  if (
    segments.some((s) => s === '' || s === '.' || s === '..' || s === '.git') ||
    normalized.startsWith('-')
  ) {
    throw new Error('Invalid or restricted file path.');
  }
  const absPath = path.resolve(repoDir, normalized);
  if (!absPath.startsWith(repoDir + path.sep)) {
    throw new Error('File path escapes repository boundary.');
  }
  return { absPath, normRel: normalized };
}

export function validateRefName(name: string, label = 'branch'): string {
  if (
    typeof name !== 'string' ||
    name.trim() === '' ||
    name.length > 100 ||
    name.startsWith('-') ||
    name.startsWith('/') ||
    name.endsWith('/') ||
    name.endsWith('.') ||
    name.endsWith('.lock') ||
    name.includes('..') ||
    name.includes('@{') ||
    name.includes('//') ||
    !/^[a-zA-Z0-9._/@+-]+$/.test(name)
  ) {
    throw new Error(`Invalid ${label} name.`);
  }
  return name;
}

export function validateSha(sha: string): string {
  if (typeof sha !== 'string' || !/^[0-9a-f]{4,40}$/i.test(sha)) {
    throw new Error('Invalid commit SHA.');
  }
  return sha;
}

export function validateCloneUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('-') || /\s/.test(trimmed) || trimmed.includes('..')) {
    throw new Error('Please enter a valid HTTPS or SSH repository URL.');
  }

  // Support SCP-style SSH URLs (e.g. git@github.com:owner/repo.git)
  const scpMatch = /^git@([a-zA-Z0-9.-]+):([a-zA-Z0-9._/-]+?)(?:\.git)?$/.exec(trimmed);
  if (scpMatch) {
    const host = scpMatch[1].toLowerCase();
    if (!ALLOWED_CLONE_HOSTS.has(host)) {
      throw new Error(
        `Unsupported Git host "${host}". Supported hosts: GitHub, GitLab, Codeberg, Bitbucket, and SourceHut.`
      );
    }
    if (!scpMatch[2].includes('/')) {
      throw new Error('Repository SSH URL must include an owner and repository path.');
    }
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Please enter a valid HTTPS or SSH repository URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'ssh:') {
    throw new Error('Only HTTPS and SSH repository URLs are supported.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_CLONE_HOSTS.has(host)) {
    throw new Error(
      `Unsupported Git host "${host}". Supported hosts: GitHub, GitLab, Codeberg, Bitbucket, and SourceHut.`
    );
  }
  if (!parsed.pathname || parsed.pathname === '/' || parsed.pathname.includes('..')) {
    throw new Error('Repository URL must include an owner and repository path.');
  }
  return parsed.toString();
}

export async function runGit(
  cwd: string,
  args: string[],
  options?: { logRepoId?: string; allowNonZero?: boolean; env?: Record<string, string> }
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const start = Date.now();
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    LC_ALL: 'C',
    ...options?.env,
  };

  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      env,
      maxBuffer: 12 * 1024 * 1024,
      windowsHide: true,
    });
    const durationMs = Date.now() - start;
    if (options?.logRepoId) {
      recordCommandLog(options.logRepoId, args, (stdout || stderr || 'OK').trim(), 0, durationMs);
    }
    return { stdout, stderr, exitCode: 0 };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
    const stdout = e.stdout || '';
    const stderr = e.stderr || e.message || 'Git command failed';
    const exitCode = typeof e.code === 'number' ? e.code : 1;
    const durationMs = Date.now() - start;
    if (options?.logRepoId) {
      recordCommandLog(options.logRepoId, args, (stderr || stdout).trim(), exitCode, durationMs);
    }
    if (options?.allowNonZero) {
      return { stdout, stderr, exitCode };
    }
    const cleanErr = stderr.trim();
    if (
      cleanErr.includes('could not read Username') ||
      cleanErr.includes('terminal prompts disabled')
    ) {
      throw new Error(
        'Git HTTPS credentials are not configured. Run "gh auth login && gh auth setup-git" in your Linux terminal, or switch this repository\'s origin URL to SSH (git@github.com:...) in Repository Settings.'
      );
    }
    throw new Error(cleanErr || `git ${args[0]} failed`);
  }
}

async function runGitWithStdin(
  cwd: string,
  args: string[],
  stdinText: string,
  logRepoId?: string
): Promise<string> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
      shell: false,
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      const exitCode = code ?? 1;
      const durationMs = Date.now() - start;
      if (logRepoId) {
        recordCommandLog(logRepoId, args, (stdout || stderr || 'Applied patch').trim(), exitCode, durationMs);
      }
      if (exitCode === 0) {
        resolve(stdout);
      } else {
        reject(new Error(stderr.trim() || `git ${args[0]} failed (exit ${exitCode})`));
      }
    });

    child.stdin.write(stdinText);
    child.stdin.end();
  });
}

function mapPorcelainStatus(indexCode: string, workCode: string): FileStatusCode {
  if (indexCode === '?' && workCode === '?') return 'U';
  if (indexCode === 'U' || workCode === 'U' || (indexCode === 'A' && workCode === 'A')) return '!';
  if (indexCode === 'R' || workCode === 'R') return 'R';
  if (indexCode === 'A' || workCode === 'A') return 'A';
  if (indexCode === 'D' || workCode === 'D') return 'D';
  if (indexCode === 'C' || workCode === 'C') return 'C';
  return 'M';
}

export function parseUnifiedDiff(
  rawDiff: string,
  filePath: string,
  status: FileStatusCode,
  oldPath?: string
): FileDiff {
  const lines = rawDiff.replace(/\r\n/g, '\n').split('\n');
  const hunks: DiffHunk[] = [];
  let isBinary = false;
  let additions = 0;
  let deletions = 0;

  const headerLines: string[] = [];
  let inHeader = true;
  let currentHunk: {
    header: string;
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
    lines: DiffLine[];
    rawLines: string[];
  } | null = null;

  let oldLine = 0;
  let newLine = 0;

  const flushHunk = () => {
    if (!currentHunk) return;
    hunks.push({
      id: `hunk-${hunks.length}-${currentHunk.oldStart}-${currentHunk.newStart}`,
      header: currentHunk.header,
      oldStart: currentHunk.oldStart,
      oldLines: currentHunk.oldLines,
      newStart: currentHunk.newStart,
      newLines: currentHunk.newLines,
      lines: currentHunk.lines,
      rawPatch: `${currentHunk.header}\n${currentHunk.rawLines.join('\n')}\n`,
    });
    currentHunk = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith('Binary files ') || line === 'GIT binary patch') {
      isBinary = true;
      continue;
    }

    if (line.startsWith('@@ ')) {
      inHeader = false;
      flushHunk();
      const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      const oldStart = match ? parseInt(match[1], 10) : 1;
      const oldCount = match && match[2] !== undefined ? parseInt(match[2], 10) : 1;
      const newStart = match ? parseInt(match[3], 10) : 1;
      const newCount = match && match[4] !== undefined ? parseInt(match[4], 10) : 1;
      oldLine = oldStart;
      newLine = newStart;
      currentHunk = {
        header: line,
        oldStart,
        oldLines: oldCount,
        newStart,
        newLines: newCount,
        lines: [],
        rawLines: [],
      };
      continue;
    }

    if (inHeader) {
      if (
        line.startsWith('diff --git ') ||
        line.startsWith('index ') ||
        line.startsWith('--- ') ||
        line.startsWith('+++ ') ||
        line.startsWith('new file mode ') ||
        line.startsWith('deleted file mode ') ||
        line.startsWith('old mode ') ||
        line.startsWith('new mode ') ||
        line.startsWith('rename from ') ||
        line.startsWith('rename to ')
      ) {
        headerLines.push(line);
      }
      continue;
    }

    if (!currentHunk) continue;

    // Ignore final empty split artifact
    if (i === lines.length - 1 && line === '') continue;

    if (line.startsWith('+')) {
      additions++;
      currentHunk.lines.push({
        type: 'add',
        content: line.slice(1),
        oldLineNumber: null,
        newLineNumber: newLine++,
      });
      currentHunk.rawLines.push(line);
    } else if (line.startsWith('-')) {
      deletions++;
      currentHunk.lines.push({
        type: 'del',
        content: line.slice(1),
        oldLineNumber: oldLine++,
        newLineNumber: null,
      });
      currentHunk.rawLines.push(line);
    } else if (line.startsWith('\\')) {
      currentHunk.lines.push({
        type: 'meta',
        content: line,
        oldLineNumber: null,
        newLineNumber: null,
      });
      currentHunk.rawLines.push(line);
    } else if (line.startsWith(' ')) {
      currentHunk.lines.push({
        type: 'context',
        content: line.slice(1),
        oldLineNumber: oldLine++,
        newLineNumber: newLine++,
      });
      currentHunk.rawLines.push(line);
    }
  }

  flushHunk();

  return {
    path: filePath,
    oldPath,
    status,
    isBinary,
    additions,
    deletions,
    hunks,
    fileHeader: headerLines.join('\n') + (headerLines.length ? '\n' : ''),
  };
}

async function seedDemoRepositories(): Promise<void> {
  const reposDir = getReposDir();
  const remotesDir = getRemotesDir();
  await fs.mkdir(reposDir, { recursive: true });
  await fs.mkdir(remotesDir, { recursive: true });

  const existing = await fs.readdir(reposDir).catch(() => []);
  if (existing.length > 0) return;

  const meta: RepoMetaStore = {
    descriptions: {},
    lastFetched: {},
    externalRepos: {},
    favorites: { 'hyprland-dots': true },
    hiddenRepos: {},
  };
  const authorEnv = (dateIso: string, name = 'Elena Vance', email = 'elena@linuxcraft.dev') => ({
    GIT_AUTHOR_NAME: name,
    GIT_AUTHOR_EMAIL: email,
    GIT_COMMITTER_NAME: name,
    GIT_COMMITTER_EMAIL: email,
    GIT_AUTHOR_DATE: dateIso,
    GIT_COMMITTER_DATE: dateIso,
  });

  const now = Date.now();
  const hrsAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  // Helper to create a repo + bare origin remote
  const initWithOrigin = async (id: string, description: string) => {
    const repoDir = path.join(reposDir, id);
    const bareDir = path.join(remotesDir, `${id}.git`);
    await fs.mkdir(repoDir, { recursive: true });
    await fs.mkdir(bareDir, { recursive: true });

    await runGit(bareDir, ['init', '--bare', '-b', 'main']);
    await runGit(repoDir, ['init', '-b', 'main']);
    await runGit(repoDir, ['config', 'user.name', 'Elena Vance']);
    await runGit(repoDir, ['config', 'user.email', 'elena@linuxcraft.dev']);
    await runGit(repoDir, ['remote', 'add', 'origin', bareDir]);
    meta.descriptions[id] = description;
    meta.lastFetched[id] = hrsAgo(0.15);
    return { repoDir, bareDir };
  };

  // =========================================================================
  // REPO 1: hyprland-dots (Active working changes + branches + stash)
  // =========================================================================
  {
    const { repoDir } = await initWithOrigin(
      'hyprland-dots',
      'Wayland / Hyprland desktop configuration, Waybar theme, and Linux automation scripts'
    );
    await fs.mkdir(path.join(repoDir, 'hypr'), { recursive: true });
    await fs.mkdir(path.join(repoDir, 'waybar'), { recursive: true });
    await fs.mkdir(path.join(repoDir, 'scripts'), { recursive: true });

    await fs.writeFile(
      path.join(repoDir, 'README.md'),
      `# hyprland-dots\n\nMinimal Arch Linux & Hyprland compositor setup tuned for dual-4K Wayland monitors.\n\n## Components\n- **Compositor**: Hyprland 0.44+ with VRR and fractional scaling\n- **Bar**: Waybar with PipeWire audio & systemd unit indicators\n- **Terminal**: Ghostty + tmux + JetBrains Mono\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(repoDir, 'hypr/hyprland.conf'),
      `# Hyprland Linux Compositor Configuration\nmonitor=DP-1,3840x2160@144,0x0,1.5\nmonitor=HDMI-A-1,2560x1440@120,2560x0,1\n\ngeneral {\n    gaps_in = 4\n    gaps_out = 10\n    border_size = 1\n    col.active_border = rgba(2f81f7ee)\n    col.inactive_border = rgba(30363daa)\n    layout = dwindle\n}\n\ndecoration {\n    rounding = 6\n    blur {\n        enabled = true\n        size = 5\n        passes = 2\n    }\n}\n\ninput {\n    kb_layout = us\n    follow_mouse = 1\n    sensitivity = 0.0\n}\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(repoDir, 'waybar/style.css'),
      `* {\n  font-family: "Plus Jakarta Sans", "JetBrains Mono", sans-serif;\n  font-size: 13px;\n}\n\nwindow#waybar {\n  background-color: rgba(13, 17, 23, 0.92);\n  color: #e6edf3;\n  border-bottom: 1px solid #30363d;\n}\n\n#workspaces button.active {\n  color: #2f81f7;\n  border-bottom: 2px solid #2f81f7;\n}\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(repoDir, '.gitignore'),
      `*.bak\n*.swp\n.cache/\nwaybar/runtime.log\n`,
      'utf8'
    );

    await runGit(repoDir, ['add', '.']);
    await runGit(repoDir, ['commit', '-m', 'Initial Hyprland and Waybar Wayland configuration'], {
      env: authorEnv(hrsAgo(48)),
    });

    // Second commit
    await fs.writeFile(
      path.join(repoDir, 'scripts/power-profile.sh'),
      `#!/usr/bin/env bash\nset -euo pipefail\n\nCURRENT=$(powerprofilesctl get)\nif [[ "$CURRENT" == "performance" ]]; then\n  powerprofilesctl set balanced\n  notify-send "Power Profile" "Switched to balanced mode"\nelse\n  powerprofilesctl set performance\n  notify-send "Power Profile" "Switched to performance mode"\nfi\n`,
      'utf8'
    );
    await runGit(repoDir, ['add', 'scripts/power-profile.sh']);
    await runGit(
      repoDir,
      [
        'commit',
        '-m',
        'Add power-profile toggle helper script',
        '-m',
        'Toggles between balanced and performance systemd powerprofilesctl states with desktop notifications.',
      ],
      { env: authorEnv(hrsAgo(26)) }
    );

    // Push main to origin
    await runGit(repoDir, ['push', '-u', 'origin', 'main']);

    // Feature branch: feat/waybar-theme
    await runGit(repoDir, ['checkout', '-b', 'feat/waybar-theme']);
    await fs.writeFile(
      path.join(repoDir, 'waybar/config.jsonc'),
      `{\n  "layer": "top",\n  "height": 34,\n  "modules-left": ["hyprland/workspaces", "hyprland/window"],\n  "modules-center": ["clock"],\n  "modules-right": ["wireplumber", "network", "cpu", "memory", "tray"]\n}\n`,
      'utf8'
    );
    await runGit(repoDir, ['add', 'waybar/config.jsonc']);
    await runGit(repoDir, ['commit', '-m', 'Configure Waybar top modules and PipeWire wireplumber widget'], {
      env: authorEnv(hrsAgo(14), 'Marcus Lindholm', 'marcus@linuxcraft.dev'),
    });
    await runGit(repoDir, ['push', '-u', 'origin', 'feat/waybar-theme']);

    // Bugfix branch: fix/nvidia-drm
    await runGit(repoDir, ['checkout', 'main']);
    await runGit(repoDir, ['checkout', '-b', 'fix/nvidia-drm']);
    await fs.writeFile(
      path.join(repoDir, 'hypr/env.conf'),
      `# Explicit DRM sync & Wayland environment variables\nenv = XDG_SESSION_TYPE,wayland\nenv = LIBVA_DRIVER_NAME,nvidia\nenv = __GLX_VENDOR_LIBRARY_NAME,nvidia\nenv = ELECTRON_OZONE_PLATFORM_HINT,auto\n`,
      'utf8'
    );
    await runGit(repoDir, ['add', 'hypr/env.conf']);
    await runGit(repoDir, ['commit', '-m', 'Enable explicit DRM sync and Ozone Wayland hints'], {
      env: authorEnv(hrsAgo(9)),
    });

    // Return to main and add 1 more pushed commit + 1 local unpushed commit
    await runGit(repoDir, ['checkout', 'main']);
    await fs.appendFile(
      path.join(repoDir, 'hypr/hyprland.conf'),
      `\n# Keybindings\nbind = SUPER, Return, exec, ghostty\nbind = SUPER, Q, killactive,\n`,
      'utf8'
    );
    await runGit(repoDir, ['add', 'hypr/hyprland.conf']);
    await runGit(repoDir, ['commit', '-m', 'Add core Ghostty and window management bindings'], {
      env: authorEnv(hrsAgo(5)),
    });
    await runGit(repoDir, ['push', 'origin', 'main']);
    await runGit(repoDir, ['tag', '-a', 'v1.2.0', '-m', 'Hyprland 0.44 baseline']);
    await runGit(repoDir, ['push', 'origin', 'v1.2.0']);

    // Create a stash entry so the stash UI is populated
    await fs.appendFile(
      path.join(repoDir, 'waybar/style.css'),
      `\n#clock {\n  font-variant-numeric: tabular-nums;\n  padding: 0 12px;\n}\n`,
      'utf8'
    );
    await runGit(repoDir, ['stash', 'push', '-m', 'WIP: tabular clock alignment in Waybar']);

    // Now create realistic live working changes (1 staged, 1 unstaged modified, 1 untracked new script)
    await fs.writeFile(
      path.join(repoDir, 'hypr/hyprland.conf'),
      `# Hyprland Linux Compositor Configuration\nmonitor=DP-1,3840x2160@144,0x0,1.5,vrr,1\nmonitor=HDMI-A-1,2560x1440@120,2560x0,1\n\ngeneral {\n    gaps_in = 6\n    gaps_out = 12\n    border_size = 1\n    col.active_border = rgba(2f81f7ff)\n    col.inactive_border = rgba(30363daa)\n    layout = dwindle\n    resize_on_border = true\n}\n\ndecoration {\n    rounding = 8\n    blur {\n        enabled = true\n        size = 6\n        passes = 3\n        new_optimizations = true\n    }\n}\n\ninput {\n    kb_layout = us\n    follow_mouse = 1\n    sensitivity = 0.0\n    touchpad {\n        natural_scroll = true\n    }\n}\n\n# Keybindings\nbind = SUPER, Return, exec, ghostty\nbind = SUPER, Q, killactive,\nbind = SUPER SHIFT, S, exec, ~/projects/hyprland-dots/scripts/screenshot.sh\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(repoDir, 'waybar/style.css'),
      `* {\n  font-family: "Plus Jakarta Sans", "JetBrains Mono", sans-serif;\n  font-size: 13px;\n  min-height: 0;\n}\n\nwindow#waybar {\n  background-color: rgba(13, 17, 23, 0.94);\n  color: #e6edf3;\n  border-bottom: 1px solid #30363d;\n}\n\n#workspaces button {\n  padding: 0 8px;\n  color: #8b949e;\n}\n\n#workspaces button.active {\n  color: #e6edf3;\n  border-bottom: 2px solid #2f81f7;\n}\n`,
      'utf8'
    );
    await runGit(repoDir, ['add', 'waybar/style.css']);

    await fs.writeFile(
      path.join(repoDir, 'scripts/screenshot.sh'),
      `#!/usr/bin/env bash\nset -euo pipefail\n\nOUT_DIR="\${HOME}/Pictures/Screenshots"\nmkdir -p "$OUT_DIR"\nFILE="$OUT_DIR/shot-$(date +%Y%m%d-%H%M%S).png"\n\ngrim -g "$(slurp)" "$FILE"\nwl-copy < "$FILE"\nnotify-send "Screenshot Saved" "$FILE copied to Wayland clipboard"\n`,
      'utf8'
    );
  }

  // =========================================================================
  // REPO 2: kprobe-netmon (Linux eBPF/C monitor, 1 commit ahead ready to push)
  // =========================================================================
  {
    const { repoDir } = await initWithOrigin(
      'kprobe-netmon',
      'Lightweight Linux eBPF/XDP packet drop and TCP retransmit inspector'
    );
    await fs.mkdir(path.join(repoDir, 'src'), { recursive: true });
    await fs.writeFile(
      path.join(repoDir, 'Makefile'),
      `CC := clang\nCFLAGS := -O2 -g -target bpf -Wall -Wextra\n\nall: build/xdp_filter.o\n\nbuild/xdp_filter.o: src/xdp_filter.c\n\t@mkdir -p build\n\t$(CC) $(CFLAGS) -c $< -o $@\n\nclean:\n\trm -rf build\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(repoDir, 'src/xdp_filter.c'),
      `// SPDX-License-Identifier: GPL-2.0\n#include <linux/bpf.h>\n#include <linux/if_ether.h>\n#include <linux/ip.h>\n#include <bpf/bpf_helpers.h>\n\nstruct {\n    __uint(type, BPF_MAP_TYPE_PERCPU_ARRAY);\n    __uint(max_entries, 4);\n    __type(key, __u32);\n    __type(value, __u64);\n} pkt_counters SEC(".maps");\n\nSEC("xdp")\nint xdp_monitor_prog(struct xdp_md *ctx) {\n    __u32 key = 0;\n    __u64 *count = bpf_map_lookup_elem(&pkt_counters, &key);\n    if (count) {\n        __sync_fetch_and_add(count, 1);\n    }\n    return XDP_PASS;\n}\n\nchar _license[] SEC("license") = "GPL";\n`,
      'utf8'
    );
    await runGit(repoDir, ['add', '.']);
    await runGit(repoDir, ['commit', '-m', 'Bootstrap XDP per-CPU packet counter eBPF program'], {
      env: authorEnv(hrsAgo(72)),
    });
    await runGit(repoDir, ['push', '-u', 'origin', 'main']);
    await runGit(repoDir, ['tag', 'v0.4.0']);

    // Local unpushed commit
    await fs.writeFile(
      path.join(repoDir, 'src/xdp_filter.c'),
      `// SPDX-License-Identifier: GPL-2.0\n#include <linux/bpf.h>\n#include <linux/if_ether.h>\n#include <linux/ip.h>\n#include <bpf/bpf_helpers.h>\n\nstruct {\n    __uint(type, BPF_MAP_TYPE_PERCPU_ARRAY);\n    __uint(max_entries, 8);\n    __type(key, __u32);\n    __type(value, __u64);\n} pkt_counters SEC(".maps");\n\nSEC("xdp")\nint xdp_monitor_prog(struct xdp_md *ctx) {\n    void *data = (void *)(long)ctx->data;\n    void *data_end = (void *)(long)ctx->data_end;\n    struct ethhdr *eth = data;\n    if ((void *)(eth + 1) > data_end)\n        return XDP_PASS;\n\n    __u32 key = (eth->h_proto == __constant_htons(ETH_P_IP)) ? 1 : 0;\n    __u64 *count = bpf_map_lookup_elem(&pkt_counters, &key);\n    if (count) {\n        __sync_fetch_and_add(count, 1);\n    }\n    return XDP_PASS;\n}\n\nchar _license[] SEC("license") = "GPL";\n`,
      'utf8'
    );
    await runGit(repoDir, ['add', 'src/xdp_filter.c']);
    await runGit(
      repoDir,
      [
        'commit',
        '-m',
        'Classify IPv4 Ethernet frames with bounds check',
        '-m',
        'Verified against Linux 6.11 BPF verifier to guarantee safe packet pointer access.\n\nSigned-off-by: Elena Vance <elena@linuxcraft.dev>',
      ],
      { env: authorEnv(hrsAgo(2)) }
    );
  }

  // =========================================================================
  // REPO 3: forge-cli-rs (Rust Linux CLI with 1 upstream commit to pull!)
  // =========================================================================
  {
    const { repoDir, bareDir } = await initWithOrigin(
      'forge-cli-rs',
      'Fast Rust CLI for systemd service inspection and journald filtering'
    );
    await fs.mkdir(path.join(repoDir, 'src'), { recursive: true });
    await fs.writeFile(
      path.join(repoDir, 'Cargo.toml'),
      `[package]\nname = "forge-cli"\nversion = "0.8.2"\nedition = "2021"\nlicense = "MIT"\n\n[dependencies]\nclap = { version = "4.5", features = ["derive"] }\ntokio = { version = "1.41", features = ["rt-multi-thread", "macros"] }\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(repoDir, 'src/main.rs'),
      `use clap::Parser;\n\n#[derive(Parser, Debug)]\n#[command(name = "forge", about = "Inspect systemd units and journald logs")]\nstruct Cli {\n    #[arg(short, long, default_value = "failed")]\n    state: String,\n\n    #[arg(short, long, default_value_t = 25)]\n    lines: usize,\n}\n\n#[tokio::main]\nasync fn main() {\n    let cli = Cli::parse();\n    println!("Querying systemd units in state={} (tail={})", cli.state, cli.lines);\n}\n`,
      'utf8'
    );
    await runGit(repoDir, ['add', '.']);
    await runGit(repoDir, ['commit', '-m', 'Initial Rust CLI parser for systemd state queries'], {
      env: authorEnv(hrsAgo(36), 'Kenji Takahashi', 'kenji@linuxcraft.dev'),
    });
    await runGit(repoDir, ['push', '-u', 'origin', 'main']);

    // Create a temporary secondary clone to push 1 upstream commit to origin/main
    const workspaceRoot = getWorkspaceRoot();
    const tmpClone = path.join(workspaceRoot, '.tmp-upstream-seed');
    await runGit(workspaceRoot, ['clone', bareDir, tmpClone]);
    await runGit(tmpClone, ['config', 'user.name', 'Kenji Takahashi']);
    await runGit(tmpClone, ['config', 'user.email', 'kenji@linuxcraft.dev']);
    await fs.writeFile(
      path.join(tmpClone, 'CHANGELOG.md'),
      `# Changelog\n\n## 0.8.3\n- Added JSON output flag for scripting pipelines\n- Reduced journald cursor polling latency\n`,
      'utf8'
    );
    await runGit(tmpClone, ['add', 'CHANGELOG.md']);
    await runGit(tmpClone, ['commit', '-m', 'Document 0.8.3 journald latency improvements'], {
      env: authorEnv(hrsAgo(1), 'Kenji Takahashi', 'kenji@linuxcraft.dev'),
    });
    await runGit(tmpClone, ['push', 'origin', 'main']);
    await fs.rm(tmpClone, { recursive: true, force: true });

    // Fetch in repoDir so it knows it is 1 commit behind origin/main!
    await runGit(repoDir, ['fetch', 'origin']);
  }

  await writeMeta(meta);
}

export async function ensureWorkspaceReady(): Promise<void> {
  await seedDemoRepositories();
}

async function getAheadBehind(repoDir: string, branch: string): Promise<{ ahead: number; behind: number }> {
  if (!branch || branch === 'HEAD') return { ahead: 0, behind: 0 };
  const res = await runGit(
    repoDir,
    ['rev-list', '--left-right', '--count', `${branch}...@{upstream}`],
    { allowNonZero: true }
  );
  if (res.exitCode !== 0) return { ahead: 0, behind: 0 };
  const parts = res.stdout.trim().split(/\s+/);
  return {
    ahead: parseInt(parts[0] || '0', 10) || 0,
    behind: parseInt(parts[1] || '0', 10) || 0,
  };
}

export async function listRepositories(): Promise<RepoSummary[]> {
  await ensureWorkspaceReady();
  const reposDir = getReposDir();
  const remotesDir = getRemotesDir();
  const entries = await fs.readdir(reposDir, { withFileTypes: true });
  const meta = await readMeta();
  const summaries: RepoSummary[] = [];

  const candidates: Array<{ id: string; repoDir: string; isExternal: boolean }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    if (meta.hiddenRepos[entry.name]) continue;
    candidates.push({ id: entry.name, repoDir: path.join(reposDir, entry.name), isExternal: false });
  }
  if (isElectronMode()) {
    for (const [id, dir] of Object.entries(meta.externalRepos)) {
      if (typeof dir === 'string' && path.isAbsolute(dir)) {
        candidates.push({ id, repoDir: path.resolve(dir), isExternal: true });
      }
    }
  }

  for (const candidate of candidates) {
    const { id, repoDir, isExternal } = candidate;
    const gitDir = path.join(repoDir, '.git');
    try {
      await fs.access(gitDir);
    } catch {
      continue;
    }

    const branchRes = await runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD'], {
      allowNonZero: true,
    });
    const branch = branchRes.exitCode === 0 ? branchRes.stdout.trim() : 'main';
    const { ahead, behind } = await getAheadBehind(repoDir, branch);

    const statusRes = await runGit(repoDir, ['status', '--porcelain=v1', '-uall'], {
      allowNonZero: true,
    });
    const statusLines = statusRes.stdout.split('\n').filter((line) => line.length >= 3);
    const changedCount = statusLines.length;
    const hasConflicts = statusLines.some(
      (line) => line[0] === 'U' || line[1] === 'U' || (line[0] === 'A' && line[1] === 'A')
    );

    const remoteRes = await runGit(repoDir, ['remote', 'get-url', 'origin'], {
      allowNonZero: true,
    });
    const rawRemote = remoteRes.exitCode === 0 ? remoteRes.stdout.trim() : '';
    const displayRemote = rawRemote.startsWith(remotesDir)
      ? `https://github.com/linuxcraft/${id}.git`
      : rawRemote;

    const logRes = await runGit(repoDir, ['log', '-1', '--format=%s%x1f%cr'], {
      allowNonZero: true,
    });
    const [lastCommitMessage = 'No commits yet', lastCommitTime = 'Just now'] =
      logRes.exitCode === 0 ? logRes.stdout.trim().split('\x1f') : [];

    summaries.push({
      id,
      name: id,
      displayPath: formatLinuxDisplayPath(repoDir, id),
      branch,
      ahead,
      behind,
      changedCount,
      hasRemote: Boolean(rawRemote),
      remoteUrl: displayRemote,
      lastCommitMessage,
      lastCommitTime,
      description: meta.descriptions[id] || 'Local Linux Git repository',
      isFavorite: Boolean(meta.favorites[id]),
      isExternal,
      hasConflicts,
    });
  }

  summaries.sort((a, b) => {
    if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) {
      return a.isFavorite ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
  return summaries;
}

export async function getRepoStatus(repoId: string): Promise<RepoStatusPayload> {
  await ensureWorkspaceReady();
  const meta = await readMeta();
  const repoDir = resolveRepoDir(repoId);

  // Current branch
  const branchRes = await runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD'], {
    allowNonZero: true,
  });
  const currentBranch = branchRes.exitCode === 0 ? branchRes.stdout.trim() : 'main';
  const { ahead, behind } = await getAheadBehind(repoDir, currentBranch);

  // Porcelain status
  const statusRes = await runGit(repoDir, ['status', '--porcelain=v1', '-uall']);
  const unstagedNumstat = await runGit(repoDir, ['diff', '--numstat'], { allowNonZero: true });
  const stagedNumstat = await runGit(repoDir, ['diff', '--cached', '--numstat'], { allowNonZero: true });

  const statsMap = new Map<string, { additions: number; deletions: number; isBinary: boolean }>();
  for (const raw of [unstagedNumstat.stdout, stagedNumstat.stdout]) {
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      const [addStr, delStr, ...rest] = line.split('\t');
      const filePath = rest.join('\t');
      if (!filePath) continue;
      const isBinary = addStr === '-' || delStr === '-';
      const prev = statsMap.get(filePath) || { additions: 0, deletions: 0, isBinary: false };
      statsMap.set(filePath, {
        additions: prev.additions + (isBinary ? 0 : parseInt(addStr, 10) || 0),
        deletions: prev.deletions + (isBinary ? 0 : parseInt(delStr, 10) || 0),
        isBinary: prev.isBinary || isBinary,
      });
    }
  }

  const files: ChangedFile[] = [];
  let hasConflicts = false;

  for (const line of statusRes.stdout.split('\n')) {
    if (line.length < 4) continue;
    const indexStatus = line[0];
    const workTreeStatus = line[1];
    let rawPath = line.slice(3);
    let oldPath: string | undefined;
    if (rawPath.includes(' -> ')) {
      const [from, to] = rawPath.split(' -> ');
      oldPath = from.replace(/^"|"$/g, '');
      rawPath = to.replace(/^"|"$/g, '');
    } else {
      rawPath = rawPath.replace(/^"|"$/g, '');
    }

    const status = mapPorcelainStatus(indexStatus, workTreeStatus);
    if (status === '!') hasConflicts = true;

    const staged = indexStatus !== ' ' && indexStatus !== '?';
    const unstaged = workTreeStatus !== ' ';
    const partiallyStaged = staged && unstaged && indexStatus !== '?';

    let stat = statsMap.get(rawPath) || { additions: 0, deletions: 0, isBinary: false };
    // Estimate line count for untracked files
    if (status === 'U') {
      try {
        const { absPath } = resolveRepoFile(repoDir, rawPath);
        const content = await fs.readFile(absPath, 'utf8');
        const lineCount = content === '' ? 0 : content.split('\n').length;
        stat = { additions: lineCount, deletions: 0, isBinary: content.includes('\0') };
      } catch {
        // ignore unreadable
      }
    }

    files.push({
      path: rawPath,
      oldPath,
      indexStatus,
      workTreeStatus,
      status,
      staged,
      unstaged,
      partiallyStaged,
      additions: stat.additions,
      deletions: stat.deletions,
      isBinary: stat.isBinary,
    });
  }

  // Branches
  const branchListRes = await runGit(
    repoDir,
    [
      'for-each-ref',
      '--sort=-committerdate',
      '--format=%(refname:short)%1f%(HEAD)%1f%(upstream:short)%1f%(objectname:short)%1f%(contents:subject)%1f%(committerdate:relative)%1f%(refname)',
      'refs/heads',
      'refs/remotes/origin',
    ],
    { allowNonZero: true }
  );

  const branches: BranchInfo[] = [];
  for (const line of branchListRes.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [name = '', headFlag = '', upstream = '', sha = '', subject = '', relDate = '', fullRef = ''] =
      line.split('\x1f');
    if (!name || name === 'origin/HEAD' || name === 'origin') continue;
    const isRemote = fullRef.startsWith('refs/remotes/');
    let bAhead = 0;
    let bBehind = 0;
    if (!isRemote && upstream) {
      const counts = await getAheadBehind(repoDir, name);
      bAhead = counts.ahead;
      bBehind = counts.behind;
    }
    branches.push({
      name,
      isCurrent: headFlag === '*',
      isRemote,
      upstream: upstream || null,
      ahead: bAhead,
      behind: bBehind,
      lastCommitSha: sha || '',
      lastCommitSubject: subject || '',
      lastCommitDate: relDate || '',
    });
  }

  // Stashes
  const stashRes = await runGit(
    repoDir,
    ['stash', 'list', '--format=%gd%x1f%gs%x1f%cr'],
    { allowNonZero: true }
  );
  const stashes: StashEntry[] = [];
  let sIdx = 0;
  for (const line of stashRes.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [ref, msg, relDate] = line.split('\x1f');
    const branchMatch = /(?:WIP on|On) ([^:]+):/.exec(msg || '');
    const filesRes = await runGit(repoDir, ['stash', 'show', '--name-only', ref], {
      allowNonZero: true,
    });
    stashes.push({
      index: sIdx++,
      ref,
      message: (msg || '').replace(/^(?:WIP on|On) [^:]+:\s*/, ''),
      branch: branchMatch ? branchMatch[1] : currentBranch,
      relativeDate: relDate || '',
      files: filesRes.stdout.split('\n').filter(Boolean),
    });
  }

  // Tags
  const tagRes = await runGit(repoDir, ['tag', '--sort=-creatordate'], { allowNonZero: true });
  const tags = tagRes.stdout.split('\n').filter(Boolean);

  // Git config
  const [userNameRes, userEmailRes, remoteRes, defaultBranchRes] = await Promise.all([
    runGit(repoDir, ['config', 'user.name'], { allowNonZero: true }),
    runGit(repoDir, ['config', 'user.email'], { allowNonZero: true }),
    runGit(repoDir, ['remote', 'get-url', 'origin'], { allowNonZero: true }),
    runGit(repoDir, ['config', 'init.defaultBranch'], { allowNonZero: true }),
  ]);

  const rawRemote = remoteRes.exitCode === 0 ? remoteRes.stdout.trim() : '';
  const displayRemote = rawRemote.startsWith(getRemotesDir())
    ? `https://github.com/linuxcraft/${repoId}.git`
    : rawRemote;

  // Last commit & undo availability
  const commits = await getCommitHistory(repoId, 2);
  const lastCommit = commits[0] || null;
  const canUndoLastCommit = Boolean(lastCommit && commits.length >= 1 && (ahead > 0 || !rawRemote));

  // Merge / Rebase / Cherry-pick operation state
  const mergeState = await detectMergeOperationState(repoDir);
  if (mergeState.conflictFiles.length > 0) {
    hasConflicts = true;
  }

  // Tracked files list (for file opener / editor)
  const lsRes = await runGit(repoDir, ['ls-files'], { allowNonZero: true });
  const trackedFiles = lsRes.stdout.split('\n').filter(Boolean);

  return {
    repo: {
      id: repoId,
      name: repoId,
      displayPath: formatLinuxDisplayPath(repoDir, repoId),
      branch: currentBranch,
      ahead,
      behind,
      changedCount: files.length,
      hasRemote: Boolean(rawRemote),
      remoteUrl: displayRemote,
      lastCommitMessage: lastCommit?.subject || 'No commits yet',
      lastCommitTime: lastCommit?.relativeDate || 'Just now',
      description: meta.descriptions[repoId] || 'Local Linux Git repository',
      isFavorite: Boolean(meta.favorites[repoId]),
      isExternal: Boolean(isElectronMode() && meta.externalRepos[repoId]),
      hasConflicts,
    },
    files,
    branches,
    stashes,
    tags,
    config: {
      userName: userNameRes.stdout.trim() || 'Elena Vance',
      userEmail: userEmailRes.stdout.trim() || 'elena@linuxcraft.dev',
      remoteUrl: displayRemote,
      defaultBranch: defaultBranchRes.stdout.trim() || 'main',
    },
    lastCommit,
    canUndoLastCommit,
    hasConflicts,
    mergeState,
    trackedFiles,
    lastFetchedAt: meta.lastFetched[repoId] || null,
  };
}

export async function getFileDiff(
  repoId: string,
  relPath: string,
  mode: 'unstaged' | 'staged' | 'combined' = 'combined',
  ignoreWhitespace = false
): Promise<FileDiff> {
  const repoDir = resolveRepoDir(repoId);
  const { absPath, normRel } = resolveRepoFile(repoDir, relPath);

  // Check if file is untracked
  const statusRes = await runGit(repoDir, ['status', '--porcelain=v1', '--', normRel]);
  const line = statusRes.stdout.split('\n').find((l) => l.length >= 3) || '';
  const indexCode = line[0] || ' ';
  const workCode = line[1] || ' ';
  const status = mapPorcelainStatus(indexCode, workCode);

  if (status === 'U') {
    const buf = await fs.readFile(absPath);
    const isBinary = buf.includes(0);
    if (isBinary) {
      return {
        path: normRel,
        status: 'U',
        isBinary: true,
        additions: 0,
        deletions: 0,
        hunks: [],
        fileHeader: '',
      };
    }
    const text = buf.toString('utf8').replace(/\r\n/g, '\n');
    if (text === '') {
      return {
        path: normRel,
        status: 'U',
        isBinary: false,
        additions: 0,
        deletions: 0,
        hunks: [],
        fileHeader: '',
        isEmptyNewFile: true,
      };
    }
    const rawLines = text.split('\n');
    if (rawLines[rawLines.length - 1] === '') rawLines.pop();
    const diffLines: DiffLine[] = rawLines.map((content, idx) => ({
      type: 'add',
      content,
      oldLineNumber: null,
      newLineNumber: idx + 1,
    }));
    const header = `@@ -0,0 +1,${diffLines.length} @@`;
    return {
      path: normRel,
      status: 'U',
      isBinary: false,
      additions: diffLines.length,
      deletions: 0,
      fileHeader: `diff --git a/${normRel} b/${normRel}\nnew file mode 100644\n--- /dev/null\n+++ b/${normRel}\n`,
      hunks: [
        {
          id: 'hunk-0-new',
          header,
          oldStart: 0,
          oldLines: 0,
          newStart: 1,
          newLines: diffLines.length,
          lines: diffLines,
          rawPatch: `${header}\n${rawLines.map((l) => `+${l}`).join('\n')}\n`,
        },
      ],
    };
  }

  const wsFlags = ignoreWhitespace ? ['-w'] : [];
  let args: string[];
  if (mode === 'staged') {
    args = ['diff', '--cached', '--no-color', '-U3', ...wsFlags, '--', normRel];
  } else if (mode === 'unstaged') {
    args = ['diff', '--no-color', '-U3', ...wsFlags, '--', normRel];
  } else {
    // Prefer unstaged if present, otherwise staged, or HEAD diff
    const hasHead = (await runGit(repoDir, ['rev-parse', '--verify', 'HEAD'], { allowNonZero: true })).exitCode === 0;
    if (hasHead) {
      args = ['diff', 'HEAD', '--no-color', '-U3', ...wsFlags, '--', normRel];
    } else {
      args = ['diff', '--cached', '--no-color', '-U3', ...wsFlags, '--', normRel];
    }
  }

  const diffRes = await runGit(repoDir, args, { allowNonZero: true });
  return parseUnifiedDiff(diffRes.stdout, normRel, status);
}

export async function stageFiles(repoId: string, paths: string[] | 'all'): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  if (paths === 'all') {
    await runGit(repoDir, ['add', '-A'], { logRepoId: repoId });
    return;
  }
  const safePaths = paths.map((p) => resolveRepoFile(repoDir, p).normRel);
  if (safePaths.length === 0) return;
  await runGit(repoDir, ['add', '--', ...safePaths], { logRepoId: repoId });
}

export async function unstageFiles(repoId: string, paths: string[] | 'all'): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const hasHead = (await runGit(repoDir, ['rev-parse', '--verify', 'HEAD'], { allowNonZero: true })).exitCode === 0;
  if (paths === 'all') {
    if (hasHead) {
      await runGit(repoDir, ['reset', 'HEAD'], { logRepoId: repoId });
    } else {
      await runGit(repoDir, ['rm', '--cached', '-r', '.'], { logRepoId: repoId, allowNonZero: true });
    }
    return;
  }
  const safePaths = paths.map((p) => resolveRepoFile(repoDir, p).normRel);
  if (safePaths.length === 0) return;
  if (hasHead) {
    await runGit(repoDir, ['reset', 'HEAD', '--', ...safePaths], { logRepoId: repoId });
  } else {
    await runGit(repoDir, ['rm', '--cached', '--', ...safePaths], { logRepoId: repoId });
  }
}

export async function applyHunkAction(
  repoId: string,
  action: 'stage' | 'unstage' | 'discard',
  fileHeader: string,
  hunkPatch: string
): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  if (!fileHeader.includes('--- ') || !hunkPatch.startsWith('@@ ')) {
    throw new Error('Invalid diff hunk patch.');
  }
  // Validate every target file path referenced in the patch header stays inside repoDir
  for (const line of fileHeader.split('\n')) {
    if (line.startsWith('--- ') || line.startsWith('+++ ')) {
      const rawTarget = line.slice(4).trim().split('\t')[0];
      if (rawTarget === '/dev/null') continue;
      const stripped = rawTarget.replace(/^[ab]\//, '');
      resolveRepoFile(repoDir, stripped);
    }
  }
  const fullPatch = `${fileHeader}${hunkPatch}`;
  if (action === 'stage') {
    await runGitWithStdin(repoDir, ['apply', '--cached', '--unidiff-zero', '-'], fullPatch, repoId);
  } else if (action === 'unstage') {
    await runGitWithStdin(repoDir, ['apply', '--cached', '-R', '--unidiff-zero', '-'], fullPatch, repoId);
  } else {
    await runGitWithStdin(repoDir, ['apply', '-R', '--unidiff-zero', '-'], fullPatch, repoId);
  }
}

export async function discardFileChanges(repoId: string, relPath: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const { absPath, normRel } = resolveRepoFile(repoDir, relPath);
  const statusRes = await runGit(repoDir, ['status', '--porcelain=v1', '--', normRel]);
  const line = statusRes.stdout.trim();
  if (line.startsWith('??')) {
    await fs.rm(absPath, { force: true });
    recordCommandLog(repoId, ['clean', '-f', '--', normRel], `Removed untracked file ${normRel}`, 0, 2);
    return;
  }
  const hasHead = (await runGit(repoDir, ['rev-parse', '--verify', 'HEAD'], { allowNonZero: true })).exitCode === 0;
  if (hasHead) {
    await runGit(repoDir, ['checkout', 'HEAD', '--', normRel], { logRepoId: repoId });
  } else {
    await runGit(repoDir, ['rm', '--cached', '-f', '--', normRel], { logRepoId: repoId, allowNonZero: true });
    await fs.rm(absPath, { force: true });
  }
}

export async function createCommit(
  repoId: string,
  summary: string,
  description: string,
  options?: { amend?: boolean; signoff?: boolean }
): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const cleanSummary = summary.trim();
  if (!cleanSummary) {
    throw new Error('Commit summary is required.');
  }
  const args = ['commit'];
  if (options?.amend) args.push('--amend');
  if (options?.signoff) args.push('--signoff');
  args.push('-m', cleanSummary);
  if (description.trim()) {
    args.push('-m', description.trim());
  }
  await runGit(repoDir, args, { logRepoId: repoId });
}

export async function undoLastCommit(repoId: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const countRes = await runGit(repoDir, ['rev-list', '--count', 'HEAD'], { allowNonZero: true });
  const count = parseInt(countRes.stdout.trim() || '0', 10);
  if (count <= 1) {
    throw new Error('Cannot undo the initial repository commit.');
  }
  await runGit(repoDir, ['reset', '--soft', 'HEAD~1'], { logRepoId: repoId });
}

export async function getCommitHistory(
  repoId: string,
  limit = 60,
  allBranches = false
): Promise<CommitEntry[]> {
  const repoDir = resolveRepoDir(repoId);
  const hasHead = (await runGit(repoDir, ['rev-parse', '--verify', 'HEAD'], { allowNonZero: true })).exitCode === 0;
  if (!hasHead) return [];

  // Determine unpushed commit SHAs
  const unpushedSet = new Set<string>();
  const unpushedRes = await runGit(repoDir, ['rev-list', '@{upstream}..HEAD'], { allowNonZero: true });
  if (unpushedRes.exitCode === 0) {
    for (const sha of unpushedRes.stdout.split('\n').filter(Boolean)) {
      unpushedSet.add(sha.trim());
    }
  }

  const fmt = '%H%x1f%h%x1f%s%x1f%b%x1f%an%x1f%ae%x1f%aI%x1f%cr%x1f%D%x1f%P%x1e';
  const args = ['log'];
  if (allBranches) {
    args.push('--all', '--topo-order');
  }
  args.push('-n', String(Math.min(limit, 200)), `--format=${fmt}`);
  const res = await runGit(repoDir, args);

  const commits: CommitEntry[] = [];
  for (const record of res.stdout.split('\x1e')) {
    const trimmed = record.trim();
    if (!trimmed) continue;
    const [sha, shortSha, subject, body, authorName, authorEmail, dateIso, relativeDate, rawRefs, rawParents] =
      trimmed.split('\x1f');
    const refs = (rawRefs || '')
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    commits.push({
      sha,
      shortSha,
      subject,
      body: (body || '').trim(),
      authorName,
      authorEmail,
      dateIso,
      relativeDate,
      refs,
      isUnpushed: unpushedSet.has(sha),
      parents: (rawParents || '').split(' ').filter(Boolean),
    });
  }
  return commits;
}

export async function getCommitDetail(repoId: string, sha: string): Promise<CommitDetail> {
  const repoDir = resolveRepoDir(repoId);
  const safeSha = validateSha(sha);

  const fmt = '%H%x1f%h%x1f%s%x1f%b%x1f%an%x1f%ae%x1f%aI%x1f%cr%x1f%D%x1f%P';
  const infoRes = await runGit(repoDir, ['show', '-s', `--format=${fmt}`, safeSha]);
  const [fullSha, shortSha, subject, body, authorName, authorEmail, dateIso, relativeDate, rawRefs, rawParents] =
    infoRes.stdout.trim().split('\x1f');

  const statusRes = await runGit(repoDir, ['show', '--name-status', '--format=', safeSha]);
  const numstatRes = await runGit(repoDir, ['show', '--numstat', '--format=', safeSha]);

  const numMap = new Map<string, { additions: number; deletions: number }>();
  let totalAdd = 0;
  let totalDel = 0;
  for (const line of numstatRes.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [a, d, ...rest] = line.split('\t');
    const fp = rest.join('\t');
    const additions = a === '-' ? 0 : parseInt(a, 10) || 0;
    const deletions = d === '-' ? 0 : parseInt(d, 10) || 0;
    totalAdd += additions;
    totalDel += deletions;
    numMap.set(fp, { additions, deletions });
  }

  const files: CommitDetail['files'] = [];
  for (const line of statusRes.stdout.split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    const code = (parts[0]?.[0] || 'M') as FileStatusCode;
    const fp = parts.length >= 3 ? parts[2] : parts[1];
    if (!fp) continue;
    const nums = numMap.get(fp) || { additions: 0, deletions: 0 };
    files.push({
      path: fp,
      status: ['M', 'A', 'D', 'R', 'C'].includes(code) ? code : 'M',
      additions: nums.additions,
      deletions: nums.deletions,
    });
  }

  return {
    sha: fullSha,
    shortSha,
    subject,
    body: (body || '').trim(),
    authorName,
    authorEmail,
    dateIso,
    relativeDate,
    refs: (rawRefs || '')
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean),
    isUnpushed: false,
    parents: (rawParents || '').split(' ').filter(Boolean),
    files,
    stats: {
      filesChanged: files.length,
      additions: totalAdd,
      deletions: totalDel,
    },
  };
}

export async function getCommitFileDiff(repoId: string, sha: string, relPath: string): Promise<FileDiff> {
  const repoDir = resolveRepoDir(repoId);
  const safeSha = validateSha(sha);
  const { normRel } = resolveRepoFile(repoDir, relPath);
  const res = await runGit(repoDir, ['show', '--no-color', '--format=', '-U3', safeSha, '--', normRel]);
  return parseUnifiedDiff(res.stdout, normRel, 'M');
}

export async function switchBranch(repoId: string, branchName: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const safeName = validateRefName(branchName, 'branch');
  if (safeName.startsWith('origin/')) {
    const localName = safeName.slice('origin/'.length);
    validateRefName(localName, 'branch');
    const exists = (await runGit(repoDir, ['rev-parse', '--verify', `refs/heads/${localName}`], { allowNonZero: true })).exitCode === 0;
    if (exists) {
      await runGit(repoDir, ['checkout', localName], { logRepoId: repoId });
    } else {
      await runGit(repoDir, ['checkout', '-b', localName, '--track', safeName], { logRepoId: repoId });
    }
    return;
  }
  await runGit(repoDir, ['checkout', safeName], { logRepoId: repoId });
}

export async function createBranch(repoId: string, branchName: string, baseRef?: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const safeName = validateRefName(branchName, 'branch');
  const args = ['checkout', '-b', safeName];
  if (baseRef && baseRef.trim()) {
    args.push(validateRefName(baseRef.trim(), 'base ref'));
  }
  await runGit(repoDir, args, { logRepoId: repoId });
}

export async function deleteBranch(repoId: string, branchName: string, force = false): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const safeName = validateRefName(branchName, 'branch');
  await runGit(repoDir, ['branch', force ? '-D' : '-d', safeName], { logRepoId: repoId });
}

export async function mergeBranch(repoId: string, sourceBranch: string): Promise<string> {
  const repoDir = resolveRepoDir(repoId);
  const safeName = validateRefName(sourceBranch, 'branch');
  const res = await runGit(repoDir, ['merge', safeName], { logRepoId: repoId, allowNonZero: true });
  if (res.exitCode !== 0) {
    const combined = `${res.stdout}\n${res.stderr}`;
    if (combined.includes('CONFLICT') || combined.includes('Automatic merge failed')) {
      return `Merge paused with conflicts — resolve them in the 3-way Conflict Resolver.`;
    }
    throw new Error(res.stderr.trim() || res.stdout.trim() || `Merge ${safeName} failed.`);
  }
  return res.stdout.trim() || `Merged ${safeName}`;
}

export async function rebaseBranch(repoId: string, ontoBranch: string): Promise<string> {
  const repoDir = resolveRepoDir(repoId);
  const safeName = validateRefName(ontoBranch, 'branch');
  const res = await runGit(repoDir, ['rebase', safeName], { logRepoId: repoId, allowNonZero: true });
  if (res.exitCode !== 0) {
    const combined = `${res.stdout}\n${res.stderr}`;
    if (combined.includes('CONFLICT') || combined.includes('could not apply')) {
      return `Rebase paused with conflicts — resolve them in the 3-way Conflict Resolver.`;
    }
    throw new Error(res.stderr.trim() || res.stdout.trim() || `Rebase onto ${safeName} failed.`);
  }
  return res.stdout.trim() || `Rebased onto ${safeName}`;
}

export async function fetchOrigin(repoId: string): Promise<string> {
  const repoDir = resolveRepoDir(repoId);
  const res = await runGit(repoDir, ['fetch', '--all', '--prune'], { logRepoId: repoId });
  const meta = await readMeta();
  meta.lastFetched[repoId] = new Date().toISOString();
  await writeMeta(meta);
  return res.stdout.trim() || res.stderr.trim() || 'Fetched latest refs from origin';
}

export async function pullOrigin(repoId: string): Promise<string> {
  const repoDir = resolveRepoDir(repoId);
  const res = await runGit(repoDir, ['pull', '--ff-only'], { logRepoId: repoId, allowNonZero: true });
  if (res.exitCode !== 0) {
    const mergePull = await runGit(repoDir, ['pull', '--no-rebase'], { logRepoId: repoId });
    return mergePull.stdout.trim() || 'Pulled from origin';
  }
  return res.stdout.trim() || 'Already up to date';
}

export async function pushOrigin(repoId: string): Promise<string> {
  const repoDir = resolveRepoDir(repoId);
  const branchRes = await runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const branch = validateRefName(branchRes.stdout.trim(), 'branch');
  const res = await runGit(repoDir, ['push', '-u', 'origin', branch], { logRepoId: repoId });
  return res.stderr.trim() || res.stdout.trim() || `Pushed ${branch} to origin`;
}

export async function stashChanges(repoId: string, message?: string, includeUntracked = true): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const args = ['stash', 'push'];
  if (includeUntracked) args.push('-u');
  if (message && message.trim()) {
    args.push('-m', message.trim().slice(0, 120));
  }
  await runGit(repoDir, args, { logRepoId: repoId });
}

export async function stashAction(repoId: string, index: number, action: 'pop' | 'apply' | 'drop'): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  if (!Number.isInteger(index) || index < 0 || index > 200) {
    throw new Error('Invalid stash index.');
  }
  await runGit(repoDir, ['stash', action, `stash@{${index}}`], { logRepoId: repoId });
}

export async function getStashDiff(repoId: string, index: number): Promise<FileDiff[]> {
  const repoDir = resolveRepoDir(repoId);
  if (!Number.isInteger(index) || index < 0 || index > 200) {
    throw new Error('Invalid stash index.');
  }
  const filesRes = await runGit(repoDir, ['stash', 'show', '--name-only', `stash@{${index}}`], {
    allowNonZero: true,
  });
  const fileNames = filesRes.stdout.split('\n').filter(Boolean);
  const diffs: FileDiff[] = [];
  for (const f of fileNames) {
    const raw = await runGit(repoDir, ['stash', 'show', '-p', '--no-color', `stash@{${index}}`, '--', f], {
      allowNonZero: true,
    });
    diffs.push(parseUnifiedDiff(raw.stdout, f, 'M'));
  }
  return diffs;
}

export async function revertCommit(repoId: string, sha: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const safeSha = validateSha(sha);
  await runGit(repoDir, ['revert', '--no-edit', safeSha], { logRepoId: repoId });
}

export async function cherryPickCommit(repoId: string, sha: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const safeSha = validateSha(sha);
  await runGit(repoDir, ['cherry-pick', safeSha], { logRepoId: repoId });
}

export async function createTag(repoId: string, tagName: string, targetSha?: string, message?: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const safeTag = validateRefName(tagName, 'tag');
  const args = ['tag'];
  if (message && message.trim()) {
    args.push('-a', safeTag, '-m', message.trim());
  } else {
    args.push(safeTag);
  }
  if (targetSha) {
    args.push(validateSha(targetSha));
  }
  await runGit(repoDir, args, { logRepoId: repoId });
}

export async function readRepoFile(repoId: string, relPath: string): Promise<string> {
  const repoDir = resolveRepoDir(repoId);
  const { absPath } = resolveRepoFile(repoDir, relPath);
  return fs.readFile(absPath, 'utf8');
}

export async function writeRepoFile(repoId: string, relPath: string, content: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const { absPath } = resolveRepoFile(repoDir, relPath);
  if (typeof content !== 'string' || content.length > 2 * 1024 * 1024) {
    throw new Error('File content is too large (max 2MB).');
  }
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, content, 'utf8');
}

export async function updateRepoConfig(
  repoId: string,
  payload: { userName?: string; userEmail?: string; description?: string; remoteUrl?: string }
): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  if (payload.userName && payload.userName.trim()) {
    await runGit(repoDir, ['config', 'user.name', payload.userName.trim().slice(0, 80)], {
      logRepoId: repoId,
    });
  }
  if (payload.userEmail && payload.userEmail.trim()) {
    await runGit(repoDir, ['config', 'user.email', payload.userEmail.trim().slice(0, 120)], {
      logRepoId: repoId,
    });
  }
  if (typeof payload.remoteUrl === 'string' && payload.remoteUrl.trim()) {
    const safeRemote = validateCloneUrl(payload.remoteUrl);
    const hasOrigin =
      (await runGit(repoDir, ['remote', 'get-url', 'origin'], { allowNonZero: true })).exitCode === 0;
    if (hasOrigin) {
      await runGit(repoDir, ['remote', 'set-url', 'origin', safeRemote], { logRepoId: repoId });
    } else {
      await runGit(repoDir, ['remote', 'add', 'origin', safeRemote], { logRepoId: repoId });
    }
  }
  if (typeof payload.description === 'string') {
    const meta = await readMeta();
    meta.descriptions[repoId] = payload.description.trim().slice(0, 240);
    await writeMeta(meta);
  }
}

const GITIGNORE_TEMPLATES: Record<string, string> = {
  None: '',
  Rust: `/target/\nCargo.lock\n*.rs.bk\n`,
  'C / Linux Kernel': `*.o\n*.ko\n*.mod.c\n*.order\n*.symvers\nbuild/\n`,
  'Node / TypeScript': `node_modules/\ndist/\n.env\n.env.local\n*.log\n`,
  Python: `__pycache__/\n*.py[cod]\n.venv/\ndist/\n`,
  Go: `*.exe\n*.test\n*.out\nvendor/\n`,
};

const LICENSE_TEMPLATES: Record<string, string> = {
  None: '',
  MIT: `MIT License\n\nCopyright (c) ${new Date().getFullYear()} LinuxCraft Contributors\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n`,
  'GPL-3.0': `GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n\nThis program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation.\n`,
  'Apache-2.0': `Apache License\nVersion 2.0, January 2004\nhttp://www.apache.org/licenses/\n`,
};

export async function createNewRepository(payload: {
  name: string;
  description?: string;
  initReadme?: boolean;
  gitignore?: string;
  license?: string;
  defaultBranch?: string;
}): Promise<RepoSummary> {
  await ensureWorkspaceReady();
  const id = validateRepoId(payload.name.trim());
  const repoDir = resolveRepoDir(id);
  const bareDir = path.join(getRemotesDir(), `${id}.git`);

  try {
    await fs.access(repoDir);
    throw new Error(`A repository named "${id}" already exists in ~/projects.`);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
  }

  const branch = validateRefName(payload.defaultBranch?.trim() || 'main', 'branch');
  await fs.mkdir(repoDir, { recursive: true });
  await fs.mkdir(bareDir, { recursive: true });

  await runGit(bareDir, ['init', '--bare', '-b', branch]);
  await runGit(repoDir, ['init', '-b', branch], { logRepoId: id });
  await runGit(repoDir, ['config', 'user.name', 'Elena Vance']);
  await runGit(repoDir, ['config', 'user.email', 'elena@linuxcraft.dev']);
  await runGit(repoDir, ['remote', 'add', 'origin', bareDir]);

  let hasFiles = false;
  if (payload.initReadme !== false) {
    await fs.writeFile(
      path.join(repoDir, 'README.md'),
      `# ${id}\n\n${payload.description?.trim() || 'Created with GitDesk for Linux.'}\n`,
      'utf8'
    );
    hasFiles = true;
  }

  const gi = GITIGNORE_TEMPLATES[payload.gitignore || 'None'] || '';
  if (gi) {
    await fs.writeFile(path.join(repoDir, '.gitignore'), gi, 'utf8');
    hasFiles = true;
  }

  const lic = LICENSE_TEMPLATES[payload.license || 'None'] || '';
  if (lic) {
    await fs.writeFile(path.join(repoDir, 'LICENSE'), lic, 'utf8');
    hasFiles = true;
  }

  if (hasFiles) {
    await runGit(repoDir, ['add', '.'], { logRepoId: id });
    await runGit(repoDir, ['commit', '-m', 'Initial commit'], { logRepoId: id });
    await runGit(repoDir, ['push', '-u', 'origin', branch], { logRepoId: id });
  }

  const meta = await readMeta();
  meta.descriptions[id] = payload.description?.trim() || 'Local Linux Git repository';
  meta.lastFetched[id] = new Date().toISOString();
  await writeMeta(meta);

  const list = await listRepositories();
  const created = list.find((r) => r.id === id);
  if (!created) throw new Error('Failed to load newly created repository.');
  return created;
}

export async function cloneRepository(url: string, folderName?: string): Promise<RepoSummary> {
  await ensureWorkspaceReady();
  const safeUrl = validateCloneUrl(url);
  const pathPart = safeUrl.includes('://')
    ? new URL(safeUrl).pathname
    : safeUrl.slice(safeUrl.indexOf(':') + 1);
  const inferredName =
    folderName?.trim() ||
    pathPart
      .split('/')
      .filter(Boolean)
      .pop()
      ?.replace(/\.git$/i, '') ||
    'cloned-repo';
  const id = validateRepoId(inferredName);
  const targetDir = resolveRepoDir(id);

  try {
    await fs.access(targetDir);
    throw new Error(`A repository named "${id}" already exists in ~/projects.`);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
  }

  await runGit(
    getReposDir(),
    ['clone', '--depth', '40', '-c', 'core.hooksPath=/dev/null', '--', safeUrl, targetDir],
    { logRepoId: id }
  );
  await runGit(targetDir, ['config', 'user.name', 'Elena Vance']);
  await runGit(targetDir, ['config', 'user.email', 'elena@linuxcraft.dev']);

  const meta = await readMeta();
  meta.descriptions[id] = `Cloned from ${safeUrl}`;
  meta.lastFetched[id] = new Date().toISOString();
  await writeMeta(meta);

  const list = await listRepositories();
  const cloned = list.find((r) => r.id === id);
  if (!cloned) throw new Error('Failed to load cloned repository.');
  return cloned;
}

export async function simulateUpstreamCommit(repoId: string): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const remoteRes = await runGit(repoDir, ['remote', 'get-url', 'origin'], { allowNonZero: true });
  const rawRemote = remoteRes.stdout.trim();
  if (!rawRemote.startsWith(getRemotesDir())) {
    throw new Error('Upstream simulation is only available on local workspace repositories.');
  }
  const branchRes = await runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const branch = validateRefName(branchRes.stdout.trim(), 'branch');

  const workspaceRoot = getWorkspaceRoot();
  const tmpDir = path.join(workspaceRoot, `.tmp-sim-${Date.now()}`);
  try {
    await runGit(workspaceRoot, ['clone', '-b', branch, rawRemote, tmpDir]);
    await runGit(tmpDir, ['config', 'user.name', 'Linus Maintainer']);
    await runGit(tmpDir, ['config', 'user.email', 'maintainer@linuxcraft.dev']);
    const stamp = new Date().toISOString().slice(11, 19);
    await fs.appendFile(
      path.join(tmpDir, 'UPSTREAM_NOTES.md'),
      `- Upstream sync note recorded at ${stamp} UTC on branch \`${branch}\`\n`,
      'utf8'
    );
    await runGit(tmpDir, ['add', 'UPSTREAM_NOTES.md']);
    await runGit(tmpDir, ['commit', '-m', `Upstream update on ${branch} (${stamp} UTC)`]);
    await runGit(tmpDir, ['push', 'origin', branch]);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (quote) throw new Error('Unclosed quote in command.');
  if (current.length > 0) tokens.push(current);
  return tokens;
}

export async function runSafeGitConsoleCommand(
  repoId: string,
  rawCommand: string
): Promise<{ output: string; exitCode: number; command: string }> {
  const repoDir = resolveRepoDir(repoId);
  const trimmed = rawCommand.trim();
  if (!trimmed) throw new Error('Enter a git command.');
  if (/[;&|`$<>\\]/.test(trimmed)) {
    throw new Error('Shell operators (;, |, &, `, $, <, >) are disabled in the Git Console.');
  }
  const tokens = tokenizeCommand(trimmed);
  const args = tokens[0] === 'git' ? tokens.slice(1) : tokens;
  if (args.length === 0) throw new Error('Specify a git subcommand (e.g. git status).');

  const subcmd = args[0];
  if (!SAFE_CONSOLE_SUBCOMMANDS.has(subcmd)) {
    throw new Error(
      `Subcommand "${subcmd}" is not permitted in the sandboxed console. Try: status, log, branch, diff, show, tag, stash, blame, reflog.`
    );
  }
  if (subcmd === 'remote') {
    const allowedRemoteArgs = new Set(['-v', '--verbose', 'show', 'get-url']);
    if (args.length > 1 && !allowedRemoteArgs.has(args[1])) {
      throw new Error('Only read-only git remote commands (-v, show, get-url) are allowed in the console.');
    }
  }
  for (const arg of args) {
    if (arg.startsWith('ext::') || arg.startsWith('file://') || arg.includes('..')) {
      throw new Error(`Argument "${arg}" is blocked for workspace safety.`);
    }
    for (const blocked of BLOCKED_GIT_FLAGS) {
      if (arg === blocked || arg.startsWith(`${blocked}=`)) {
        throw new Error(`Flag "${arg}" is blocked for workspace safety.`);
      }
    }
  }

  const res = await runGit(repoDir, args, { logRepoId: repoId, allowNonZero: true });
  return {
    output: [res.stdout, res.stderr].filter(Boolean).join('\n').trim() || '(no output)',
    exitCode: res.exitCode,
    command: `git ${args.join(' ')}`,
  };
}

// =========================================================================
// v2.0 FEATURES: Remove Repo, Favorites, VS Code, Conflicts, Worktrees,
// Reflog & Safety, Commit Compare, and Linux Diagnostics
// =========================================================================

export async function toggleRepoFavorite(repoId: string): Promise<{ isFavorite: boolean }> {
  const cleanId = validateRepoId(repoId);
  const meta = await readMeta();
  const next = !meta.favorites[cleanId];
  meta.favorites[cleanId] = next;
  await writeMeta(meta);
  return { isFavorite: next };
}

export async function removeRepository(
  repoId: string,
  deleteFiles = false
): Promise<{ removedId: string; deletedFromDisk: boolean }> {
  const cleanId = validateRepoId(repoId);
  const meta = await readMeta();

  // Case 1: External local repository registered via Electron — NEVER delete user's files on disk
  if (meta.externalRepos[cleanId]) {
    delete meta.externalRepos[cleanId];
    delete meta.descriptions[cleanId];
    delete meta.lastFetched[cleanId];
    delete meta.favorites[cleanId];
    externalRepoPaths.delete(cleanId);
    await writeMeta(meta);
    return { removedId: cleanId, deletedFromDisk: false };
  }

  // Case 2: Workspace-managed repository inside getReposDir()
  const reposDir = getReposDir();
  const resolved = path.resolve(reposDir, cleanId);
  if (!resolved.startsWith(reposDir + path.sep)) {
    throw new Error('Repository path escapes workspace boundary.');
  }

  if (deleteFiles) {
    await fs.rm(resolved, { recursive: true, force: true });
    const bareDir = path.resolve(getRemotesDir(), `${cleanId}.git`);
    if (bareDir.startsWith(getRemotesDir() + path.sep)) {
      await fs.rm(bareDir, { recursive: true, force: true });
    }
    const wtRoot = path.resolve(getWorkspaceRoot(), 'worktrees', cleanId);
    if (wtRoot.startsWith(path.resolve(getWorkspaceRoot(), 'worktrees') + path.sep)) {
      await fs.rm(wtRoot, { recursive: true, force: true });
    }
    delete meta.descriptions[cleanId];
    delete meta.lastFetched[cleanId];
    delete meta.favorites[cleanId];
    delete meta.hiddenRepos[cleanId];
    await writeMeta(meta);
    return { removedId: cleanId, deletedFromDisk: true };
  }

  // Soft remove from GitDesk list without deleting files
  meta.hiddenRepos[cleanId] = true;
  delete meta.favorites[cleanId];
  await writeMeta(meta);
  return { removedId: cleanId, deletedFromDisk: false };
}

const VSCODE_BINARIES = ['code', 'codium', 'code-insiders'] as const;

export async function findVSCodeBinary(): Promise<string | null> {
  for (const bin of VSCODE_BINARIES) {
    try {
      const { stdout } = await execFileAsync('which', [bin], { timeout: 2000 });
      if (stdout.trim()) return bin;
    } catch {
      // try next binary
    }
  }
  return null;
}

export async function openRepositoryInVSCode(
  repoId: string
): Promise<{ ok: boolean; binary: string | null; command: string; message: string }> {
  const dir = await getVerifiedRepoFolderPath(repoId);
  const displayPath = formatLinuxDisplayPath(dir, repoId);
  const bin = await findVSCodeBinary();
  if (!bin) {
    return {
      ok: false,
      binary: null,
      command: `code "${dir}"`,
      message: `VS Code CLI ("code" or "codium") was not found in PATH. Run: code "${displayPath}"`,
    };
  }
  const child = spawn(bin, [dir], {
    detached: true,
    stdio: 'ignore',
    shell: false,
  });
  child.unref();
  return {
    ok: true,
    binary: bin,
    command: `${bin} "${displayPath}"`,
    message: `Opened ${repoId} in ${bin === 'codium' ? 'VSCodium' : 'VS Code'}`,
  };
}

async function detectMergeOperationState(repoDir: string): Promise<MergeOperationState> {
  const gitDirRes = await runGit(repoDir, ['rev-parse', '--git-dir'], { allowNonZero: true });
  const rawGitDir = gitDirRes.stdout.trim() || '.git';
  const gitDir = path.isAbsolute(rawGitDir) ? rawGitDir : path.resolve(repoDir, rawGitDir);

  const exists = async (name: string) => {
    try {
      await fs.access(path.join(gitDir, name));
      return true;
    } catch {
      return false;
    }
  };

  const [inMerge, inRebaseMerge, inRebaseApply, inCherryPick, unmergedRes] = await Promise.all([
    exists('MERGE_HEAD'),
    exists('rebase-merge'),
    exists('rebase-apply'),
    exists('CHERRY_PICK_HEAD'),
    runGit(repoDir, ['diff', '--name-only', '--diff-filter=U'], { allowNonZero: true }),
  ]);

  const conflictFiles = unmergedRes.stdout
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    inMerge,
    inRebase: inRebaseMerge || inRebaseApply,
    inCherryPick,
    conflictFiles,
  };
}

function parseConflictBlocks(rawContent: string): ConflictBlock[] {
  const lines = rawContent.replace(/\r\n/g, '\n').split('\n');
  const blocks: ConflictBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    if (lines[i].startsWith('<<<<<<<')) {
      const startLine = i;
      const currentLabel = lines[i].slice(7).trim() || 'Current (HEAD)';
      const currentLines: string[] = [];
      const baseLines: string[] = [];
      const incomingLines: string[] = [];
      let state: 'current' | 'base' | 'incoming' = 'current';
      let incomingLabel = 'Incoming';
      i++;

      while (i < lines.length) {
        const line = lines[i];
        if (line.startsWith('|||||||')) {
          state = 'base';
        } else if (line.startsWith('=======')) {
          state = 'incoming';
        } else if (line.startsWith('>>>>>>>')) {
          incomingLabel = line.slice(7).trim() || 'Incoming';
          blocks.push({
            id: `conflict-${blocks.length}-${startLine}`,
            startLine,
            endLine: i,
            currentLabel,
            incomingLabel,
            baseContent: baseLines.join('\n'),
            currentContent: currentLines.join('\n'),
            incomingContent: incomingLines.join('\n'),
          });
          break;
        } else if (state === 'current') {
          currentLines.push(line);
        } else if (state === 'base') {
          baseLines.push(line);
        } else {
          incomingLines.push(line);
        }
        i++;
      }
    }
    i++;
  }

  return blocks;
}

export async function getConflictFileDetail(
  repoId: string,
  relPath: string
): Promise<ConflictFileDetail> {
  const repoDir = resolveRepoDir(repoId);
  const { absPath, normRel } = resolveRepoFile(repoDir, relPath);
  const rawContent = await fs.readFile(absPath, 'utf8');

  const [baseRes, currentRes, incomingRes] = await Promise.all([
    runGit(repoDir, ['show', `:1:${normRel}`], { allowNonZero: true }),
    runGit(repoDir, ['show', `:2:${normRel}`], { allowNonZero: true }),
    runGit(repoDir, ['show', `:3:${normRel}`], { allowNonZero: true }),
  ]);

  return {
    path: normRel,
    rawContent,
    baseFileContent: baseRes.exitCode === 0 ? baseRes.stdout : '',
    currentFileContent: currentRes.exitCode === 0 ? currentRes.stdout : '',
    incomingFileContent: incomingRes.exitCode === 0 ? incomingRes.stdout : '',
    blocks: parseConflictBlocks(rawContent),
  };
}

export async function resolveConflictFile(
  repoId: string,
  relPath: string,
  resolvedContent: string,
  markStaged = true
): Promise<void> {
  await writeRepoFile(repoId, relPath, resolvedContent);
  if (markStaged) {
    await stageFiles(repoId, [relPath]);
  }
}

export async function runMergeStateAction(
  repoId: string,
  action: 'continue' | 'abort'
): Promise<string> {
  const repoDir = resolveRepoDir(repoId);
  const state = await detectMergeOperationState(repoDir);

  if (state.inRebase) {
    const args = action === 'continue' ? ['rebase', '--continue'] : ['rebase', '--abort'];
    await runGit(repoDir, args, { logRepoId: repoId, env: { GIT_EDITOR: 'true' } });
    return action === 'continue' ? 'Continued rebase' : 'Aborted rebase';
  }
  if (state.inCherryPick) {
    const args = action === 'continue' ? ['cherry-pick', '--continue'] : ['cherry-pick', '--abort'];
    await runGit(repoDir, args, { logRepoId: repoId, env: { GIT_EDITOR: 'true' } });
    return action === 'continue' ? 'Continued cherry-pick' : 'Aborted cherry-pick';
  }
  if (state.inMerge) {
    if (action === 'abort') {
      await runGit(repoDir, ['merge', '--abort'], { logRepoId: repoId });
      return 'Aborted merge';
    }
    await runGit(repoDir, ['commit', '--no-edit'], {
      logRepoId: repoId,
      env: { GIT_EDITOR: 'true' },
    });
    return 'Completed merge commit';
  }
  throw new Error('No active merge, rebase, or cherry-pick operation is in progress.');
}

export async function compareCommits(
  repoId: string,
  baseSha: string,
  headSha: string
): Promise<CommitCompareResult> {
  const repoDir = resolveRepoDir(repoId);
  const safeBase = validateSha(baseSha);
  const safeHead = validateSha(headSha);

  const [statusRes, numstatRes] = await Promise.all([
    runGit(repoDir, ['diff', '--name-status', safeBase, safeHead]),
    runGit(repoDir, ['diff', '--numstat', safeBase, safeHead]),
  ]);

  const numMap = new Map<string, { additions: number; deletions: number }>();
  for (const line of numstatRes.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [a, d, ...rest] = line.split('\t');
    const fp = rest.join('\t');
    numMap.set(fp, {
      additions: a === '-' ? 0 : parseInt(a, 10) || 0,
      deletions: d === '-' ? 0 : parseInt(d, 10) || 0,
    });
  }

  const files: CommitCompareResult['files'] = [];
  const diffs: FileDiff[] = [];

  for (const line of statusRes.stdout.split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    const code = (parts[0]?.[0] || 'M') as FileStatusCode;
    const fp = parts.length >= 3 ? parts[2] : parts[1];
    if (!fp) continue;
    const nums = numMap.get(fp) || { additions: 0, deletions: 0 };
    const mappedStatus: FileStatusCode = ['M', 'A', 'D', 'R', 'C'].includes(code) ? code : 'M';
    files.push({
      path: fp,
      status: mappedStatus,
      additions: nums.additions,
      deletions: nums.deletions,
    });

    if (diffs.length < 30) {
      const diffRes = await runGit(
        repoDir,
        ['diff', '--no-color', '-U3', safeBase, safeHead, '--', fp],
        { allowNonZero: true }
      );
      diffs.push(parseUnifiedDiff(diffRes.stdout, fp, mappedStatus));
    }
  }

  return { baseSha: safeBase, headSha: safeHead, files, diffs };
}

export async function listWorktrees(repoId: string): Promise<WorktreeInfo[]> {
  const repoDir = resolveRepoDir(repoId);
  const res = await runGit(repoDir, ['worktree', 'list', '--porcelain'], { allowNonZero: true });
  if (res.exitCode !== 0) return [];

  const blocks = res.stdout.trim().split(/\n\n+/).filter(Boolean);
  const items: WorktreeInfo[] = [];

  for (let idx = 0; idx < blocks.length; idx++) {
    const lines = blocks[idx].split('\n');
    let wtPath = '';
    let head = '';
    let branch: string | null = null;
    let isBare = false;
    let isDetached = false;
    let isLocked = false;

    for (const l of lines) {
      if (l.startsWith('worktree ')) wtPath = l.slice('worktree '.length).trim();
      else if (l.startsWith('HEAD ')) head = l.slice('HEAD '.length).trim().slice(0, 7);
      else if (l.startsWith('branch ')) branch = l.slice('branch '.length).trim().replace(/^refs\/heads\//, '');
      else if (l === 'bare') isBare = true;
      else if (l === 'detached') isDetached = true;
      else if (l === 'locked' || l.startsWith('locked ')) isLocked = true;
    }

    if (wtPath) {
      items.push({
        path: wtPath,
        displayPath: formatLinuxDisplayPath(wtPath, path.basename(wtPath)),
        head,
        branch,
        isMain: idx === 0 || path.resolve(wtPath) === path.resolve(repoDir),
        isBare,
        isDetached,
        isLocked,
      });
    }
  }

  return items;
}

export async function addWorktree(
  repoId: string,
  branchName: string,
  folderName?: string,
  createNewBranch = false
): Promise<WorktreeInfo[]> {
  const repoDir = resolveRepoDir(repoId);
  const safeBranch = validateRefName(branchName, 'branch');
  const rawFolder = folderName?.trim() || safeBranch.replace(/[^a-zA-Z0-9._-]/g, '-');
  const safeFolder = validateRepoId(rawFolder);

  const worktreesBase = path.resolve(getWorkspaceRoot(), 'worktrees', validateRepoId(repoId));
  await fs.mkdir(worktreesBase, { recursive: true });
  const targetDir = path.resolve(worktreesBase, safeFolder);
  if (!targetDir.startsWith(worktreesBase + path.sep)) {
    throw new Error('Worktree path escapes workspace boundary.');
  }

  const args = createNewBranch
    ? ['worktree', 'add', '-b', safeBranch, targetDir]
    : ['worktree', 'add', targetDir, safeBranch];
  await runGit(repoDir, args, { logRepoId: repoId });
  return listWorktrees(repoId);
}

export async function removeWorktree(
  repoId: string,
  worktreePath: string,
  force = false
): Promise<WorktreeInfo[]> {
  const repoDir = resolveRepoDir(repoId);
  const existing = await listWorktrees(repoId);
  const target = existing.find((w) => path.resolve(w.path) === path.resolve(worktreePath));
  if (!target) {
    throw new Error('Worktree not found for this repository.');
  }
  if (target.isMain) {
    throw new Error('Cannot remove the primary repository worktree.');
  }
  const args = force
    ? ['worktree', 'remove', '--force', target.path]
    : ['worktree', 'remove', target.path];
  await runGit(repoDir, args, { logRepoId: repoId });
  return listWorktrees(repoId);
}

export async function getReflog(repoId: string, limit = 50): Promise<ReflogEntry[]> {
  const repoDir = resolveRepoDir(repoId);
  const res = await runGit(
    repoDir,
    ['reflog', '-n', String(Math.min(limit, 100)), '--format=%gd%x1f%H%x1f%h%x1f%gs%x1f%cr%x1f%an'],
    { allowNonZero: true }
  );
  if (res.exitCode !== 0) return [];

  const entries: ReflogEntry[] = [];
  for (const line of res.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [selector = '', sha = '', shortSha = '', rawGs = '', relativeDate = '', authorName = ''] =
      line.split('\x1f');
    const colonIdx = rawGs.indexOf(':');
    const action = colonIdx !== -1 ? rawGs.slice(0, colonIdx).trim() : 'update';
    const subject = colonIdx !== -1 ? rawGs.slice(colonIdx + 1).trim() : rawGs;
    entries.push({
      selector,
      sha,
      shortSha,
      action,
      subject,
      relativeDate,
      authorName,
    });
  }
  return entries;
}

export async function resetToCommit(
  repoId: string,
  targetSha: string,
  mode: 'soft' | 'mixed' | 'hard'
): Promise<void> {
  const repoDir = resolveRepoDir(repoId);
  const safeSha = validateSha(targetSha);
  if (mode !== 'soft' && mode !== 'mixed' && mode !== 'hard') {
    throw new Error('Invalid reset mode.');
  }
  await runGit(repoDir, ['reset', `--${mode}`, safeSha], { logRepoId: repoId });
}

export async function getBranchSafetyCheck(
  repoId: string,
  branchName: string
): Promise<{ unmergedCommits: number; commits: string[] }> {
  const repoDir = resolveRepoDir(repoId);
  const safeBranch = validateRefName(branchName, 'branch');
  const res = await runGit(repoDir, ['log', `HEAD..${safeBranch}`, '--format=%h %s', '-n', '10'], {
    allowNonZero: true,
  });
  const commits = res.exitCode === 0 ? res.stdout.split('\n').filter(Boolean) : [];
  return { unmergedCommits: commits.length, commits };
}

export async function getLinuxDiagnostics(): Promise<LinuxDiagnostics> {
  const safeExec = async (cmd: string, args: string[]) => {
    try {
      const res = await execFileAsync(cmd, args, { timeout: 2500 });
      return { ok: true, stdout: res.stdout.trim(), stderr: res.stderr.trim() };
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string };
      return { ok: false, stdout: (e.stdout || '').trim(), stderr: (e.stderr || '').trim() };
    }
  };

  const [gitRes, ghVerRes, ghAuthRes, gpgRes, credRes, vscodeBin] = await Promise.all([
    safeExec('git', ['--version']),
    safeExec('gh', ['--version']),
    safeExec('gh', ['auth', 'status']),
    safeExec('gpg', ['--version']),
    safeExec('git', ['config', '--global', 'credential.helper']),
    findVSCodeBinary(),
  ]);

  // List ~/.ssh public key filenames ONLY (never read key contents)
  let sshKeys: string[] = [];
  try {
    const sshDir = path.join(os.homedir(), '.ssh');
    const files = await fs.readdir(sshDir);
    sshKeys = files.filter((f) => f.endsWith('.pub')).sort();
  } catch {
    sshKeys = [];
  }

  const ghCombined = `${ghAuthRes.stdout}\n${ghAuthRes.stderr}`;
  const accountMatch = /Logged in to [^\s]+ account ([^\s(]+)/i.exec(ghCombined);

  const displayServer = process.env.WAYLAND_DISPLAY
    ? `Wayland (${process.env.WAYLAND_DISPLAY})`
    : process.env.DISPLAY
      ? `X11 (${process.env.DISPLAY})`
      : 'Headless / Web Preview';

  return {
    platform: `${process.platform} (${os.arch()})`,
    gitInstalled: gitRes.ok,
    gitVersion: gitRes.stdout.replace(/^git version\s*/i, '') || 'Not detected',
    ghInstalled: ghVerRes.ok,
    ghAuthenticated: ghAuthRes.ok,
    ghAccount: accountMatch ? accountMatch[1] : '',
    sshKeys,
    sshAgentActive: Boolean(process.env.SSH_AUTH_SOCK),
    gpgInstalled: gpgRes.ok,
    credentialHelper: credRes.stdout || 'None configured',
    vscodeBinary: vscodeBin,
    displayServer,
  };
}
