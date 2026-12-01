// Bytes as base64 and back, as photos are sent to a function. The app and the functions share
// this pair; the request schema that checks base64 data is in `base64.ts`, which imports zod. This
// file imports nothing, so that the app can bundle it.

/** The bytes of base64 data. */
export function fromBase64(data: string): Uint8Array {
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** Bytes as base64, a part at a time, as one call cannot take a photo's bytes at once. */
export function toBase64(bytes: Uint8Array): string {
  const PART = 0x8000;
  let text = '';
  for (let i = 0; i < bytes.length; i += PART) {
    text += String.fromCharCode(...bytes.subarray(i, i + PART));
  }
  return btoa(text);
}

/** Bytes as base64 a URL takes, without padding, as a link's token and a JWT's parts are written. */
export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** The bytes of base64 a URL takes, as a JWT's parts are written. */
export function fromBase64Url(data: string): Uint8Array {
  return fromBase64(data.replaceAll('-', '+').replaceAll('_', '/'));
}

/**
 * The PKCS #8 bytes of a private key in PEM, its header and footer on lines of their own or not,
 * in a buffer of their own, as WebCrypto imports them.
 */
export function pemBytes(pem: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(fromBase64(pem.replace(/-----[A-Z ]+-----|\s/g, '')));
}

/** How long bytes are as base64, padded. */
export function encodedBytes(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

/** How many bytes base64 data holds, without decoding it. */
export function decodedBytes(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  return (data.length / 4) * 3 - padding;
}
