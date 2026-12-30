// Probe an iCloud shared album via the public sharedstreams web API.
// Usage: node icloud-album-test.js <albumToken>
// Read-only: lists metadata + verifies one signed image URL resolves. Does not save images.
const token = process.argv[2];
if (!token) { console.error('need album token'); process.exit(2); }

function webPost(host, path, body) {
  return fetch(`https://${host}/${token}/sharedstreams/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(body),
  });
}
function best(p) {
  const d = p.derivatives || {};
  const k = Object.keys(d).sort((a, b) => (+d[b].fileSize || 0) - (+d[a].fileSize || 0))[0];
  return k ? d[k] : null;
}

(async () => {
  let host = 'p01-sharedstreams.icloud.com';
  let r = await webPost(host, 'webstream', { streamCtag: null });
  if (r.status === 330) {
    const j = await r.json();
    host = j['X-Apple-MMe-Host'];
    console.log('partition redirect ->', host);
    r = await webPost(host, 'webstream', { streamCtag: null });
  }
  if (!r.ok) { console.error('webstream failed:', r.status, (await r.text()).slice(0, 200)); process.exit(1); }
  const data = await r.json();
  const photos = data.photos || [];
  console.log('Album name :', data.streamName);
  console.log('Photo count:', photos.length);
  const dims = photos.slice(0, 5).map(p => { const b = best(p); return b ? `${b.width}x${b.height}` : '?'; });
  console.log('First few sizes:', dims.join(', '));
  if (!photos.length) { console.log('(no photos / album empty or not public)'); return; }

  const guids = photos.slice(0, 3).map(p => p.photoGuid);
  const ar = await webPost(host, 'webasseturls', { photoGuids: guids });
  if (!ar.ok) { console.error('webasseturls failed:', ar.status); process.exit(1); }
  const items = (await ar.json()).items || {};
  const b0 = best(photos[0]);
  const it = items[b0.checksum];
  if (!it) { console.error('no signed URL for first photo'); process.exit(1); }
  const url = 'https://' + it.url_location + it.url_path;
  console.log('Signed URL host:', it.url_location, '(path omitted)');

  const img = await fetch(url, { headers: { Range: 'bytes=0-1023' } });
  console.log('Image fetch   :', img.status, img.headers.get('content-type'),
    'range:', img.headers.get('content-range') || img.headers.get('content-length'));
  console.log(img.ok ? 'RESULT: photos pipeline WORKS ✓' : 'RESULT: image URL did not resolve');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
