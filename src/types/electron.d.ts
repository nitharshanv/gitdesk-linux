export interface GitDeskElectronBridge {
  isElectron: true;
  platform: string;
  versions: {
    electron: string;
    chrome: string;
    node: string;
  };
  pickDirectory: () => Promise<string | null>;
  openRepoFolder: (repoId: string) => Promise<boolean>;
  openInVSCode: (repoId: string) => Promise<{ ok: boolean; binary: string }>;
  onMenuAction: (callback: (action: string) => void) => () => void;
}

declare global {
  interface Window {
    gitdeskElectron?: GitDeskElectronBridge;
  }
}
