// What could be someone's data in an error's text, masked before it is reported (ADR 0149). The
// app and the Edge Functions report through the same rule, so a message groups the same in both.

/** An address, also one typed without its ending, as Auth quotes it when it refuses it. */
const EMAIL = /[^\s@"'<>()]+@[^\s@"'<>()]+/g;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
/**
 * A number on its own, as a weight, an amount or an id: all of them, as which matter cannot be
 * told. One within a word stays, as the app's error codes (BB063).
 */
const NUMBER = /\b\d+(?:[.,]\d+)?\b/g;

/**
 * A text with what could be someone's data replaced: addresses, tokens, ids and numbers. What is
 * left is the shape of the message, which is what groups errors and tells where they came from.
 */
export function maskText(text: string): string {
  return text
    .replace(EMAIL, '[email]')
    .replace(JWT, '[token]')
    .replace(UUID, '[id]')
    .replace(NUMBER, '[n]');
}
