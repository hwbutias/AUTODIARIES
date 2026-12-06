'use strict';
const db = require('./db');

// Editable site content & contact details. Defaults come from the PRD.
const DEFAULTS = {
  hero_eyebrow: 'Accra · Ghana · USA Imports',
  hero_title: 'Drive the car you actually want.',
  hero_subtitle: 'AutoDiaries is a Ghanaian dealership and import partner. Browse quality vehicles ready in Accra, or let us source, ship and clear your next car from the United States.',
  hero_image: '',
  about_intro: 'AutoDiaries is an automotive dealership and vehicle import business based in Adenta, Accra. We help Ghanaians buy quality vehicles with confidence, whether that car is already on our lot or still sitting at an auction in the United States.',
  mission: 'To connect customers in Ghana to quality vehicles, locally and internationally, through a buying experience that is simple, honest and transparent.',
  vision: 'To become a leading digital automotive dealership in Ghana.',
  phone: '+233 50 634 2406',
  whatsapp: '233506342406',
  email: 'autodiariesgh@gmail.com',
  address: 'Adenta, Accra, Ghana',
  map_query: 'Adenta, Accra, Ghana',
  hours: 'Mon – Sat: 8:00am – 6:00pm',
  instagram: 'auto_diariesgh',
  snapchat: 'autodiaries',
  stat_1_value: '100%', stat_1_label: 'Inspected before sale',
  stat_2_value: 'USA', stat_2_label: 'Copart & IAAI sourcing',
  stat_3_value: 'End-to-end', stat_3_label: 'Shipping & clearing',
};

// Short cache: on serverless hosts several instances run at once, so changes made
// in the admin reach every instance within a few seconds.
let cache = null;
let cachedAt = 0;
const TTL = 10 * 1000;

async function all() {
  if (!cache || Date.now() - cachedAt > TTL) {
    const next = { ...DEFAULTS };
    for (const r of await db.all('SELECT key, value FROM settings')) next[r.key] = r.value;
    cache = next;
    cachedAt = Date.now();
  }
  return cache;
}

async function set(values) {
  await db.tx(async (q) => {
    for (const [k, v] of Object.entries(values)) {
      if (!(k in DEFAULTS)) continue;
      await q.run('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, String(v ?? '').trim());
    }
  });
  cache = null;
}

module.exports = { all, set, DEFAULTS };
