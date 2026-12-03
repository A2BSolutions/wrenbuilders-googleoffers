'use strict';

const qaName = 'A2B TEST WREN GC V2';
const qaPhone = '447700900100';
const fields = ['name', 'email', 'phone', 'address', 'city', 'postcode', 'page',
  'event_id', 'form', 'gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_medium',
  'utm_campaign', 'utm_term', 'utm_content', 'adgroup'];

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function receiver(env) {
  try {
    const url = new URL(env.GHL_CORNWALL_QA_WEBHOOK_URL);
    if (url.origin === 'https://services.leadconnectorhq.com' && !url.username &&
      !url.password && !url.search && !url.hash && /^\/hooks\/[^/]+\/webhook-trigger\/[^/]+$/.test(url.pathname)) {
      return url;
    }
  } catch {}
  return null;
}

module.exports = async function cornwallQaLead(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { ok: false });
  }

  const env = process.env;
  const webhook = receiver(env);
  if (env.VERCEL_ENV !== 'preview' || env.CORNWALL_QA_CAPTURE_ENABLED !== 'true' || !webhook) {
    return send(res, 503, { ok: false });
  }

  const origin = `https://${req.headers.host}`;
  if (req.headers.origin !== origin) return send(res, 403, { ok: false });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    return send(res, 415, { ok: false });
  }
  if (Number(req.headers['content-length']) > 8192) return send(res, 413, { ok: false });

  let input;
  let page;
  try {
    input = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    page = new URL(input.page);
  } catch {
    return send(res, 400, { ok: false });
  }
  if (page.origin !== origin || page.pathname !== '/garage-conversion-cornwall/' ||
    input.name !== qaName || !['hero', 'final-cta', 'exit-popup'].includes(input.form) ||
    !/^07700900100$|^447700900100$/.test(String(input.phone).replace(/\D/g, '')) ||
    input.gclid !== 'TEST-WREN-GC' || !/^[\da-f-]{36}$/i.test(input.event_id || '')) {
    return send(res, 400, { ok: false });
  }
  if (input.form !== 'exit-popup' && (
    input.email !== 'test@example.com' || input.address !== '1 Test Street' ||
    input.city !== 'Truro' || !/^TR1 ?1AA$/i.test(input.postcode || '')
  )) return send(res, 400, { ok: false });

  const payload = Object.fromEntries(fields.map((key) => [
    key, typeof input[key] === 'string' ? input[key].trim().slice(0, key === 'page' ? 2048 : 256) : '',
  ]));
  for (const field of ['email', 'address', 'city', 'postcode']) {
    if (input.form === 'exit-popup') payload[field] = '';
  }
  payload.phone = '+' + qaPhone;
  payload.source = payload.utm_source || 'google';
  payload.channel = payload.source;
  payload.offer = 'garage-conversion-ac-included';
  try {
    const upstream = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    await upstream.body?.cancel();
    return send(res, upstream.ok ? 200 : 502, upstream.ok ? { ok: true, qa: true } : { ok: false });
  } catch {
    return send(res, 502, { ok: false });
  }
};
