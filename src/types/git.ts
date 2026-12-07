export type FileStatusCode = 'M' | 'A' | 'D' | 'R' | 'U' | 'C' | '!';

export interface RepoSummary {
  id: string;
  name: string;
  displayPath: string;
  branch: string;
  ahead: number;
  behind: number;
  changedCount: number;
  hasRemote: boolean;
  remoteUrl: string;
  lastCommitMessage: string;
  lastCommitTime: string;
  description: string;
  isFavorite?: boolean;
  isExternal?: boolean;
  hasConflicts?: boolean;
}

export interface ChangedFile {
  path: string;
  oldPath?: string;
  indexStatus: string;
  workTreeStatus: string;
  status: FileStatusCode;
  staged: boolean;
  unstaged: boolean;
  partiallyStaged: boolean;
  additions: number;
  deletions: number;
  isBinary: boolean;
}

export interface DiffLine {
  type: 'context' | 'add' | 'del' | 'meta';
  content: string;
  oldLineNumber: number | null;
  newLineNumber: number | null;
}

export interface DiffHunk {
  id: string;
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
  rawPatch: string;
}

export interface FileDiff {
  path: string;
  oldPath?: string;
  status: FileStatusCode;
  isBinary: boolean;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
  fileHeader: string;
  isEmptyNewFile?: boolean;
}

export interface BranchInfo {
  name: string;
  isCurrent: boolean;
  isRemote: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  lastCommitSha: string;
  lastCommitSubject: string;
  lastCommitDate: string;
}

export interface CommitEntry {
  sha: string;
  shortSha: string;
  subject: string;
  body: string;
  authorName: string;
  authorEmail: string;
  dateIso: string;
  relativeDate: string;
  refs: string[];
  isUnpushed: boolean;
  parents: string[];
}

export interface CommitDetail extends CommitEntry {
  files: Array<{
    path: string;
    status: FileStatusCode;
    additions: number;
    deletions: number;
  }>;
  stats: {
    filesChanged: number;
    additions: number;
    deletions: number;
  };
}

export interface StashEntry {
  index: number;
  ref: string;
  message: string;
  branch: string;
  relativeDate: string;
  files: string[];
}

export interface MergeOperationState {
  inMerge: boolean;
  inRebase: boolean;
  inCherryPick: boolean;
  conflictFiles: string[];
}

export interface ConflictBlock {
  id: string;
  startLine: number;
  endLine: number;
  currentLabel: string;
  incomingLabel: string;
  baseContent: string;
  currentContent: string;
  incomingContent: string;
}

export interface ConflictFileDetail {
  path: string;
  rawContent: string;
  baseFileContent: string;
  currentFileContent: string;
  incomingFileContent: string;
  blocks: ConflictBlock[];
}

export interface WorktreeInfo {
  path: string;
  displayPath: string;
  head: string;
  branch: string | null;
  isMain: boolean;
  isBare: boolean;
  isDetached: boolean;
  isLocked: boolean;
}

export interface ReflogEntry {
  selector: string;
  sha: string;
  shortSha: string;
  action: string;
  subject: string;
  relativeDate: string;
  authorName: string;
}

export interface CommitCompareResult {
  baseSha: string;
  headSha: string;
  files: Array<{
    path: string;
    status: FileStatusCode;
    additions: number;
    deletions: number;
  }>;
  diffs: FileDiff[];
}

export interface LinuxDiagnostics {
  platform: string;
  gitInstalled: boolean;
  gitVersion: string;
  ghInstalled: boolean;
  ghAuthenticated: boolean;
  ghAccount: string;
  sshKeys: string[];
  sshAgentActive: boolean;
  gpgInstalled: boolean;
  credentialHelper: string;
  vscodeBinary: string | null;
  displayServer: string;
}

export interface RepoStatusPayload {
  repo: RepoSummary;
  files: ChangedFile[];
  branches: BranchInfo[];
  stashes: StashEntry[];
  tags: string[];
  config: {
    userName: string;
    userEmail: string;
    remoteUrl: string;
    defaultBranch: string;
  };
  lastCommit: CommitEntry | null;
  canUndoLastCommit: boolean;
  hasConflicts: boolean;
  mergeState: MergeOperationState;
  trackedFiles: string[];
  lastFetchedAt: string | null;
}

export interface GitCommandLogEntry {
  id: string;
  timestamp: string;
  repoId: string;
  command: string;
  output: string;
  exitCode: number;
  durationMs: number;
}
