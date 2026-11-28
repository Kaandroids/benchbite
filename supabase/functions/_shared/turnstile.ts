// Checking a Cloudflare Turnstile token a page's widget gave (ADR 0171, ADR 0180), with the
// widget's secret, as Auth checks those of the app's captcha.

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Whether Cloudflare accepts `token`, given for `ip`; false when it cannot be asked. */
export async function turnstileAccepts(
  token: string,
  ip: string,
  secret: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  try {
    const response = await fetcher(SITEVERIFY, {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
    });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: unknown };
    return result.success === true;
  } catch {
    return false;
  }
}
