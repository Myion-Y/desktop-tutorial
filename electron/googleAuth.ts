import { shell } from 'electron';
import crypto from 'node:crypto';
import http from 'node:http';
import { DRIVE_SCOPE, fetchUserEmail } from '../src/shared/googleDriveApi';
import type { DesktopStore, StoredGoogleAuth } from './store';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

function base64Url(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function renderCallbackHtml(success: boolean, message: string): string {
  const accent = success ? '#0C7A52' : '#BC3B21';
  const title = success ? 'Google 드라이브 연결 완료' : 'Google 연결 실패';
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  body { font-family: 'Malgun Gothic', sans-serif; background: #F8F7F4; color: #1D2129; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
  .card { background: #FFF; border: 1px solid #E2E5EB; border-radius: 14px; padding: 28px 32px; max-width: 420px; text-align: center; box-shadow: 0 8px 24px rgba(0,0,0,0.06); }
  h1 { font-size: 20px; margin: 0 0 10px; color: ${accent}; }
  p { font-size: 14px; line-height: 1.6; color: #4A5260; margin: 0; }
</style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`;
}

export class DesktopGoogleAuth {
  private readonly store: DesktopStore;

  constructor(store: DesktopStore) {
    this.store = store;
  }

  isConnected(): boolean {
    const auth = this.store.getAuth();
    return Boolean(auth?.refreshToken || (auth?.accessToken && auth.expiresAt > Date.now()));
  }

  getUserEmail(): string | null {
    return this.store.getAuth()?.userEmail ?? null;
  }

  hasClientSecret(): boolean {
    return Boolean(this.store.getAuth()?.clientSecret);
  }

  saveClientSecret(secret: string): void {
    const existing = this.store.getAuth();
    if (existing) {
      this.store.saveAuth({ ...existing, clientSecret: secret.trim() });
    } else if (secret.trim()) {
      this.store.saveAuth({
        accessToken: '',
        refreshToken: '',
        expiresAt: 0,
        userEmail: null,
        clientSecret: secret.trim(),
      });
    }
  }

  disconnect(): void {
    const existing = this.store.getAuth();
    if (existing?.clientSecret) {
      this.store.saveAuth({
        accessToken: '',
        refreshToken: '',
        expiresAt: 0,
        userEmail: null,
        clientSecret: existing.clientSecret,
      });
    } else {
      this.store.saveAuth(null);
    }
  }

  async connect(clientIdInput?: string, clientSecretInput?: string): Promise<{ email: string | null }> {
    const settings = this.store.getSettings();
    const clientId = (clientIdInput ?? settings.googleDesktopClientId).trim();
    if (!clientId) {
      throw new Error('먼저 설정에서 Google 데스크톱 클라이언트 ID를 입력해 주세요.');
    }
    const existingAuth = this.store.getAuth();
    const clientSecret = (clientSecretInput ?? existingAuth?.clientSecret ?? '').trim();

    if (clientIdInput && clientId !== settings.googleDesktopClientId) {
      this.store.updateSettings({ googleDesktopClientId: clientId });
    }

    const codeVerifier = base64Url(crypto.randomBytes(32));
    const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
    const state = base64Url(crypto.randomBytes(16));

    const { code, redirectUri } = await new Promise<{ code: string; redirectUri: string }>(
      (resolve, reject) => {
        let settled = false;
        const server = http.createServer((req, res) => {
          if (!req.url) return;
          const url = new URL(req.url, 'http://127.0.0.1');
          if (url.pathname !== '/oauth2callback') {
            res.writeHead(404);
            res.end();
            return;
          }
          const returnedState = url.searchParams.get('state');
          const authError = url.searchParams.get('error');
          const authCode = url.searchParams.get('code');

          if (authError || !authCode || returnedState !== state) {
            const msg = authError === 'access_denied'
              ? '구글 로그인이 취소되었습니다. 이 창을 닫고 앱으로 돌아가 주세요.'
              : `인증 오류: ${authError || '유효하지 않은 응답'}`;
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(renderCallbackHtml(false, msg));
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              server.close();
              reject(new Error(msg));
            }
            return;
          }

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackHtml(
              true,
              '성공적으로 연결되었습니다. 이 브라우저 탭을 닫고 DesktopMemo로 돌아가 주세요.',
            ),
          );
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            server.close();
            resolve({ code: authCode, redirectUri: `http://127.0.0.1:${port}/oauth2callback` });
          }
        });

        let port = 0;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            server.close();
            reject(new Error('Google 로그인 시간이 초과되었습니다(3분). 다시 시도해 주세요.'));
          }
        }, 180_000);

        server.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });

        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          if (!addr || typeof addr === 'string') {
            settled = true;
            clearTimeout(timer);
            server.close();
            reject(new Error('로컬 OAuth 콜백 서버를 시작하지 못했습니다.'));
            return;
          }
          port = addr.port;
          const redirect = `http://127.0.0.1:${port}/oauth2callback`;
          const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
          authUrl.searchParams.set('client_id', clientId);
          authUrl.searchParams.set('redirect_uri', redirect);
          authUrl.searchParams.set('response_type', 'code');
          authUrl.searchParams.set('scope', DRIVE_SCOPE);
          authUrl.searchParams.set('code_challenge', codeChallenge);
          authUrl.searchParams.set('code_challenge_method', 'S256');
          authUrl.searchParams.set('state', state);
          authUrl.searchParams.set('access_type', 'offline');
          authUrl.searchParams.set('prompt', 'consent');

          shell.openExternal(authUrl.toString()).catch((err) => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              server.close();
              reject(err);
            }
          });
        });
      },
    );

    const tokenParams = new URLSearchParams({
      code,
      client_id: clientId,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    });
    if (clientSecret) {
      tokenParams.set('client_secret', clientSecret);
    }

    const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(
        `Google 토큰 발급 실패: ${tokenJson.error_description || tokenJson.error || tokenRes.status}`,
      );
    }

    const email = await fetchUserEmail(tokenJson.access_token);
    const saved: StoredGoogleAuth = {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token || existingAuth?.refreshToken || '',
      expiresAt: Date.now() + (tokenJson.expires_in ?? 3600) * 1000,
      userEmail: email,
      clientSecret,
    };
    this.store.saveAuth(saved);
    return { email };
  }

  async getValidAccessToken(): Promise<string> {
    const auth = this.store.getAuth();
    if (!auth) {
      throw new Error('Google 드라이브가 연결되어 있지 않습니다.');
    }
    if (auth.accessToken && auth.expiresAt - 60_000 > Date.now()) {
      return auth.accessToken;
    }
    if (!auth.refreshToken) {
      throw new Error('Google 로그인 세션이 만료되었습니다. 다시 연결해 주세요.');
    }
    const clientId = this.store.getSettings().googleDesktopClientId.trim();
    if (!clientId) {
      throw new Error('Google 데스크톱 클라이언트 ID가 비어 있습니다.');
    }

    const params = new URLSearchParams({
      client_id: clientId,
      refresh_token: auth.refreshToken,
      grant_type: 'refresh_token',
    });
    if (auth.clientSecret) {
      params.set('client_secret', auth.clientSecret);
    }

    const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const json = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!res.ok || !json.access_token) {
      if (json.error === 'invalid_grant') {
        this.disconnect();
        throw new Error(
          'Google 인증이 만료되었거나 해제되었습니다(테스트 앱 7일 만료 포함). 다시 로그인해 주세요.',
        );
      }
      throw new Error(`토큰 갱신 실패: ${json.error_description || json.error || res.status}`);
    }

    const updated: StoredGoogleAuth = {
      ...auth,
      accessToken: json.access_token,
      expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
    };
    this.store.saveAuth(updated);
    return updated.accessToken;
  }
}
