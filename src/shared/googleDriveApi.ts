import { mergeMemos } from './syncMerge';
import type { DriveSyncEnvelope, Memo, SyncedSnapshotMap } from './types';

export const DRIVE_FOLDER_NAME = 'DesktopMemo';
export const DRIVE_DATA_FILENAME = 'memos.json';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_ABOUT_API = 'https://www.googleapis.com/drive/v3/about';

export class GoogleAuthExpiredError extends Error {
  constructor(message = '구글 인증이 만료되었습니다. 다시 로그인해 주세요.') {
    super(message);
    this.name = 'GoogleAuthExpiredError';
  }
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new GoogleAuthExpiredError();
  }
  return res;
}

export async function fetchUserEmail(accessToken: string): Promise<string | null> {
  try {
    const res = await driveFetch(`${DRIVE_ABOUT_API}?fields=user(emailAddress)`, accessToken);
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: { emailAddress?: string } };
    return data.user?.emailAddress ?? null;
  } catch {
    return null;
  }
}

export async function ensureFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${DRIVE_FOLDER_NAME}' and trashed=false`,
  );
  const searchRes = await driveFetch(
    `${DRIVE_FILES_API}?q=${q}&fields=files(id,name)&spaces=drive&pageSize=10`,
    accessToken,
  );
  if (!searchRes.ok) {
    throw new Error(`구글 드라이브 폴더 조회 실패 (${searchRes.status})`);
  }
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_FILES_API}?fields=id`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`구글 드라이브 DesktopMemo 폴더 생성 실패 (${createRes.status})`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function findDataFile(
  accessToken: string,
  folderId: string,
): Promise<{ id: string; modifiedTime: string } | null> {
  const q = encodeURIComponent(
    `'${folderId}' in parents and name='${DRIVE_DATA_FILENAME}' and trashed=false`,
  );
  const res = await driveFetch(
    `${DRIVE_FILES_API}?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=5`,
    accessToken,
  );
  if (!res.ok) {
    throw new Error(`구글 드라이브 파일 조회 실패 (${res.status})`);
  }
  const json = (await res.json()) as {
    files?: Array<{ id: string; modifiedTime: string }>;
  };
  if (!json.files || json.files.length === 0) {
    return null;
  }
  return json.files[0];
}

export async function downloadEnvelope(
  accessToken: string,
  fileId: string,
): Promise<DriveSyncEnvelope | null> {
  const res = await driveFetch(`${DRIVE_FILES_API}/${fileId}?alt=media`, accessToken);
  if (!res.ok) {
    throw new Error(`구글 드라이브 데이터 다운로드 실패 (${res.status})`);
  }
  const text = await res.text();
  if (!text.trim()) return null;
  const parsed = JSON.parse(text) as Partial<DriveSyncEnvelope>;
  if (!Array.isArray(parsed.memos)) {
    return null;
  }
  return {
    schemaVersion: 1,
    appName: 'DesktopMemo',
    exportedAt: parsed.exportedAt ?? new Date().toISOString(),
    deviceId: parsed.deviceId ?? 'unknown',
    memos: parsed.memos,
  };
}

export async function uploadEnvelope(
  accessToken: string,
  folderId: string,
  existingFileId: string | null,
  envelope: DriveSyncEnvelope,
): Promise<{ id: string; modifiedTime: string }> {
  const boundary = `desktopmemo_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const metadata = existingFileId
    ? { name: DRIVE_DATA_FILENAME, mimeType: 'application/json' }
    : {
        name: DRIVE_DATA_FILENAME,
        mimeType: 'application/json',
        parents: [folderId],
      };

  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(envelope, null, 2),
    `--${boundary}--`,
  ].join('\r\n');

  const url = existingFileId
    ? `${DRIVE_UPLOAD_API}/${existingFileId}?uploadType=multipart&fields=id,modifiedTime`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,modifiedTime`;

  const res = await driveFetch(url, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`구글 드라이브 업로드 실패 (${res.status}): ${errText.slice(0, 180)}`);
  }
  return (await res.json()) as { id: string; modifiedTime: string };
}

export interface SyncWithDriveResult {
  memos: Memo[];
  newSnapshots: SyncedSnapshotMap;
  conflictsCreated: number;
  changedLocally: boolean;
  uploadedToDrive: boolean;
  syncedAt: string;
}

export async function syncWithGoogleDrive(params: {
  accessToken: string;
  deviceId: string;
  localMemos: Memo[];
  lastSynced: SyncedSnapshotMap;
}): Promise<SyncWithDriveResult> {
  const { accessToken, deviceId, localMemos, lastSynced } = params;
  const folderId = await ensureFolder(accessToken);
  const existingFile = await findDataFile(accessToken, folderId);
  const remoteEnvelope = existingFile
    ? await downloadEnvelope(accessToken, existingFile.id)
    : null;
  const remoteMemos = remoteEnvelope?.memos ?? [];

  const nowIso = new Date().toISOString();
  const mergeResult = mergeMemos(localMemos, remoteMemos, lastSynced, nowIso);

  const shouldUpload = !existingFile || mergeResult.needsRemoteUpload;
  if (shouldUpload) {
    const envelope: DriveSyncEnvelope = {
      schemaVersion: 1,
      appName: 'DesktopMemo',
      exportedAt: nowIso,
      deviceId,
      memos: mergeResult.merged,
    };
    await uploadEnvelope(accessToken, folderId, existingFile?.id ?? null, envelope);
  }

  return {
    memos: mergeResult.merged,
    newSnapshots: mergeResult.newSnapshots,
    conflictsCreated: mergeResult.conflictsCreated,
    changedLocally: mergeResult.changedLocally,
    uploadedToDrive: shouldUpload,
    syncedAt: nowIso,
  };
}
