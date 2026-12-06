'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieSession = require('cookie-session');
const config = require('./config');
const settings = require('./settings');
const util = require('./util');
const { csrf, visitor } = require('./security');
const seed = require('./seed');
const images = require('./images');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');

const ga = config.gaId ? ['https://www.googletagmanager.com', 'https://*.google-analytics.com'] : [];
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", ...ga],
      styleSrc: ["'self'"],
      // style="" attributes only (chart bar heights); inline <style> and scripts stay blocked
      styleSrcAttr: ["'unsafe-inline'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://*.public.blob.vercel-storage.com', ...ga],
      connectSrc: ["'self'", ...ga],
      frameSrc: ['https://www.google.com', 'https://maps.google.com'],
      formAction: ["'self'"],
      upgradeInsecureRequests: config.isProd ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(compression());

const pub = path.join(__dirname, '..', 'public');
app.use(express.static(pub, { maxAge: config.isProd ? '7d' : 0 }));
// Uploaded photos have unique, never-reused names, so they can be cached forever.
if (!config.isVercel) app.use('/uploads', express.static(config.uploadDir, { maxAge: '365d', immutable: true }));

app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(cookieSession({
  name: 'ad_sess',
  keys: [config.sessionSecret],
  httpOnly: true,
  sameSite: 'lax',
  secure: config.isProd,
  maxAge: 8 * 60 * 60 * 1000,
}));
app.use(csrf);
app.use(visitor);

// Make sure tables (and the first admin account) exist before handling requests.
app.use(async (req, res, next) => { await seed.init(); next(); });

app.use(async (req, res, next) => {
  const s = await settings.all();
  Object.assign(res.locals, util, {
    s, config: { siteUrl: config.siteUrl, gaId: config.gaId },
    path: req.path, title: null, description: null, noindex: false, ogImage: null,
    canonical: config.siteUrl + req.path,
    telHref: 'tel:' + s.phone.replace(/[^+0-9]/g, ''),
    imgUrl: images.url,
    adminLoggedIn: Boolean(req.session.userId),
  });
  next();
});

app.use('/admin', require('./routes/admin'));
app.use('/', require('./routes/public'));

app.use((req, res) => {
  res.status(404).render('pages/error', { title: 'Page not found', message: 'The page or vehicle you are looking for is no longer available. It may have been sold.', status: 404 });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).render('pages/error', { title: 'File too large', message: 'Each photo must be under 12 MB.', status: 413 });
  }
  if (err.status === 404 || err.statusCode === 404) {
    return res.status(404).render('pages/error', { title: 'Not found', message: 'That file could not be found.', status: 404 });
  }
  console.error(err);
  res.status(500).render('pages/error', { title: 'Something went wrong', message: 'An unexpected error occurred. Please try again, or contact us on WhatsApp.', status: 500 });
});

module.exports = app;
