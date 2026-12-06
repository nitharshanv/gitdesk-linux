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
  onMenuAction: (callback: (action: string) => void) => () => void;
}

declare global {
  interface Window {
    gitdeskElectron?: GitDeskElectronBridge;
  }
}
