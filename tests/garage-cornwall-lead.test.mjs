import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { attributionCookie, captureAttribution, submitLead } from '../garage-conversion-cornwall/lead.mjs';

const page = 'https://go.wren-builders.online/garage-conversion-cornwall/';
const thankYou = '/garage-conversion-cornwall/thank-you/';
const params = new URLSearchParams({
  utm_source: 'partner', utm_medium: 'cpc', utm_campaign: 'campaign',
  utm_term: 'garage', utm_content: 'creative', adgroup: 'group',
  gclid: 'test-click', gbraid: 'test-gbraid', wbraid: 'test-wbraid',
});
const fields = new URLSearchParams({
  name: 'Test Cornwall', phone: '+447700900100', email: 'test@example.com',
  address: '1 Test Street', city: 'Truro', postcode: 'TR1 1AA', unexpected: 'discard',
});

function mock(status = 200) {
  const requests = [];
  const redirects = [];
  const values = new Map();
  const context = {
    crypto: { randomUUID: () => 'b8cddd4a-7014-4ba7-9979-019e679ae9f8' },
    sessionStorage: { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) },
    fetch: async (url, options) => {
      requests.push({ url, method: options.method, body: JSON.parse(options.body) });
      return new Response(null, { status });
    },
    location: { assign: (path) => redirects.push(path) },
  };
  return { context, requests, redirects, values };
}

for (const form of ['hero', 'final-cta', 'exit-popup']) {
  test(`${form} sends attribution and redirects after mock acceptance`, async () => {
    const { context, requests, redirects, values } = mock();
    const landing = page + '?' + params;
    const attribution = captureAttribution(landing, context.sessionStorage);
    assert.equal(await submitLead({ fields, form, attribution, page: landing }, context), true);
    assert.equal(requests.length, 1);
    const [{ url, method, body }] = requests;
    assert.equal(url, '/api/garage-cornwall-lead');
    assert.equal(method, 'POST');
    for (const [key, value] of params) assert.equal(body[key], value);
    assert.equal(body.source, 'partner');
    assert.equal(body.channel, 'partner');
    assert.equal(body.page, landing);
    assert.equal(body.form, form);
    assert.equal(body.name, fields.get('name'));
    assert.equal(body.phone, fields.get('phone'));
    for (const key of ['email', 'address', 'city', 'postcode']) {
      assert.equal(body[key], form === 'exit-popup' ? undefined : fields.get(key));
    }
    assert.equal(body.unexpected, undefined);
    const record = JSON.parse(values.get('wren_lead_garage_cornwall'));
    const deployedContract = readFileSync(new URL('../garage-conversion-cornwall/thank-you/index.html', import.meta.url), 'utf8');
    assert.ok(deployedContract.includes("KEY = 'wren_lead_garage_cornwall'"));
    assert.equal(values.has('wren_lead_garage'), false);
    assert.ok(deployedContract.includes(`OFFER = '${record.offer}'`));
    assert.equal(record.event_id, body.event_id);
    assert.equal(record.fired, false);
    assert.equal(record.email, undefined);
    assert.deepEqual(redirects, [thankYou]);
  });
}

test('attribution survives reload and restores from a consented cookie', () => {
  const { context } = mock();
  const attribution = captureAttribution(page + '?' + params, context.sessionStorage);
  assert.deepEqual(captureAttribution(page, context.sessionStorage), attribution);
  const { context: fresh } = mock();
  const cookie = attributionCookie(attribution);
  assert.match(cookie, /Max-Age=7776000/);
  assert.deepEqual(captureAttribution(page, fresh.sessionStorage, cookie), attribution);
  assert.deepEqual(captureAttribution(page + '?gclid=new', context.sessionStorage), { gclid: 'new' });
});

test('gclid falls back to Google, and upstream rejection does not navigate or record a lead', async () => {
  const { context, redirects, values, requests } = mock(503);
  const result = await submitLead({ fields, form: 'hero', attribution: { gclid: 'test' }, page }, context);
  assert.equal(result, false);
  assert.equal(requests[0].body.source, 'google');
  assert.equal(requests[0].body.channel, 'google');
  assert.equal(values.has('wren_lead_garage_cornwall'), false);
  assert.deepEqual(redirects, []);
});
