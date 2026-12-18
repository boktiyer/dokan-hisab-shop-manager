/**
 * Local Offline Cryptography Utilities for Dokan Hisab
 *
 * Uses standard Web Crypto API (works 100% offline in browser and Electron).
 * - PBKDF2-SHA256 with random 16-byte salt (150,000 iterations) for PIN/password & recovery key hashing.
 * - Constant-time byte comparison to prevent timing side-channels.
 * - AES-256-GCM encryption for Pro password-protected local backups.
 * - ECDSA P-256 (SHA-256) public-key signature verification for offline Pro licenses.
 */

const PBKDF2_ITERATIONS = 150_000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes ambiguous 0/O/1/I

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/** Constant-time string comparison for hex digests */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateRandomHex(byteLength = 16): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

/** Generate a human-readable offline recovery key: DH-XXXX-XXXX-XXXX */
export function generateOfflineRecoveryCode(): string {
  const buf = new Uint8Array(12);
  crypto.getRandomValues(buf);
  const chars = Array.from(buf).map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]);
  return `DH-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export interface SecretHashRecord {
  hash: string;
  salt: string;
  iterations: number;
}

/** Derive a salted PBKDF2-SHA256 hash — never stores plaintext PINs or recovery codes */
export async function hashSecret(
  secret: string,
  saltHex: string = generateRandomHex(16),
  iterations: number = PBKDF2_ITERATIONS
): Promise<SecretHashRecord> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const saltBytes = hexToBytes(saltHex);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return {
    hash: bytesToHex(new Uint8Array(derivedBits)),
    salt: saltHex,
    iterations,
  };
}

export async function verifySecret(
  candidate: string,
  stored: SecretHashRecord
): Promise<boolean> {
  if (!candidate || !stored.hash || !stored.salt) return false;
  const computed = await hashSecret(candidate, stored.salt, stored.iterations || PBKDF2_ITERATIONS);
  return constantTimeEqual(computed.hash, stored.hash);
}

export async function sha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export interface EncryptedEnvelope {
  format: 'dokan-hisab-encrypted-backup-v1';
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltHex: string;
  ivHex: string;
  ciphertextBase64: string;
  createdAt: string;
}

/** Encrypt backup JSON with a shopkeeper-chosen passphrase (Pro Backup feature) */
export async function encryptTextWithPassphrase(
  plaintext: string,
  passphrase: string
): Promise<EncryptedEnvelope> {
  const saltHex = generateRandomHex(16);
  const ivBytes = new Uint8Array(12);
  crypto.getRandomValues(ivBytes);

  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const saltBytes = hexToBytes(saltHex);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes.buffer as ArrayBuffer },
    aesKey,
    enc.encode(plaintext)
  );

  return {
    format: 'dokan-hisab-encrypted-backup-v1',
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltHex,
    ivHex: bytesToHex(ivBytes),
    ciphertextBase64: bytesToBase64Url(new Uint8Array(encryptedBuffer)),
    createdAt: new Date().toISOString(),
  };
}

/** Decrypt an AES-256-GCM encrypted backup file offline */
export async function decryptTextWithPassphrase(
  envelope: EncryptedEnvelope,
  passphrase: string
): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const saltBytes = hexToBytes(envelope.saltHex);
  const ivBytes = hexToBytes(envelope.ivHex);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: envelope.iterations || PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const cipherBytes = base64UrlToBytes(envelope.ciphertextBase64);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes.buffer as ArrayBuffer },
    aesKey,
    cipherBytes.buffer as ArrayBuffer
  );

  return new TextDecoder().decode(plainBuffer);
}

/**
 * Verify an ECDSA P-256 SHA-256 signature using ONLY a public JWK key.
 * No private key is ever present in the desktop application.
 */
export async function verifyEcdsaP256Signature(
  publicKeyJwk: JsonWebKey,
  canonicalMessage: string,
  signatureBase64Url: string
): Promise<boolean> {
  try {
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      publicKeyJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const sigBytes = base64UrlToBytes(signatureBase64Url);
    const msgBytes = new TextEncoder().encode(canonicalMessage);
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: { name: 'SHA-256' } },
      publicKey,
      sigBytes.buffer as ArrayBuffer,
      msgBytes.buffer as ArrayBuffer
    );
  } catch {
    return false;
  }
}
