/**
 * Encrypt integration tokens and webhook secrets at rest (OWASP A04).
 * AES-256-GCM with a random 12-byte IV. Format: [version 1B][iv 12B][tag 16B][ciphertext].
 * Key: APP_ENCRYPTION_KEY = 32 random bytes, base64. No home-made crypto.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = 1;

export function parseKey(base64Key: string | undefined): Buffer {
  if (!base64Key) throw new Error("APP_ENCRYPTION_KEY is not set");
  const key = Buffer.from(base64Key, "base64");
  if (key.length !== 32) throw new Error("APP_ENCRYPTION_KEY must be 32 bytes (base64)");
  return key;
}

/** `aad` binds the ciphertext to its record (e.g. integration id) so it can't be copied to another row. */
export function encryptSecret(plaintext: string, key: Buffer, aad: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptSecret(blob: Buffer, key: Buffer, aad: string): string {
  if (blob.length < 29 || blob[0] !== VERSION) throw new Error("Unsupported ciphertext");
  const iv = blob.subarray(1, 13);
  const tag = blob.subarray(13, 29);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(blob.subarray(29)), decipher.final()]).toString("utf8");
}
