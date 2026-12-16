import { describe, expect, it } from 'vitest';
import {
  InvalidPasswordError,
  decryptMemoContent,
  encryptMemoContent,
  lockMemo,
  unlockMemoPermanently,
} from './cryptoLock';
import { createNewMemo } from './memoUtils';

describe('cryptoLock', () => {
  it('encrypts and decrypts Korean title and checklist HTML round-trip', async () => {
    const secret = {
      title: '비밀 계좌 및 메모',
      contentHtml: '<p>중요한 정보 <strong>확인</strong></p>',
      plainText: '중요한 정보 확인',
    };
    const payload = await encryptMemoContent(secret, 'my-secret-1234');
    expect(payload.version).toBe(1);
    expect(payload.ciphertext).not.toContain('비밀');

    const decoded = await decryptMemoContent(payload, 'my-secret-1234');
    expect(decoded).toEqual(secret);
  });

  it('rejects wrong password with InvalidPasswordError', async () => {
    const payload = await encryptMemoContent(
      { title: 't', contentHtml: '<p>hello</p>', plainText: 'hello' },
      'correct-pass',
    );
    await expect(decryptMemoContent(payload, 'wrong-pass')).rejects.toBeInstanceOf(
      InvalidPasswordError,
    );
  });

  it('locks and permanently unlocks a Memo object cleanly', async () => {
    const memo = createNewMemo({
      title: '잠글 메모',
      contentHtml: '<p>비밀 내용</p>',
      plainText: '비밀 내용',
    });

    const locked = await lockMemo(memo, 'pass1234', false);
    expect(locked.isLocked).toBe(true);
    expect(locked.title).toBe('잠긴 메모');
    expect(locked.contentHtml).toBe('');
    expect(locked.encryptedPayload).not.toBeNull();

    const unlocked = await unlockMemoPermanently(locked, 'pass1234');
    expect(unlocked.isLocked).toBe(false);
    expect(unlocked.title).toBe('잠글 메모');
    expect(unlocked.contentHtml).toBe('<p>비밀 내용</p>');
    expect(unlocked.encryptedPayload).toBeNull();
  });
});
