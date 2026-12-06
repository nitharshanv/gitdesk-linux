const { contextBridge, ipcRenderer } = require('electron');

const VALID_MENU_ACTIONS = new Set([
  'create-repo',
  'add-local-repo',
  'clone-repo',
  'open-file',
  'tab-changes',
  'tab-history',
  'toggle-console',
  'toggle-theme',
  'open-repo-menu',
  'open-branch-menu',
  'sync-origin',
  'open-settings',
  'create-branch',
  'merge-branch',
  'rebase-branch',
  'shortcuts',
]);

contextBridge.exposeInMainWorld('gitdeskElectron', {
  isElectron: true,
  platform: process.platform,
  pickLocalRepo: () => ipcRenderer.invoke('gitdesk:pick-local-repo'),
  openPath: (targetPath) => ipcRenderer.invoke('gitdesk:open-path', targetPath),
  onMenuAction: (callback) => {
    const listener = (_event, action) => {
      if (typeof action === 'string' && VALID_MENU_ACTIONS.has(action)) {
        callback(action);
      }
    };
    ipcRenderer.on('gitdesk:menu-action', listener);
    return () => {
      ipcRenderer.removeListener('gitdesk:menu-action', listener);
    };
  },
});
