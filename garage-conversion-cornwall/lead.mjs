const attributionKeys = [
  'gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_medium',
  'utm_campaign', 'utm_term', 'utm_content', 'adgroup',
];
const attributionKey = 'wren_cornwall_attribution';
const thankYouPath = '/garage-conversion-cornwall/thank-you/';
const formFields = {
  hero: ['name', 'email', 'phone', 'postcode', 'address', 'city'],
  'final-cta': ['name', 'email', 'phone', 'postcode', 'address', 'city'],
  'exit-popup': ['name', 'phone'],
};

export function captureAttribution(url, storage, cookie = '') {
  const params = new URL(url).searchParams;
  const current = Object.fromEntries(attributionKeys.flatMap((key) => {
    const value = params.get(key)?.trim();
    return value ? [[key, value]] : [];
  }));
  if (Object.keys(current).length) {
    try { storage.setItem(attributionKey, JSON.stringify(current)); } catch {}
    return current;
  }
  let saved;
  try { saved = JSON.parse(storage.getItem(attributionKey)); } catch {}
  if (!saved) {
    const entry = cookie.split(';').map((part) => part.trim())
      .find((part) => part.startsWith(attributionKey + '='));
    try { saved = JSON.parse(decodeURIComponent(entry?.slice(attributionKey.length + 1))); } catch {}
  }
  return Object.fromEntries(attributionKeys.flatMap((key) =>
    typeof saved?.[key] === 'string' ? [[key, saved[key]]] : []));
}

export function attributionCookie(attribution) {
  return attributionKey + '=' + encodeURIComponent(JSON.stringify(attribution))
    + '; Max-Age=7776000; Path=/garage-conversion-cornwall/; SameSite=Lax; Secure';
}

export async function submitLead({ fields, form, attribution, page }, context = window) {
  if (!Object.hasOwn(formFields, form)) throw new TypeError('Unknown garage lead form');
  const details = Object.fromEntries(formFields[form].map((key) => [key, fields.get(key)]));
  const campaign = Object.fromEntries(attributionKeys.flatMap((key) =>
    attribution[key] ? [[key, attribution[key]]] : []));
  const source = campaign.utm_source || (campaign.gclid ? 'google' : '');
  const lead = {
    event_id: context.crypto.randomUUID(),
    offer: 'garage-conversion-ac-included',
    channel: source,
  };
  const response = await context.fetch('/api/garage-cornwall-lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...details, ...campaign, ...lead, source, form, page }),
  });
  if (!response.ok) return false;
  const result = await response.json().catch(() => null);
  if (result?.qa === true) {
    context.location.assign(thankYouPath);
    return true;
  }
  try {
    context.sessionStorage.setItem('wren_lead_garage_cornwall', JSON.stringify({
      ...lead, ts: Date.now(), fired: false,
    }));
  } catch {}
  context.location.assign(thankYouPath);
  return true;
}
