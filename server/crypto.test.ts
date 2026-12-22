import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptBuffer,
  encryptBuffer,
  generateEncryptionKeyHex,
  isEncryptedPayload,
  parseEncryptionKey,
} from './crypto';

test('AES-256-GCM encrypts & decrypts binary payloads cleanly and detects tampering', () => {
  const hexKey = generateEncryptionKeyHex();
  const key = parseEncryptionKey(hexKey);
  assert.equal(key.length, 32);

  const original = Buffer.from('ComfyUI PNG binary mock + workflow JSON 🔐', 'utf-8');
  const encrypted = encryptBuffer(original, key);

  assert.equal(isEncryptedPayload(encrypted), true);
  assert.notEqual(encrypted.toString('utf-8'), original.toString('utf-8'));

  const decrypted = decryptBuffer(encrypted, key);
  assert.deepEqual(decrypted, original);

  // Tampering must fail GCM auth tag verification
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 0xff;
  assert.throws(() => decryptBuffer(tampered, key));

  // Wrong key must fail
  const wrongKey = parseEncryptionKey(generateEncryptionKeyHex());
  assert.throws(() => decryptBuffer(encrypted, wrongKey));
});
