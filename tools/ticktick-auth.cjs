// One-time TickTick sign-in. Reads TICKTICK_CLIENT_ID/SECRET from secrets.txt, waits for the OAuth
// redirect on localhost:8787, and saves TICKTICK_TOKEN back to secrets.txt. Never prints secrets.
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const file = [process.env.SECRETS_FILE, path.join(__dirname, '..', 'secrets.txt'), path.join(__dirname, '..', '..', 'secrets.txt')].find((f) => f && fs.existsSync(f));
const get = (k) => (fs.readFileSync(file, 'utf8').match(new RegExp('^' + k + '=(\\S+)', 'm')) || [])[1];
const id = get('TICKTICK_CLIENT_ID'), secret = get('TICKTICK_CLIENT_SECRET');
const redirect = 'http://localhost:8787/callback', scope = 'tasks:read tasks:write';
const state = crypto.randomBytes(12).toString('hex');

async function handle(req, res) {
  const u = new URL(req.url, redirect);
  if (u.pathname !== '/callback' || u.searchParams.get('state') !== state) { res.writeHead(404); return res.end(); }
  const done = (msg, code) => { res.end(msg); console.log(msg); setTimeout(() => process.exit(code), 300); };
  if (!u.searchParams.get('code')) return done('TickTick did not approve the request.', 1);
  const r = await fetch('https://ticktick.com/oauth/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
    body: new URLSearchParams({ code: u.searchParams.get('code'), grant_type: 'authorization_code', scope, redirect_uri: redirect }),
  });
  const body = await r.json().catch(() => ({}));
  if (!body.access_token) return done('Token exchange failed: HTTP ' + r.status + ' ' + (body.error || ''), 1);
  const lines = fs.readFileSync(file, 'utf8').replace(/\s*$/, '').split(/\r?\n/).filter((l) => !l.startsWith('TICKTICK_TOKEN='));
  fs.writeFileSync(file, [...lines, 'TICKTICK_TOKEN=' + body.access_token].join('\n') + '\n');
  const lists = await (await fetch('https://api.ticktick.com/open/v1/project', { headers: { Authorization: 'Bearer ' + body.access_token } })).json();
  console.log('Token valid for about', Math.round((body.expires_in || 0) / 86400), 'days. Lists:', lists.map((l) => l.name + (l.closed ? ' (archived)' : '')).join(', '));
  done('Signed in. You can close this tab.', 0);
}
for (const host of ['127.0.0.1', '::1']) http.createServer(handle).listen(8787, host).on('error', (e) => console.log(host, e.code));
setTimeout(() => { console.log('Timed out waiting for sign-in.'); process.exit(1); }, 30 * 60e3);
console.log('https://ticktick.com/oauth/authorize?' + new URLSearchParams({ client_id: id, scope, state, redirect_uri: redirect, response_type: 'code' }));
