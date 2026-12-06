'use strict';
const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const vehicles = require('../vehicles');
const images = require('../images');
const settings = require('../settings');
const analytics = require('../analytics');
const { requireAdmin, verifyCsrf } = require('../security');
const { OPTIONS, int, str } = require('../util');

const router = express.Router();
// Hosted platforms cap request bodies (Vercel: 4.5 MB), so the admin pages resize photos in the
// browser and upload them one at a time. The server limit covers uploads without JavaScript locally.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 20 },
  fileFilter: (req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});

// Admin pages are private and never cached
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});
const flash = (req, type, text) => { req.session.flash = { type, text }; };

/* ---------- Authentication ---------- */
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true,
  handler: (req, res) => res.status(429).render('admin/login', { error: 'Too many attempts. Try again in 15 minutes.', email: '' }) });

router.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/admin');
  res.render('admin/login', { error: null, email: '' });
});

router.post('/login', loginLimiter, verifyCsrf, async (req, res) => {
  const email = str(req.body.email, 120);
  const user = await db.get('SELECT * FROM users WHERE email = ?', email);
  // Always run bcrypt to keep timing similar
  const ok = bcrypt.compareSync(String(req.body.password || ''), user ? user.password_hash : '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
  if (!user || !ok) return res.status(401).render('admin/login', { error: 'Incorrect email or password.', email });
  const returnTo = req.session.returnTo;
  req.session = { userId: user.id, userName: user.name, userEmail: user.email };
  res.redirect(returnTo && returnTo.startsWith('/admin') ? returnTo : '/admin');
});

router.post('/logout', verifyCsrf, (req, res) => { req.session = null; res.redirect('/admin/login'); });

router.use(requireAdmin);
router.use(async (req, res, next) => {
  res.locals.user = { name: req.session.userName, email: req.session.userEmail };
  res.locals.newEnquiries = (await db.get("SELECT COUNT(*) n FROM enquiries WHERE status = 'new'")).n;
  next();
});

/* ---------- Dashboard ---------- */
router.get('/', async (req, res) => {
  const days = [7, 30, 90].includes(int(req.query.days)) ? int(req.query.days) : 30;
  const [stats, stock, recent] = await Promise.all([
    analytics.summary(days),
    db.get("SELECT SUM(status='available') available, SUM(status='reserved') reserved, SUM(status='sold') sold, COUNT(*) total FROM vehicles"),
    db.all('SELECT * FROM enquiries ORDER BY created_at DESC, id DESC LIMIT 6'),
  ]);
  res.render('admin/dashboard', { title: 'Dashboard', stats, stock, recent, nav: 'dashboard' });
});

/* ---------- Photo upload (one file per request, returns its storage key) ---------- */
router.post('/uploads', upload.single('photo'), verifyCsrf, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image received.' });
  try {
    const key = await images.saveImage(req.file.buffer);
    res.json({ key, url: images.url(key, 'sm') });
  } catch (e) {
    if (/not configured/.test(e.message)) { console.error(e.message); return res.status(500).json({ error: e.message }); }
    res.status(422).json({ error: `${req.file.originalname} is not a valid image.` });
  }
});

/** Keys of photos uploaded ahead of the form submit (local id or Vercel Blob URL prefix). */
const KEY_RE = /^([a-z0-9-]{8,60}|https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/uploads\/[a-z0-9-]{8,60})$/;
const uploadedKeys = (b) => [].concat(b.photo_keys || []).filter((k) => typeof k === 'string' && KEY_RE.test(k)).slice(0, 40);

/* ---------- Vehicles ---------- */
router.get('/vehicles', async (req, res) => {
  const f = { q: str(req.query.q, 80), status: OPTIONS.statuses.includes(req.query.status) ? req.query.status : '' };
  const where = []; const p = [];
  if (f.q) { where.push("(make || ' ' || model || ' ' || trim || ' ' || year || ' ' || vin) LIKE ?"); p.push(`%${f.q}%`); }
  if (f.status) { where.push('status = ?'); p.push(f.status); }
  const list = await vehicles.attachImages(await db.all(`SELECT * FROM vehicles ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY updated_at DESC, id DESC`, ...p));
  res.render('admin/vehicles', { title: 'Vehicles', list, f, OPTIONS, nav: 'vehicles' });
});

const blank = { transmission: 'Automatic', fuel: 'Petrol', body_type: 'SUV', condition: 'Foreign Used', status: 'available', published: 1, mileage_unit: 'km', images: [] };

router.get('/vehicles/new', (req, res) => {
  res.render('admin/vehicle-form', { title: 'Add vehicle', v: blank, errors: [], OPTIONS, nav: 'vehicles' });
});

async function processUploads(req) {
  const ids = uploadedKeys(req.body); const failed = [];
  for (const f of req.files || []) {
    try { ids.push(await images.saveImage(f.buffer)); } catch (e) { failed.push(f.originalname); }
  }
  return { ids, failed };
}

router.post('/vehicles', upload.array('photos', 20), verifyCsrf, async (req, res) => {
  const { data, errors } = vehicles.fromForm(req.body);
  if (errors.length) return res.status(422).render('admin/vehicle-form', { title: 'Add vehicle', v: { ...req.body, images: [] }, errors, OPTIONS, nav: 'vehicles' });
  const { ids, failed } = await processUploads(req);
  const id = await vehicles.create(data);
  await vehicles.addImages(id, ids);
  flash(req, failed.length ? 'warn' : 'ok', `Vehicle added.${failed.length ? ' Some files were not valid images: ' + failed.join(', ') : ''}`);
  res.redirect(`/admin/vehicles/${id}/edit`);
});

router.get('/vehicles/:id/edit', async (req, res, next) => {
  const v = await vehicles.byId(int(req.params.id));
  if (!v) return next();
  const enq = await db.all('SELECT * FROM enquiries WHERE vehicle_id = ? ORDER BY created_at DESC LIMIT 10', v.id);
  res.render('admin/vehicle-form', { title: `Edit ${v.title}`, v, errors: [], OPTIONS, nav: 'vehicles', enq });
});

router.post('/vehicles/:id', upload.array('photos', 20), verifyCsrf, async (req, res, next) => {
  const existing = await vehicles.byId(int(req.params.id));
  if (!existing) return next();
  const { data, errors } = vehicles.fromForm(req.body);
  if (errors.length) return res.status(422).render('admin/vehicle-form', { title: `Edit ${existing.title}`, v: { ...req.body, id: existing.id, slug: existing.slug, images: existing.images }, errors, OPTIONS, nav: 'vehicles' });
  const { ids, failed } = await processUploads(req);
  await vehicles.update(existing.id, data);
  await vehicles.addImages(existing.id, ids);
  flash(req, failed.length ? 'warn' : 'ok', `Changes saved.${failed.length ? ' Some files were not valid images: ' + failed.join(', ') : ''}`);
  res.redirect(`/admin/vehicles/${existing.id}/edit`);
});

router.post('/vehicles/:id/status', verifyCsrf, async (req, res) => {
  if (OPTIONS.statuses.includes(req.body.status)) {
    await db.run("UPDATE vehicles SET status = ?, updated_at = datetime('now') WHERE id = ?", req.body.status, int(req.params.id));
    flash(req, 'ok', 'Status updated.');
  }
  const ref = req.get('referer') || '';
  res.redirect(/^https?:\/\/[^/]+\/admin\//.test(ref) || ref.startsWith('/admin/') ? ref : '/admin/vehicles');
});

router.post('/vehicles/:id/delete', verifyCsrf, async (req, res) => {
  await vehicles.remove(int(req.params.id));
  flash(req, 'ok', 'Vehicle listing removed.');
  res.redirect('/admin/vehicles');
});

router.post('/vehicles/:id/images/:img/:action', verifyCsrf, async (req, res) => {
  const vid = int(req.params.id);
  const img = await db.get('SELECT * FROM vehicle_images WHERE id = ? AND vehicle_id = ?', int(req.params.img), vid);
  if (img) {
    if (req.params.action === 'delete') {
      await db.run('DELETE FROM vehicle_images WHERE id = ?', img.id);
      await images.deleteImage(img.filename);
    } else if (req.params.action === 'cover') {
      await db.tx(async (q) => {
        await q.run('UPDATE vehicle_images SET position = position + 1 WHERE vehicle_id = ?', vid);
        await q.run('UPDATE vehicle_images SET position = 0 WHERE id = ?', img.id);
      });
    } else if (req.params.action === 'left' || req.params.action === 'right') {
      const list = (await db.all('SELECT id FROM vehicle_images WHERE vehicle_id = ? ORDER BY position, id', vid)).map((r) => r.id);
      const i = list.indexOf(img.id); const j = req.params.action === 'left' ? i - 1 : i + 1;
      if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
      await db.tx(async (q) => { for (const [pos, id] of list.entries()) await q.run('UPDATE vehicle_images SET position = ? WHERE id = ?', pos, id); });
    }
  }
  res.redirect(`/admin/vehicles/${vid}/edit#photos`);
});

/* ---------- Enquiries ---------- */
function enquiryFilters(q) {
  return {
    q: str(q.q, 80),
    type: OPTIONS.enquiryTypes[q.type] ? q.type : (q.type === 'leads' || q.type === 'requests' ? q.type : ''),
    status: OPTIONS.enquiryStatuses.includes(q.status) ? q.status : '',
  };
}
function enquiryQuery(f) {
  const where = []; const p = [];
  if (f.q) { where.push("(name || ' ' || phone || ' ' || email || ' ' || vehicle_label || ' ' || pref_make || ' ' || pref_model || ' ' || message) LIKE ?"); p.push(`%${f.q}%`); }
  if (f.type === 'leads') where.push("type IN ('vehicle','callback','contact')");
  else if (f.type === 'requests') where.push("type IN ('sourcing','import')");
  else if (f.type) { where.push('type = ?'); p.push(f.type); }
  if (f.status) { where.push('status = ?'); p.push(f.status); }
  return db.all(`SELECT e.*, (SELECT slug FROM vehicles WHERE id = e.vehicle_id) AS vehicle_slug FROM enquiries e ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC, id DESC LIMIT 500`, ...p);
}

router.get('/enquiries', async (req, res) => {
  const f = enquiryFilters(req.query);
  res.render('admin/enquiries', { title: 'Enquiries', list: await enquiryQuery(f), f, OPTIONS, nav: 'enquiries' });
});

router.get('/enquiries.csv', async (req, res) => {
  const rows = await enquiryQuery(enquiryFilters(req.query));
  const cols = ['id', 'created_at', 'type', 'status', 'name', 'phone', 'email', 'vehicle_label', 'pref_make', 'pref_model', 'year_range', 'budget', 'subject', 'message'];
  const esc = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s; // prevent spreadsheet formula injection
    return '"' + s.replace(/"/g, '""') + '"';
  };
  res.set('Content-Disposition', 'attachment; filename="autodiaries-enquiries.csv"');
  res.type('text/csv').send([cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n'));
});

router.get('/enquiries/:id', async (req, res, next) => {
  const e = await db.get('SELECT e.*, (SELECT slug FROM vehicles WHERE id = e.vehicle_id) AS vehicle_slug FROM enquiries e WHERE id = ?', int(req.params.id));
  if (!e) return next();
  const notes = await db.all('SELECT * FROM enquiry_notes WHERE enquiry_id = ? ORDER BY created_at DESC, id DESC', e.id);
  res.render('admin/enquiry', { title: `Enquiry #${e.id}`, e, notes, OPTIONS, nav: 'enquiries' });
});

router.post('/enquiries/:id', verifyCsrf, async (req, res) => {
  const id = int(req.params.id);
  const e = await db.get('SELECT * FROM enquiries WHERE id = ?', id);
  if (e) {
    const note = str(req.body.note, 3000);
    const status = OPTIONS.enquiryStatuses.includes(req.body.status) ? req.body.status : e.status;
    await db.tx(async (q) => {
      if (status !== e.status) {
        await q.run("UPDATE enquiries SET status = ?, updated_at = datetime('now') WHERE id = ?", status, id);
        await q.run('INSERT INTO enquiry_notes (enquiry_id, author, note) VALUES (?, ?, ?)', id, req.session.userName, `Status changed to "${status.replace('_', ' ')}".`);
      }
      if (note) await q.run('INSERT INTO enquiry_notes (enquiry_id, author, note) VALUES (?, ?, ?)', id, req.session.userName, note);
    });
    flash(req, 'ok', 'Enquiry updated.');
  }
  res.redirect(`/admin/enquiries/${id}`);
});

router.post('/enquiries/:id/delete', verifyCsrf, async (req, res) => {
  const id = int(req.params.id);
  await db.tx(async (q) => {
    await q.run('DELETE FROM enquiry_notes WHERE enquiry_id = ?', id);
    await q.run('DELETE FROM enquiries WHERE id = ?', id);
  });
  flash(req, 'ok', 'Enquiry deleted.');
  res.redirect('/admin/enquiries');
});

/* ---------- Website content ---------- */
router.get('/content', async (req, res) => {
  const featured = await vehicles.attachImages(await db.all("SELECT * FROM vehicles WHERE status != 'sold' ORDER BY featured DESC, make, model"));
  res.render('admin/content', { title: 'Website content', s: await settings.all(), featured, nav: 'content' });
});

router.post('/content', upload.single('hero_image_file'), verifyCsrf, async (req, res) => {
  const values = {};
  for (const k of Object.keys(settings.DEFAULTS)) if (k !== 'hero_image' && typeof req.body[k] === 'string') values[k] = str(req.body[k], 2000);
  if (values.whatsapp) values.whatsapp = values.whatsapp.replace(/\D/g, '');
  if (values.instagram) values.instagram = values.instagram.replace(/^@/, '');
  if (values.snapchat) values.snapchat = values.snapchat.replace(/^@/, '');
  const old = (await settings.all()).hero_image;
  if (req.file) {
    try { values.hero_image = await images.saveImage(req.file.buffer, { maxWidth: 2200, thumb: 900 }); } catch { flash(req, 'warn', 'Hero image was not a valid image.'); }
  } else if (req.body.remove_hero) values.hero_image = '';
  if (values.hero_image !== undefined && old && old !== values.hero_image) await images.deleteImage(old);
  await settings.set(values);
  // Featured vehicles
  const ids = [].concat(req.body.featured || []).map(int).filter(Boolean);
  await db.tx(async (q) => {
    await q.run('UPDATE vehicles SET featured = 0');
    for (const id of ids) await q.run('UPDATE vehicles SET featured = 1 WHERE id = ?', id);
  });
  if (!req.session.flash) flash(req, 'ok', 'Website content saved.');
  res.redirect('/admin/content');
});

/* ---------- Promotional banners ---------- */
router.get('/banners', async (req, res) => {
  res.render('admin/banners', { title: 'Promotional banners', list: await db.all('SELECT * FROM banners ORDER BY position, id'), nav: 'banners' });
});

router.post('/banners', upload.single('image'), verifyCsrf, async (req, res) => {
  const title = str(req.body.title, 120);
  if (!title || !req.file) { flash(req, 'warn', 'A banner needs a title and an image.'); return res.redirect('/admin/banners'); }
  let id;
  try { id = await images.saveImage(req.file.buffer, { maxWidth: 2000, thumb: 800 }); } catch { flash(req, 'warn', 'That file is not a valid image.'); return res.redirect('/admin/banners'); }
  const link = str(req.body.link_url, 300);
  await db.run('INSERT INTO banners (title, subtitle, image, link_url, link_text, position) VALUES (?, ?, ?, ?, ?, ?)',
    title, str(req.body.subtitle, 300), id, /^(\/|https?:\/\/)/.test(link) ? link : '', str(req.body.link_text, 40), int(req.body.position) || 0);
  flash(req, 'ok', 'Banner added.');
  res.redirect('/admin/banners');
});

router.post('/banners/:id/:action', verifyCsrf, async (req, res) => {
  const b = await db.get('SELECT * FROM banners WHERE id = ?', int(req.params.id));
  if (b && req.params.action === 'toggle') await db.run('UPDATE banners SET active = 1 - active WHERE id = ?', b.id);
  if (b && req.params.action === 'delete') { await db.run('DELETE FROM banners WHERE id = ?', b.id); await images.deleteImage(b.image); }
  res.redirect('/admin/banners');
});

/* ---------- Testimonials ---------- */
router.get('/testimonials', async (req, res) => {
  const edit = req.query.edit ? await db.get('SELECT * FROM testimonials WHERE id = ?', int(req.query.edit)) : null;
  res.render('admin/testimonials', { title: 'Testimonials', list: await db.all('SELECT * FROM testimonials ORDER BY position, id'), edit, nav: 'testimonials' });
});

router.post('/testimonials', verifyCsrf, async (req, res) => {
  const t = { name: str(req.body.name, 80), role: str(req.body.role, 120), quote: str(req.body.quote, 1000), rating: Math.min(5, Math.max(1, int(req.body.rating) || 5)), published: req.body.published ? 1 : 0, position: int(req.body.position) || 0 };
  if (!t.name || !t.quote) { flash(req, 'warn', 'Name and quote are required.'); return res.redirect('/admin/testimonials'); }
  const id = int(req.body.id);
  if (id) await db.run('UPDATE testimonials SET name=?, role=?, quote=?, rating=?, published=?, position=? WHERE id=?', t.name, t.role, t.quote, t.rating, t.published, t.position, id);
  else await db.run('INSERT INTO testimonials (name, role, quote, rating, published, position) VALUES (?,?,?,?,?,?)', t.name, t.role, t.quote, t.rating, t.published, t.position);
  flash(req, 'ok', id ? 'Testimonial updated.' : 'Testimonial added.');
  res.redirect('/admin/testimonials');
});

router.post('/testimonials/:id/delete', verifyCsrf, async (req, res) => {
  await db.run('DELETE FROM testimonials WHERE id = ?', int(req.params.id));
  flash(req, 'ok', 'Testimonial deleted.');
  res.redirect('/admin/testimonials');
});

/* ---------- Account & administrators ---------- */
router.get('/account', async (req, res) => {
  res.render('admin/account', { title: 'Account', users: await db.all('SELECT id, email, name, created_at FROM users ORDER BY id'), nav: 'account' });
});

router.post('/account/password', verifyCsrf, async (req, res) => {
  const u = await db.get('SELECT * FROM users WHERE id = ?', req.session.userId);
  const next = String(req.body.new_password || '');
  if (!u || !bcrypt.compareSync(String(req.body.current_password || ''), u.password_hash)) flash(req, 'warn', 'Current password is incorrect.');
  else if (next.length < 10) flash(req, 'warn', 'New password must be at least 10 characters.');
  else if (next !== req.body.confirm_password) flash(req, 'warn', 'New passwords do not match.');
  else { await db.run('UPDATE users SET password_hash = ? WHERE id = ?', bcrypt.hashSync(next, 12), u.id); flash(req, 'ok', 'Password changed.'); }
  res.redirect('/admin/account');
});

router.post('/account/users', verifyCsrf, async (req, res) => {
  const email = str(req.body.email, 120).toLowerCase(); const name = str(req.body.name, 80) || 'Administrator';
  const pw = String(req.body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || pw.length < 10) flash(req, 'warn', 'Enter a valid email and a password of at least 10 characters.');
  else if (await db.get('SELECT 1 FROM users WHERE email = ?', email)) flash(req, 'warn', 'An administrator with that email already exists.');
  else { await db.run('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)', email, name, bcrypt.hashSync(pw, 12)); flash(req, 'ok', `Administrator ${email} added.`); }
  res.redirect('/admin/account');
});

router.post('/account/users/:id/delete', verifyCsrf, async (req, res) => {
  const id = int(req.params.id);
  if (id === req.session.userId) flash(req, 'warn', 'You cannot remove your own account.');
  else { await db.run('DELETE FROM users WHERE id = ?', id); flash(req, 'ok', 'Administrator removed.'); }
  res.redirect('/admin/account');
});

module.exports = router;
