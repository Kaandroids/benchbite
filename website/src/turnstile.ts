// The Turnstile widget the contact form shows (ADR 0180): the one the app's captcha page uses
// (public/captcha/captcha.js), and Cloudflare's test key, which passes every visitor, under
// `astro dev`, as the local stack checks tokens with the test secret.
const PRODUCTION_KEY = '0x4AAAAAAGSIyuXZv1X5V6ht';
const TEST_KEY = '1x00000000000000000000AA';

export const TURNSTILE_SITE_KEY = import.meta.env.DEV ? TEST_KEY : PRODUCTION_KEY;
export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
