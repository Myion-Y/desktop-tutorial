import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  AppStateSnapshot,
  Memo,
  SyncStatus,
} from '../src/shared/types';

export interface DesktopMemoBridgeApi {
  getInitialState: () => Promise<AppStateSnapshot>;
  createMemo: (overrides?: Partial<Memo>) => Promise<Memo>;
  updateMemo: (id: string, patch: Partial<Memo>, options?: { contentChanged?: boolean }) => Promise<Memo | null>;
  deleteMemo: (id: string) => Promise<void>;
  openMemoWindow: (id: string) => Promise<void>;
  hideMemoWindow: (id: string) => Promise<void>;
  focusMemoWindow: (id: string) => Promise<void>;
  showAllMemos: () => Promise<void>;
  hideAllMemos: () => Promise<void>;
  arrangeWindows: (side: 'right' | 'left') => Promise<void>;
  openManager: () => Promise<void>;
  dragStart: (memoId: string) => void;
  dragMove: (memoId: string, bypassSnap: boolean) => void;
  dragEnd: (memoId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  saveGoogleCredentials: (clientId: string, clientSecret: string) => Promise<void>;
  connectGoogle: (clientId?: string, clientSecret?: string) => Promise<SyncStatus>;
  disconnectGoogle: () => Promise<SyncStatus>;
  syncNow: () => Promise<SyncStatus>;
  exportJson: () => Promise<{ canceled: boolean; filePath?: string }>;
  importJson: () => Promise<{ canceled: boolean; importedCount: number }>;
  openExternal: (url: string) => Promise<void>;
  onStateChanged: (cb: (payload: { memos: Memo[]; settings: AppSettings }) => void) => () => void;
  onSyncStatusChanged: (cb: (status: SyncStatus) => void) => () => void;
}

const api: DesktopMemoBridgeApi = {
  getInitialState: () => ipcRenderer.invoke('store:get-initial'),
  createMemo: (overrides) => ipcRenderer.invoke('memo:create', overrides),
  updateMemo: (id, patch, options) => ipcRenderer.invoke('memo:update', id, patch, options),
  deleteMemo: (id) => ipcRenderer.invoke('memo:delete', id),
  openMemoWindow: (id) => ipcRenderer.invoke('window:open-memo', id),
  hideMemoWindow: (id) => ipcRenderer.invoke('window:hide-memo', id),
  focusMemoWindow: (id) => ipcRenderer.invoke('window:focus-memo', id),
  showAllMemos: () => ipcRenderer.invoke('window:show-all'),
  hideAllMemos: () => ipcRenderer.invoke('window:hide-all'),
  arrangeWindows: (side) => ipcRenderer.invoke('window:arrange', side),
  openManager: () => ipcRenderer.invoke('window:open-manager'),
  dragStart: (memoId) => ipcRenderer.send('sticky:drag-start', memoId),
  dragMove: (memoId, bypassSnap) => ipcRenderer.send('sticky:drag-move', memoId, bypassSnap),
  dragEnd: (memoId) => ipcRenderer.send('sticky:drag-end', memoId),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  saveGoogleCredentials: (clientId, clientSecret) =>
    ipcRenderer.invoke('google:save-credentials', clientId, clientSecret),
  connectGoogle: (clientId, clientSecret) =>
    ipcRenderer.invoke('google:connect', clientId, clientSecret),
  disconnectGoogle: () => ipcRenderer.invoke('google:disconnect'),
  syncNow: () => ipcRenderer.invoke('google:sync-now'),
  exportJson: () => ipcRenderer.invoke('data:export-json'),
  importJson: () => ipcRenderer.invoke('data:import-json'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  onStateChanged: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: { memos: Memo[]; settings: AppSettings }) => {
      cb(payload);
    };
    ipcRenderer.on('store:state-changed', listener);
    return () => ipcRenderer.removeListener('store:state-changed', listener);
  },
  onSyncStatusChanged: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, status: SyncStatus) => {
      cb(status);
    };
    ipcRenderer.on('sync:status-changed', listener);
    return () => ipcRenderer.removeListener('sync:status-changed', listener);
  },
};

contextBridge.exposeInMainWorld('desktopMemo', api);
