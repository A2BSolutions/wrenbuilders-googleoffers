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

function receiver(value) {
  try {
    const url = new URL(value);
    if (url.origin === 'https://services.leadconnectorhq.com' && !url.username &&
      !url.password && !url.search && !url.hash &&
      /^\/hooks\/umsacBjS6we0WPzRhMZz\/webhook-trigger\/[A-Za-z0-9_-]{16,128}\/?$/.test(url.pathname) &&
      !/\/(?:aa8407d1|39fc8a16)-/i.test(url.pathname)) {
      return url;
    }
  } catch {}
  return null;
}

function productionContactValid(input) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  if (!name || name.length > 120 || !/^[+\d\s().-]{10,24}$/.test(phone) ||
    !/^(?:0|44|0044)[1-9]\d{9}$/.test(phone.replace(/\D/g, ''))) return false;
  if (input.form === 'exit-popup') return true;
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    typeof input.address === 'string' && input.address.trim().length > 0 && input.address.length <= 256 &&
    typeof input.city === 'string' && input.city.trim().length > 0 && input.city.length <= 120 &&
    typeof input.postcode === 'string' && /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(input.postcode.trim());
}

function qaContactValid(input) {
  return input.name === qaName && /^(?:0|44)7700900100$/.test(String(input.phone).replace(/\D/g, '')) &&
    input.gclid === 'TEST-WREN-GC' && (input.form === 'exit-popup' || (
      input.email === 'test@example.com' && input.address === '1 Test Street' &&
      input.city === 'Truro' && /^TR1 ?1AA$/i.test(input.postcode || '')
    ));
}

module.exports = async function cornwallLead(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { ok: false });
  }

  const env = process.env;
  const production = env.VERCEL_ENV === 'production';
  const enabled = production ? env.CORNWALL_LEAD_CAPTURE_ENABLED === 'true' :
    env.VERCEL_ENV === 'preview' && env.CORNWALL_QA_CAPTURE_ENABLED === 'true';
  const webhook = receiver(production ? env.GHL_CORNWALL_V2_WEBHOOK_URL : env.GHL_CORNWALL_QA_WEBHOOK_URL);
  if (!enabled || !webhook) {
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
    page.username || page.password || !['hero', 'final-cta', 'exit-popup'].includes(input.form) ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(input.event_id || '') ||
    !(production ? productionContactValid(input) : qaContactValid(input))) {
    return send(res, 400, { ok: false });
  }

  const payload = Object.fromEntries(fields.map((key) => [
    key, typeof input[key] === 'string' ? input[key].trim().slice(0, key === 'page' ? 2048 : 256) : '',
  ]));
  for (const field of ['email', 'address', 'city', 'postcode']) {
    if (input.form === 'exit-popup') payload[field] = '';
  }
  page.searchParams.delete('_vercel_share');
  page.searchParams.delete('x-vercel-protection-bypass');
  page.hash = '';
  payload.page = page.href.slice(0, 2048);
  payload.phone = production ?
    '+44' + payload.phone.replace(/\D/g, '').replace(/^(?:0044|44|0)/, '') : '+' + qaPhone;
  payload.source = payload.utm_source || (payload.gclid ? 'google' : '');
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
    return send(res, upstream.ok ? 200 : 502, upstream.ok ? { ok: true, qa: !production } : { ok: false });
  } catch {
    return send(res, 502, { ok: false });
  }
};
