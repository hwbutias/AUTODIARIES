'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const config = require('./config');

// Each upload is stored as two optimised WebP files: <id>-lg.webp (1600px) and <id>-sm.webp (640px)
async function saveImage(buffer, { maxWidth = 1600, thumb = 640 } = {}) {
  const img = sharp(buffer, { failOn: 'error' }).rotate();
  const meta = await img.metadata(); // throws on non-images
  if (!meta.width || !['jpeg', 'png', 'webp', 'avif', 'heif', 'gif', 'tiff'].includes(meta.format)) {
    throw new Error('Unsupported image format');
  }
  const id = Date.now().toString(36) + '-' + crypto.randomBytes(6).toString('hex');
  await img.clone().resize({ width: maxWidth, withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(config.uploadDir, id + '-lg.webp'));
  await img.clone().resize({ width: thumb, withoutEnlargement: true }).webp({ quality: 74 }).toFile(path.join(config.uploadDir, id + '-sm.webp'));
  return id;
}

function deleteImage(id) {
  if (!/^[a-z0-9-]+$/.test(id)) return;
  for (const s of ['-lg.webp', '-sm.webp']) fs.rm(path.join(config.uploadDir, id + s), { force: true }, () => {});
}

const url = (id, size = 'lg') => `/uploads/${id}-${size}.webp`;

module.exports = { saveImage, deleteImage, url };
