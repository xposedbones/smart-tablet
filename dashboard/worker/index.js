// Serves /api/frame: private calendars (ICS) + one iCloud shared album. Everything else is static.
// /api/lights reads (GET) and switches (POST) LIFX lights.
// /api/tasks reads (GET) the chosen TickTick lists and creates or completes (POST) a task.
// /api/notes lists (GET), adds or deletes (POST) notes, kept in the Notes Durable Object.
// Secrets: TICKTICK_TOKEN, TICKTICK_LISTS (comma-separated id:<project ID> entries), LIFX_TOKEN, FRAME_KEY, ICS_URLS ("Name=https://…ics", one per line), ICLOUD_TOKEN (album short GUID).
import ICAL from 'ical.js';
import { phones } from './phones.js';

const DAY = 864e5;
const PAST_DAYS = 45, AHEAD_DAYS = 70; // covers the month view
const TTL = 5 * 60e3;
let memo = null;

// Sainte-Julie, QC (J3E 2P6)
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=45.5834&longitude=-73.3325&timezone=America%2FToronto' +
  '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
  '&hourly=temperature_2m,weather_code,precipitation_probability,is_day' +
  '&daily=temperature_2m_max,temperature_2m_min&forecast_days=2';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const phoneApi = url.pathname === '/api/phones' || url.pathname === '/api/pair';
    if (url.pathname === '/api/pair') return env.NOTES.get(env.NOTES.idFromName('phones')).fetch(request);
    if (!phoneApi && url.pathname !== '/api/frame' && url.pathname !== '/api/lights' && url.pathname !== '/api/tasks' && url.pathname !== '/api/notes') return env.ASSETS.fetch(request);
    if (!env.FRAME_KEY || !(await same(request.headers.get('x-frame-key') || '', env.FRAME_KEY))) {
      return new Response('Unauthorized', { status: 401 });
    }
    if (url.pathname === '/api/lights') return lights(request, env);
    if (phoneApi) return env.NOTES.get(env.NOTES.idFromName('phones')).fetch(request);
    if (url.pathname === '/api/tasks') return tasks(request, env);
    if (url.pathname === '/api/notes') return env.NOTES.get(env.NOTES.idFromName('home')).fetch(request);
    if (!memo || Date.now() - memo.at > TTL) {
      const body = await build(env);
      memo = { at: body.errors.length ? Date.now() - TTL + 30e3 : Date.now(), body };
    }
    return Response.json(memo.body, { headers: { 'Cache-Control': 'no-store' } });
  },
};

// One instance holds every note; storage is durable and strongly consistent.
const MAX_NOTES = 100;
export class Notes {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    if (new URL(request.url).pathname !== '/api/notes') return phones(this.ctx, request);
    const reply = (body) => Response.json(body, { headers: { 'Cache-Control': 'no-store' } });
    if (request.method === 'GET') return reply({ notes: (await this.ctx.storage.get('notes')) || [] });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const body = await request.json().catch(() => null);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (typeof body?.delete !== 'string' && (!text || text.length > 1000 || title.length > 80 || /[\r\n]/.test(title))) {
      return new Response('Bad request', { status: 400 });
    }
    const notes = (await this.ctx.storage.get('notes')) || [];
    if (typeof body.delete === 'string') {
      await this.ctx.storage.put('notes', notes.filter((n) => n.id !== body.delete));
      return reply({ ok: true });
    }
    const note = { id: crypto.randomUUID(), text, at: Date.now() };
    if (title) note.title = title;
    await this.ctx.storage.put('notes', [note, ...notes].slice(0, MAX_NOTES));
    return reply({ note });
  }
}

// Only power and brightness can be set, and only on individual lights by id.
async function lights(request, env) {
  if (!env.LIFX_TOKEN) return Response.json({ lights: [] });
  const lifx = (path, init = {}) => fetch('https://api.lifx.com/v1/lights/' + path, {
    ...init, headers: { Authorization: 'Bearer ' + env.LIFX_TOKEN, 'Content-Type': 'application/json' },
  });
  if (request.method === 'GET') {
    const r = await lifx('all');
    if (!r.ok) return new Response('LIFX ' + r.status, { status: 502 });
    return Response.json({ lights: (await r.json()).map((l) => ({
      id: l.id, name: l.label, room: l.group?.name || 'Lights', on: l.power === 'on',
      level: Math.round(l.brightness * 100), online: l.connected,
    })) }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const body = await request.json().catch(() => null);
  const list = body?.lights;
  if (!Array.isArray(list) || !list.length || list.length > 50 ||
      !list.every((l) => /^[0-9a-f]{12}$/i.test(l?.id) && typeof l.on === 'boolean' && l.level >= 0 && l.level <= 100)) {
    return new Response('Bad request', { status: 400 });
  }
  const r = await lifx('states', { method: 'PUT', body: JSON.stringify({ states: list.map((l) => ({
    selector: 'id:' + l.id, power: l.on ? 'on' : 'off', duration: 0.4,
    ...(l.on ? { brightness: Math.max(1, l.level) / 100 } : {}),
  })) }) });
  if (!r.ok) return new Response('LIFX ' + r.status, { status: 502 });
  const failed = ((await r.json()).results || []).flatMap((x) => x.results || []).filter((x) => x.status !== 'ok').map((x) => x.label);
  return Response.json({ failed });
}

// Resolve the same allowlist for reads, creation and completion. Legacy names still work
// during migration, but a missing ID must never select another project by name.
export function selectedProjects(projects, config) {
  const norm = s => s.normalize().trim().toLowerCase();
  const selected = new Map();
  for (const entry of (config || '').split(',')) {
    const key = entry.trim();
    if (!key) continue;
    const project = key.startsWith('id:')
      ? projects.find(p => p.id === key.slice(3))
      : projects.find(p => norm(p.name) === norm(key));
    if (project) selected.set(project.id, project);
  }
  return [...selected.values()];
}

async function tasks(request, env) {
  if (!env.TICKTICK_TOKEN) return Response.json({ lists: [] });
  const tick = (path, init = {}) => fetch('https://api.ticktick.com/open/v1/' + path, {
    ...init, headers: { Authorization: 'Bearer ' + env.TICKTICK_TOKEN, ...(init.json ? { 'Content-Type': 'application/json' } : {}) },
  });
  const all = await tick('project');
  if (!all.ok) return new Response('TickTick ' + all.status, { status: 502 });
  const wanted = selectedProjects(await all.json(), env.TICKTICK_LISTS);

  if (request.method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!wanted.some((p) => p.id === body?.list)) return new Response('Bad request', { status: 400 });
    if (typeof body.title === 'string') {
      const title = body.title.trim();
      if (!title || title.length > 200) return new Response('Bad request', { status: 400 });
      const made = await tick('task', { method: 'POST', body: JSON.stringify({ title, projectId: body.list }), json: true });
      if (!made.ok) return new Response('TickTick ' + made.status, { status: 502 });
      return Response.json({ task: { id: (await made.json()).id, title, due: null } });
    }
    if (!/^[0-9a-f]{24}$/i.test(body.task)) return new Response('Bad request', { status: 400 });
    const r = await tick('project/' + body.list + '/task/' + body.task + '/complete', { method: 'POST' });
    return r.ok ? Response.json({ ok: true }) : new Response('TickTick ' + r.status, { status: 502 });
  }
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });

  try {
    const lists = await Promise.all(wanted.map(async (p) => {
      const r = await tick('project/' + p.id + '/data');
      if (!r.ok) throw new Error('TickTick ' + r.status);
      const open = ((await r.json()).tasks || []).filter((t) => !t.status && t.kind !== 'NOTE').sort((a, b) => a.sortOrder - b.sortOrder);
      return { id: p.id, name: p.name, tasks: open.map((t) => ({ id: t.id, title: t.title, due: t.dueDate || null, allDay: !!t.isAllDay, zone: t.timeZone || null })) };
    }));
    return Response.json({ lists }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return new Response(e.message, { status: 502 });
  }
}

async function same(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

export async function loadCalendars(config, request = fetch) {
  const calendars = [], lanes = new Map();
  const sources = (config || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf('=');
    const name = l.slice(0, i).trim();
    const key = name.normalize('NFC').toLowerCase();
    if (!lanes.has(key)) {
      lanes.set(key, calendars.length);
      calendars.push(key === 'family' ? 'Family' : name);
    }
    return { name, cal: lanes.get(key), url: l.slice(i + 1).trim() };
  });
  const now = Date.now();
  const feeds = await Promise.all(sources.map(async (s) => {
    try {
      const r = await request(s.url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const keys = [];
      const events = parseCalendar(await r.text(), s.cal, now - PAST_DAYS * DAY, now + AHEAD_DAYS * DAY, keys);
      return { events, keys };
    } catch (e) {
      // Never echo the URL: it is the credential.
      console.log('calendar failed', s.name, e.name);
      return null;
    }
  }));
  if (feeds.includes(null)) return { calendars, events: null };
  // Process in configuration order so the first feed wins regardless of network timing.
  const seen = calendars.map(() => new Set()), events = [];
  for (const feed of feeds) {
    feed.events.forEach((event, i) => {
      const lane = seen[event.cal], key = feed.keys[i];
      if (lane.has(key)) return;
      event.id = 'x' + event.cal + '-' + lane.size;
      lane.add(key);
      events.push(event);
    });
  }
  return { calendars, events };
}

async function build(env) {
  const { calendars, events } = await loadCalendars(env.ICS_URLS);
  const errors = events ? [] : ['calendar'];
  let photos = null, album = '';
  if (env.ICLOUD_TOKEN) {
    try {
      ({ photos, album } = await albumPhotos(env.ICLOUD_TOKEN));
    } catch (e) {
      console.log('photos failed', e.message);
      errors.push('photos');
    }
  }
  let weather = null;
  try {
    weather = await forecast();
  } catch (e) {
    console.log('weather failed', e.message);
    errors.push('weather');
  }
  return {
    weather,
    calendars, events,
    photos, album, errors,
  };
}

async function forecast() {
  const r = await fetch(WEATHER_URL, { cf: { cacheTtl: 600, cacheEverything: true } });
  if (!r.ok) throw new Error('open-meteo HTTP ' + r.status);
  const d = await r.json(), h = d.hourly;
  return {
    at: Date.now(),
    day: h.time[0].slice(0, 10), // hourly arrays start at local midnight of this date
    now: { t: d.current.temperature_2m, feels: d.current.apparent_temperature, code: d.current.weather_code, isDay: d.current.is_day },
    hi: d.daily.temperature_2m_max, lo: d.daily.temperature_2m_min,
    t: h.temperature_2m, code: h.weather_code, p: h.precipitation_probability, isDay: h.is_day,
  };
}

// Skip one-off events that ended long ago before the (CPU-hungry) full parse.
function prune(text, from) {
  const cutoff = new Date(from - DAY).toISOString().slice(0, 10).replace(/-/g, '');
  return text.replace(/BEGIN:VEVENT\r?\n[\s\S]*?END:VEVENT\r?\n/g, (block) => {
    if (/^(RRULE|RDATE|RECURRENCE-ID)/m.test(block)) return block;
    const m = block.match(/^DTEND[^:\r\n]*:(\d{8})/m) || block.match(/^DTSTART[^:\r\n]*:(\d{8})/m);
    return m && m[1] < cutoff ? '' : block;
  });
}

export function parseCalendar(text, cal, from, to, keys) {
  const root = new ICAL.Component(ICAL.parse(prune(text, from)));
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);

  const masters = new Map(), exceptions = [];
  for (const c of root.getAllSubcomponents('vevent')) {
    const e = new ICAL.Event(c);
    if (e.isRecurrenceException()) exceptions.push(e);
    else masters.set(e.uid, e);
  }
  const orphans = [];
  for (const x of exceptions) {
    const m = masters.get(x.uid);
    if (m && m.isRecurring()) m.relateException(x);
    else orphans.push(x);
  }

  const out = [];
  const add = (item, start, end, occurrence = item.recurrenceId) => {
    if (item.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    const allDay = start.isDate;
    const s = start.toJSDate().getTime();
    let e = end ? end.toJSDate().getTime() : s;
    if (e <= s) e = s + (allDay ? DAY : 30 * 60e3);
    if (e < from || s > to) return;
    // Keep private UIDs off the wire. A moved occurrence retains its original recurrence ID.
    if (keys) keys.push(item.uid ? JSON.stringify([item.uid, occurrence ?
      (occurrence.isDate ? occurrence.toString() : occurrence.toJSDate().getTime()) : null]) : Symbol());
    out.push({
      id: 'x' + cal + '-' + out.length,
      cal, allDay,
      // All-day events are calendar dates, not instants: let the frame build them in its own zone.
      start: allDay ? start.toString() : s,
      end: allDay ? (end && end.compare(start) > 0 ? end.toString() : new Date(Date.UTC(start.year, start.month - 1, start.day + 1)).toISOString().slice(0, 10)) : e,
      title: item.summary || '(busy)',
      loc: item.location || '',
      notes: (item.description || '').replace(/<[^>]*>/g, ' ').trim().slice(0, 300),
    });
  };

  for (const e of [...masters.values(), ...orphans]) {
    if (!e.isRecurring() || e.isRecurrenceException()) { add(e, e.startDate, e.endDate); continue; }
    const it = e.iterator();
    for (let next, i = 0; i < 5000 && (next = it.next()); i++) {
      if (next.toJSDate().getTime() > to + 31 * DAY) break;
      if (next.toJSDate().getTime() < from - 31 * DAY) continue;
      const d = e.getOccurrenceDetails(next);
      add(d.item, d.startDate, d.endDate, next);
    }
  }
  return out;
}

async function albumPhotos(token) {
  const PATH = '/database/1/com.apple.photos.cloud/production/';
  const KEY = '?remapEnums=true&getCurrentSyncToken=true&sharing_url_key=' + encodeURIComponent(token);
  const post = async (u, body) => {
    const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('iCloud HTTP ' + r.status);
    return r.json();
  };
  const result = (await post('https://ckdatabasews.icloud.com' + PATH + 'public/records/resolve' + KEY,
    { shortGUIDs: [{ value: token, shouldFetchRootRecord: true }] })).results[0];
  if (result.serverErrorCode) throw new Error('resolve ' + result.serverErrorCode);
  const access = result.anonymousPublicAccess;
  const host = 'https://p' + String(access.resolvedPartitionNumber).padStart(2, '0') + '-ckdatabasews.icloud.com';
  const queryUrl = host + PATH + 'shared/records/query' + KEY + '&publicAccessAuthToken=' + encodeURIComponent(access.token);

  const masters = {}, assets = {};
  for (let rank = 0, page = 0; page < 5; page++) {
    const resp = await post(queryUrl, {
      query: { recordType: 'CPLAssetAndMasterByAddedDate', filterBy: [
        { fieldName: 'direction', comparator: 'EQUALS', fieldValue: { value: 'ASCENDING', type: 'STRING' } },
        { fieldName: 'startRank', comparator: 'EQUALS', fieldValue: { value: rank, type: 'INT64' } } ] },
      zoneID: result.zoneID, resultsLimit: 200,
    });
    if (resp.serverErrorCode) throw new Error('query ' + resp.serverErrorCode);
    let fresh = 0;
    for (const rec of resp.records || []) {
      if (rec.recordType === 'CPLMaster') masters[rec.recordName] = rec;
      else if (rec.recordType === 'CPLAsset' && !assets[rec.recordName]) { assets[rec.recordName] = rec; fresh++; }
    }
    if (!fresh) break;
    rank += fresh;
  }

  const photos = [];
  for (const [id, rec] of Object.entries(assets)) {
    const a = rec.fields || {};
    const m = (masters[a.masterRef?.value?.recordName] || {}).fields || {};
    if (/video|movie|mpeg|quicktime/i.test(m.itemType?.value || '') || Number(a.duration?.value) > 0) continue;
    const r = rendition(a) || rendition(m);
    if (!r) continue;
    photos.push({ id, url: r.url.replace('${f}', 'photo.jpg'), portrait: r.h > r.w, taken: Number(a.assetDate?.value) || 0 });
  }
  return { photos, album: result.share?.fields?.['cloudkit.title']?.value || '' };
}

// Smallest rendition that still fills the 1024px-wide panel, else the biggest there is.
function rendition(f) {
  const all = ['resJPEGFullRes', 'resJPEGLargeRes', 'resJPEGMedRes', 'resJPEGThumbRes'].map((k) => {
    const v = f[k]?.value;
    if (!v?.downloadURL) return null;
    const n = k.slice(0, -3);
    return { url: v.downloadURL, w: Number(f[n + 'Width']?.value) || 0, h: Number(f[n + 'Height']?.value) || 0 };
  }).filter(Boolean);
  const big = all.filter((r) => Math.max(r.w, r.h) >= 1280).sort((a, b) => a.w * a.h - b.w * b.h);
  return big[0] || all[0] || null;
}
