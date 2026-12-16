import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_SETTINGS,
  createNewMemo,
  createUuid,
} from '../src/shared/memoUtils';
import type {
  AppSettings,
  Memo,
  SyncedSnapshotMap,
} from '../src/shared/types';

export interface StoredGoogleAuth {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userEmail: string | null;
  clientSecret: string;
}

interface SyncMeta {
  deviceId: string;
  lastSyncedAt: string | null;
  lastSynced: SyncedSnapshotMap;
}

function writeFileAtomic(filePath: string, content: string | Buffer): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, content);
  fs.renameSync(tmpPath, filePath);
}

function safeReadJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class DesktopStore {
  private readonly dataDir: string;
  private readonly memosPath: string;
  private readonly settingsPath: string;
  private readonly syncMetaPath: string;
  private readonly authPath: string;

  private memos: Memo[];
  private settings: AppSettings;
  private syncMeta: SyncMeta;

  constructor() {
    this.dataDir = app.getPath('userData');
    fs.mkdirSync(this.dataDir, { recursive: true });

    this.memosPath = path.join(this.dataDir, 'memos.json');
    this.settingsPath = path.join(this.dataDir, 'settings.json');
    this.syncMetaPath = path.join(this.dataDir, 'sync-meta.json');
    this.authPath = path.join(this.dataDir, 'auth.bin');

    const loadedSettings = safeReadJson<Partial<AppSettings>>(this.settingsPath, {});
    this.settings = { ...DEFAULT_SETTINGS, ...loadedSettings };

    const loadedMeta = safeReadJson<Partial<SyncMeta>>(this.syncMetaPath, {});
    this.syncMeta = {
      deviceId: loadedMeta.deviceId || `win-${createUuid()}`,
      lastSyncedAt: loadedMeta.lastSyncedAt ?? null,
      lastSynced: loadedMeta.lastSynced ?? {},
    };
    if (!loadedMeta.deviceId) {
      this.saveSyncMeta();
    }

    if (fs.existsSync(this.memosPath)) {
      const parsed = safeReadJson<Memo[]>(this.memosPath, []);
      this.memos = Array.isArray(parsed) ? parsed : [];
    } else {
      this.memos = [this.createWelcomeMemo()];
      this.saveMemos();
    }
  }

  private createWelcomeMemo(): Memo {
    return createNewMemo({
      title: 'DesktopMemo 시작 안내',
      color: 'butter',
      isPinned: true,
      isOpenOnDesktop: true,
      geometry: { x: 120, y: 110, width: 320, height: 360 },
      contentHtml: [
        '<p>바탕화면 원하는 곳에 띄워 두고 언제든 메모하세요.</p>',
        '<ul data-type="taskList">',
        '<li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>상단 바 드래그로 바탕화면 자석 정렬 (Shift 누르면 해제)</p></div></li>',
        '<li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>우상단 팔레트에서 16가지 색상 · 투명도 조절</p></div></li>',
        '<li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>목록 창의 설정에서 Google 드라이브 연동하기</p></div></li>',
        '</ul>',
        '<p><strong>단축키</strong>: <code>Ctrl+Alt+N</code> 새 메모 · <code>Ctrl+Alt+L</code> 목록 열기</p>',
      ].join(''),
    });
  }

  getMemos(): Memo[] {
    return this.memos;
  }

  setMemos(memos: Memo[]): void {
    this.memos = memos;
    this.saveMemos();
  }

  saveMemos(): void {
    writeFileAtomic(this.memosPath, JSON.stringify(this.memos, null, 2));
  }

  getSettings(): AppSettings {
    return this.settings;
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.settings = { ...this.settings, ...patch };
    writeFileAtomic(this.settingsPath, JSON.stringify(this.settings, null, 2));
    return this.settings;
  }

  getSyncMeta(): SyncMeta {
    return this.syncMeta;
  }

  updateSyncMeta(patch: Partial<SyncMeta>): SyncMeta {
    this.syncMeta = { ...this.syncMeta, ...patch };
    this.saveSyncMeta();
    return this.syncMeta;
  }

  private saveSyncMeta(): void {
    writeFileAtomic(this.syncMetaPath, JSON.stringify(this.syncMeta, null, 2));
  }

  getPendingChangesCount(): number {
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

  getAuth(): StoredGoogleAuth | null {
    try {
      if (!fs.existsSync(this.authPath)) return null;
      const rawBuf = fs.readFileSync(this.authPath);
      if (rawBuf.length === 0) return null;
      const prefix = rawBuf.subarray(0, 4).toString('utf8');
      let jsonStr: string;
      if (prefix === 'DP01' && safeStorage.isEncryptionAvailable()) {
        jsonStr = safeStorage.decryptString(rawBuf.subarray(4));
      } else if (prefix === 'PL01') {
        jsonStr = rawBuf.subarray(4).toString('utf8');
      } else {
        return null;
      }
      return JSON.parse(jsonStr) as StoredGoogleAuth;
    } catch {
      return null;
    }
  }

  saveAuth(auth: StoredGoogleAuth | null): void {
    if (!auth) {
      if (fs.existsSync(this.authPath)) {
        fs.unlinkSync(this.authPath);
      }
      return;
    }
    const json = JSON.stringify(auth);
    if (safeStorage.isEncryptionAvailable()) {
      const enc = safeStorage.encryptString(json);
      writeFileAtomic(this.authPath, Buffer.concat([Buffer.from('DP01', 'utf8'), enc]));
    } else {
      writeFileAtomic(this.authPath, Buffer.concat([Buffer.from('PL01', 'utf8'), Buffer.from(json, 'utf8')]));
    }
  }
}
