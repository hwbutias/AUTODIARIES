'use strict';
const crypto = require('crypto');
const config = require('./config');

/** Per-session CSRF token, checked on every non-GET request (multipart handled after parsing). */
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrfToken = req.session.csrf;
  next();
}

function verifyCsrf(req, res, next) {
  const token = (req.body && req.body._csrf) || req.get('x-csrf-token');
  const expected = req.session && req.session.csrf;
  if (!token || !expected || token.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
    return res.status(403).render('pages/error', { title: 'Session expired', message: 'Your form session expired. Please go back, refresh the page and try again.', status: 403 });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.userId) return next();
  if (req.method === 'GET') req.session.returnTo = req.originalUrl;
  res.redirect('/admin/login');
}

/** Anonymous visitor id for analytics (no personal data). */
function visitor(req, res, next) {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)ad_vid=([a-f0-9]{32})/);
  let id = m ? m[1] : null;
  if (!id) {
    id = crypto.randomBytes(16).toString('hex');
    res.append('Set-Cookie', `ad_vid=${id}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax; HttpOnly${config.isProd ? '; Secure' : ''}`);
  }
  req.visitorId = id;
  next();
}

/** Honeypot field to quietly drop simple spam bots. */
const isSpam = (req) => Boolean(req.body && req.body.website);

module.exports = { csrf, verifyCsrf, requireAdmin, visitor, isSpam };
