/**
 * The salted, HKDF-derived envelope used by `EmailActionDAO` (a per-row salt, info
 * string `mail-otter-email-action-v1`).
 *
 * TODO(sdk): `@rexezuge/d1` only has the unsalted `encryptSecret` / `decryptSecret`
 * envelope (the format every other column here uses, and what `EncryptedDAO.seal`
 * / `open` write). A salted variant (`sealSalted` / `openSalted` taking an info
 * string) would let this adapter go; until then it stays a thin local copy and
 * the stored `payload_salt` / `result_salt` columns keep decrypting unchanged.
 */
export async function encryptDataWithSalt(
  data: string,
  masterKeyBase64: string,
  saltBase64?: string,
  ivBase64?: string,
): Promise<{ encrypted: string; iv: string; salt: string }> {
  const salt = saltBase64 ? fromBase64(saltBase64) : randomBytes(16);
  const key = await deriveSaltedAESGCMKey(masterKeyBase64, salt);
  const iv = ivBase64 ? fromBase64(ivBase64) : randomBytes(12);
  const encoded = new TextEncoder().encode(data);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  return {
    encrypted: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
    salt: toBase64(salt),
  };
}

export async function decryptDataWithSalt(
  encryptedBase64: string,
  ivBase64: string,
  saltBase64: string,
  masterKeyBase64: string,
): Promise<string> {
  const key = await deriveSaltedAESGCMKey(masterKeyBase64, fromBase64(saltBase64));
  const iv = fromBase64(ivBase64);
  const encrypted = fromBase64(encryptedBase64);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, encrypted);
  return new TextDecoder().decode(decrypted);
}

async function deriveSaltedAESGCMKey(masterKeyBase64: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const masterKey = await crypto.subtle.importKey('raw', fromBase64(masterKeyBase64), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: new TextEncoder().encode('mail-otter-email-action-v1'),
    },
    masterKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (c) => c.codePointAt(0) ?? 0);
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCodePoint(...bytes));
}

function randomBytes(byteLength: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytes;
}
