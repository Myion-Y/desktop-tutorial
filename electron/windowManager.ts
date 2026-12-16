import { BrowserWindow, app, nativeTheme, screen } from 'electron';
import path from 'node:path';
import { getMemoColorTokens } from '../src/shared/colors';
import type { Memo, WindowGeometry } from '../src/shared/types';
import {
  clampRectToDisplays,
  computeAutoArrangeLayout,
  computeMagneticSnap,
  type Rect,
} from './magneticSnap';
import type { DesktopStore } from './store';

interface DragSession {
  win: BrowserWindow;
  startCursorX: number;
  startCursorY: number;
  startBounds: Rect;
}

export class WindowManager {
  private readonly store: DesktopStore;
  private readonly stickyWindows = new Map<string, BrowserWindow>();
  private managerWindow: BrowserWindow | null = null;
  private dragSession: DragSession | null = null;
  private resizeTimers = new Map<string, NodeJS.Timeout>();
  private isQuitting = false;

  constructor(store: DesktopStore) {
    this.store = store;
  }

  markQuitting(): void {
    this.isQuitting = true;
  }

  private getPreloadPath(): string {
    return path.join(__dirname, 'preload.cjs');
  }

  private getIconPath(): string {
    return app.isPackaged
      ? path.join(process.resourcesPath, 'resources', 'icon.png')
      : path.join(process.cwd(), 'resources', 'icon.png');
  }

  private isDarkTheme(): boolean {
    const theme = this.store.getSettings().theme;
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
    return nativeTheme.shouldUseDarkColors;
  }

  private loadRoute(win: BrowserWindow, hashRoute: string): void {
    const isDevMode = Boolean(process.env.VITE_DEV_SERVER_URL) || process.argv.includes('--dev');
    if (isDevMode && !app.isPackaged) {
      const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';
      void win.loadURL(`${devUrl}/#${hashRoute}`);
    } else {
      const target = path.join(__dirname, '..', 'dist', 'index.html');
      void win.loadFile(target, { hash: hashRoute });
    }
  }

  restoreDesktopMemos(): void {
    const memos = this.store.getMemos();
    let openedAny = false;
    for (const memo of memos) {
      if (!memo.deletedAt && memo.isOpenOnDesktop) {
        this.openStickyWindow(memo, false);
        openedAny = true;
      }
    }
    if (!openedAny) {
      this.openManagerWindow();
    }
  }

  openStickyWindow(memo: Memo, focus = true): BrowserWindow {
    const existing = this.stickyWindows.get(memo.id);
    if (existing && !existing.isDestroyed()) {
      if (focus) {
        if (existing.isMinimized()) existing.restore();
        existing.show();
        existing.focus();
      }
      return existing;
    }

    const workAreas = screen.getAllDisplays().map((d) => d.workArea);
    const clamped = clampRectToDisplays(memo.geometry, workAreas);
    const tokens = getMemoColorTokens(memo.color, this.isDarkTheme());

    const win = new BrowserWindow({
      x: clamped.x,
      y: clamped.y,
      width: clamped.width,
      height: clamped.height,
      minWidth: 220,
      minHeight: 180,
      frame: false,
      transparent: false,
      resizable: true,
      skipTaskbar: true,
      minimizable: false,
      maximizable: false,
      alwaysOnTop: memo.alwaysOnTop,
      backgroundColor: tokens.bg,
      show: false,
      icon: this.getIconPath(),
      webPreferences: {
        preload: this.getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    win.setOpacity(Math.min(1, Math.max(0.35, memo.opacity)));
    this.stickyWindows.set(memo.id, win);

    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      if (focus) {
        win.show();
      } else {
        win.showInactive();
      }
    });

    win.on('resized', () => {
      const prevTimer = this.resizeTimers.get(memo.id);
      if (prevTimer) clearTimeout(prevTimer);
      const timer = setTimeout(() => {
        if (win.isDestroyed()) return;
        const b = win.getBounds();
        this.persistGeometry(memo.id, b);
      }, 200);
      this.resizeTimers.set(memo.id, timer);
    });

    win.on('closed', () => {
      const prevTimer = this.resizeTimers.get(memo.id);
      if (prevTimer) {
        clearTimeout(prevTimer);
        this.resizeTimers.delete(memo.id);
      }
      this.stickyWindows.delete(memo.id);
    });

    this.loadRoute(win, `note/${memo.id}`);
    return win;
  }

  closeStickyWindow(memoId: string): void {
    const win = this.stickyWindows.get(memoId);
    if (win && !win.isDestroyed()) {
      win.close();
    }
    this.stickyWindows.delete(memoId);
  }

  hideStickyWindow(memoId: string): void {
    const memos = this.store.getMemos();
    const idx = memos.findIndex((m) => m.id === memoId);
    if (idx >= 0) {
      const now = new Date().toISOString();
      memos[idx] = {
        ...memos[idx],
        isOpenOnDesktop: false,
        geometryUpdatedAt: now,
      };
      this.store.saveMemos();
    }
    this.closeStickyWindow(memoId);
    this.broadcastState();
  }

  showAllStickyWindows(): void {
    const memos = this.store.getMemos().filter((m) => !m.deletedAt);
    if (memos.length === 0) {
      this.openManagerWindow();
      return;
    }
    let opened = 0;
    for (const m of memos) {
      if (m.isOpenOnDesktop) {
        const w = this.openStickyWindow(m, false);
        w.show();
        w.moveTop();
        opened++;
      }
    }
    if (opened === 0) {
      // Show all non-deleted memos if all were hidden
      const updated = this.store.getMemos().map((m) =>
        m.deletedAt ? m : { ...m, isOpenOnDesktop: true, geometryUpdatedAt: new Date().toISOString() },
      );
      this.store.setMemos(updated);
      for (const m of updated) {
        if (!m.deletedAt) {
          this.openStickyWindow(m, false);
        }
      }
      this.broadcastState();
    }
  }

  hideAllStickyWindows(): void {
    for (const [id, win] of Array.from(this.stickyWindows.entries())) {
      if (!win.isDestroyed()) {
        win.close();
      }
      this.stickyWindows.delete(id);
    }
    const now = new Date().toISOString();
    const updated = this.store.getMemos().map((m) =>
      m.deletedAt ? m : { ...m, isOpenOnDesktop: false, geometryUpdatedAt: now },
    );
    this.store.setMemos(updated);
    this.broadcastState();
  }

  applyMemoWindowVisuals(memo: Memo): void {
    const win = this.stickyWindows.get(memo.id);
    if (!win || win.isDestroyed()) return;
    win.setAlwaysOnTop(memo.alwaysOnTop);
    win.setOpacity(Math.min(1, Math.max(0.35, memo.opacity)));
    const tokens = getMemoColorTokens(memo.color, this.isDarkTheme());
    win.setBackgroundColor(tokens.bg);
  }

  syncWindowsWithMemos(memos: Memo[]): void {
    const activeOpenIds = new Set<string>();
    for (const memo of memos) {
      if (!memo.deletedAt && memo.isOpenOnDesktop) {
        activeOpenIds.add(memo.id);
        const existing = this.stickyWindows.get(memo.id);
        if (existing && !existing.isDestroyed()) {
          this.applyMemoWindowVisuals(memo);
        } else {
          this.openStickyWindow(memo, false);
        }
      }
    }
    for (const id of Array.from(this.stickyWindows.keys())) {
      if (!activeOpenIds.has(id)) {
        this.closeStickyWindow(id);
      }
    }
  }

  private persistGeometry(memoId: string, geometry: WindowGeometry): void {
    const memos = this.store.getMemos();
    const idx = memos.findIndex((m) => m.id === memoId);
    if (idx < 0) return;
    const now = new Date().toISOString();
    memos[idx] = {
      ...memos[idx],
      geometry,
      geometryUpdatedAt: now,
    };
    this.store.saveMemos();
  }

  startDrag(memoId: string): void {
    const win = this.stickyWindows.get(memoId);
    if (!win || win.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = win.getBounds();
    this.dragSession = {
      win,
      startCursorX: cursor.x,
      startCursorY: cursor.y,
      startBounds: bounds,
    };
  }

  moveDrag(memoId: string, bypassSnap: boolean): void {
    const session = this.dragSession;
    const win = this.stickyWindows.get(memoId);
    if (!session || !win || win.isDestroyed() || session.win !== win) return;

    const cursor = screen.getCursorScreenPoint();
    const rawX = session.startBounds.x + (cursor.x - session.startCursorX);
    const rawY = session.startBounds.y + (cursor.y - session.startCursorY);

    const target: Rect = {
      x: rawX,
      y: rawY,
      width: session.startBounds.width,
      height: session.startBounds.height,
    };

    const display = screen.getDisplayMatching(target);
    const others: Rect[] = [];
    for (const [otherId, otherWin] of this.stickyWindows.entries()) {
      if (otherId === memoId || otherWin.isDestroyed() || !otherWin.isVisible()) continue;
      others.push(otherWin.getBounds());
    }

    const useSnap = this.store.getSettings().magneticSnap && !bypassSnap;
    const snapped = computeMagneticSnap(target, display.workArea, others, {
      threshold: 14,
      bypassSnap: !useSnap,
    });

    win.setBounds({
      x: snapped.x,
      y: snapped.y,
      width: session.startBounds.width,
      height: session.startBounds.height,
    });
  }

  endDrag(memoId: string): void {
    const win = this.stickyWindows.get(memoId);
    if (win && !win.isDestroyed()) {
      this.persistGeometry(memoId, win.getBounds());
      this.broadcastState();
    }
    this.dragSession = null;
  }

  arrangeWindows(side: 'right' | 'left' = 'right'): void {
    const memos = this.store.getMemos().filter((m) => !m.deletedAt && m.isOpenOnDesktop);
    if (memos.length === 0) return;

    const display = screen.getPrimaryDisplay();
    const layout = computeAutoArrangeLayout(
      memos.map((m) => ({
        id: m.id,
        width: m.geometry.width,
        height: m.geometry.height,
        isPinned: m.isPinned,
        updatedAt: m.updatedAt,
      })),
      display.workArea,
      side,
    );

    const now = new Date().toISOString();
    const layoutMap = new Map(layout.map((l) => [l.id, l.geometry]));
    const updated = this.store.getMemos().map((m) => {
      const geo = layoutMap.get(m.id);
      if (!geo) return m;
      const win = this.stickyWindows.get(m.id);
      if (win && !win.isDestroyed()) {
        win.setBounds(geo);
      }
      return { ...m, geometry: geo, geometryUpdatedAt: now };
    });

    this.store.setMemos(updated);
    this.broadcastState();
  }

  openManagerWindow(): BrowserWindow {
    if (this.managerWindow && !this.managerWindow.isDestroyed()) {
      if (this.managerWindow.isMinimized()) this.managerWindow.restore();
      this.managerWindow.show();
      this.managerWindow.focus();
      return this.managerWindow;
    }

    const isDark = this.isDarkTheme();
    const win = new BrowserWindow({
      width: 940,
      height: 680,
      minWidth: 380,
      minHeight: 520,
      title: 'DesktopMemo - 메모 목록',
      backgroundColor: isDark ? '#181A1F' : '#F8F7F4',
      show: false,
      autoHideMenuBar: true,
      icon: this.getIconPath(),
      webPreferences: {
        preload: this.getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.managerWindow = win;
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) win.show();
    });

    win.on('close', (e) => {
      if (!this.isQuitting) {
        e.preventDefault();
        win.hide();
      }
    });

    win.on('closed', () => {
      this.managerWindow = null;
    });

    this.loadRoute(win, 'manager');
    return win;
  }

  broadcastState(): void {
    const payload = {
      memos: this.store.getMemos(),
      settings: this.store.getSettings(),
    };
    for (const win of this.stickyWindows.values()) {
      if (!win.isDestroyed()) {
        win.webContents.send('store:state-changed', payload);
      }
    }
    if (this.managerWindow && !this.managerWindow.isDestroyed()) {
      this.managerWindow.webContents.send('store:state-changed', payload);
    }
  }

  broadcastSyncStatus(status: unknown): void {
    for (const win of this.stickyWindows.values()) {
      if (!win.isDestroyed()) {
        win.webContents.send('sync:status-changed', status);
      }
    }
    if (this.managerWindow && !this.managerWindow.isDestroyed()) {
      this.managerWindow.webContents.send('sync:status-changed', status);
    }
  }
}
