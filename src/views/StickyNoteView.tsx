import { LayoutGrid, Lock, Palette, Pin, Plus, Trash2, Unlock, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppearancePopover } from '../components/AppearancePopover';
import { LockModal, LockedOverlay } from '../components/LockModal';
import { MemoEditor } from '../components/MemoEditor';
import { getBridge } from '../platform/bridge';
import { getMemoColorTokens } from '../shared/colors';
import {
  decryptMemoContent,
  encryptMemoContent,
  type DecryptedMemoSecret,
} from '../shared/cryptoLock';
import { extractPlainText, sanitizeMemoHtml } from '../shared/memoUtils';
import type { Memo, SyncStatus } from '../shared/types';

interface StickyNoteViewProps {
  memo: Memo | undefined;
  isDark: boolean;
  syncStatus: SyncStatus;
}

export function StickyNoteView({ memo, isDark, syncStatus }: StickyNoteViewProps) {
  const bridge = getBridge();
  const [title, setTitle] = useState(memo?.title ?? '');
  const [showAppearance, setShowAppearance] = useState(false);
  const [lockModalMode, setLockModalMode] = useState<'lock' | 'unlock' | null>(null);
  const [unlockedSession, setUnlockedSession] = useState<{
    secret: DecryptedMemoSecret;
    password: string;
  } | null>(null);

  const draggingRef = useRef(false);
  const titleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockedSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!memo) return;
    if (!memo.isLocked) {
      setTitle(memo.title);
      setUnlockedSession(null);
    } else if (unlockedSession) {
      setTitle(unlockedSession.secret.title);
    } else {
      setTitle(memo.title);
    }
  }, [memo?.id, memo?.title, memo?.isLocked, unlockedSession]);

  if (!memo) {
    return (
      <div className="locked-pane">
        <div style={{ fontSize: 14 }}>메모를 찾을 수 없습니다.</div>
        <button type="button" className="btn btn-sm" onClick={() => void bridge.openManager()}>
          목록 열기
        </button>
      </div>
    );
  }

  const tokens = getMemoColorTokens(memo.color, isDark);
  const styleVars = {
    '--memo-bg': tokens.bg,
    '--memo-header': tokens.headerBg,
    '--memo-border': tokens.border,
    '--memo-text': tokens.text,
    '--memo-muted': tokens.mutedText,
    '--memo-accent': tokens.accent,
    '--memo-checkbox': tokens.checkboxBg,
  } as React.CSSProperties;

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    bridge.dragStart(memo.id);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    bridge.dragMove(memo.id, e.shiftKey);
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    bridge.dragEnd(memo.id);
  };

  const scheduleLockedEncryptSave = (nextSecret: DecryptedMemoSecret, password: string) => {
    if (!memo) return;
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

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (memo.isLocked && unlockedSession) {
      const nextSecret = { ...unlockedSession.secret, title: val };
      setUnlockedSession({ secret: nextSecret, password: unlockedSession.password });
      scheduleLockedEncryptSave(nextSecret, unlockedSession.password);
      return;
    }
    if (titleTimerRef.current) clearTimeout(titleTimerRef.current);
    titleTimerRef.current = setTimeout(() => {
      void bridge.updateMemo(memo.id, { title: val });
    }, 250);
  };

  const handleContentChange = (html: string) => {
    if (memo.isLocked && unlockedSession) {
      const nextSecret = {
        ...unlockedSession.secret,
        contentHtml: html,
        plainText: extractPlainText(html),
      };
      setUnlockedSession({ secret: nextSecret, password: unlockedSession.password });
      scheduleLockedEncryptSave(nextSecret, unlockedSession.password);
      return;
    }
    if (contentTimerRef.current) clearTimeout(contentTimerRef.current);
    contentTimerRef.current = setTimeout(() => {
      void bridge.updateMemo(memo.id, { contentHtml: html });
    }, 280);
  };

  const handleUnlockWithPassword = async (password: string) => {
    if (!memo.encryptedPayload) return;
    const secret = await decryptMemoContent(memo.encryptedPayload, password);
    setUnlockedSession({ secret, password });
    setTitle(secret.title);
  };

  const activeContentHtml = memo.isLocked
    ? unlockedSession?.secret.contentHtml ?? '<p></p>'
    : memo.contentHtml;

  const showLockedWall = memo.isLocked && !unlockedSession;

  return (
    <div className="sticky-shell" style={styleVars}>
      <div
        className="sticky-header"
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
      >
        <button
          type="button"
          className="icon-btn"
          title="새 메모 만들기"
          aria-label="새 메모"
          onClick={() => void bridge.createMemo()}
        >
          <Plus size={15} />
        </button>

        <input
          className="sticky-title-input"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder="제목 없음"
          disabled={showLockedWall}
        />

        <button
          type="button"
          className={`icon-btn ${memo.alwaysOnTop ? 'is-active' : ''}`}
          title={memo.alwaysOnTop ? '항상 위 해제' : '항상 위에 표시'}
          aria-label="항상 위에 표시"
          onClick={() => void bridge.updateMemo(memo.id, { alwaysOnTop: !memo.alwaysOnTop }, { contentChanged: false })}
        >
          <Pin size={14} />
        </button>

        {memo.isLocked && unlockedSession && (
          <button
            type="button"
            className="icon-btn is-active"
            title="다시 잠그기"
            aria-label="다시 잠그기"
            onClick={() => setUnlockedSession(null)}
          >
            <Lock size={14} />
          </button>
        )}

        <button
          type="button"
          className={`icon-btn ${showAppearance ? 'is-active' : ''}`}
          title="색상 · 투명도 · 잠금"
          aria-label="꾸미기"
          onClick={() => setShowAppearance((v) => !v)}
        >
          <Palette size={14} />
        </button>

        <button
          type="button"
          className="icon-btn"
          title="메모 목록 열기"
          aria-label="메모 목록"
          onClick={() => void bridge.openManager()}
        >
          <LayoutGrid size={14} />
        </button>

        <button
          type="button"
          className="icon-btn danger"
          title="메모 삭제"
          aria-label="메모 삭제"
          onClick={() => {
            if (window.confirm('이 메모를 삭제하시겠습니까?')) {
              void bridge.deleteMemo(memo.id);
            }
          }}
        >
          <Trash2 size={14} />
        </button>

        <button
          type="button"
          className="icon-btn"
          title="바탕화면에서 숨기기 (목록에 보관)"
          aria-label="숨기기"
          onClick={() => void bridge.hideMemoWindow(memo.id)}
        >
          <X size={15} />
        </button>
      </div>

      {showAppearance && (
        <AppearancePopover
          memo={memo}
          isElectron={bridge.isElectron}
          onChangeColor={(color) => void bridge.updateMemo(memo.id, { color })}
          onChangeOpacity={(opacity) =>
            void bridge.updateMemo(memo.id, { opacity }, { contentChanged: false })
          }
          onToggleAlwaysOnTop={() =>
            void bridge.updateMemo(
              memo.id,
              { alwaysOnTop: !memo.alwaysOnTop },
              { contentChanged: false },
            )
          }
          onTogglePinned={() => void bridge.updateMemo(memo.id, { isPinned: !memo.isPinned })}
          onRequestLockAction={() => {
            setShowAppearance(false);
            setLockModalMode(memo.isLocked ? 'unlock' : 'lock');
          }}
          onClose={() => setShowAppearance(false)}
        />
      )}

      {showLockedWall ? (
        <LockedOverlay onUnlockWithPassword={handleUnlockWithPassword} />
      ) : (
        <MemoEditor
          memoId={memo.id}
          contentHtml={activeContentHtml}
          fontSize={memo.fontSize}
          onChangeHtml={handleContentChange}
          onChangeFontSize={(fontSize) => void bridge.updateMemo(memo.id, { fontSize })}
          footerRight={
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {memo.isLocked && unlockedSession && (
                <button
                  type="button"
                  className="toolbar-btn"
                  title="잠금 영구 해제"
                  onClick={() => setLockModalMode('unlock')}
                >
                  <Unlock size={13} />
                </button>
              )}
              {syncStatus.isConnected && (
                <span
                  className={`sync-dot ${
                    syncStatus.state === 'syncing'
                      ? 'syncing'
                      : syncStatus.state === 'error'
                        ? 'error'
                        : 'connected'
                  }`}
                  title={
                    syncStatus.state === 'syncing'
                      ? '동기화 중...'
                      : syncStatus.errorMessage || 'Google 드라이브 연결됨'
                  }
                />
              )}
            </div>
          }
        />
      )}

      {lockModalMode && (
        <LockModal
          memo={memo}
          mode={lockModalMode}
          onApplyMemo={async (updated) => {
            await bridge.updateMemo(memo.id, updated);
            if (!updated.isLocked) setUnlockedSession(null);
          }}
          onTemporaryUnlock={(secret, password) => setUnlockedSession({ secret, password })}
          onClose={() => setLockModalMode(null)}
        />
      )}
    </div>
  );
}
