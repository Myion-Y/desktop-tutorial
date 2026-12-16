import type { EncryptedMemoPayload, Memo } from './types';

export class InvalidPasswordError extends Error {
  constructor(message = '비밀번호가 일치하지 않습니다.') {
    super(message);
    this.name = 'InvalidPasswordError';
  }
}

const PBKDF2_ITERATIONS = 100_000;

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('이 환경에서는 암호화(Web Crypto API)를 사용할 수 없습니다.');
  }
  return subtle;
}

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(password)),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

export interface DecryptedMemoSecret {
  title: string;
  contentHtml: string;
  plainText: string;
}

export async function encryptMemoContent(
  secret: DecryptedMemoSecret,
  password: string,
): Promise<EncryptedMemoPayload> {
  if (!password || password.length < 4) {
    throw new Error('비밀번호는 최소 4자 이상 입력해 주세요.');
  }
  const subtle = getSubtle();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt, ['encrypt']);
  const encoded = new TextEncoder().encode(JSON.stringify(secret));
  const cipherBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(encoded),
  );
  return {
    version: 1,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptMemoContent(
  payload: EncryptedMemoPayload,
  password: string,
): Promise<DecryptedMemoSecret> {
  if (!password) {
    throw new InvalidPasswordError();
  }
  const subtle = getSubtle();
  try {
    const salt = fromBase64(payload.salt);
    const iv = fromBase64(payload.iv);
    const ciphertext = fromBase64(payload.ciphertext);
    const key = await deriveAesKey(password, salt, ['decrypt']);
    const plainBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    );
    const parsed = JSON.parse(new TextDecoder().decode(plainBuffer)) as DecryptedMemoSecret;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      contentHtml: typeof parsed.contentHtml === 'string' ? parsed.contentHtml : '<p></p>',
      plainText: typeof parsed.plainText === 'string' ? parsed.plainText : '',
    };
  } catch {
    throw new InvalidPasswordError();
  }
}

export async function lockMemo(
  memo: Memo,
  password: string,
  keepTitleVisible = true,
): Promise<Memo> {
  const payload = await encryptMemoContent(
    {
      title: memo.title,
      contentHtml: memo.contentHtml,
      plainText: memo.plainText,
    },
    password,
  );
  const now = new Date().toISOString();
  return {
    ...memo,
    title: keepTitleVisible ? memo.title : '잠긴 메모',
    contentHtml: '',
    plainText: '',
    isLocked: true,
    encryptedPayload: payload,
    updatedAt: now,
    contentUpdatedAt: now,
    revision: memo.revision + 1,
  };
}

export async function unlockMemoPermanently(memo: Memo, password: string): Promise<Memo> {
  if (!memo.isLocked || !memo.encryptedPayload) {
    return { ...memo, isLocked: false, encryptedPayload: null };
  }
  const secret = await decryptMemoContent(memo.encryptedPayload, password);
  const now = new Date().toISOString();
  return {
    ...memo,
    title: secret.title,
    contentHtml: secret.contentHtml,
    plainText: secret.plainText,
    isLocked: false,
    encryptedPayload: null,
    updatedAt: now,
    contentUpdatedAt: now,
    revision: memo.revision + 1,
  };
}
