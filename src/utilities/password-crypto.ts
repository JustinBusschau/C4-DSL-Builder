import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';

export const PASSWORD_KDF_ITERATIONS = 600000;
export const PASSWORD_KEY_LENGTH = 32;
export const PASSWORD_SALT_LENGTH = 16;
export const PASSWORD_IV_LENGTH = 12;
export const PASSWORD_ALGORITHM = 'aes-256-gcm';
export const PASSWORD_ENVELOPE_VERSION = 1;

export type PasswordProtectionMaterial = {
  passwordSalt: string;
  passwordIterations: number;
  passwordWrapIv: string;
  passwordWrappedDek: string;
  passwordDek: string;
};

export type PasswordProtectionPublic = {
  salt: string;
  iterations: number;
  wrapIv: string;
  wrappedDek: string;
};

export type EncryptedEnvelope = {
  v: number;
  alg: 'AES-GCM';
  iv: string;
  ct: string;
};

function toBase64(buffer: Buffer | Uint8Array): string {
  return Buffer.from(buffer).toString('base64');
}

function fromBase64(value: string): Buffer {
  return Buffer.from(value, 'base64');
}

export function deriveKey(password: string, saltBase64: string, iterations: number): Buffer {
  return pbkdf2Sync(password, fromBase64(saltBase64), iterations, PASSWORD_KEY_LENGTH, 'sha256');
}

export function createPasswordProtection(password: string): PasswordProtectionMaterial {
  const salt = randomBytes(PASSWORD_SALT_LENGTH);
  const iterations = PASSWORD_KDF_ITERATIONS;
  const kek = pbkdf2Sync(password, salt, iterations, PASSWORD_KEY_LENGTH, 'sha256');
  const dek = randomBytes(PASSWORD_KEY_LENGTH);
  const wrapIv = randomBytes(PASSWORD_IV_LENGTH);
  const cipher = createCipheriv(PASSWORD_ALGORITHM, kek, wrapIv);
  const wrapped = Buffer.concat([cipher.update(dek), cipher.final(), cipher.getAuthTag()]);

  return {
    passwordSalt: toBase64(salt),
    passwordIterations: iterations,
    passwordWrapIv: toBase64(wrapIv),
    passwordWrappedDek: toBase64(wrapped),
    passwordDek: toBase64(dek),
  };
}

export function unwrapDek(password: string, params: PasswordProtectionPublic): Buffer {
  const kek = deriveKey(password, params.salt, params.iterations);
  const wrapped = fromBase64(params.wrappedDek);
  const tag = wrapped.subarray(wrapped.length - 16);
  const ciphertext = wrapped.subarray(0, wrapped.length - 16);
  const decipher = createDecipheriv(PASSWORD_ALGORITHM, kek, fromBase64(params.wrapIv));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function encryptContent(plaintext: string, dekBase64: string): string {
  const dek = fromBase64(dekBase64);
  const iv = randomBytes(PASSWORD_IV_LENGTH);
  const cipher = createCipheriv(PASSWORD_ALGORITHM, dek, iv);
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  const envelope: EncryptedEnvelope = {
    v: PASSWORD_ENVELOPE_VERSION,
    alg: 'AES-GCM',
    iv: toBase64(iv),
    ct: toBase64(ct),
  };
  return JSON.stringify(envelope);
}

export function decryptContent(envelopeJson: string, dekBase64: string): string {
  const envelope = JSON.parse(envelopeJson) as EncryptedEnvelope;
  if (envelope.v !== PASSWORD_ENVELOPE_VERSION || envelope.alg !== 'AES-GCM') {
    throw new Error('Unsupported encrypted content envelope.');
  }
  const dek = fromBase64(dekBase64);
  const data = fromBase64(envelope.ct);
  const tag = data.subarray(data.length - 16);
  const ciphertext = data.subarray(0, data.length - 16);
  const decipher = createDecipheriv(PASSWORD_ALGORITHM, dek, fromBase64(envelope.iv));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function isEncryptedEnvelope(value: string): boolean {
  try {
    const parsed = JSON.parse(value) as Partial<EncryptedEnvelope>;
    return (
      parsed.v === PASSWORD_ENVELOPE_VERSION &&
      parsed.alg === 'AES-GCM' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ct === 'string'
    );
  } catch {
    return false;
  }
}
