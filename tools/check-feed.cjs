// Usage: node check-feed.cjs <base url>   (run from dashboard/; reads FRAME_KEY from .dev.vars, prints counts only)
const key = require('fs').readFileSync('.dev.vars', 'utf8').match(/FRAME_KEY="([^"]+)"/)[1];
(async () => {
  const base = process.argv[2];
  console.log('no key ->', (await fetch(base + '/api/frame')).status);
  const t = Date.now();
  const r = await fetch(base + '/api/frame', { headers: { 'x-frame-key': key } });
  const text = await r.text();
  if (!r.ok) return console.log(r.status, text.slice(0, 300));
  const d = JSON.parse(text), today = new Date(); today.setHours(0, 0, 0, 0);
  console.log('status', r.status, (Date.now() - t) + 'ms', 'calendars', d.calendars, 'events', d.events?.length,
    'upcoming', d.events?.filter(e => new Date(e.start) >= today).length, 'allDay', d.events?.filter(e => e.allDay).length,
    'photos', d.photos?.length, 'album', d.album, 'errors', d.errors);
})();
