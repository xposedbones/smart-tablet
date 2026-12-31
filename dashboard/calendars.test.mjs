import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCalendars } from './worker/index.js';

const today = new Date().toISOString().slice(0, 10).replaceAll('-', '');
const event = (uid, title, extra = '') =>
  `BEGIN:VEVENT\nUID:${uid}\nSUMMARY:${title}\nDTSTART:${today}T120000Z\n${extra}END:VEVENT\n`;
const feed = data => new Response('BEGIN:VCALENDAR\nVERSION:2.0\n' + data + 'END:VCALENDAR');

test('same-name sources share one lane, with distinct titles and IDs resolved in feed order', async () => {
  const sources = 'Ben=a\nOther=b\n ben =c\nFamily=d\nFAMILY=e';
  const { calendars, events } = await loadCalendars(sources, async url => {
    if (url === 'a') await new Promise(resolve => setTimeout(resolve, 10));
    return feed(event('shared', url) + (url === 'c' ? event('another', 'a') : ''));
  });
  assert.deepEqual(calendars, ['Ben', 'Other', 'Family']);
  assert.deepEqual(events.map(e => [e.cal, e.title]), [[0, 'a'], [1, 'b'], [0, 'a'], [2, 'd']]);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  assert.ok(!JSON.stringify(events).includes('shared'));
});

test('recurring events keep each occurrence and deduplicate moved exceptions', async () => {
  const series = event('series', 'regular', 'RRULE:FREQ=DAILY;COUNT=3\n');
  const moved = event('series', 'moved', `RECURRENCE-ID:${today}T120000Z\n`).replace('DTSTART:' + today + 'T12', 'DTSTART:' + today + 'T13');
  const { events } = await loadCalendars('Ben=a\nBen=b', async url => feed(series + (url === 'a' ? moved : '')));
  assert.deepEqual(events.map(e => e.title), ['moved', 'regular', 'regular']);
});

test('a failed feed preserves the client cache instead of replacing it with partial events', async () => {
  const result = await loadCalendars('Ben=a\nBen=b', async url => url === 'a' ? feed(event('id', 'ok')) : new Response('', { status: 503 }));
  assert.deepEqual(result, { calendars: ['Ben'], events: null });
});
