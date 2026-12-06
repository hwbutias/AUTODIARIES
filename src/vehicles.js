'use strict';
const db = require('./db');
const images = require('./images');
const { slugify, vehicleTitle, int, str, OPTIONS } = require('./util');

async function attachImages(list) {
  if (!list.length) return list;
  const ids = list.map((v) => v.id);
  const rows = await db.all(`SELECT * FROM vehicle_images WHERE vehicle_id IN (${ids.map(() => '?').join(',')}) ORDER BY position, id`, ...ids);
  for (const v of list) {
    v.images = rows.filter((r) => r.vehicle_id === v.id).map((r) => ({ id: r.id, file: r.filename, lg: images.url(r.filename, 'lg'), sm: images.url(r.filename, 'sm') }));
    v.cover = v.images[0] || null;
    v.title = vehicleTitle(v);
    v.featureList = v.features.split('\n').map((s) => s.trim()).filter(Boolean);
  }
  return list;
}

const SORTS = {
  newest: 'v.created_at DESC, v.id DESC',
  price_asc: 'CASE WHEN v.price = 0 THEN 1 ELSE 0 END, v.price ASC',
  price_desc: 'v.price DESC',
  year_desc: 'v.year DESC, v.price DESC',
  mileage_asc: 'COALESCE(v.mileage, 999999999) ASC',
};

/** Parse and normalise public inventory filters from the query string. */
function parseFilters(q) {
  const pick = (v, list) => (list.includes(v) ? v : '');
  return {
    q: str(q.q, 80),
    make: str(q.make, 40),
    body: pick(q.body, OPTIONS.bodyTypes),
    transmission: pick(q.transmission, OPTIONS.transmissions),
    fuel: pick(q.fuel, OPTIONS.fuels),
    minPrice: int(q.minPrice),
    maxPrice: int(q.maxPrice),
    minYear: int(q.minYear),
    maxYear: int(q.maxYear),
    status: q.status === 'all' ? 'all' : '',
    sort: SORTS[q.sort] ? q.sort : 'newest',
    page: Math.max(1, int(q.page) || 1),
  };
}

async function search(f, { admin = false, perPage = 12 } = {}) {
  const where = [];
  const p = [];
  if (!admin) where.push('v.published = 1');
  if (!admin && f.status !== 'all') where.push("v.status != 'sold'");
  if (f.q) {
    for (const term of f.q.split(/\s+/).slice(0, 5)) {
      where.push("(v.make LIKE ? OR v.model LIKE ? OR v.trim LIKE ? OR CAST(v.year AS TEXT) = ?)");
      p.push(`%${term}%`, `%${term}%`, `%${term}%`, term);
    }
  }
  if (f.make) { where.push('v.make = ? COLLATE NOCASE'); p.push(f.make); }
  if (f.body) { where.push('v.body_type = ?'); p.push(f.body); }
  if (f.transmission) { where.push('v.transmission = ?'); p.push(f.transmission); }
  if (f.fuel) { where.push('v.fuel = ?'); p.push(f.fuel); }
  if (f.minPrice) { where.push('v.price >= ?'); p.push(f.minPrice); }
  if (f.maxPrice) { where.push('v.price <= ? AND v.price > 0'); p.push(f.maxPrice); }
  if (f.minYear) { where.push('v.year >= ?'); p.push(f.minYear); }
  if (f.maxYear) { where.push('v.year <= ?'); p.push(f.maxYear); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = (await db.get(`SELECT COUNT(*) n FROM vehicles v ${w}`, ...p)).n;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(f.page || 1, pages);
  const order = "CASE v.status WHEN 'available' THEN 0 WHEN 'reserved' THEN 1 ELSE 2 END, " + SORTS[f.sort || 'newest'];
  const list = await db.all(`SELECT v.* FROM vehicles v ${w} ORDER BY ${order} LIMIT ? OFFSET ?`, ...p, perPage, (page - 1) * perPage);
  return { list: await attachImages(list), total, page, pages };
}

async function facets() {
  return {
    makes: (await db.all("SELECT make, COUNT(*) n FROM vehicles WHERE published = 1 AND status != 'sold' GROUP BY make COLLATE NOCASE ORDER BY make")).map((r) => r.make),
    years: await db.get("SELECT MIN(year) lo, MAX(year) hi FROM vehicles WHERE published = 1"),
  };
}

async function featured(limit = 6) {
  let list = await db.all("SELECT * FROM vehicles WHERE published = 1 AND featured = 1 AND status != 'sold' ORDER BY updated_at DESC LIMIT ?", limit);
  if (list.length < limit) {
    list = list.concat(await db.all(`SELECT * FROM vehicles WHERE published = 1 AND status = 'available' AND id NOT IN (${list.map((v) => v.id).join(',') || 0}) ORDER BY created_at DESC LIMIT ?`, limit - list.length));
  }
  return attachImages(list);
}

async function bySlug(slug, { admin = false } = {}) {
  const v = await db.get(`SELECT * FROM vehicles WHERE slug = ? ${admin ? '' : 'AND published = 1'}`, slug);
  return v ? (await attachImages([v]))[0] : null;
}

async function byId(id) {
  const v = await db.get('SELECT * FROM vehicles WHERE id = ?', id);
  return v ? (await attachImages([v]))[0] : null;
}

async function similar(v, limit = 3) {
  const list = await db.all(`SELECT * FROM vehicles WHERE published = 1 AND status != 'sold' AND id != ?
    ORDER BY (make = ?) DESC, (body_type = ?) DESC, ABS(price - ?) ASC LIMIT ?`, v.id, v.make, v.body_type, v.price, limit);
  return attachImages(list);
}

/** Validate admin form input into a vehicle record. Returns { data, errors }. */
function fromForm(b) {
  const errors = [];
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const data = {
    make: str(b.make, 40), model: str(b.model, 60), trim: str(b.trim, 60),
    year: int(b.year), price: int(b.price) || 0, mileage: int(b.mileage),
    mileage_unit: b.mileage_unit === 'mi' ? 'mi' : 'km',
    transmission: pick(b.transmission, OPTIONS.transmissions, 'Automatic'),
    fuel: pick(b.fuel, OPTIONS.fuels, 'Petrol'),
    body_type: pick(b.body_type, OPTIONS.bodyTypes, 'Sedan'),
    condition: pick(b.condition, OPTIONS.conditions, 'Foreign Used'),
    status: pick(b.status, OPTIONS.statuses, 'available'),
    exterior_color: str(b.exterior_color, 40), interior_color: str(b.interior_color, 40),
    engine: str(b.engine, 60), drivetrain: str(b.drivetrain, 20), seats: int(b.seats),
    vin: str(b.vin, 20).toUpperCase(),
    features: str(b.features, 4000).split(/\r?\n/).map((s) => s.trim()).filter(Boolean).join('\n'),
    description: str(b.description, 6000),
    featured: b.featured ? 1 : 0,
    published: b.published ? 1 : 0,
  };
  const thisYear = new Date().getFullYear() + 1;
  if (!data.make) errors.push('Make is required.');
  if (!data.model) errors.push('Model is required.');
  if (!data.year || data.year < 1950 || data.year > thisYear) errors.push(`Year must be between 1950 and ${thisYear}.`);
  return { data, errors };
}

async function uniqueSlug(v, excludeId = 0, q = db) {
  const base = slugify(vehicleTitle(v)) || 'vehicle';
  let slug = base;
  for (let i = 2; await q.get('SELECT 1 FROM vehicles WHERE slug = ? AND id != ?', slug, excludeId); i++) slug = `${base}-${i}`;
  return slug;
}

async function create(data, q = db) {
  const slug = await uniqueSlug(data, 0, q);
  const cols = Object.keys(data);
  const r = await q.run(`INSERT INTO vehicles (slug, ${cols.join(',')}) VALUES (?, ${cols.map(() => '?').join(',')})`, slug, ...cols.map((c) => data[c]));
  return Number(r.lastInsertRowid);
}

async function update(id, data) {
  const slug = await uniqueSlug(data, id);
  const cols = Object.keys(data);
  await db.run(`UPDATE vehicles SET slug = ?, ${cols.map((c) => c + ' = ?').join(',')}, updated_at = datetime('now') WHERE id = ?`, slug, ...cols.map((c) => data[c]), id);
}

async function addImages(vehicleId, ids) {
  let pos = ((await db.get('SELECT MAX(position) m FROM vehicle_images WHERE vehicle_id = ?', vehicleId)).m ?? -1) + 1;
  for (const f of ids) await db.run('INSERT INTO vehicle_images (vehicle_id, filename, position) VALUES (?, ?, ?)', vehicleId, f, pos++);
}

async function remove(id) {
  const imgs = await db.all('SELECT filename FROM vehicle_images WHERE vehicle_id = ?', id);
  await db.tx(async (q) => {
    await q.run('DELETE FROM vehicle_images WHERE vehicle_id = ?', id);
    await q.run('UPDATE enquiries SET vehicle_id = NULL WHERE vehicle_id = ?', id);
    await q.run('DELETE FROM vehicles WHERE id = ?', id);
  });
  await Promise.all(imgs.map((i) => images.deleteImage(i.filename)));
}

module.exports = { parseFilters, search, facets, featured, bySlug, byId, similar, fromForm, create, update, addImages, remove, attachImages };
