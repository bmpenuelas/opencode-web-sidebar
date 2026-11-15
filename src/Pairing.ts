/**
 * OpenCode v2 pairing and health checks.
 *
 * `opencode pair` prints one-time links (`http://host:port/auth/connect/<code>`,
 * valid 5 minutes, single use). Redeeming one with `Accept: application/json`
 * returns a session token that lasts 30 days. The token works as the Basic auth
 * password for the fixed username `opencode`, exactly like a server password.
 */

/** OpenCode v2 only accepts this username, for passwords and session tokens alike. */
export const V2_USERNAME = 'opencode';

export type ServerVersion = 'v1' | 'v2';

export type V2Health = 'connected' | 'auth-required' | 'disconnected' | 'incompatible';

const DEFAULT_TIMEOUT_MS = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;
// Sessions last 30 days, so this renews on any connect in the second half of that window.
const RENEW_WITHIN_MS = 15 * DAY_MS;

const CODE = /^[A-Za-z0-9_-]+$/;
const CONNECT_PATH = /^\/auth\/connect\/([^/]+)\/?$/;

export interface PairingLink {
  urls: string[];
  code: string;
}

export type RedeemResult =
  | { type: 'paired'; baseUrl: string; token: string }
  | { type: 'expired' }
  | { type: 'unreachable' };

export function normalizeUrl(url: string): string {
  let normalized = url.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `http://${normalized}`;
  }
  return normalized.replace(/\/+$/, '');
}

export function basicAuthHeader(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`;
}

function serverAddress(value: unknown): string | null {
  if (typeof value !== 'string') { return null; }
  try {
    const url = new URL(normalizeUrl(value));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') { return null; }
    if (url.username || url.password || url.search || url.hash) { return null; }
    return normalizeUrl(url.href);
  } catch {
    return null;
  }
}

function parseQrPayload(value: string): PairingLink | null {
  let payload: { code?: unknown; urls?: unknown };
  try {
    payload = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof payload?.code !== 'string' || !CODE.test(payload.code)) { return null; }
  if (!Array.isArray(payload.urls) || payload.urls.length === 0) { return null; }

  const urls = [...new Set(payload.urls.map(serverAddress))];
  if (urls.some((url) => url === null)) { return null; }
  return { urls: urls as string[], code: payload.code };
}

/**
 * Accepts either form `opencode pair` produces: a printed link, or the text of its
 * QR code, which is `{"code","urls"}` JSON listing every address of the server.
 */
export function parsePairingLink(value: string): PairingLink | null {
  const trimmed = value.trim();
  if (trimmed.startsWith('{')) { return parseQrPayload(trimmed); }

  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') { return null; }
    const code = CONNECT_PATH.exec(url.pathname)?.[1];
    const address = serverAddress(url.origin);
    if (!code || !CODE.test(code) || !address) { return null; }
    return { urls: [address], code };
  } catch {
    return null;
  }
}

export function buildPairingConnectUrl(baseUrl: string, code: string): string {
  return `${normalizeUrl(baseUrl)}/auth/connect/${code}`;
}

async function requestJson(
  url: string,
  init: { method?: string; headers?: Record<string, string>; timeoutMs: number },
): Promise<{ status: number; data: unknown }> {
  const response = await fetch(url, {
    method: init.method ?? 'GET',
    headers: { Accept: 'application/json', ...init.headers },
    signal: AbortSignal.timeout(init.timeoutMs),
    redirect: 'manual',
  });
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = undefined;
  }
  return { status: response.status, data };
}

/**
 * Tries each address in turn. The code is single-use, so stopping at the first answer
 * avoids spending it on one address while another is still being tried.
 */
export async function redeemPairingLink(link: PairingLink, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<RedeemResult> {
  for (const baseUrl of link.urls) {
    try {
      const { status, data } = await requestJson(buildPairingConnectUrl(baseUrl, link.code), { timeoutMs });
      const token = (data as { token?: unknown } | undefined)?.token;
      if (status === 200 && typeof token === 'string' && token) { return { type: 'paired', baseUrl, token }; }
      if (status === 401) { return { type: 'expired' }; }
    } catch {
      // Unreachable from here. Only an answer from the server proves the code is spent.
    }
  }
  return { type: 'unreachable' };
}

/** Asks the server for a fresh single-use code, authenticating with a password or session token. */
export async function mintPairingCode(baseUrl: string, password: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<string | null> {
  try {
    const { status, data } = await requestJson(`${normalizeUrl(baseUrl)}/api/pair`, {
      method: 'POST',
      headers: { Authorization: basicAuthHeader(V2_USERNAME, password) },
      timeoutMs,
    });
    const code = (data as { code?: unknown } | undefined)?.code;
    return status === 200 && typeof code === 'string' && CODE.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** Session tokens look like `<expiry in unix seconds>.<signature>`. */
export function sessionExpiresAt(token: string): number | null {
  const [expires, signature, ...rest] = token.split('.');
  if (!signature || rest.length > 0) { return null; }
  const seconds = Number(expires);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds * 1000 : null;
}

export function shouldRenewSession(token: string, now = Date.now()): boolean {
  const expiresAt = sessionExpiresAt(token);
  return expiresAt !== null && expiresAt - now < RENEW_WITHIN_MS;
}

/** Exchanges a working session token for one with a full lifetime, or null if that fails. */
export async function renewSession(baseUrl: string, token: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<string | null> {
  const code = await mintPairingCode(baseUrl, token, timeoutMs);
  if (!code) { return null; }
  const result = await redeemPairingLink({ urls: [normalizeUrl(baseUrl)], code }, timeoutMs);
  return result.type === 'paired' ? result.token : null;
}

/**
 * v2 serves its web app for any unknown path, `/global/health` included, so only an
 * API route tells whether the server is up, signed in, and really v2.
 */
export async function checkV2Health(baseUrl: string, password: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<V2Health> {
  try {
    const headers: Record<string, string> = password ? { Authorization: basicAuthHeader(V2_USERNAME, password) } : {};
    const { status, data } = await requestJson(`${normalizeUrl(baseUrl)}/api/info`, { headers, timeoutMs });
    if (status === 401) { return 'auth-required'; }
    if (status === 404) { return 'incompatible'; }
    if (status >= 200 && status < 300) {
      return typeof (data as { version?: unknown } | undefined)?.version === 'string' ? 'connected' : 'incompatible';
    }
    return 'disconnected';
  } catch {
    return 'disconnected';
  }
}

/**
 * A v1 server answers `/global/health` with JSON. v2 answers it with its web app,
 * so HTML there means the server marked as v1 is really v2.
 */
export function looksLikeV2HealthResponse(contentType: string | null): boolean {
  return /\btext\/html\b/i.test(contentType ?? '');
}

/** `opencode serve` prints `server password <pw>` when it makes up a password itself. */
export function parseServePassword(line: string): string | null {
  const match = /^server password\s+(\S+)\s*$/i.exec(line.trim());
  return match ? match[1] : null;
}
