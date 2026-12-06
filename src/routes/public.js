'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const config = require('../config');
const vehicles = require('../vehicles');
const enquiries = require('../enquiries');
const { trackView, trackEvent } = require('../analytics');
const { verifyCsrf, isSpam } = require('../security');
const { waLink, OPTIONS } = require('../util');

const router = express.Router();
const formLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).render('pages/error', { title: 'Too many requests', message: 'You have sent several forms in a short time. Please wait a few minutes, or reach us directly on WhatsApp.', status: 429 }) });

const testimonials = () => db.all('SELECT * FROM testimonials WHERE published = 1 ORDER BY position, id');

router.get('/', async (req, res) => {
  await trackView(req);
  const [featured, tests, banners, counts, facets] = await Promise.all([
    vehicles.featured(6), testimonials(),
    db.all('SELECT * FROM banners WHERE active = 1 ORDER BY position, id'),
    db.get("SELECT SUM(status = 'available') available, COUNT(*) total FROM vehicles WHERE published = 1"),
    vehicles.facets(),
  ]);
  res.render('pages/home', { title: null, featured, testimonials: tests, banners, counts, facets, path: '/' });
});

router.get('/inventory', async (req, res) => {
  await trackView(req);
  const filters = vehicles.parseFilters(req.query);
  const [result, facets] = await Promise.all([vehicles.search(filters), vehicles.facets()]);
  const qs = (overrides) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, ...overrides })) if (v && !(k === 'sort' && v === 'newest') && !(k === 'page' && v === 1)) p.set(k, v);
    const s = p.toString();
    return '/inventory' + (s ? '?' + s : '');
  };
  const active = ['q', 'make', 'body', 'transmission', 'fuel', 'minPrice', 'maxPrice', 'minYear', 'maxYear'].filter((k) => filters[k]).length;
  res.render('pages/inventory', {
    title: 'Vehicles for sale in Accra', description: 'Browse quality new and foreign-used vehicles for sale at AutoDiaries in Adenta, Accra. Prices in Ghana cedis.',
    filters, result, facets, qs, active, OPTIONS, path: '/inventory',
    noindex: active > 0 || filters.page > 1,
  });
});

router.get('/inventory/:slug', async (req, res, next) => {
  const v = await vehicles.bySlug(req.params.slug);
  if (!v) return next();
  await trackView(req, v.id);
  res.render('pages/vehicle', {
    title: `${v.title} for sale`, description: (v.description || `${v.title} available at AutoDiaries, Accra.`).slice(0, 160),
    v, similar: await vehicles.similar(v), path: '/inventory', ogImage: v.cover ? v.cover.lg : null,
    sent: req.query.sent, form: {}, errors: {},
  });
});

router.post('/inventory/:slug/enquire', formLimiter, verifyCsrf, async (req, res, next) => {
  const v = await vehicles.bySlug(req.params.slug);
  if (!v) return next();
  if (isSpam(req)) return res.redirect(`/inventory/${v.slug}?sent=1#enquire`);
  const type = req.body.kind === 'callback' ? 'callback' : 'vehicle';
  const { data, errors } = enquiries.validate(type, req.body);
  if (Object.keys(errors).length) {
    return res.status(422).render('pages/vehicle', { title: v.title, description: '', v, similar: await vehicles.similar(v), path: '/inventory', form: req.body, errors, sent: null, formKind: type });
  }
  await enquiries.create(data, v);
  res.redirect(`/inventory/${v.slug}?sent=${type}#enquire`);
});

/** Tracked WhatsApp redirect, so the dashboard can count WhatsApp enquiries. */
router.get('/go/whatsapp', async (req, res) => {
  const s = res.locals.s;
  let text = 'Hello AutoDiaries, I would like to make an enquiry.';
  let vehicleId = null;
  if (req.query.v) {
    const v = await vehicles.bySlug(String(req.query.v));
    if (v) {
      vehicleId = v.id;
      text = `Hello AutoDiaries, I'm interested in the ${v.title} (${config.siteUrl}/inventory/${v.slug}). Is it still available?`;
    }
  } else if (req.query.topic === 'import') {
    text = 'Hello AutoDiaries, I would like to import a vehicle from the USA.';
  }
  await trackEvent(req, 'whatsapp_click', vehicleId);
  res.redirect(302, waLink(s.whatsapp, text));
});

router.get('/import-services', async (req, res) => {
  await trackView(req);
  res.render('pages/import', { title: 'Import a car from the USA to Ghana', description: 'AutoDiaries sources vehicles from US dealers and Copart & IAAI auctions, then handles shipping and customs clearing in Ghana.', path: '/import-services' });
});

function renderRequest(res, extra = {}) {
  res.render('pages/request', { title: 'Request a vehicle', description: 'Tell AutoDiaries the car you want and your budget in cedis. We will source it locally or import it from the USA.', path: '/request-a-vehicle', form: {}, errors: {}, sent: false, ...extra });
}

router.get('/request-a-vehicle', async (req, res) => {
  await trackView(req);
  renderRequest(res, { form: { type: req.query.type === 'import' ? 'import' : 'sourcing', pref_make: req.query.make || '', pref_model: req.query.model || '' }, sent: req.query.sent === '1' });
});

router.post('/request-a-vehicle', formLimiter, verifyCsrf, async (req, res) => {
  if (isSpam(req)) return res.redirect('/request-a-vehicle?sent=1');
  const type = req.body.type === 'import' ? 'import' : 'sourcing';
  const { data, errors } = enquiries.validate(type, req.body);
  if (Object.keys(errors).length) return renderRequest(res.status(422), { form: req.body, errors });
  await enquiries.create(data);
  res.redirect('/request-a-vehicle?sent=1');
});

router.get('/about', async (req, res) => {
  await trackView(req);
  res.render('pages/about', { title: 'About us', description: 'AutoDiaries is an automotive dealership and USA vehicle import business in Adenta, Accra, Ghana.', path: '/about', testimonials: await testimonials() });
});

function renderContact(res, extra = {}) {
  res.render('pages/contact', { title: 'Contact us', description: 'Visit, call or WhatsApp AutoDiaries in Adenta, Accra. Phone +233 50 634 2406.', path: '/contact', form: {}, errors: {}, sent: false, ...extra });
}
router.get('/contact', async (req, res) => { await trackView(req); renderContact(res, { sent: req.query.sent === '1' }); });
router.post('/contact', formLimiter, verifyCsrf, async (req, res) => {
  if (isSpam(req)) return res.redirect('/contact?sent=1');
  const { data, errors } = enquiries.validate('contact', req.body);
  if (Object.keys(errors).length) return renderContact(res.status(422), { form: req.body, errors });
  await enquiries.create(data);
  res.redirect('/contact?sent=1');
});

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /go/\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
});

router.get('/sitemap.xml', async (req, res) => {
  const pages = ['/', '/inventory', '/import-services', '/request-a-vehicle', '/about', '/contact'];
  const cars = await db.all("SELECT slug, updated_at FROM vehicles WHERE published = 1 AND status != 'sold'");
  const u = (loc, lastmod) => `<url><loc>${config.siteUrl}${loc}</loc>${lastmod ? `<lastmod>${lastmod.slice(0, 10)}</lastmod>` : ''}</url>`;
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((p) => u(p)).join('')}${cars.map((c) => u('/inventory/' + c.slug, c.updated_at)).join('')}</urlset>`);
});

module.exports = router;
