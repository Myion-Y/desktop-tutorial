import { Menu, Tray, app, nativeImage } from 'electron';
import path from 'node:path';
import type { DesktopStore } from './store';
import type { WindowManager } from './windowManager';

export interface TrayActions {
  onCreateMemo: () => void;
  onSyncNow: () => void;
  onToggleLaunchAtLogin: (enabled: boolean) => void;
  onQuit: () => void;
}

export class AppTray {
  private tray: Tray | null = null;
  private readonly store: DesktopStore;
  private readonly windowManager: WindowManager;
  private readonly actions: TrayActions;

  constructor(store: DesktopStore, windowManager: WindowManager, actions: TrayActions) {
    this.store = store;
    this.windowManager = windowManager;
    this.actions = actions;
  }

  init(): void {
    const iconPath = app.isPackaged
      ? path.join(process.resourcesPath, 'resources', 'tray-icon.png')
      : path.join(process.cwd(), 'resources', 'tray-icon.png');

    const img = nativeImage.createFromPath(iconPath);
    this.tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
    this.tray.setToolTip('DesktopMemo — 바탕화면 메모');
    this.tray.on('click', () => {
      this.windowManager.showAllStickyWindows();
    });
    this.tray.on('double-click', () => {
      this.windowManager.openManagerWindow();
    });
    this.refreshMenu();
  }

  refreshMenu(): void {
    if (!this.tray) return;
    const settings = this.store.getSettings();
    const menu = Menu.buildFromTemplate([
      {
        label: '새 메모 만들기 (Ctrl+Alt+N)',
        click: () => this.actions.onCreateMemo(),
      },
      {
        label: '메모 목록 열기 (Ctrl+Alt+L)',
        click: () => this.windowManager.openManagerWindow(),
      },
      { type: 'separator' },
      {
        label: '모든 메모 앞으로 보이기 (Ctrl+Alt+M)',
        click: () => this.windowManager.showAllStickyWindows(),
      },
      {
        label: '모든 바탕화면 메모 숨기기',
        click: () => this.windowManager.hideAllStickyWindows(),
      },
      {
        label: '바탕화면 메모 정렬 (오른쪽)',
        click: () => this.windowManager.arrangeWindows('right'),
      },
      {
        label: '바탕화면 메모 정렬 (왼쪽)',
        click: () => this.windowManager.arrangeWindows('left'),
      },
      { type: 'separator' },
      {
        label: 'Google 드라이브 지금 동기화',
        click: () => this.actions.onSyncNow(),
      },
      {
        label: 'Windows 시작 시 자동 실행',
        type: 'checkbox',
        checked: settings.launchAtLogin,
        click: (item) => this.actions.onToggleLaunchAtLogin(item.checked),
      },
      { type: 'separator' },
      {
        label: '종료',
        click: () => this.actions.onQuit(),
      },
    ]);
    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
