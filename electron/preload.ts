import { contextBridge, ipcRenderer } from 'electron';

const electronBridge = {
  isElectron: true as const,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  pickDirectory: (): Promise<string | null> => ipcRenderer.invoke('dialog:openDirectory'),
  openRepoFolder: (repoId: string): Promise<boolean> =>
    ipcRenderer.invoke('shell:openRepoFolder', repoId),
  openInVSCode: (repoId: string): Promise<{ ok: boolean; binary: string }> =>
    ipcRenderer.invoke('shell:openInVSCode', repoId),
  onMenuAction: (callback: (action: string) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) => {
      callback(action);
    };
    ipcRenderer.on('menu:action', listener);
    return () => {
      ipcRenderer.removeListener('menu:action', listener);
    };
  },
};

contextBridge.exposeInMainWorld('gitdeskElectron', electronBridge);
