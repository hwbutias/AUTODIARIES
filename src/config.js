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
const isProd = env.NODE_ENV === 'production';
const dataDir = path.resolve(env.DATA_DIR || path.join(__dirname, '..', 'data'));

if (isProd && (!env.SESSION_SECRET || env.SESSION_SECRET.length < 24)) {
  throw new Error('SESSION_SECRET must be set to a long random string in production');
}

module.exports = {
  isProd,
  port: Number(env.PORT) || 3000,
  siteUrl: (env.SITE_URL || 'http://localhost:' + (Number(env.PORT) || 3000)).replace(/\/$/, ''),
  sessionSecret: env.SESSION_SECRET || 'dev-only-secret-not-for-production',
  adminEmail: env.ADMIN_EMAIL || 'admin@autodiaries.local',
  adminPassword: env.ADMIN_PASSWORD || 'admin12345',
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
  dbFile: path.join(dataDir, 'autodiaries.db'),
  uploadDir: path.join(dataDir, 'uploads'),
  seedDemo: env.SEED_DEMO !== '0',
  gaId: env.GA_MEASUREMENT_ID || '',
};
