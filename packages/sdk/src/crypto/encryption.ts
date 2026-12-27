/** Plaintexts are padded to a multiple of this, so the size of a sealed note hides how many people it lists. */
const PAD_BLOCK = 512;
export const NONCE_BYTES = 12;

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** `bytes` as lowercase hex. */
export const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
export const fromHex = (text: string): Uint8Array =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));

export const concatBytes = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** `bytes` as standard base64 with padding, in Node and in a browser. */
export function base64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export const base64url = (bytes: Uint8Array): string =>
  base64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** `null` when `text` is not base64url. */
export function fromBase64url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    /** `atob` throws on a length no base64 string can have, as a truncated paste does. */
    return null;
  }
}

function pad(data: Uint8Array, block: number): Uint8Array {
  const out = new Uint8Array(Math.ceil((data.length + 1) / block) * block);
  out.set(data);
  out[data.length] = 0x80;
  return out;
}

function unpad(data: Uint8Array): Uint8Array {
  let end = data.length - 1;
  while (end >= 0 && data[end] === 0) end--;
  if (end < 0 || data[end] !== 0x80) throw new Error("This note is malformed.");
  return data.subarray(0, end);
}

async function aesKey(key: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", key as BufferSource, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

/** AES-256-GCM with a random nonce; `aad` is authenticated but not stored. The plaintext is padded to a multiple of
`block` bytes. Output: nonce | ciphertext and tag. */
export async function encrypt(
  key: Uint8Array,
  aad: Uint8Array,
  plaintext: Uint8Array,
  block = PAD_BLOCK,
): Promise<Uint8Array> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad as BufferSource },
    await aesKey(key),
    pad(plaintext, block) as BufferSource,
  );
  return concatBytes(nonce, new Uint8Array(sealed));
}

/** Opens what {@link encrypt} sealed and removes the padding. Throws when `key` or `aad` is wrong, or `data` was changed. */
export async function decrypt(
  key: Uint8Array,
  aad: Uint8Array,
  data: Uint8Array,
): Promise<Uint8Array> {
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: data.subarray(0, NONCE_BYTES) as BufferSource,
        additionalData: aad as BufferSource,
      },
      await aesKey(key),
      data.subarray(NONCE_BYTES) as BufferSource,
    );
  } catch (cause) {
    throw new Error("This note could not be decrypted with the key given.", { cause });
  }
  return unpad(new Uint8Array(plain));
}
