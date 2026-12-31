import { buildPushPayload } from '@block65/webcrypto-web-push';

const reply = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const invalid = () => reply({ error: 'Check the code or request a new one on the frame.' }, 400);
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');

async function signingKeys(storage) {
  const saved = await storage.get('vapid');
  if (saved) return saved;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign','verify']);
  const privateKey = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d;
  const publicKey = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
  await storage.put('vapid', { privateKey, publicKey });
  return { privateKey, publicKey };
}

function validSubscription(sub) {
  try {
    const u = new URL(sub.endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      /^(?:[a-z0-9-]+\.)*push\.apple\.com$/.test(u.hostname) &&
      /^[\w-]{87}$/.test(sub.keys.p256dh) && /^[\w-]{22}$/.test(sub.keys.auth);
  } catch { return false; }
}

// Separate Durable Object instance. Only /api/pair is reachable without the frame key.
export async function phones(ctx, request) {
  const url = new URL(request.url);
  const pairing = url.pathname === '/api/pair';
  const store = ctx.storage;
  if (request.method === 'GET') {
    if (pairing) return reply({ publicKey: (await store.get('vapid'))?.publicKey });
    return reply({ phones: ((await store.get('phones')) || []).map(({ id, name }) => ({ id, name })) });
  }
  if (request.method !== 'POST' || !request.headers.get('content-type')?.startsWith('application/json'))
    return reply({}, 405);
  const b = await request.json().catch(() => null);
  if (!b) return invalid();
  if (pairing) {
    if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 24 || !validSubscription(b.subscription))
      return reply({ error: 'Use a name and an iPhone Home Screen app.' }, 400);
    return store.transaction(async tx => {
      const invite = await tx.get('invite');
      if (!invite || invite.until <= Date.now()) return invalid();
      if (invite.code !== b.code) {
        if (--invite.tries) await tx.put('invite', invite);
        else await tx.delete('invite');
        return invalid();
      }
      const list = ((await tx.get('phones')) || []).filter(p => p.subscription.endpoint !== b.subscription.endpoint);
      if (list.length >= 2) return reply({ error: 'Remove an old phone on the frame first.' }, 409);
      if (list.some(p => p.name.toLowerCase() === b.name.trim().toLowerCase()))
        return reply({ error: 'Choose a different name.' }, 409);
      list.push({ id: crypto.randomUUID(), name: b.name.trim(), subscription: b.subscription });
      await tx.put('phones', list);
      await tx.delete('invite');
      return reply({ ok: true });
    });
  }
  if (b.action === 'invite') {
    await ctx.blockConcurrencyWhile(() => signingKeys(store));
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 100000000).padStart(8, '0');
    await store.put('invite', { code, until: Date.now() + 300000, tries: 5 });
    return reply({ code });
  }
  if (b.action === 'remove') {
    await remove(store, [b.id]);
    return reply({ ok: true });
  }
  if (b.action !== 'send' || typeof b.location !== 'string' || !b.location.trim() ||
      b.location.length > 500 || typeof b.title !== 'string' || !Array.isArray(b.ids)) return reply({}, 400);
  const targets = ((await store.get('phones')) || []).filter(p => b.ids.includes(p.id));
  if (!targets.length || targets.length !== b.ids.length) return reply({}, 409);
  const vapid = { ...await store.get('vapid'), subject: url.origin + '/phone/' };
  const data = { title: b.title.slice(0, 100), location: b.location };
  const expired = [];
  const results = await Promise.all(targets.map(async p => {
    try {
      const init = await buildPushPayload({ data, options: { ttl: 900, urgency: 'high' } }, p.subscription, vapid);
      const res = await fetch(p.subscription.endpoint, { ...init, redirect: 'manual' });
      if (res.status === 404 || res.status === 410) expired.push(p.id);
      return res.ok;
    } catch { return false; }
  }));
  if (expired.length) await remove(store, expired);
  return reply({ sent: results.filter(Boolean).length, expired: expired.length });
}

function remove(store, ids) {
  return store.transaction(async tx => {
    const list = (await tx.get('phones')) || [];
    await tx.put('phones', list.filter(p => !ids.includes(p.id)));
  });
}
