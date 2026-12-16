export type MemoColorId =
  | 'butter'
  | 'apricot'
  | 'blush'
  | 'lavender'
  | 'sky'
  | 'mint'
  | 'sage'
  | 'sand'
  | 'coral'
  | 'periwinkle'
  | 'teal'
  | 'lemon'
  | 'rose'
  | 'mist'
  | 'graphite'
  | 'paper';

export interface WindowGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EncryptedMemoPayload {
  version: 1;
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface Memo {
  id: string;
  title: string;
  contentHtml: string;
  plainText: string;
  color: MemoColorId;
  opacity: number;
  fontSize: number;
  alwaysOnTop: boolean;
  isOpenOnDesktop: boolean;
  isPinned: boolean;
  geometry: WindowGeometry;
  isLocked: boolean;
  encryptedPayload: EncryptedMemoPayload | null;
  createdAt: string;
  updatedAt: string;
  contentUpdatedAt: string;
  geometryUpdatedAt: string;
  deletedAt: string | null;
  revision: number;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface AppSettings {
  theme: ThemeMode;
  defaultFontSize: number;
  defaultColor: MemoColorId;
  magneticSnap: boolean;
  launchAtLogin: boolean;
  autoSyncEnabled: boolean;
  syncIntervalSec: number;
  googleDesktopClientId: string;
  googleWebClientId: string;
}

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'success' | 'error' | 'offline';
  lastSyncedAt: string | null;
  userEmail: string | null;
  isConnected: boolean;
  errorMessage: string | null;
  pendingChanges: number;
}

export interface DriveSyncEnvelope {
  schemaVersion: 1;
  appName: 'DesktopMemo';
  exportedAt: string;
  deviceId: string;
  memos: Memo[];
}

export interface SyncedSnapshotEntry {
  revision: number;
  contentUpdatedAt: string;
  deletedAt: string | null;
}

export type SyncedSnapshotMap = Record<string, SyncedSnapshotEntry>;

export interface AppStateSnapshot {
  memos: Memo[];
  settings: AppSettings;
  syncStatus: SyncStatus;
  hasDesktopClientSecret?: boolean;
}
