import type { AppSettings, AppStateSnapshot, Memo, SyncStatus } from '../shared/types';
import { WebPlatformBridge } from './webBridge';

export interface PlatformBridge {
  readonly isElectron: boolean;
  getInitialState: () => Promise<AppStateSnapshot>;
  createMemo: (overrides?: Partial<Memo>) => Promise<Memo>;
  updateMemo: (
    id: string,
    patch: Partial<Memo>,
    options?: { contentChanged?: boolean },
  ) => Promise<Memo | null>;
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
  importJson?: () => Promise<{ canceled: boolean; importedCount: number }>;
  importJsonFromFile?: (file: File) => Promise<{ importedCount: number }>;
  openExternal: (url: string) => Promise<void>;
  onStateChanged: (cb: (payload: { memos: Memo[]; settings: AppSettings }) => void) => () => void;
  onSyncStatusChanged: (cb: (status: SyncStatus) => void) => () => void;
}

declare global {
  interface Window {
    desktopMemo?: Omit<PlatformBridge, 'isElectron' | 'importJsonFromFile'>;
  }
}

let cachedBridge: PlatformBridge | null = null;

export function isElectronEnv(): boolean {
  return typeof window !== 'undefined' && Boolean(window.desktopMemo);
}

export function getBridge(): PlatformBridge {
  if (cachedBridge) return cachedBridge;
  if (typeof window !== 'undefined' && window.desktopMemo) {
    cachedBridge = {
      isElectron: true,
      ...window.desktopMemo,
    };
  } else {
    cachedBridge = new WebPlatformBridge();
  }
  return cachedBridge;
}
