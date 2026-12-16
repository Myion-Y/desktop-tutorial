import { DRIVE_SCOPE, fetchUserEmail } from '../shared/googleDriveApi';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisError {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (resp: TokenResponse) => void;
            error_callback?: (err: GisError) => void;
          }) => GisTokenClient;
          revoke?: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

const TOKEN_STORAGE_KEY = 'desktopmemo_google_token_v1';

interface StoredWebToken {
  accessToken: string;
  expiresAt: number;
  userEmail: string | null;
}

let gisLoadPromise: Promise<void> | null = null;

export function preloadGisScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Google 로그인 스크립트를 불러오지 못했습니다.')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('오프라인이거나 Google 로그인 스크립트를 불러올 수 없습니다.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export function isGisReady(): boolean {
  return Boolean(window.google?.accounts?.oauth2?.initTokenClient);
}

export function loadStoredWebToken(): StoredWebToken | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredWebToken;
    if (!parsed.accessToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredWebToken(token: StoredWebToken | null): void {
  if (!token) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return;
  }
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(token));
}

export function hasValidStoredToken(): boolean {
  const tok = loadStoredWebToken();
  return Boolean(tok && tok.expiresAt - 60_000 > Date.now());
}

/**
 * Must be invoked directly from a user click/tap handler so Android Chrome PWA
 * does not block the OAuth popup.
 */
export function requestWebGoogleTokenSync(params: {
  clientId: string;
  hintEmail?: string | null;
  forceConsent?: boolean;
}): Promise<StoredWebToken> {
  const { clientId, hintEmail, forceConsent } = params;
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    return Promise.reject(
      new Error('Google 인증 모듈이 아직 준비되지 않았습니다. 잠시 후 다시 눌러 주세요.'),
    );
  }
  if (!clientId.trim()) {
    return Promise.reject(
      new Error('먼저 설정에서 Google 웹 애플리케이션 클라이언트 ID를 입력해 주세요.'),
    );
  }

  return new Promise<StoredWebToken>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPE,
      hint: hintEmail || undefined,
      callback: async (resp: TokenResponse) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(resp.error_description || resp.error || 'Google 인증에 실패했습니다.'),
          );
          return;
        }
        const expiresIn = Number(resp.expires_in ?? 3600);
        const email = (await fetchUserEmail(resp.access_token)) || hintEmail || null;
        const stored: StoredWebToken = {
          accessToken: resp.access_token,
          expiresAt: Date.now() + expiresIn * 1000,
          userEmail: email,
        };
        saveStoredWebToken(stored);
        resolve(stored);
      },
      error_callback: (err: GisError) => {
        if (err?.type === 'popup_failed_to_open') {
          reject(
            new Error(
              '브라우저가 Google 로그인 팝업을 차단했습니다. 크롬 사이트 설정에서 팝업을 허용한 뒤 다시 시도해 주세요.',
            ),
          );
          return;
        }
        if (err?.type === 'popup_closed') {
          reject(new Error('Google 로그인 창이 닫혔습니다.'));
          return;
        }
        reject(new Error(err?.message || 'Google 로그인 중 오류가 발생했습니다.'));
      },
    });

    client.requestAccessToken({
      prompt: forceConsent || !hintEmail ? 'consent' : '',
      hint: hintEmail || undefined,
    });
  });
}

export function disconnectWebGoogle(): void {
  const tok = loadStoredWebToken();
  if (tok?.accessToken && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(tok.accessToken);
    } catch {
      // Ignore revoke error when offline
    }
  }
  saveStoredWebToken(null);
}
