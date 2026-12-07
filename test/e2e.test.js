'use strict';
// End-to-end tests against a real server with a throwaway database.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'autodiaries-test-'));
process.env.DATA_DIR = tmp;
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'correct-horse-battery';
process.env.SEED_DEMO = '1';
process.env.NODE_ENV = 'test';

const seed = require('../src/seed');
const app = require('../src/app');
const db = require('../src/db');
let server; let base;

before(async () => {
  await seed.init();
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** Tiny cookie-aware client */
function client() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  async function req(p, opts = {}) {
    const res = await fetch(base + p, { redirect: 'manual', ...opts, headers: { cookie: cookie(), 'user-agent': 'Mozilla/5.0 test', ...(opts.headers || {}) } });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return res;
  }
  async function csrf(p) { const html = await (await req(p)).text(); return html.match(/name="_csrf" value="([a-f0-9]+)"/)[1]; }
  async function post(p, data, from) {
    const token = await csrf(from || p);
    return req(p, { method: 'POST', body: new URLSearchParams({ _csrf: token, ...data }), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  }
  return { req, csrf, post, jar };
}

test('public pages render and every vehicle has a details page', async () => {
  const c = client();
  for (const p of ['/', '/inventory', '/import-services', '/request-a-vehicle', '/about', '/contact', '/sitemap.xml', '/robots.txt']) {
    assert.equal((await c.req(p)).status, 200, p);
  }
  const vehicles = await db.all("SELECT slug FROM vehicles WHERE published = 1");
  assert.ok(vehicles.length > 0);
  for (const v of vehicles) assert.equal((await c.req('/inventory/' + v.slug)).status, 200, v.slug);
  assert.equal((await c.req('/inventory/does-not-exist')).status, 404);
});

test('search and filters narrow the inventory', async () => {
  const c = client();
  const html = await (await c.req('/inventory?q=camry')).text();
  assert.match(html, /Camry/);
  assert.doesNotMatch(html, /Land Cruiser/);
  const suv = await (await c.req('/inventory?body=Pickup')).text();
  assert.match(suv, /Hilux/);
  assert.doesNotMatch(suv, /Camry <span>SE/);
  const cheap = await (await c.req('/inventory?maxPrice=300000&fuel=Petrol')).text();
  assert.match(cheap, /Elantra/);
  assert.doesNotMatch(cheap, /GLE 450/);
  const year = await (await c.req('/inventory?minYear=2022&transmission=Manual')).text();
  assert.match(year, /Hilux/);
  assert.doesNotMatch(year, /RAV4/);
});

test('WhatsApp links open the correct business number and are tracked', async () => {
  const c = client();
  const slug = (await db.get('SELECT slug FROM vehicles LIMIT 1')).slug;
  const res = await c.req('/go/whatsapp?v=' + slug);
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /^https:\/\/wa\.me\/233506342406\?text=/);
  assert.match(decodeURIComponent(res.headers.get('location')), new RegExp(slug));
  assert.ok((await db.get("SELECT COUNT(*) n FROM events WHERE type = 'whatsapp_click'")).n >= 1);
});

test('vehicle enquiry, call back, sourcing request and contact form are saved', async () => {
  const c = client();
  const v = await db.get("SELECT * FROM vehicles WHERE status = 'available' LIMIT 1");
  let r = await c.post(`/inventory/${v.slug}/enquire`, { kind: 'vehicle', name: 'Ama Mensah', phone: '+233 24 123 4567', email: 'ama@example.com', message: 'Is it available?' }, '/inventory/' + v.slug);
  assert.equal(r.status, 302);
  r = await c.post(`/inventory/${v.slug}/enquire`, { kind: 'callback', name: 'Kofi Boateng', phone: '0241234567', message: 'Evenings' }, '/inventory/' + v.slug);
  assert.equal(r.status, 302);
  r = await c.post('/request-a-vehicle', { type: 'import', name: 'Yaw Owusu', phone: '0201234567', email: 'yaw@example.com', pref_make: 'Toyota', pref_model: 'Highlander', year_range: '2019-2021', budget: '450,000', message: 'Grey colour' });
  assert.equal(r.headers.get('location'), '/request-a-vehicle?sent=1');
  r = await c.post('/contact', { name: 'Efua', email: 'efua@example.com', message: 'Can I visit on Saturday?' });
  assert.equal(r.headers.get('location'), '/contact?sent=1');
  const rows = await db.all('SELECT type, name, vehicle_id FROM enquiries ORDER BY id');
  assert.deepEqual(rows.map((x) => x.type), ['vehicle', 'callback', 'import', 'contact']);
  assert.equal(rows[0].vehicle_id, v.id);
});

test('forms validate input and reject missing CSRF token', async () => {
  const c = client();
  const r = await c.post('/request-a-vehicle', { name: '', phone: 'abc', email: 'bad' });
  assert.equal(r.status, 422);
  assert.match(await r.text(), /Please enter a valid phone number/);
  const noToken = await c.req('/contact', { method: 'POST', body: 'name=x', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(noToken.status, 403);
});

test('admin area requires login and rejects wrong password', async () => {
  const c = client();
  assert.equal((await c.req('/admin/vehicles')).headers.get('location'), '/admin/login');
  const r = await c.post('/admin/login', { email: 'admin@test.local', password: 'wrong' });
  assert.equal(r.status, 401);
});

async function adminClient() {
  const c = client();
  const r = await c.post('/admin/login', { email: 'admin@test.local', password: 'correct-horse-battery' });
  assert.equal(r.headers.get('location'), '/admin');
  return c;
}

test('admin can add a vehicle with photos, edit price, change status and remove it', async () => {
  const c = await adminClient();
  assert.equal((await c.req('/admin')).status, 200);
  const sharp = require('sharp');
  const jpg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#3ab4ff' } }).jpeg().toBuffer();
  const token = await c.csrf('/admin/vehicles/new');
  const fd = new FormData();
  Object.entries({ _csrf: token, make: 'Kia', model: 'Sportage', trim: 'EX', year: '2022', price: '345,000', mileage: '12000', transmission: 'Automatic', fuel: 'Petrol', body_type: 'SUV', condition: 'Foreign Used', status: 'available', published: '1', features: 'Sunroof\nCarPlay' }).forEach(([k, v]) => fd.append(k, v));
  fd.append('photos', new Blob([jpg], { type: 'image/jpeg' }), 'a.jpg');
  fd.append('photos', new Blob([jpg], { type: 'image/jpeg' }), 'b.jpg');
  fd.append('photos', new Blob([Buffer.from('not an image')], { type: 'image/png' }), 'evil.png');
  let r = await c.req('/admin/vehicles', { method: 'POST', body: fd });
  assert.equal(r.status, 302);
  const v = await db.get("SELECT * FROM vehicles WHERE model = 'Sportage'");
  assert.equal(v.price, 345000);
  assert.equal(v.slug, '2022-kia-sportage-ex');
  const imgs = await db.all('SELECT * FROM vehicle_images WHERE vehicle_id = ?', v.id);
  assert.equal(imgs.length, 2, 'invalid image rejected, two valid stored');
  assert.equal((await c.req(`/uploads/${imgs[0].filename}-lg.webp`)).status, 200);

  // Visible publicly with its photo
  const pub = await (await client().req('/inventory/' + v.slug)).text();
  assert.match(pub, /GH₵ 345,000/);
  assert.match(pub, new RegExp(imgs[0].filename));

  // Edit price
  const tok2 = await c.csrf(`/admin/vehicles/${v.id}/edit`);
  const fd2 = new FormData();
  Object.entries({ _csrf: tok2, make: 'Kia', model: 'Sportage', trim: 'EX', year: '2022', price: '330000', status: 'reserved', published: '1' }).forEach(([k, val]) => fd2.append(k, val));
  r = await c.req(`/admin/vehicles/${v.id}`, { method: 'POST', body: fd2 });
  assert.equal(r.status, 302);
  assert.equal((await db.get('SELECT price, status FROM vehicles WHERE id = ?', v.id)).price, 330000);

  // Quick status change to sold hides it from default inventory
  r = await c.post(`/admin/vehicles/${v.id}/status`, { status: 'sold' }, '/admin/vehicles');
  assert.equal((await db.get('SELECT status FROM vehicles WHERE id = ?', v.id)).status, 'sold');
  assert.doesNotMatch(await (await client().req('/inventory?q=sportage')).text(), /Sportage EX/);

  // Remove
  r = await c.post(`/admin/vehicles/${v.id}/delete`, {}, `/admin/vehicles/${v.id}/edit`);
  assert.equal((await db.get('SELECT COUNT(*) n FROM vehicles WHERE id = ?', v.id)).n, 0);
  assert.equal((await client().req('/inventory/' + v.slug)).status, 404);
});

test('admin can upload photos one at a time and attach them by key', async () => {
  const c = await adminClient();
  const sharp = require('sharp');
  const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#222' } }).png().toBuffer();
  const token = await c.csrf('/admin/vehicles/new');
  const fd = new FormData();
  fd.append('_csrf', token);
  fd.append('photo', new Blob([png], { type: 'image/png' }), 'p.png');
  const r = await c.req('/admin/uploads', { method: 'POST', body: fd });
  assert.equal(r.status, 200);
  const { key } = await r.json();
  assert.match(key, /^[a-z0-9-]+$/);
  const bad = new FormData(); bad.append('_csrf', token); bad.append('photo', new Blob([Buffer.from('nope')], { type: 'image/jpeg' }), 'x.jpg');
  assert.equal((await c.req('/admin/uploads', { method: 'POST', body: bad })).status, 422);
  const noAuth = await client().req('/admin/uploads', { method: 'POST', body: fd });
  assert.equal(noAuth.status, 302);
  // Attach via form, plus an attempt to inject a foreign URL which must be ignored
  const form = new FormData();
  Object.entries({ _csrf: token, make: 'Nissan', model: 'Patrol', year: '2020', status: 'available', published: '1' }).forEach(([k, v]) => form.append(k, v));
  form.append('photo_keys', key);
  form.append('photo_keys', 'https://evil.example.com/uploads/abcdefgh123');
  await c.req('/admin/vehicles', { method: 'POST', body: form });
  const v = await db.get("SELECT id FROM vehicles WHERE model = 'Patrol'");
  const imgs = await db.all('SELECT filename FROM vehicle_images WHERE vehicle_id = ?', v.id);
  assert.deepEqual(imgs.map((i) => i.filename), [key]);
});

test('admin can manage enquiries, content, testimonials and export CSV', async () => {
  const c = await adminClient();
  const e = await db.get('SELECT * FROM enquiries ORDER BY id LIMIT 1');
  assert.match(await (await c.req('/admin/enquiries')).text(), /Ama Mensah/);
  await c.post(`/admin/enquiries/${e.id}`, { status: 'converted', note: 'Sold, collected Friday.' }, `/admin/enquiries/${e.id}`);
  assert.equal((await db.get('SELECT status FROM enquiries WHERE id = ?', e.id)).status, 'converted');
  assert.equal((await db.get('SELECT COUNT(*) n FROM enquiry_notes WHERE enquiry_id = ?', e.id)).n, 2);
  const dash = await (await c.req('/admin')).text();
  assert.match(dash, /Lead → sale conversion/);

  const csv = await (await c.req('/admin/enquiries.csv')).text();
  assert.match(csv, /^id,created_at,type/);
  assert.match(csv, /Ama Mensah/);

  await c.post('/admin/content', { hero_title: 'New headline for testing', phone: '+233 50 634 2406', whatsapp: '+233 50 634 2406' }, '/admin/content');
  assert.match(await (await client().req('/')).text(), /New headline for testing/);

  await c.post('/admin/testimonials', { name: 'Test Customer', quote: 'Great service!', rating: '5', published: '1' }, '/admin/testimonials');
  assert.match(await (await client().req('/')).text(), /Great service!/);
});

test('admin can log out from the top bar', async () => {
  const c = await adminClient();
  const html = await (await c.req('/admin/vehicles')).text();
  assert.match(html, /class="logout-form"/);
  const r = await c.post('/admin/logout', {}, '/admin/vehicles');
  assert.equal(r.headers.get('location'), '/admin/login');
  assert.equal((await c.req('/admin/vehicles')).headers.get('location'), '/admin/login');
});

test('output is escaped (no stored XSS)', async () => {
  const c = client();
  await c.post('/contact', { name: '<script>alert(1)</script>', email: 'x@example.com', message: '<img src=x onerror=alert(1)>' });
  const a = await adminClient();
  const id = (await db.get('SELECT id FROM enquiries ORDER BY id DESC LIMIT 1')).id;
  const html = await (await a.req('/admin/enquiries/' + id)).text();
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;/);
});
