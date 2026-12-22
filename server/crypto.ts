import crypto from 'node:crypto';

const MAGIC = Buffer.from('PVE1', 'ascii'); // PinVault Encrypted v1
const IV_LENGTH = 12; // Standard GCM nonce
const TAG_LENGTH = 16; // Standard GCM auth tag
const HEADER_LENGTH = MAGIC.length + IV_LENGTH + TAG_LENGTH; // 32 bytes

export function generateEncryptionKeyHex(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Parses ENCRYPTION_KEY from env (accepts 64-char hex or base64 encoding 32 bytes).
 */
export function parseEncryptionKey(raw?: string): Buffer {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    throw new Error(
      'ENCRYPTION_KEY is missing. Generate one with: npm run keygen (64 hex chars).'
    );
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const asBase64 = Buffer.from(trimmed, 'base64');
  if (asBase64.length === 32) {
    return asBase64;
  }
  throw new Error(
    'ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex chars or 44-char base64).'
  );
}

/**
 * Encrypts a Buffer using AES-256-GCM.
 * Format: [PVE1 (4B)] [IV (12B)] [AuthTag (16B)] [Ciphertext]
 */
export function encryptBuffer(plain: Buffer, key: Buffer): Buffer {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM key must be exactly 32 bytes.');
  }
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, iv, authTag, ciphertext]);
}

/**
 * Decrypts a Buffer created by encryptBuffer(). Throws if tampered or wrong key.
 */
export function decryptBuffer(payload: Buffer, key: Buffer): Buffer {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM key must be exactly 32 bytes.');
  }
  if (payload.length < HEADER_LENGTH) {
    throw new Error('Encrypted payload is too short or corrupted.');
  }
  const magic = payload.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC)) {
    throw new Error('Invalid encryption header (expected PVE1).');
  }
  const iv = payload.subarray(MAGIC.length, MAGIC.length + IV_LENGTH);
  const authTag = payload.subarray(MAGIC.length + IV_LENGTH, HEADER_LENGTH);
  const ciphertext = payload.subarray(HEADER_LENGTH);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function isEncryptedPayload(payload: Buffer): boolean {
  return payload.length >= HEADER_LENGTH && payload.subarray(0, MAGIC.length).equals(MAGIC);
}
