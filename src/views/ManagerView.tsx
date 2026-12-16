import {
  AlignRight,
  ArrowLeft,
  CheckSquare,
  Cloud,
  Eye,
  EyeOff,
  Lock,
  Moon,
  Palette,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppearancePopover } from '../components/AppearancePopover';
import { LockModal, LockedOverlay } from '../components/LockModal';
import { MemoEditor } from '../components/MemoEditor';
import { SettingsModal } from '../components/SettingsModal';
import { getBridge } from '../platform/bridge';
import { getMemoColorTokens } from '../shared/colors';
import {
  decryptMemoContent,
  encryptMemoContent,
  type DecryptedMemoSecret,
} from '../shared/cryptoLock';
import {
  extractPlainText,
  formatRelativeTimeKo,
  getChecklistStats,
  sanitizeMemoHtml,
} from '../shared/memoUtils';
import type { AppSettings, Memo, SyncStatus } from '../shared/types';

interface ManagerViewProps {
  memos: Memo[];
  settings: AppSettings;
  syncStatus: SyncStatus;
  hasDesktopClientSecret: boolean;
  isDark: boolean;
}

type FilterTab = 'all' | 'pinned' | 'locked' | 'open';
type SortMode = 'updated' | 'created' | 'title';

export function ManagerView({
  memos,
  settings,
  syncStatus,
  hasDesktopClientSecret,
  isDark,
}: ManagerViewProps) {
  const bridge = getBridge();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [sortMode, setSortMode] = useState<SortMode>('updated');
  const [showSettings, setShowSettings] = useState(false);

  // Mobile / Web full-screen editor state
  const [editingMemoId, setEditingMemoId] = useState<string | null>(null);
  const [mobileTitle, setMobileTitle] = useState('');
  const [showMobilePalette, setShowMobilePalette] = useState(false);
  const [lockModal, setLockModal] = useState<{ memo: Memo; mode: 'lock' | 'unlock' } | null>(null);
  const [unlockedSession, setUnlockedSession] = useState<{
    secret: DecryptedMemoSecret;
    password: string;
  } | null>(null);

  const titleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockedSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeMemos = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = memos.filter((m) => {
      if (m.deletedAt) return false;
      if (filter === 'pinned' && !m.isPinned) return false;
      if (filter === 'locked' && !m.isLocked) return false;
      if (filter === 'open' && !m.isOpenOnDesktop) return false;
      if (q) {
        const titleHit = m.title.toLowerCase().includes(q);
        const bodyHit = !m.isLocked && m.plainText.toLowerCase().includes(q);
        return titleHit || bodyHit;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (sortMode === 'title') {
        return (a.title || '제목 없음').localeCompare(b.title || '제목 없음', 'ko');
      }
      if (sortMode === 'created') {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
    return filtered;
  }, [memos, query, filter, sortMode]);

  const editingMemo = useMemo(
    () => memos.find((m) => m.id === editingMemoId && !m.deletedAt) ?? null,
    [memos, editingMemoId],
  );

  useEffect(() => {
    if (!editingMemo) {
      setMobileTitle('');
      return;
    }
    if (editingMemo.isLocked && unlockedSession) {
      setMobileTitle(unlockedSession.secret.title);
    } else {
      setMobileTitle(editingMemo.title);
    }
  }, [editingMemo?.id, editingMemo?.isLocked, unlockedSession]);

  const scheduleLockedMobileSave = (
    memo: Memo,
    nextSecret: DecryptedMemoSecret,
    password: string,
  ) => {
    if (lockedSaveTimerRef.current) clearTimeout(lockedSaveTimerRef.current);
    lockedSaveTimerRef.current = setTimeout(() => {
      void (async () => {
        const sanitized = sanitizeMemoHtml(nextSecret.contentHtml);
        const secretToSave: DecryptedMemoSecret = {
          title: nextSecret.title,
          contentHtml: sanitized,
          plainText: extractPlainText(sanitized),
        };
        const encryptedPayload = await encryptMemoContent(secretToSave, password);
        await bridge.updateMemo(memo.id, {
          encryptedPayload,
          title: memo.title === '잠긴 메모' ? '잠긴 메모' : secretToSave.title,
        });
      })();
    }, 350);
  };

  const handleCreateMemo = async () => {
    const created = await bridge.createMemo();
    if (!bridge.isElectron) {
      setUnlockedSession(null);
      setEditingMemoId(created.id);
    }
  };

  const handleOpenCard = (memo: Memo) => {
    if (bridge.isElectron) {
      void bridge.openMemoWindow(memo.id);
    } else {
      setUnlockedSession(null);
      setShowMobilePalette(false);
      setEditingMemoId(memo.id);
    }
  };

  const toggleQuickTheme = () => {
    const next = isDark ? 'light' : 'dark';
    void bridge.updateSettings({ theme: next });
  };

  const syncLabel =
    syncStatus.state === 'syncing'
      ? '동기화 중...'
      : syncStatus.state === 'offline'
        ? '오프라인'
        : syncStatus.isConnected
          ? syncStatus.lastSyncedAt
            ? formatRelativeTimeKo(syncStatus.lastSyncedAt)
            : '연결됨'
          : '드라이브 연결';

  const dotClass =
    syncStatus.state === 'syncing'
      ? 'syncing'
      : syncStatus.state === 'error'
        ? 'error'
        : syncStatus.isConnected
          ? 'connected'
          : '';

  return (
    <div className="manager-shell">
      <header className="manager-topbar">
        <div className="manager-topbar-row">
          <div className="brand-mark">
            <img
              src="./favicon.svg"
              alt=""
              width={26}
              height={26}
              style={{ borderRadius: 6, flexShrink: 0 }}
            />
            <h1 className="brand-name">DesktopMemo</h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {bridge.isElectron && (
              <button
                type="button"
                className="btn btn-sm"
                title="바탕화면 메모 오른쪽으로 일괄 정렬"
                onClick={() => void bridge.arrangeWindows('right')}
              >
                <AlignRight size={14} />
                <span className="sync-label-text">정렬</span>
              </button>
            )}

            <button
              type="button"
              className="sync-pill"
              onClick={() => {
                if (syncStatus.isConnected) {
                  void bridge.syncNow();
                } else {
                  setShowSettings(true);
                }
              }}
              title={syncStatus.errorMessage || 'Google 드라이브 동기화'}
            >
              <span className={`sync-dot ${dotClass}`} />
              {syncStatus.state === 'syncing' ? <RefreshCw size={13} /> : <Cloud size={13} />}
              <span className="sync-label-text tabular">{syncLabel}</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              style={{ width: 32, height: 32 }}
              onClick={toggleQuickTheme}
              title={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
              aria-label="테마 전환"
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <button
              type="button"
              className="icon-btn"
              style={{ width: 32, height: 32 }}
              onClick={() => setShowSettings(true)}
              title="설정"
              aria-label="설정"
            >
              <Settings size={16} />
            </button>
          </div>
        </div>

        <div className="manager-controls">
          <div className="search-box">
            <Search size={15} />
            <input
              className="search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="제목 또는 내용 검색..."
            />
          </div>

          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${filter === 'all' ? 'is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              전체
            </button>
            <button
              type="button"
              className={`segmented-btn ${filter === 'pinned' ? 'is-active' : ''}`}
              onClick={() => setFilter('pinned')}
            >
              고정
            </button>
            <button
              type="button"
              className={`segmented-btn ${filter === 'locked' ? 'is-active' : ''}`}
              onClick={() => setFilter('locked')}
            >
              잠금
            </button>
            {bridge.isElectron && (
              <button
                type="button"
                className={`segmented-btn ${filter === 'open' ? 'is-active' : ''}`}
                onClick={() => setFilter('open')}
              >
                표시 중
              </button>
            )}
          </div>

          <select
            className="sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="정렬 기준"
          >
            <option value="updated">최근 수정순</option>
            <option value="created">최근 생성순</option>
            <option value="title">제목순</option>
          </select>
        </div>
      </header>

      <main className="manager-main">
        {activeMemos.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '56px 16px',
              color: 'var(--text-secondary)',
              fontSize: 14,
            }}
          >
            표시할 메모가 없습니다. 우하단 &quot;+ 새 메모&quot; 버튼으로 첫 메모를 만들어 보세요.
          </div>
        ) : (
          <div className="memo-grid">
            {activeMemos.map((memo) => {
              const tokens = getMemoColorTokens(memo.color, isDark);
              const stats = memo.isLocked ? { total: 0, done: 0 } : getChecklistStats(memo.contentHtml);
              const cardStyle = {
                '--memo-bg': tokens.bg,
                '--memo-header': tokens.headerBg,
                '--memo-border': tokens.border,
                '--memo-text': tokens.text,
                '--memo-muted': tokens.mutedText,
                '--memo-accent': tokens.accent,
              } as React.CSSProperties;

              return (
                <article
                  key={memo.id}
                  className="memo-card"
                  style={cardStyle}
                  onClick={() => handleOpenCard(memo)}
                >
                  <div className="memo-card-header">
                    <h2 className="memo-card-title">{memo.title || '제목 없음'}</h2>
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 2 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {memo.isLocked && <Lock size={13} style={{ marginRight: 3, opacity: 0.75 }} />}
                      {memo.isPinned && <Pin size={13} style={{ marginRight: 3, color: tokens.accent }} />}
                      {bridge.isElectron && (
                        <button
                          type="button"
                          className="icon-btn"
                          title={memo.isOpenOnDesktop ? '바탕화면에서 숨기기' : '바탕화면에 띄우기'}
                          onClick={() =>
                            memo.isOpenOnDesktop
                              ? void bridge.hideMemoWindow(memo.id)
                              : void bridge.openMemoWindow(memo.id)
                          }
                        >
                          {memo.isOpenOnDesktop ? <Eye size={14} /> : <EyeOff size={14} />}
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn danger"
                        title="삭제"
                        onClick={() => {
                          if (window.confirm('이 메모를 삭제하시겠습니까?')) {
                            void bridge.deleteMemo(memo.id);
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="memo-card-body">
                    {memo.isLocked ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: tokens.mutedText }}>
                        <Lock size={14} />
                        <span>비밀번호로 잠긴 메모입니다.</span>
                      </div>
                    ) : memo.plainText ? (
                      memo.plainText
                    ) : (
                      <span style={{ color: tokens.mutedText }}>내용 없음</span>
                    )}
                  </div>

                  <div className="memo-card-footer tabular">
                    <span>{formatRelativeTimeKo(memo.updatedAt)}</span>
                    {stats.total > 0 && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <CheckSquare size={12} /> {stats.done}/{stats.total}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <button type="button" className="fab-add" onClick={() => void handleCreateMemo()}>
        <Plus size={18} />
        <span>새 메모</span>
      </button>

      {/* Mobile / Web Fullscreen Editor */}
      {!bridge.isElectron && editingMemo && (
        <div
          className="mobile-editor-overlay"
          style={
            (() => {
              const tokens = getMemoColorTokens(editingMemo.color, isDark);
              return {
                '--memo-bg': tokens.bg,
                '--memo-header': tokens.headerBg,
                '--memo-border': tokens.border,
                '--memo-text': tokens.text,
                '--memo-muted': tokens.mutedText,
                '--memo-accent': tokens.accent,
                '--memo-checkbox': tokens.checkboxBg,
              } as React.CSSProperties;
            })()
          }
        >
          <div className="mobile-editor-header">
            <button
              type="button"
              className="icon-btn"
              style={{ width: 36, height: 36 }}
              aria-label="뒤로"
              onClick={() => {
                setEditingMemoId(null);
                setUnlockedSession(null);
                setShowMobilePalette(false);
              }}
            >
              <ArrowLeft size={19} />
            </button>

            <input
              className="mobile-title-input"
              value={mobileTitle}
              disabled={editingMemo.isLocked && !unlockedSession}
              placeholder="제목 없음"
              onChange={(e) => {
                const val = e.target.value;
                setMobileTitle(val);
                if (editingMemo.isLocked && unlockedSession) {
                  const nextSecret = { ...unlockedSession.secret, title: val };
                  setUnlockedSession({ secret: nextSecret, password: unlockedSession.password });
                  scheduleLockedMobileSave(editingMemo, nextSecret, unlockedSession.password);
                  return;
                }
                if (titleTimerRef.current) clearTimeout(titleTimerRef.current);
                titleTimerRef.current = setTimeout(() => {
                  void bridge.updateMemo(editingMemo.id, { title: val });
                }, 220);
              }}
            />

            <button
              type="button"
              className={`icon-btn ${editingMemo.isPinned ? 'is-active' : ''}`}
              style={{ width: 34, height: 34 }}
              onClick={() => void bridge.updateMemo(editingMemo.id, { isPinned: !editingMemo.isPinned })}
              aria-label="상단 고정"
            >
              <Pin size={16} />
            </button>

            <button
              type="button"
              className={`icon-btn ${showMobilePalette ? 'is-active' : ''}`}
              style={{ width: 34, height: 34 }}
              onClick={() => setShowMobilePalette((v) => !v)}
              aria-label="색상 및 잠금"
            >
              <Palette size={16} />
            </button>

            <button
              type="button"
              className="icon-btn danger"
              style={{ width: 34, height: 34 }}
              aria-label="삭제"
              onClick={() => {
                if (window.confirm('이 메모를 삭제하시겠습니까?')) {
                  void bridge.deleteMemo(editingMemo.id);
                  setEditingMemoId(null);
                }
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>

          {showMobilePalette && (
            <AppearancePopover
              memo={editingMemo}
              isElectron={false}
              onChangeColor={(color) => void bridge.updateMemo(editingMemo.id, { color })}
              onChangeOpacity={() => {}}
              onToggleAlwaysOnTop={() => {}}
              onTogglePinned={() =>
                void bridge.updateMemo(editingMemo.id, { isPinned: !editingMemo.isPinned })
              }
              onRequestLockAction={() => {
                setShowMobilePalette(false);
                setLockModal({
                  memo: editingMemo,
                  mode: editingMemo.isLocked ? 'unlock' : 'lock',
                });
              }}
              onClose={() => setShowMobilePalette(false)}
            />
          )}

          {editingMemo.isLocked && !unlockedSession ? (
            <LockedOverlay
              onUnlockWithPassword={async (password) => {
                if (!editingMemo.encryptedPayload) return;
                const secret = await decryptMemoContent(editingMemo.encryptedPayload, password);
                setUnlockedSession({ secret, password });
                setMobileTitle(secret.title);
              }}
            />
          ) : (
            <MemoEditor
              memoId={editingMemo.id}
              contentHtml={
                editingMemo.isLocked && unlockedSession
                  ? unlockedSession.secret.contentHtml
                  : editingMemo.contentHtml
              }
              fontSize={editingMemo.fontSize}
              onChangeHtml={(html) => {
                if (editingMemo.isLocked && unlockedSession) {
                  const nextSecret = {
                    ...unlockedSession.secret,
                    contentHtml: html,
                    plainText: extractPlainText(html),
                  };
                  setUnlockedSession({ secret: nextSecret, password: unlockedSession.password });
                  scheduleLockedMobileSave(editingMemo, nextSecret, unlockedSession.password);
                  return;
                }
                if (contentTimerRef.current) clearTimeout(contentTimerRef.current);
                contentTimerRef.current = setTimeout(() => {
                  void bridge.updateMemo(editingMemo.id, { contentHtml: html });
                }, 250);
              }}
              onChangeFontSize={(fontSize) => void bridge.updateMemo(editingMemo.id, { fontSize })}
              footerRight={
                editingMemo.isLocked && unlockedSession ? (
                  <button
                    type="button"
                    className="toolbar-btn"
                    onClick={() => setLockModal({ memo: editingMemo, mode: 'unlock' })}
                  >
                    잠금 해제
                  </button>
                ) : null
              }
            />
          )}
        </div>
      )}

      {lockModal && (
        <LockModal
          memo={lockModal.memo}
          mode={lockModal.mode}
          onApplyMemo={async (updated) => {
            await bridge.updateMemo(lockModal.memo.id, updated);
            if (!updated.isLocked) setUnlockedSession(null);
          }}
          onTemporaryUnlock={(secret, password) => setUnlockedSession({ secret, password })}
          onClose={() => setLockModal(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          isElectron={bridge.isElectron}
          settings={settings}
          syncStatus={syncStatus}
          hasDesktopClientSecret={hasDesktopClientSecret}
          onUpdateSettings={(patch) => bridge.updateSettings(patch)}
          onSaveGoogleCredentials={(id, secret) => bridge.saveGoogleCredentials(id, secret)}
          onConnectGoogle={(id, secret) => bridge.connectGoogle(id, secret)}
          onDisconnectGoogle={() => bridge.disconnectGoogle()}
          onSyncNow={() => bridge.syncNow()}
          onExportJson={() => bridge.exportJson()}
          onImportJsonElectron={bridge.importJson}
          onImportJsonWeb={bridge.importJsonFromFile}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
