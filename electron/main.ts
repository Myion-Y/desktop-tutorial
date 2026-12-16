import { app, dialog, globalShortcut, ipcMain, screen, shell } from 'electron';
import fs from 'node:fs';
import { GoogleAuthExpiredError, syncWithGoogleDrive } from '../src/shared/googleDriveApi';
import { createNewMemo, extractPlainText, sanitizeMemoHtml } from '../src/shared/memoUtils';
import type { AppSettings, DriveSyncEnvelope, Memo, SyncStatus } from '../src/shared/types';
import { DesktopGoogleAuth } from './googleAuth';
import { DesktopStore } from './store';
import { AppTray } from './tray';
import { WindowManager } from './windowManager';

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let store: DesktopStore;
let googleAuth: DesktopGoogleAuth;
let windowManager: WindowManager;
let tray: AppTray;

let syncStatus: SyncStatus = {
  state: 'idle',
  lastSyncedAt: null,
  userEmail: null,
  isConnected: false,
  errorMessage: null,
  pendingChanges: 0,
};

let syncDebounceTimer: NodeJS.Timeout | null = null;
let syncIntervalTimer: NodeJS.Timeout | null = null;
let syncInFlight = false;

function refreshSyncStatusSnapshot(patch: Partial<SyncStatus> = {}): SyncStatus {
  syncStatus = {
    ...syncStatus,
    isConnected: googleAuth.isConnected(),
    userEmail: googleAuth.getUserEmail(),
    lastSyncedAt: store.getSyncMeta().lastSyncedAt,
    pendingChanges: store.getPendingChangesCount(),
    ...patch,
  };
  windowManager.broadcastSyncStatus(syncStatus);
  return syncStatus;
}

function scheduleDebouncedSync(): void {
  if (!store.getSettings().autoSyncEnabled || !googleAuth.isConnected()) return;
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => {
    void runSync();
  }, 4000);
}

function resetPeriodicSyncTimer(): void {
  if (syncIntervalTimer) {
    clearInterval(syncIntervalTimer);
    syncIntervalTimer = null;
  }
  const settings = store.getSettings();
  if (!settings.autoSyncEnabled) return;
  const intervalMs = Math.max(30, settings.syncIntervalSec) * 1000;
  syncIntervalTimer = setInterval(() => {
    if (googleAuth.isConnected()) {
      void runSync();
    }
  }, intervalMs);
}

async function runSync(): Promise<SyncStatus> {
  if (syncInFlight) return syncStatus;
  if (!googleAuth.isConnected()) {
    return refreshSyncStatusSnapshot({ state: 'idle', errorMessage: null });
  }
  syncInFlight = true;
  refreshSyncStatusSnapshot({ state: 'syncing', errorMessage: null });

  try {
    const accessToken = await googleAuth.getValidAccessToken();
    const meta = store.getSyncMeta();
    const result = await syncWithGoogleDrive({
      accessToken,
      deviceId: meta.deviceId,
      localMemos: store.getMemos(),
      lastSynced: meta.lastSynced,
    });

    store.setMemos(result.memos);
    store.updateSyncMeta({
      lastSynced: result.newSnapshots,
      lastSyncedAt: result.syncedAt,
    });

    if (result.changedLocally) {
      windowManager.syncWindowsWithMemos(result.memos);
      windowManager.broadcastState();
    }

    return refreshSyncStatusSnapshot({
      state: 'success',
      lastSyncedAt: result.syncedAt,
      errorMessage: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '동기화 중 알 수 없는 오류가 발생했습니다.';
    if (err instanceof GoogleAuthExpiredError) {
      googleAuth.disconnect();
    }
    return refreshSyncStatusSnapshot({
      state: 'error',
      errorMessage: message,
    });
  } finally {
    syncInFlight = false;
  }
}

function handleCreateMemo(overrides: Partial<Memo> = {}): Memo {
  const settings = store.getSettings();
  const primary = screen.getPrimaryDisplay().workArea;
  const existingOpen = store.getMemos().filter((m) => !m.deletedAt && m.isOpenOnDesktop).length;
  const offset = (existingOpen % 8) * 24;

  const memo = createNewMemo({
    color: settings.defaultColor,
    fontSize: settings.defaultFontSize,
    ...overrides,
    geometry: {
      x: Math.round(primary.x + primary.width - 340 - offset),
      y: Math.round(primary.y + 80 + offset),
      width: 300,
      height: 320,
      ...overrides.geometry,
    },
  });

  const next = [memo, ...store.getMemos()];
  store.setMemos(next);
  windowManager.openStickyWindow(memo, true);
  windowManager.broadcastState();
  refreshSyncStatusSnapshot();
  scheduleDebouncedSync();
  return memo;
}

function applyLaunchAtLogin(enabled: boolean): void {
  store.updateSettings({ launchAtLogin: enabled });
  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: enabled });
  }
  tray.refreshMenu();
  windowManager.broadcastState();
}

function registerIpcHandlers(): void {
  ipcMain.handle('store:get-initial', () => ({
    memos: store.getMemos(),
    settings: store.getSettings(),
    syncStatus: refreshSyncStatusSnapshot(),
    hasDesktopClientSecret: googleAuth.hasClientSecret(),
  }));

  ipcMain.handle('memo:create', (_e, overrides?: Partial<Memo>) => handleCreateMemo(overrides));

  ipcMain.handle(
    'memo:update',
    (_e, id: string, patch: Partial<Memo>, options?: { contentChanged?: boolean }) => {
      const memos = store.getMemos();
      const idx = memos.findIndex((m) => m.id === id);
      if (idx < 0) return null;

      const prev = memos[idx];
      const now = new Date().toISOString();
      const sanitizedHtml =
        typeof patch.contentHtml === 'string'
          ? sanitizeMemoHtml(patch.contentHtml)
          : prev.contentHtml;
      const nextPlain =
        typeof patch.plainText === 'string'
          ? patch.plainText
          : typeof patch.contentHtml === 'string'
            ? extractPlainText(sanitizedHtml)
            : prev.plainText;

      const contentChanged =
        options?.contentChanged !== false &&
        (patch.title !== undefined ||
          patch.contentHtml !== undefined ||
          patch.color !== undefined ||
          patch.fontSize !== undefined ||
          patch.isPinned !== undefined ||
          patch.isLocked !== undefined ||
          patch.encryptedPayload !== undefined ||
          patch.deletedAt !== undefined ||
          patch.opacity !== undefined);

      const updated: Memo = {
        ...prev,
        ...patch,
        contentHtml: sanitizedHtml,
        plainText: nextPlain,
        updatedAt: now,
        contentUpdatedAt: contentChanged ? now : prev.contentUpdatedAt,
        geometryUpdatedAt:
          patch.geometry !== undefined ||
          patch.isOpenOnDesktop !== undefined ||
          patch.alwaysOnTop !== undefined
            ? now
            : prev.geometryUpdatedAt,
        revision: contentChanged ? prev.revision + 1 : prev.revision,
      };

      memos[idx] = updated;
      store.saveMemos();
      windowManager.applyMemoWindowVisuals(updated);
      windowManager.broadcastState();
      refreshSyncStatusSnapshot();
      if (contentChanged) {
        scheduleDebouncedSync();
      }
      return updated;
    },
  );

  ipcMain.handle('memo:delete', (_e, id: string) => {
    const memos = store.getMemos();
    const idx = memos.findIndex((m) => m.id === id);
    if (idx < 0) return;
    const now = new Date().toISOString();
    memos[idx] = {
      ...memos[idx],
      deletedAt: now,
      isOpenOnDesktop: false,
      updatedAt: now,
      contentUpdatedAt: now,
      revision: memos[idx].revision + 1,
    };
    store.saveMemos();
    windowManager.closeStickyWindow(id);
    windowManager.broadcastState();
    refreshSyncStatusSnapshot();
    scheduleDebouncedSync();
  });

  ipcMain.handle('window:open-memo', (_e, id: string) => {
    const memos = store.getMemos();
    const idx = memos.findIndex((m) => m.id === id && !m.deletedAt);
    if (idx < 0) return;
    memos[idx] = {
      ...memos[idx],
      isOpenOnDesktop: true,
      geometryUpdatedAt: new Date().toISOString(),
    };
    store.saveMemos();
    windowManager.openStickyWindow(memos[idx], true);
    windowManager.broadcastState();
  });

  ipcMain.handle('window:hide-memo', (_e, id: string) => {
    windowManager.hideStickyWindow(id);
  });

  ipcMain.handle('window:focus-memo', (_e, id: string) => {
    const memo = store.getMemos().find((m) => m.id === id && !m.deletedAt);
    if (memo) windowManager.openStickyWindow(memo, true);
  });

  ipcMain.handle('window:show-all', () => windowManager.showAllStickyWindows());
  ipcMain.handle('window:hide-all', () => windowManager.hideAllStickyWindows());
  ipcMain.handle('window:arrange', (_e, side: 'right' | 'left') =>
    windowManager.arrangeWindows(side),
  );
  ipcMain.handle('window:open-manager', () => {
    windowManager.openManagerWindow();
  });

  ipcMain.on('sticky:drag-start', (_e, memoId: string) => windowManager.startDrag(memoId));
  ipcMain.on('sticky:drag-move', (_e, memoId: string, bypassSnap: boolean) =>
    windowManager.moveDrag(memoId, bypassSnap),
  );
  ipcMain.on('sticky:drag-end', (_e, memoId: string) => windowManager.endDrag(memoId));

  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const updated = store.updateSettings(patch);
    if (typeof patch.launchAtLogin === 'boolean') {
      applyLaunchAtLogin(patch.launchAtLogin);
    }
    if (patch.theme !== undefined) {
      for (const m of store.getMemos()) {
        if (!m.deletedAt && m.isOpenOnDesktop) {
          windowManager.applyMemoWindowVisuals(m);
        }
      }
    }
    resetPeriodicSyncTimer();
    tray.refreshMenu();
    windowManager.broadcastState();
    return updated;
  });

  ipcMain.handle('google:save-credentials', (_e, clientId: string, clientSecret: string) => {
    store.updateSettings({ googleDesktopClientId: clientId.trim() });
    if (clientSecret.trim()) {
      googleAuth.saveClientSecret(clientSecret);
    }
    windowManager.broadcastState();
  });

  ipcMain.handle('google:connect', async (_e, clientId?: string, clientSecret?: string) => {
    try {
      await googleAuth.connect(clientId, clientSecret);
      return await runSync();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '구글 연결에 실패했습니다.';
      return refreshSyncStatusSnapshot({ state: 'error', errorMessage: msg });
    }
  });

  ipcMain.handle('google:disconnect', () => {
    googleAuth.disconnect();
    return refreshSyncStatusSnapshot({ state: 'idle', errorMessage: null });
  });

  ipcMain.handle('google:sync-now', () => runSync());

  ipcMain.handle('data:export-json', async () => {
    const result = await dialog.showSaveDialog({
      title: '메모 JSON 백업 저장',
      defaultPath: `desktopmemo-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON 파일', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const envelope: DriveSyncEnvelope = {
      schemaVersion: 1,
      appName: 'DesktopMemo',
      exportedAt: new Date().toISOString(),
      deviceId: store.getSyncMeta().deviceId,
      memos: store.getMemos(),
    };
    fs.writeFileSync(result.filePath, JSON.stringify(envelope, null, 2), 'utf8');
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle('data:import-json', async () => {
    const result = await dialog.showOpenDialog({
      title: '메모 JSON 백업 불러오기',
      filters: [{ name: 'JSON 파일', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, importedCount: 0 };
    }
    const raw = fs.readFileSync(result.filePaths[0], 'utf8');
    const parsed = JSON.parse(raw) as Partial<DriveSyncEnvelope> | Memo[];
    const incoming = Array.isArray(parsed) ? parsed : parsed.memos;
    if (!Array.isArray(incoming)) {
      throw new Error('올바른 DesktopMemo 백업 파일 형식이 아닙니다.');
    }

    const existingMap = new Map(store.getMemos().map((m) => [m.id, m]));
    let importedCount = 0;
    for (const item of incoming) {
      if (!item || typeof item.id !== 'string') continue;
      existingMap.set(item.id, item);
      importedCount++;
    }
    const next = Array.from(existingMap.values());
    store.setMemos(next);
    windowManager.syncWindowsWithMemos(next);
    windowManager.broadcastState();
    refreshSyncStatusSnapshot();
    scheduleDebouncedSync();
    return { canceled: false, importedCount };
  });

  ipcMain.handle('app:open-external', async (_e, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      await shell.openExternal(url);
    }
  });
}

function registerShortcuts(): void {
  globalShortcut.register('CommandOrControl+Alt+N', () => {
    handleCreateMemo();
  });
  globalShortcut.register('CommandOrControl+Alt+M', () => {
    windowManager.showAllStickyWindows();
  });
  globalShortcut.register('CommandOrControl+Alt+L', () => {
    windowManager.openManagerWindow();
  });
}

app.on('second-instance', () => {
  if (windowManager) {
    windowManager.openManagerWindow();
  }
});

app.whenReady().then(() => {
  store = new DesktopStore();
  googleAuth = new DesktopGoogleAuth(store);
  windowManager = new WindowManager(store);
  tray = new AppTray(store, windowManager, {
    onCreateMemo: () => handleCreateMemo(),
    onSyncNow: () => void runSync(),
    onToggleLaunchAtLogin: (enabled) => applyLaunchAtLogin(enabled),
    onQuit: () => {
      windowManager.markQuitting();
      app.quit();
    },
  });

  registerIpcHandlers();
  tray.init();
  registerShortcuts();
  windowManager.restoreDesktopMemos();
  resetPeriodicSyncTimer();
  refreshSyncStatusSnapshot();

  if (googleAuth.isConnected() && store.getSettings().autoSyncEnabled) {
    void runSync();
  }
});

app.on('before-quit', () => {
  windowManager?.markQuitting();
  globalShortcut.unregisterAll();
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
  if (syncIntervalTimer) clearInterval(syncIntervalTimer);
  tray?.destroy();
});

app.on('window-all-closed', () => {
  // Keep tray resident on Windows unless explicitly quit
});
