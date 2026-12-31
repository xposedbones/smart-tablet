// Run after npx wrangler deploy --dry-run --outdir .wrangler/check
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createECDH, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';

let pushes = 0;
const mf = new Miniflare(await convertV4MiniflareOptions({
  modules: true, scriptPath: '.wrangler/check/index.js', compatibilityDate: '2026-09-30',
  durableObjects: { NOTES: { className: 'Notes', useSQLite: true } },
  bindings: { FRAME_KEY: 'test' },
  outboundService: async req => {
    assert.equal(new URL(req.url).hostname, 'web.push.apple.com');
    assert.match(req.headers.get('authorization'), /^vapid /);
    assert.equal((await req.arrayBuffer()).byteLength, 4096);
    return new Response(null, { status: ++pushes === 2 ? 410 : 201 });
  }
}));
const api = (body, path = 'phones', auth = path === 'phones') =>
  mf.dispatchFetch('https://example.org/api/' + path, {
    method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json', ...(auth && { 'X-Frame-Key': 'test' }) }
  });
try {
  assert.equal((await api(null, 'phones', false)).status, 401);
  const invite = async () => (await (await api({ action: 'invite' })).json()).code;
  const code = await invite();
  const keys = await (await api(null, 'pair')).json();
  assert.deepEqual(Object.keys(keys), ['publicKey']);
  assert.equal(keys.publicKey.length, 87);
  const subscription = { endpoint: 'https://web.push.apple.com/one', keys: {
    p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
    auth: randomBytes(16).toString('base64url')
  } };
  const pair = (name, code) => api({ name, code, subscription }, 'pair');
  assert.equal((await pair('One', 'bad')).status, 400);
  assert.equal((await pair('One', code)).status, 200);
  assert.equal((await pair('One', code)).status, 400);
  subscription.endpoint = 'https://web.push.apple.com/two';
  assert.equal((await pair('Two', await invite())).status, 200);
  const list = async () => (await (await api()).json()).phones;
  const ids = (await list()).map(p => p.id);
  assert.equal(ids.length, 2);
  const result = await api({ action: 'send', ids, title: 'Practice', location: 'Montréal & Québec' });
  assert.deepEqual(await result.json(), { sent: 1, expired: 1 });
  assert.equal((await list()).length, 1);
  await api({ action: 'remove', id: (await list())[0].id });
  assert.equal((await list()).length, 0);
  console.log('Phone integration checks passed');
} finally { await mf.dispose(); }
