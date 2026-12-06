'use strict';
const path = require('path');
const fs = require('fs');

// Minimal .env loader (no dependency needed)
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
}

const env = process.env;
const isVercel = Boolean(env.VERCEL);
const isProd = env.NODE_ENV === 'production' || isVercel;
const dataDir = path.resolve(env.DATA_DIR || path.join(__dirname, '..', 'data'));

if (isProd && (!env.SESSION_SECRET || env.SESSION_SECRET.length < 24)) {
  throw new Error('SESSION_SECRET must be set to a long random string in production');
}

if (isVercel && !env.TURSO_DATABASE_URL && !env.DATABASE_URL) {
  throw new Error('No database configured: connect a Turso database to this Vercel project (it sets TURSO_DATABASE_URL and TURSO_AUTH_TOKEN).');
}

module.exports = {
  isProd,
  port: Number(env.PORT) || 3000,
  siteUrl: (env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL : 'http://localhost:' + (Number(env.PORT) || 3000))).replace(/\/$/, ''),
  sessionSecret: env.SESSION_SECRET || 'dev-only-secret-not-for-production',
  // In production the first admin must come from ADMIN_EMAIL / ADMIN_PASSWORD (no default password).
  adminEmail: env.ADMIN_EMAIL || (isProd ? '' : 'admin@autodiaries.local'),
  adminPassword: env.ADMIN_PASSWORD || (isProd ? '' : 'admin12345'),
  notifyEmail: env.NOTIFY_EMAIL || 'autodiariesgh@gmail.com',
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT) || 587,
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
  },
  mailFrom: env.MAIL_FROM || 'AutoDiaries Website <no-reply@autodiaries.local>',
  dataDir,
  // TURSO_DATABASE_URL (libsql://...) in production; a local SQLite file otherwise
  dbUrl: env.TURSO_DATABASE_URL || env.DATABASE_URL || 'file:' + path.join(dataDir, 'autodiaries.db'),
  dbAuthToken: env.TURSO_AUTH_TOKEN || env.DATABASE_AUTH_TOKEN || '',
  // Vercel Blob for photos in production; local disk otherwise
  blobToken: env.BLOB_READ_WRITE_TOKEN || '',
  isVercel,
  uploadDir: path.join(dataDir, 'uploads'),
  // Demo vehicles: on by default locally, off on Vercel unless SEED_DEMO=1
  seedDemo: isVercel ? env.SEED_DEMO === '1' : env.SEED_DEMO !== '0',
  gaId: env.GA_MEASUREMENT_ID || '',
};
