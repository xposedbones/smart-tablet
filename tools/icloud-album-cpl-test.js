// Probe a MODERN iCloud shared album (photos.icloud.com/shared/album/<token>) via the CloudKit
// web API, mirroring aoeu10/photo-frame-dashboard-server's album_photos(). Read-only; no downloads.
// Usage: node icloud-album-cpl-test.js <token>
const token = process.argv[2];
if (!token) { console.error('need token'); process.exit(2); }

const ROOT = 'icloud.com';
const PATH = '/database/1/com.apple.photos.cloud/production/';
const KEY = '?remapEnums=true&getCurrentSyncToken=true&sharing_url_key=' + encodeURIComponent(token);

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`HTTP ${r.status} on ${url.split('?')[0]} :: ${(await r.text()).slice(0,200)}`);
  return r.json();
}
function num(f, k, d = 0) { const v = (f[k] || {}).value; const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; }
function pickRendition(asset, master) {
  let best = null;
  for (const fields of [asset, master]) {
    for (const k of ['resJPEGFullRes','resJPEGLargeRes','resJPEGMedRes','resJPEGThumbRes']) {
      const v = (fields[k] || {}).value || {};
      if (!v.downloadURL) continue;
      const w = parseInt(v.width || num(master,'resOriginalWidth',0), 10) || 0;
      if (!best || (w >= 800 && (best.w < 800 || w < best.w)) || (w < 800 && w > best.w))
        best = { url: v.downloadURL, w, h: parseInt(v.height || num(master,'resOriginalHeight',0),10) || 0 };
    }
  }
  return best;
}

(async () => {
  const resolved = await post('https://ckdatabasews.' + ROOT + PATH + 'public/records/resolve' + KEY,
    { shortGUIDs: [{ value: token, shouldFetchRootRecord: true }] });
  const result = resolved.results[0];
  if (result.serverErrorCode) throw new Error('resolve: ' + result.serverErrorCode + ' ' + (result.reason||''));
  const access = result.anonymousPublicAccess;
  const partition = parseInt(access.resolvedPartitionNumber, 10);
  const zone = result.zoneID;
  console.log('Resolved OK. partition:', partition, 'zone:', zone.zoneName);

  const qurl = 'https://p' + String(partition).padStart(2,'0') + '-ckdatabasews.' + ROOT + PATH +
    'shared/records/query' + KEY + '&publicAccessAuthToken=' + encodeURIComponent(access.token);
  const resp = await post(qurl, {
    query: { recordType: 'CPLAssetAndMasterByAddedDate', filterBy: [
      { fieldName: 'direction', comparator: 'EQUALS', fieldValue: { value: 'ASCENDING', type: 'STRING' } },
      { fieldName: 'startRank', comparator: 'EQUALS', fieldValue: { value: 0, type: 'INT64' } } ] },
    zoneID: zone, resultsLimit: 200 });
  if (resp.serverErrorCode) throw new Error('query: ' + resp.serverErrorMessage);

  const masters = {}, assets = {};
  for (const rec of resp.records || []) {
    if (rec.recordType === 'CPLMaster') masters[rec.recordName] = rec;
    else if (rec.recordType === 'CPLAsset') assets[rec.recordName] = rec;
  }
  const photos = [];
  for (const rec of Object.values(assets)) {
    const asset = rec.fields || {};
    const mref = ((asset.masterRef || {}).value || {}).recordName;
    const master = (masters[mref] || {}).fields || {};
    const itype = ((master.itemType || {}).value || '').toLowerCase();
    if (itype.includes('video') || num(asset,'duration',0) > 0) continue;
    const r = pickRendition(asset, master);
    if (!r) continue;
    photos.push({ w: r.w, h: r.h, taken: num(asset,'assetDate',0), url: r.url });
  }
  const title = (((result.share||{}).fields||{})['cloudkit.title']||{}).value || '(untitled)';
  console.log('Album name :', title);
  console.log('Photo count:', photos.length, '(records returned:', (resp.records||[]).length + ')');
  console.log('First sizes:', photos.slice(0,6).map(p => p.w + 'x' + p.h).join(', '));
  if (!photos.length) return;

  const img = await fetch(photos[0].url, { headers: { Range: 'bytes=0-1023' } });
  console.log('Image fetch:', img.status, img.headers.get('content-type'),
    'range:', img.headers.get('content-range') || img.headers.get('content-length'));
  console.log(img.ok ? 'RESULT: modern iCloud album pipeline WORKS ✓' : 'RESULT: image URL did not resolve');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
