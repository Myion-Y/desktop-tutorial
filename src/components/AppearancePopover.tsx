import { Lock, Pin, Unlock } from 'lucide-react';
import { MEMO_COLORS } from '../shared/colors';
import type { Memo, MemoColorId } from '../shared/types';

interface AppearancePopoverProps {
  memo: Memo;
  isElectron: boolean;
  onChangeColor: (color: MemoColorId) => void;
  onChangeOpacity: (opacity: number) => void;
  onToggleAlwaysOnTop: () => void;
  onTogglePinned: () => void;
  onRequestLockAction: () => void;
  onClose: () => void;
}

export function AppearancePopover({
  memo,
  isElectron,
  onChangeColor,
  onChangeOpacity,
  onToggleAlwaysOnTop,
  onTogglePinned,
  onRequestLockAction,
  onClose,
}: AppearancePopoverProps) {
  return (
    <div
      className="popover-panel"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700 }}>메모 색상 (16색)</span>
        <button type="button" className="btn btn-sm" onClick={onClose} style={{ height: 24, padding: '0 8px' }}>
          닫기
        </button>
      </div>

      <div className="swatch-grid">
        {MEMO_COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            title={c.nameKo}
            aria-label={c.nameKo}
            className={`swatch-btn ${memo.color === c.id ? 'is-selected' : ''}`}
            style={{ backgroundColor: c.swatch }}
            onClick={() => onChangeColor(c.id)}
          />
        ))}
      </div>

      {isElectron && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
            <span style={{ fontWeight: 600 }}>창 투명도</span>
            <span className="tabular">{Math.round(memo.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={35}
            max={100}
            value={Math.round(memo.opacity * 100)}
            onChange={(e) => onChangeOpacity(Number(e.target.value) / 100)}
            style={{ width: '100%' }}
          />
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
        {isElectron && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ justifyContent: 'space-between', width: '100%' }}
            onClick={onToggleAlwaysOnTop}
          >
            <span>항상 위에 표시</span>
            <span style={{ fontWeight: 700, color: memo.alwaysOnTop ? 'var(--accent-primary)' : 'var(--text-muted)' }}>
              {memo.alwaysOnTop ? '켜짐' : '꺼짐'}
            </span>
          </button>
        )}

        <button
          type="button"
          className="btn btn-sm"
          style={{ justifyContent: 'space-between', width: '100%' }}
          onClick={onTogglePinned}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Pin size={13} /> 목록 상단 고정
          </span>
          <span style={{ fontWeight: 700, color: memo.isPinned ? 'var(--accent-primary)' : 'var(--text-muted)' }}>
            {memo.isPinned ? '고정됨' : '일반'}
          </span>
        </button>

        <button
          type="button"
          className="btn btn-sm"
          style={{ justifyContent: 'space-between', width: '100%' }}
          onClick={onRequestLockAction}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            {memo.isLocked ? <Unlock size={13} /> : <Lock size={13} />}
            {memo.isLocked ? '비밀번호 잠금 해제' : '비밀번호로 잠그기'}
          </span>
        </button>
      </div>
    </div>
  );
}
