import { describe, expect, it } from 'vitest';
import {
  createPasswordProtection,
  decryptContent,
  encryptContent,
  isEncryptedEnvelope,
  unwrapDek,
} from './password-crypto.js';

describe('password-crypto', () => {
  it('round-trips content encryption', () => {
    const material = createPasswordProtection('secret');
    const encrypted = encryptContent('# Secret\n\ncontent', material.passwordDek);

    expect(isEncryptedEnvelope(encrypted)).toBe(true);
    expect(encrypted).not.toContain('Secret');
    expect(decryptContent(encrypted, material.passwordDek)).toBe('# Secret\n\ncontent');
  });

  it('rejects unsupported envelope versions', () => {
    const material = createPasswordProtection('secret');
    const encrypted = JSON.parse(encryptContent('hello', material.passwordDek)) as Record<
      string,
      unknown
    >;
    encrypted.v = 2;

    expect(() => decryptContent(JSON.stringify(encrypted), material.passwordDek)).toThrow(
      'Unsupported encrypted content envelope.',
    );
  });

  it('rejects unsupported envelope algorithms', () => {
    const material = createPasswordProtection('secret');
    const encrypted = JSON.parse(encryptContent('hello', material.passwordDek)) as Record<
      string,
      unknown
    >;
    encrypted.alg = 'AES-CBC';

    expect(() => decryptContent(JSON.stringify(encrypted), material.passwordDek)).toThrow(
      'Unsupported encrypted content envelope.',
    );
  });

  it('detects invalid envelopes', () => {
    expect(isEncryptedEnvelope('not json')).toBe(false);
    expect(isEncryptedEnvelope(JSON.stringify({ v: 1, alg: 'AES-GCM' }))).toBe(false);
    expect(isEncryptedEnvelope('')).toBe(false);
  });

  it('fails to unwrap with the wrong password', () => {
    const material = createPasswordProtection('right-password');

    expect(() =>
      unwrapDek('wrong-password', {
        salt: material.passwordSalt,
        iterations: material.passwordIterations,
        wrapIv: material.passwordWrapIv,
        wrappedDek: material.passwordWrappedDek,
      }),
    ).toThrow();
  });
});
