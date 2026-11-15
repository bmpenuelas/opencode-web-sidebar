import { deepStrictEqual, strictEqual } from 'node:assert';
import { afterEach, test } from 'node:test';
import {
  basicAuthHeader,
  buildPairingConnectUrl,
  checkV2Health,
  looksLikeV2HealthResponse,
  mintPairingCode,
  parsePairingLink,
  parseServePassword,
  redeemPairingLink,
  renewSession,
  sessionExpiresAt,
  shouldRenewSession,
} from './Pairing';

const DAY_MS = 24 * 60 * 60 * 1000;
const realFetch = globalThis.fetch;

interface Call { url: string; init: RequestInit }

function mockFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => { globalThis.fetch = realFetch; });

test('parses a printed pairing link', () => {
  deepStrictEqual(parsePairingLink('  http://192.168.1.20:49374/auth/connect/abc_DEF-123 \n'), {
    urls: ['http://192.168.1.20:49374'],
    code: 'abc_DEF-123',
  });
});

test('parses the QR payload, which is JSON rather than a link', () => {
  const qr = JSON.stringify({ code: 'abc123', urls: ['http://192.168.1.20:49374', 'http://100.64.0.2:49374/', 'http://192.168.1.20:49374'] });
  deepStrictEqual(parsePairingLink(qr), { urls: ['http://192.168.1.20:49374', 'http://100.64.0.2:49374'], code: 'abc123' });
});

test('rejects values that are not pairing links', () => {
  for (const value of [
    '', 'http://192.168.1.20:49374', 'abc123', 'http://host:1/auth/connect/', 'http://host:1/auth/other/abc',
    'ftp://host/auth/connect/abc', 'http://host:1/auth/connect/abc%20123', '{"code":"abc"', '{"code":"abc","urls":[]}',
    '{"code":"abc","urls":["http://u:p@host:1"]}',
  ]) {
    strictEqual(parsePairingLink(value), null, value);
  }
});

test('builds the connect URL from a base URL', () => {
  strictEqual(buildPairingConnectUrl('http://host:4096/', 'abc'), 'http://host:4096/auth/connect/abc');
});

test('redeems a code for a token, asking for JSON instead of the cookie redirect', async () => {
  const calls = mockFetch(() => json(200, { token: '123.sig' }));
  deepStrictEqual(await redeemPairingLink({ urls: ['http://host:1'], code: 'abc' }), { type: 'paired', baseUrl: 'http://host:1', token: '123.sig' });
  strictEqual(calls[0].url, 'http://host:1/auth/connect/abc');
  strictEqual((calls[0].init.headers as Record<string, string>).Accept, 'application/json');
});

test('reports a used or expired code without trying other addresses', async () => {
  const calls = mockFetch(() => json(401, { error: 'Pairing link expired or already used' }));
  deepStrictEqual(await redeemPairingLink({ urls: ['http://a:1', 'http://b:1'], code: 'abc' }), { type: 'expired' });
  strictEqual(calls.length, 1);
});

test('moves on to the next address when one cannot be reached', async () => {
  const calls = mockFetch((url) => {
    if (url.startsWith('http://a:1')) { throw new TypeError('fetch failed'); }
    return json(200, { token: 't.s' });
  });
  deepStrictEqual(await redeemPairingLink({ urls: ['http://a:1', 'http://b:1'], code: 'abc' }), { type: 'paired', baseUrl: 'http://b:1', token: 't.s' });
  strictEqual(calls.length, 2);
});

test('reports unreachable when no address answers', async () => {
  mockFetch(() => { throw new TypeError('fetch failed'); });
  deepStrictEqual(await redeemPairingLink({ urls: ['http://a:1'], code: 'abc' }), { type: 'unreachable' });
});

test('mints a code with Basic auth for the fixed username', async () => {
  const calls = mockFetch(() => json(200, { code: 'fresh', expires_in: 300 }));
  strictEqual(await mintPairingCode('http://host:1/', 'tok.en'), 'fresh');
  strictEqual(calls[0].url, 'http://host:1/api/pair');
  strictEqual(calls[0].init.method, 'POST');
  strictEqual((calls[0].init.headers as Record<string, string>).Authorization, basicAuthHeader('opencode', 'tok.en'));
});

test('reads the expiry from a session token', () => {
  strictEqual(sessionExpiresAt('1800000000.abc'), 1800000000 * 1000);
  strictEqual(sessionExpiresAt('not-a-token'), null);
  strictEqual(sessionExpiresAt('a.b.c'), null);
});

test('renews only in the second half of the 30 day lifetime', () => {
  const now = Date.now();
  const token = (days: number) => `${Math.floor((now + days * DAY_MS) / 1000)}.sig`;
  strictEqual(shouldRenewSession(token(29), now), false);
  strictEqual(shouldRenewSession(token(14), now), true);
  strictEqual(shouldRenewSession('plain-password', now), false);
});

test('renews a session by minting and redeeming a fresh code', async () => {
  mockFetch((url) => (url.endsWith('/api/pair') ? json(200, { code: 'fresh' }) : json(200, { token: 'new.token' })));
  strictEqual(await renewSession('http://host:1', 'old.token'), 'new.token');
});

test('keeps the old session when renewal fails', async () => {
  mockFetch(() => json(401, {}));
  strictEqual(await renewSession('http://host:1', 'old.token'), null);
});

test('checks v2 health through an API route', async () => {
  const calls = mockFetch(() => json(200, { version: '2.2.0' }));
  strictEqual(await checkV2Health('http://host:1', 'pw'), 'connected');
  strictEqual(calls[0].url, 'http://host:1/api/info');
  strictEqual((calls[0].init.headers as Record<string, string>).Authorization, basicAuthHeader('opencode', 'pw'));
});

test('maps v2 health answers to connection states', async () => {
  const cases: Array<[Response | Error, string]> = [
    [json(401, {}), 'auth-required'],
    [json(404, {}), 'incompatible'],
    [json(200, { name: 'something else' }), 'incompatible'],
    [json(503, {}), 'disconnected'],
    [new TypeError('fetch failed'), 'disconnected'],
  ];
  for (const [answer, expected] of cases) {
    mockFetch(() => { if (answer instanceof Error) { throw answer; } return answer; });
    strictEqual(await checkV2Health('http://host:1', ''), expected);
  }
});

test('spots a v2 server answering the v1 health route with its web app', () => {
  strictEqual(looksLikeV2HealthResponse('text/html'), true);
  strictEqual(looksLikeV2HealthResponse('application/json'), false);
  strictEqual(looksLikeV2HealthResponse(null), false);
});

test('reads the password opencode serve makes up', () => {
  strictEqual(parseServePassword('server password Ab3_x-9'), 'Ab3_x-9');
  strictEqual(parseServePassword('server listening on http://127.0.0.1:4096'), null);
});
