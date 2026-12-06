'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const config = require('./config');

/*
 * Each upload is stored as two optimised WebP files: <key>-lg.webp (1600px) and <key>-sm.webp (640px).
 * The database stores a "key": a bare id for local disk (served from /uploads), or the full
 * Vercel Blob URL prefix (https://...blob.vercel-storage.com/uploads/<id>) in production.
 */
async function saveImage(buffer, { maxWidth = 1600, thumb = 640 } = {}) {
  const img = sharp(buffer, { failOn: 'error' }).rotate();
  const meta = await img.metadata(); // throws on non-images
  if (!meta.width || !['jpeg', 'png', 'webp', 'avif', 'heif', 'gif', 'tiff'].includes(meta.format)) {
    throw new Error('Unsupported image format');
  }
  const id = Date.now().toString(36) + '-' + crypto.randomBytes(6).toString('hex');
  const lg = await img.clone().resize({ width: maxWidth, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const sm = await img.clone().resize({ width: thumb, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();

  if (config.blobToken) {
    const { put } = require('@vercel/blob');
    const opts = { access: 'public', addRandomSuffix: false, contentType: 'image/webp', cacheControlMaxAge: 31536000, token: config.blobToken };
    const r = await put(`uploads/${id}-lg.webp`, lg, opts);
    await put(`uploads/${id}-sm.webp`, sm, opts);
    return r.url.replace(/-lg\.webp$/, '');
  }
  if (config.isVercel) throw new Error('Photo storage is not configured: connect a Vercel Blob store to this project (it sets BLOB_READ_WRITE_TOKEN).');
  fs.mkdirSync(config.uploadDir, { recursive: true });
  fs.writeFileSync(path.join(config.uploadDir, id + '-lg.webp'), lg);
  fs.writeFileSync(path.join(config.uploadDir, id + '-sm.webp'), sm);
  return id;
}

async function deleteImage(key) {
  if (!key) return;
  try {
    if (/^https:\/\//.test(key)) {
      if (!config.blobToken) return;
      const { del } = require('@vercel/blob');
      await del([`${key}-lg.webp`, `${key}-sm.webp`], { token: config.blobToken });
    } else if (/^[a-z0-9-]+$/.test(key)) {
      for (const s of ['-lg.webp', '-sm.webp']) fs.rmSync(path.join(config.uploadDir, key + s), { force: true });
    }
  } catch (e) { console.error('[images] delete failed:', e.message); }
}

const url = (key, size = 'lg') => (/^https:\/\//.test(key) ? `${key}-${size}.webp` : `/uploads/${key}-${size}.webp`);

module.exports = { saveImage, deleteImage, url };
