import { Cloud, Copy, Download, RefreshCw, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { ALLOWED_FONT_SIZES, formatRelativeTimeKo } from '../shared/memoUtils';
import type { AppSettings, SyncStatus, ThemeMode } from '../shared/types';

interface SettingsModalProps {
  isElectron: boolean;
  settings: AppSettings;
  syncStatus: SyncStatus;
  hasDesktopClientSecret: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  onSaveGoogleCredentials: (clientId: string, clientSecret: string) => Promise<void>;
  onConnectGoogle: (clientId?: string, clientSecret?: string) => Promise<SyncStatus>;
  onDisconnectGoogle: () => Promise<SyncStatus>;
  onSyncNow: () => Promise<SyncStatus>;
  onExportJson: () => Promise<{ canceled: boolean; filePath?: string }>;
  onImportJsonElectron?: () => Promise<{ canceled: boolean; importedCount: number }>;
  onImportJsonWeb?: (file: File) => Promise<{ importedCount: number }>;
  onClose: () => void;
}

export function SettingsModal({
  isElectron,
  settings,
  syncStatus,
  hasDesktopClientSecret,
  onUpdateSettings,
  onSaveGoogleCredentials,
  onConnectGoogle,
  onDisconnectGoogle,
  onSyncNow,
  onExportJson,
  onImportJsonElectron,
  onImportJsonWeb,
  onClose,
}: SettingsModalProps) {
  const [desktopClientId, setDesktopClientId] = useState(settings.googleDesktopClientId);
  const [desktopClientSecret, setDesktopClientSecret] = useState('');
  const [webClientId, setWebClientId] = useState(settings.googleWebClientId);
  const [showGuide, setShowGuide] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleConnectClick = () => {
    setNotice(null);
    if (isElectron) {
      void onSaveGoogleCredentials(desktopClientId, desktopClientSecret).then(() =>
        onConnectGoogle(desktopClientId, desktopClientSecret),
      );
    } else {
      // Must execute synchronously inside user click for Android Chrome PWA popup permission
      void onConnectGoogle(webClientId);
    }
  };

  const handleSaveCreds = async () => {
    if (isElectron) {
      await onSaveGoogleCredentials(desktopClientId, desktopClientSecret);
    } else {
      await onSaveGoogleCredentials(webClientId, '');
    }
    setNotice('클라이언트 설정을 저장했습니다.');
  };

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(originUrl);
      setNotice('현재 주소(Origin)를 복사했습니다.');
    } catch {
      setNotice(originUrl);
    }
  };

  const handleImportClick = async () => {
    if (isElectron && onImportJsonElectron) {
      const res = await onImportJsonElectron();
      if (!res.canceled) {
        setNotice(`${res.importedCount}개의 메모를 불러왔습니다.`);
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onImportJsonWeb) return;
    try {
      const res = await onImportJsonWeb(file);
      setNotice(`${res.importedCount}개의 메모를 불러왔습니다.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '파일 가져오기에 실패했습니다.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">설정 및 Google 드라이브 연동</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        {/* Google Drive Sync Section */}
        <section style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
              <Cloud size={17} />
              <span>Google 드라이브 동기화</span>
            </div>
            <span
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: syncStatus.isConnected ? 'var(--success)' : 'var(--text-muted)',
              }}
            >
              {syncStatus.isConnected ? '연결됨' : '연결 안 됨'}
            </span>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 11,
              background: 'var(--surface-app)',
              border: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            {syncStatus.isConnected ? (
              <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                <div>
                  계정: <strong>{syncStatus.userEmail || '연결된 Google 계정'}</strong>
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>
                  저장 경로: <code>내 드라이브/DesktopMemo/memos.json</code>
                </div>
                <div className="tabular" style={{ color: 'var(--text-secondary)' }}>
                  마지막 동기화:{' '}
                  {syncStatus.lastSyncedAt ? formatRelativeTimeKo(syncStatus.lastSyncedAt) : '아직 없음'}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                내 구글 드라이브의 <code>DesktopMemo/memos.json</code> 파일에 메모를 저장해 Windows와
                안드로이드 휴대폰에서 함께 봅니다.
              </div>
            )}

            {isElectron ? (
              <>
                <div>
                  <label className="field-label">Google 데스크톱 앱 클라이언트 ID</label>
                  <input
                    className="text-input"
                    value={desktopClientId}
                    onChange={(e) => setDesktopClientId(e.target.value)}
                    placeholder="xxxx.apps.googleusercontent.com"
                  />
                </div>
                <div>
                  <label className="field-label">
                    클라이언트 보안 비밀번호 (Client Secret){' '}
                    {hasDesktopClientSecret && !desktopClientSecret ? '— 저장됨' : ''}
                  </label>
                  <input
                    type="password"
                    className="text-input"
                    value={desktopClientSecret}
                    onChange={(e) => setDesktopClientSecret(e.target.value)}
                    placeholder={hasDesktopClientSecret ? '변경할 때만 입력' : 'GOCSPX-...'}
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="field-label">Google 웹 애플리케이션 클라이언트 ID</label>
                  <input
                    className="text-input"
                    value={webClientId}
                    onChange={(e) => setWebClientId(e.target.value)}
                    placeholder="xxxx.apps.googleusercontent.com"
                  />
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12.5,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    승인된 자바스크립트 원본: <code>{originUrl}</code>
                  </span>
                  <button type="button" className="btn btn-sm" onClick={handleCopyOrigin}>
                    <Copy size={13} /> 복사
                  </button>
                </div>
              </>
            )}

            {syncStatus.errorMessage && (
              <div style={{ fontSize: 12.5, color: 'var(--danger)', lineHeight: 1.45 }}>
                {syncStatus.errorMessage}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={handleSaveCreds}>
                ID 저장
              </button>
              {syncStatus.isConnected ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={syncStatus.state === 'syncing'}
                    onClick={() => void onSyncNow()}
                  >
                    <RefreshCw size={14} />
                    {syncStatus.state === 'syncing' ? '동기화 중...' : '지금 동기화'}
                  </button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => void onDisconnectGoogle()}>
                    연결 해제
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={handleConnectClick}>
                  Google 드라이브 연결
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowGuide((v) => !v)}
                style={{ marginLeft: 'auto' }}
              >
                {showGuide ? '가이드 접기' : '설정 방법 보기'}
              </button>
            </div>

            {showGuide && (
              <ol
                style={{
                  margin: '4px 0 0',
                  paddingLeft: 18,
                  fontSize: 12.5,
                  lineHeight: 1.65,
                  color: 'var(--text-secondary)',
                }}
              >
                <li>Google Cloud Console에서 프로젝트 1개를 만들고 Google Drive API를 사용 설정합니다.</li>
                <li>
                  OAuth 동의 화면에서 사용자 유형을 <strong>외부</strong>로 만들고,{' '}
                  <strong>앱 게시(프로덕션)</strong>를 눌러 두면 7일마다 로그인이 풀리지 않습니다.
                </li>
                <li>
                  <strong>같은 프로젝트 안에서</strong> Windows용 <code>데스크톱 앱</code> 클라이언트와
                  모바일 PWA용 <code>웹 애플리케이션</code> 클라이언트를 각각 만듭니다(그래야 같은{' '}
                  <code>DesktopMemo/memos.json</code> 파일을 공유합니다).
                </li>
                <li>
                  로그인 시 &quot;Google에서 확인하지 않은 앱&quot; 화면이 나오면{' '}
                  <strong>고급 → DesktopMemo(으)로 이동</strong>을 누르면 됩니다.
                </li>
              </ol>
            )}
          </div>
        </section>

        {/* General & Window Settings */}
        <section style={{ marginBottom: 16 }}>
          <div className="setting-row">
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>화면 테마</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>라이트 · 다크 모드 전환</div>
            </div>
            <div className="segmented">
              {(
                [
                  ['system', '시스템'],
                  ['light', '라이트'],
                  ['dark', '다크'],
                ] as Array<[ThemeMode, string]>
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`segmented-btn ${settings.theme === val ? 'is-active' : ''}`}
                  onClick={() => void onUpdateSettings({ theme: val })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="setting-row">
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>새 메모 기본 글자 크기</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>기본 서체: Noto Sans KR</div>
            </div>
            <select
              className="sort-select tabular"
              value={settings.defaultFontSize}
              onChange={(e) => void onUpdateSettings({ defaultFontSize: Number(e.target.value) })}
            >
              {ALLOWED_FONT_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}px
                </option>
              ))}
            </select>
          </div>

          <div className="setting-row">
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>편집 시 자동 동기화</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>연결된 경우 4초 후 자동 반영</div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSyncEnabled}
              onChange={(e) => void onUpdateSettings({ autoSyncEnabled: e.target.checked })}
            />
          </div>

          {isElectron && (
            <>
              <div className="setting-row">
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>창 가장자리 자석 정렬</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    드래그 시 화면 끝과 다른 메모에 자동 도킹 (Shift 누르면 임시 해제)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.magneticSnap}
                  onChange={(e) => void onUpdateSettings({ magneticSnap: e.target.checked })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Windows 시작 시 자동 실행</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    부팅 시 트레이와 바탕화면 메모 자동 복원
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.launchAtLogin}
                  onChange={(e) => void onUpdateSettings({ launchAtLogin: e.target.checked })}
                />
              </div>
            </>
          )}
        </section>

        {/* Backup / Restore */}
        <section style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>로컬 JSON 백업 / 복원</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void onExportJson().then((r) => !r.canceled && setNotice('JSON 파일로 내보냈습니다.'))}
            >
              <Download size={14} /> 내보내기
            </button>
            <button type="button" className="btn btn-sm" onClick={handleImportClick}>
              <Upload size={14} /> 가져오기
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </div>
        </section>

        {notice && (
          <div style={{ marginTop: 12, fontSize: 13, color: 'var(--success)', fontWeight: 600 }}>
            {notice}
          </div>
        )}
      </div>
    </div>
  );
}
