import { Lock, Unlock, X } from 'lucide-react';
import { useState } from 'react';
import { decryptMemoContent, lockMemo, unlockMemoPermanently } from '../shared/cryptoLock';
import type { Memo } from '../shared/types';

interface LockModalProps {
  memo: Memo;
  mode: 'lock' | 'unlock';
  onApplyMemo: (updated: Memo) => Promise<void>;
  onTemporaryUnlock?: (
    secret: { title: string; contentHtml: string; plainText: string },
    password: string,
  ) => void;
  onClose: () => void;
}

export function LockModal({
  memo,
  mode,
  onApplyMemo,
  onTemporaryUnlock,
  onClose,
}: LockModalProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [keepTitle, setKeepTitle] = useState(true);
  const [permanentUnlock, setPermanentUnlock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'lock') {
      if (password.length < 4) {
        setError('비밀번호는 최소 4자 이상 입력해 주세요.');
        return;
      }
      if (password !== confirm) {
        setError('비밀번호 확인이 일치하지 않습니다.');
        return;
      }
      setBusy(true);
      try {
        const locked = await lockMemo(memo, password, keepTitle);
        await onApplyMemo(locked);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : '암호화에 실패했습니다.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!password) {
      setError('비밀번호를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      if (permanentUnlock || !onTemporaryUnlock) {
        const unlocked = await unlockMemoPermanently(memo, password);
        await onApplyMemo(unlocked);
      } else if (memo.encryptedPayload) {
        const secret = await decryptMemoContent(memo.encryptedPayload, password);
        onTemporaryUnlock(secret, password);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '비밀번호가 일치하지 않습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {mode === 'lock' ? <Lock size={18} /> : <Unlock size={18} />}
            {mode === 'lock' ? '메모 비밀번호 잠금' : '잠긴 메모 열기'}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="field-label">비밀번호</label>
            <input
              type="password"
              className="text-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'lock' ? '4자 이상 입력' : '잠금 비밀번호 입력'}
              autoFocus
            />
          </div>

          {mode === 'lock' && (
            <>
              <div>
                <label className="field-label">비밀번호 확인</label>
                <input
                  type="password"
                  className="text-input"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="비밀번호 다시 입력"
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={keepTitle}
                  onChange={(e) => setKeepTitle(e.target.checked)}
                />
                제목은 숨기지 않고 목록에 표시
              </label>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                본문은 AES-256-GCM으로 암호화되어 저장되며 Google 드라이브에도 암호화된 상태로 동기화됩니다.
              </p>
            </>
          )}

          {mode === 'unlock' && onTemporaryUnlock && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={permanentUnlock}
                onChange={(e) => setPermanentUnlock(e.target.checked)}
              />
              이 메모의 잠금을 영구 해제하기
            </label>
          )}

          {error && (
            <div style={{ fontSize: 13, color: 'var(--danger)', fontWeight: 600 }}>{error}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn" onClick={onClose}>
              취소
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? '처리 중...' : mode === 'lock' ? '잠그기' : '열기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface LockedOverlayProps {
  onUnlockWithPassword: (password: string) => Promise<void>;
}

export function LockedOverlay({ onUnlockWithPassword }: LockedOverlayProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setError(null);
    setBusy(true);
    try {
      await onUnlockWithPassword(password);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '비밀번호가 일치하지 않습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="locked-pane">
      <Lock size={26} style={{ opacity: 0.75 }} />
      <div style={{ fontSize: 14, fontWeight: 700 }}>잠긴 메모입니다</div>
      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 230 }}
      >
        <input
          type="password"
          className="text-input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="비밀번호 입력"
        />
        {error && <div style={{ fontSize: 12.5, color: 'var(--danger)' }}>{error}</div>}
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          {busy ? '확인 중...' : '잠금 해제'}
        </button>
      </form>
    </div>
  );
}
