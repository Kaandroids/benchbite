import { assertEquals } from '@std/assert';

import { fromBase64, fromBase64Url, pemBytes, toBase64, toBase64Url } from './base64_bytes.ts';

Deno.test('decodes base64 to its bytes', () => {
  assertEquals(fromBase64(btoa('\xff\xd8\x00')), new Uint8Array([0xff, 0xd8, 0]));
});

Deno.test('writes base64 for a URL: its own two characters, and no padding', () => {
  // As base64: "+/8=".
  assertEquals(toBase64Url(new Uint8Array([0xfb, 0xff])), '-_8');
});

Deno.test('reads base64 back as it was written, for a photo larger than one call takes', () => {
  const bytes = new Uint8Array(100_000).map((_, index) => index % 256);
  assertEquals(fromBase64(toBase64(bytes)), bytes);
});

Deno.test('reads base64 for a URL back, without its padding', () => {
  for (const bytes of [
    [0xfb, 0xff],
    [0xfb, 0xff, 0xfe],
    [0xfb, 0xff, 0xfe, 0x01],
  ]) {
    assertEquals(fromBase64Url(toBase64Url(new Uint8Array(bytes))), new Uint8Array(bytes));
  }
});

Deno.test('reads a PEM key’s bytes, on one line or on many', () => {
  const body = toBase64(new Uint8Array([1, 2, 3, 250]));
  for (const pem of [
    `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`,
    `-----BEGIN PRIVATE KEY-----${body}-----END PRIVATE KEY-----`,
  ]) {
    assertEquals(pemBytes(pem), new Uint8Array([1, 2, 3, 250]));
  }
});
