const STORAGE_KEY = 'vybe_e2ee_private_jwk';

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const buffer = new ArrayBuffer(bin.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function ensureKeyPair(): Promise<{
  publicKeyJson: string;
  privateKey: CryptoKey;
} | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;

  const existing = window.localStorage.getItem(STORAGE_KEY);
  if (existing) {
    const { privateJwk, publicKeyJson } = JSON.parse(existing);
    const privateKey = await window.crypto.subtle.importKey(
      'jwk',
      privateJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveKey']
    );
    return { publicKeyJson, privateKey };
  }

  const pair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );

  const privateJwk = await window.crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicJwk = await window.crypto.subtle.exportKey('jwk', pair.publicKey);
  const publicKeyJson = JSON.stringify(publicJwk);

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ privateJwk, publicKeyJson }));
  return { publicKeyJson, privateKey: pair.privateKey };
}

async function deriveSharedAesKey(
  privateKey: CryptoKey,
  peerPublicKeyJson: string
): Promise<CryptoKey> {
  const peerJwk = JSON.parse(peerPublicKeyJson);
  const peerPublicKey = await window.crypto.subtle.importKey(
    'jwk',
    peerJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return window.crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptMessage(
  plaintext: string,
  myPrivateKey: CryptoKey,
  peerPublicKeyJson: string
): Promise<string> {
  const aesKey = await deriveSharedAesKey(myPrivateKey, peerPublicKeyJson);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encoded
  );
  return `e2ee:${toBase64(iv)}:${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptMessage(
  payload: string,
  myPrivateKey: CryptoKey,
  peerPublicKeyJson: string
): Promise<string> {
  if (!payload.startsWith('e2ee:')) return payload;
  const [, ivB64, cipherB64] = payload.split(':');
  if (!ivB64 || !cipherB64) return '[Encrypted message]';

  try {
    const aesKey = await deriveSharedAesKey(myPrivateKey, peerPublicKeyJson);
    const plain = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(ivB64) },
      aesKey,
      fromBase64(cipherB64)
    );
    return new TextDecoder().decode(plain);
  } catch {
    return '[Unable to decrypt]';
  }
}