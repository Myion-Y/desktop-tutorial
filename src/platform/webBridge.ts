import {
  GoogleAuthExpiredError,
  syncWithGoogleDrive,
} from '../shared/googleDriveApi';
import {
  DEFAULT_SETTINGS,
  createNewMemo,
  createUuid,
  extractPlainText,
  sanitizeMemoHtml,
} from '../shared/memoUtils';
import type {
  AppSettings,
  AppStateSnapshot,
  DriveSyncEnvelope,
  Memo,
  SyncStatus,
  SyncedSnapshotMap,
} from '../shared/types';
import type { PlatformBridge } from './bridge';
import {
  disconnectWebGoogle,
  hasValidStoredToken,
  isGisReady,
  loadStoredWebToken,
  preloadGisScript,
  requestWebGoogleTokenSync,
  saveStoredWebToken,
} from './webGoogleAuth';

const MEMOS_KEY = 'desktopmemo_memos_v1';
const SETTINGS_KEY = 'desktopmemo_settings_v1';
const SYNC_META_KEY = 'desktopmemo_sync_meta_v1';

interface WebSyncMeta {
  deviceId: string;
  lastSyncedAt: string | null;
  lastSynced: SyncedSnapshotMap;
  lastUserEmail: string | null;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class WebPlatformBridge implements PlatformBridge {
  readonly isElectron = false;

  private memos: Memo[];
  private settings: AppSettings;
  private syncMeta: WebSyncMeta;
  private syncStatus: SyncStatus;
  private stateListeners = new Set<(payload: { memos: Memo[]; settings: AppSettings }) => void>();
  private syncListeners = new Set<(status: SyncStatus) => void>();
  private syncDebounce: ReturnType<typeof setTimeout> | null = null;
  private syncInFlight = false;

  constructor() {
    const envWebClientId = (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined) || '';
    const savedSettings = readJson<Partial<AppSettings>>(SETTINGS_KEY, {});
    this.settings = {
      ...DEFAULT_SETTINGS,
      googleWebClientId: envWebClientId,
      ...savedSettings,
    };

    const savedMeta = readJson<Partial<WebSyncMeta>>(SYNC_META_KEY, {});
    this.syncMeta = {
      deviceId: savedMeta.deviceId || `pwa-${createUuid()}`,
      lastSyncedAt: savedMeta.lastSyncedAt ?? null,
      lastSynced: savedMeta.lastSynced ?? {},
      lastUserEmail: savedMeta.lastUserEmail ?? null,
    };
    localStorage.setItem(SYNC_META_KEY, JSON.stringify(this.syncMeta));

    const savedMemos = readJson<Memo[] | null>(MEMOS_KEY, null);
    if (Array.isArray(savedMemos)) {
      this.memos = savedMemos;
    } else {
      this.memos = [
        createNewMemo({
          title: 'DesktopMemo 모바일 메모',
          color: 'butter',
          isPinned: true,
          contentHtml:
            '<p>설정에서 Google 드라이브를 연결하면 Windows 바탕화면 메모와 바로 동기화됩니다.</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>크롬 메뉴 → 홈 화면에 추가(앱 설치)</p></div></li></ul>',
        }),
      ];
      this.persistMemos();
    }

    const tok = loadStoredWebToken();
    this.syncStatus = {
      state: navigator.onLine ? 'idle' : 'offline',
      lastSyncedAt: this.syncMeta.lastSyncedAt,
      userEmail: tok?.userEmail ?? this.syncMeta.lastUserEmail,
      isConnected: hasValidStoredToken(),
      errorMessage: null,
      pendingChanges: this.computePendingChanges(),
    };

    void preloadGisScript().catch(() => {
      // Offline or blocked; handled when user clicks connect
    });

    window.addEventListener('online', () => {
      this.updateSyncStatus({ state: 'idle' });
      if (hasValidStoredToken() && this.settings.autoSyncEnabled) {
        void this.syncNow();
      }
    });

    window.addEventListener('offline', () => {
      this.updateSyncStatus({ state: 'offline' });
    });

    window.addEventListener('storage', (e) => {
      if (e.key === MEMOS_KEY || e.key === SETTINGS_KEY) {
        this.memos = readJson<Memo[]>(MEMOS_KEY, this.memos);
        this.settings = { ...DEFAULT_SETTINGS, ...readJson<Partial<AppSettings>>(SETTINGS_KEY, {}) };
        this.emitState();
      }
    });
  }

  private computePendingChanges(): number {
    const snap = this.syncMeta.lastSynced;
    let count = 0;
    for (const m of this.memos) {
      const s = snap[m.id];
      if (!s || s.revision !== m.revision || s.contentUpdatedAt !== m.contentUpdatedAt || s.deletedAt !== m.deletedAt) {
        count++;
      }
    }
    return count;
  }

  private persistMemos(): void {
    localStorage.setItem(MEMOS_KEY, JSON.stringify(this.memos));
  }

  private persistSettings(): void {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
  }

  private persistSyncMeta(): void {
    localStorage.setItem(SYNC_META_KEY, JSON.stringify(this.syncMeta));
  }

  private emitState(): void {
    const payload = { memos: this.memos, settings: this.settings };
    for (const cb of this.stateListeners) cb(payload);
  }

  private updateSyncStatus(patch: Partial<SyncStatus>): SyncStatus {
    this.syncStatus = {
      ...this.syncStatus,
      isConnected: hasValidStoredToken(),
      lastSyncedAt: this.syncMeta.lastSyncedAt,
      pendingChanges: this.computePendingChanges(),
      ...patch,
    };
    for (const cb of this.syncListeners) cb(this.syncStatus);
    return this.syncStatus;
  }

  private scheduleDebouncedSync(): void {
    if (!this.settings.autoSyncEnabled || !hasValidStoredToken() || !navigator.onLine) return;
    if (this.syncDebounce) clearTimeout(this.syncDebounce);
    this.syncDebounce = setTimeout(() => {
      void this.syncNow();
    }, 4000);
  }

  async getInitialState(): Promise<AppStateSnapshot> {
    return {
      memos: this.memos,
      settings: this.settings,
      syncStatus: this.syncStatus,
      hasDesktopClientSecret: false,
    };
  }

  async createMemo(overrides: Partial<Memo> = {}): Promise<Memo> {
    const memo = createNewMemo({
      color: this.settings.defaultColor,
      fontSize: this.settings.defaultFontSize,
      ...overrides,
    });
    this.memos = [memo, ...this.memos];
    this.persistMemos();
    this.emitState();
    this.updateSyncStatus({});
    this.scheduleDebouncedSync();
    return memo;
  }

  async updateMemo(
    id: string,
    patch: Partial<Memo>,
    options?: { contentChanged?: boolean },
  ): Promise<Memo | null> {
    const idx = this.memos.findIndex((m) => m.id === id);
    if (idx < 0) return null;
    const prev = this.memos[idx];
    const now = new Date().toISOString();
    const sanitizedHtml =
      typeof patch.contentHtml === 'string' ? sanitizeMemoHtml(patch.contentHtml) : prev.contentHtml;
    const plainText =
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
      plainText,
      updatedAt: now,
      contentUpdatedAt: contentChanged ? now : prev.contentUpdatedAt,
      revision: contentChanged ? prev.revision + 1 : prev.revision,
    };
    this.memos = this.memos.map((m, i) => (i === idx ? updated : m));
    this.persistMemos();
    this.emitState();
    this.updateSyncStatus({});
    if (contentChanged) {
      this.scheduleDebouncedSync();
    }
    return updated;
  }

  async deleteMemo(id: string): Promise<void> {
    const now = new Date().toISOString();
    this.memos = this.memos.map((m) =>
      m.id === id
        ? { ...m, deletedAt: now, updatedAt: now, contentUpdatedAt: now, revision: m.revision + 1 }
        : m,
    );
    this.persistMemos();
    this.emitState();
    this.updateSyncStatus({});
    this.scheduleDebouncedSync();
  }

  async openMemoWindow(): Promise<void> {}
  async hideMemoWindow(): Promise<void> {}
  async focusMemoWindow(): Promise<void> {}
  async showAllMemos(): Promise<void> {}
  async hideAllMemos(): Promise<void> {}
  async arrangeWindows(): Promise<void> {}
  async openManager(): Promise<void> {}
  dragStart(): void {}
  dragMove(): void {}
  dragEnd(): void {}

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    this.settings = { ...this.settings, ...patch };
    this.persistSettings();
    this.emitState();
    return this.settings;
  }

  async saveGoogleCredentials(clientId: string): Promise<void> {
    await this.updateSettings({ googleWebClientId: clientId.trim() });
  }

  /**
   * Synchronous-first GIS invocation: must be called directly in user click handler.
   */
  connectGoogle(clientIdInput?: string): Promise<SyncStatus> {
    const clientId = (clientIdInput ?? this.settings.googleWebClientId).trim();
    if (clientIdInput && clientId !== this.settings.googleWebClientId) {
      this.settings = { ...this.settings, googleWebClientId: clientId };
      this.persistSettings();
      this.emitState();
    }

    if (!isGisReady()) {
      void preloadGisScript().catch(() => {});
      const errMsg = 'Google 로그인 스크립트를 불러오는 중입니다. 1~2초 후 다시 눌러 주세요.';
      return Promise.resolve(this.updateSyncStatus({ state: 'error', errorMessage: errMsg }));
    }

    // Call synchronously inside user click stack!
    const tokenPromise = requestWebGoogleTokenSync({
      clientId,
      hintEmail: this.syncMeta.lastUserEmail,
      forceConsent: !this.syncMeta.lastUserEmail,
    });

    this.updateSyncStatus({ state: 'syncing', errorMessage: null });

    return tokenPromise
      .then(async (tok) => {
        this.syncMeta = { ...this.syncMeta, lastUserEmail: tok.userEmail };
        this.persistSyncMeta();
        return this.syncNow();
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Google 로그인에 실패했습니다.';
        return this.updateSyncStatus({ state: 'error', errorMessage: msg });
      });
  }

  async disconnectGoogle(): Promise<SyncStatus> {
    disconnectWebGoogle();
    this.syncMeta = { ...this.syncMeta, lastUserEmail: null };
    this.persistSyncMeta();
    return this.updateSyncStatus({
      state: 'idle',
      userEmail: null,
      isConnected: false,
      errorMessage: null,
    });
  }

  async syncNow(): Promise<SyncStatus> {
    if (this.syncInFlight) return this.syncStatus;
    if (!navigator.onLine) {
      return this.updateSyncStatus({ state: 'offline', errorMessage: '오프라인 상태입니다.' });
    }
    const tok = loadStoredWebToken();
    if (!tok || tok.expiresAt - 30_000 <= Date.now()) {
      saveStoredWebToken(null);
      return this.updateSyncStatus({
        state: 'error',
        isConnected: false,
        errorMessage: 'Google 인증 세션이 만료되었습니다. "Google 드라이브 연결" 버튼을 다시 눌러 주세요.',
      });
    }

    this.syncInFlight = true;
    this.updateSyncStatus({ state: 'syncing', errorMessage: null });

    try {
      const result = await syncWithGoogleDrive({
        accessToken: tok.accessToken,
        deviceId: this.syncMeta.deviceId,
        localMemos: this.memos,
        lastSynced: this.syncMeta.lastSynced,
      });

      this.memos = result.memos;
      this.persistMemos();
      this.syncMeta = {
        ...this.syncMeta,
        lastSynced: result.newSnapshots,
        lastSyncedAt: result.syncedAt,
        lastUserEmail: tok.userEmail ?? this.syncMeta.lastUserEmail,
      };
      this.persistSyncMeta();
      this.emitState();

      return this.updateSyncStatus({
        state: 'success',
        lastSyncedAt: result.syncedAt,
        userEmail: this.syncMeta.lastUserEmail,
        errorMessage: null,
      });
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) {
        saveStoredWebToken(null);
      }
      const msg = err instanceof Error ? err.message : '동기화 오류가 발생했습니다.';
      return this.updateSyncStatus({ state: 'error', errorMessage: msg });
    } finally {
      this.syncInFlight = false;
    }
  }

  async exportJson(): Promise<{ canceled: boolean; filePath?: string }> {
    const envelope: DriveSyncEnvelope = {
      schemaVersion: 1,
      appName: 'DesktopMemo',
      exportedAt: new Date().toISOString(),
      deviceId: this.syncMeta.deviceId,
      memos: this.memos,
    };
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `desktopmemo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return { canceled: false, filePath: a.download };
  }

  async importJsonFromFile(file: File): Promise<{ importedCount: number }> {
    const text = await file.text();
    const parsed = JSON.parse(text) as Partial<DriveSyncEnvelope> | Memo[];
    const incoming = Array.isArray(parsed) ? parsed : parsed.memos;
    if (!Array.isArray(incoming)) {
      throw new Error('올바른 DesktopMemo 백업 JSON 파일이 아닙니다.');
    }
    const map = new Map(this.memos.map((m) => [m.id, m]));
    let importedCount = 0;
    for (const item of incoming) {
      if (!item || typeof item.id !== 'string') continue;
      map.set(item.id, item);
      importedCount++;
    }
    this.memos = Array.from(map.values());
    this.persistMemos();
    this.emitState();
    this.updateSyncStatus({});
    this.scheduleDebouncedSync();
    return { importedCount };
  }

  async openExternal(url: string): Promise<void> {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  onStateChanged(cb: (payload: { memos: Memo[]; settings: AppSettings }) => void): () => void {
    this.stateListeners.add(cb);
    return () => this.stateListeners.delete(cb);
  }

  onSyncStatusChanged(cb: (status: SyncStatus) => void): () => void {
    this.syncListeners.add(cb);
    return () => this.syncListeners.delete(cb);
  }
}
