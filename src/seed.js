'use strict';
const bcrypt = require('bcryptjs');
const db = require('./db');
const config = require('./config');
const vehicles = require('./vehicles');

async function ensureAdmin() {
  if (await db.get('SELECT 1 FROM users LIMIT 1')) return;
  if (!config.adminEmail || config.adminPassword.length < 10) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) to create the first administrator.');
  }
  const r = await db.run('INSERT OR IGNORE INTO users (email, name, password_hash) VALUES (?, ?, ?)', config.adminEmail, 'Administrator', bcrypt.hashSync(config.adminPassword, 12));
  if (r.changes) console.log(`[setup] Created admin account ${config.adminEmail}. Change the password after first login.`);
}

const DEMO = [
  { make: 'Toyota', model: 'Land Cruiser', trim: 'VXR', year: 2022, price: 1450000, mileage: 28000, body_type: 'SUV', fuel: 'Petrol', condition: 'Foreign Used', engine: '3.5L Twin-Turbo V6', drivetrain: '4WD', seats: 7, exterior_color: 'Pearl White', interior_color: 'Beige Leather', featured: 1,
    features: 'Leather seats\nSunroof\n360° camera\nAdaptive cruise control\nCooled front seats\nPremium JBL audio', description: 'A flagship Land Cruiser in excellent condition, imported from the USA and fully inspected. Ready for both city driving in Accra and long trips upcountry.' },
  { make: 'Mercedes-Benz', model: 'GLE 450', trim: '4MATIC', year: 2021, price: 980000, mileage: 35000, body_type: 'SUV', fuel: 'Petrol', condition: 'Foreign Used', engine: '3.0L Inline-6 Turbo EQ Boost', drivetrain: 'AWD', seats: 5, exterior_color: 'Obsidian Black', interior_color: 'Black Leather', featured: 1,
    features: 'Panoramic roof\nBurmester sound\nHeads-up display\nAmbient lighting\nWireless charging', description: 'Comfort, technology and presence. This GLE 450 comes with a clean history report and has passed our multi-point inspection.' },
  { make: 'Lexus', model: 'RX 350', trim: 'F Sport', year: 2020, price: 620000, mileage: 42000, body_type: 'SUV', fuel: 'Petrol', condition: 'Foreign Used', engine: '3.5L V6', drivetrain: 'AWD', seats: 5, exterior_color: 'Atomic Silver', interior_color: 'Rioja Red', featured: 1,
    features: 'F Sport package\nMark Levinson audio\nBlind spot monitor\nHeated & ventilated seats', description: 'Reliable Lexus luxury with a sporty edge. Low mileage and well maintained.' },
  { make: 'Toyota', model: 'Camry', trim: 'SE', year: 2021, price: 285000, mileage: 51000, body_type: 'Sedan', fuel: 'Petrol', condition: 'Foreign Used', engine: '2.5L 4-Cylinder', drivetrain: 'FWD', seats: 5, exterior_color: 'Celestial Silver', interior_color: 'Black',
    features: 'Apple CarPlay\nReverse camera\nLane departure alert\nKeyless entry', description: 'The dependable Camry, economical on fuel and easy to maintain in Ghana.' },
  { make: 'Range Rover', model: 'Sport', trim: 'HSE', year: 2019, price: 890000, mileage: 47000, body_type: 'SUV', fuel: 'Diesel', condition: 'Foreign Used', engine: '3.0L V6 Diesel', drivetrain: '4WD', seats: 5, exterior_color: 'Santorini Black', interior_color: 'Ebony', status: 'reserved',
    features: 'Air suspension\nMeridian sound\nPanoramic roof\nTerrain Response', description: 'Commanding and refined. Currently reserved; enquire to join the waiting list for similar vehicles.' },
  { make: 'Honda', model: 'CR-V', trim: 'EX', year: 2020, price: 310000, mileage: 39000, body_type: 'SUV', fuel: 'Petrol', condition: 'Foreign Used', engine: '1.5L Turbo', drivetrain: 'AWD', seats: 5, exterior_color: 'Lunar Silver', interior_color: 'Grey Cloth',
    features: 'Honda Sensing\nSunroof\nHeated seats\nApple CarPlay', description: 'Practical, spacious and economical family SUV.' },
  { make: 'Toyota', model: 'Hilux', trim: 'Double Cab', year: 2023, price: 520000, mileage: 0, body_type: 'Pickup', fuel: 'Diesel', transmission: 'Manual', condition: 'Brand New', engine: '2.8L Turbo Diesel', drivetrain: '4WD', seats: 5, exterior_color: 'White', interior_color: 'Grey',
    features: 'Diff lock\nTouchscreen infotainment\nReverse camera\nTow bar', description: 'Brand new Hilux workhorse, ideal for business and site use.' },
  { make: 'Hyundai', model: 'Elantra', trim: 'SEL', year: 2021, price: 195000, mileage: 46000, body_type: 'Sedan', fuel: 'Petrol', condition: 'Foreign Used', engine: '2.0L 4-Cylinder', drivetrain: 'FWD', seats: 5, exterior_color: 'Intense Blue', interior_color: 'Black',
    features: 'Android Auto\nBlind spot assist\nLED headlights', description: 'Stylish, efficient sedan for everyday driving.' },
  { make: 'Toyota', model: 'RAV4', trim: 'Hybrid XLE', year: 2022, price: 395000, mileage: 31000, body_type: 'SUV', fuel: 'Hybrid', condition: 'Foreign Used', engine: '2.5L Hybrid', drivetrain: 'AWD', seats: 5, exterior_color: 'Blueprint', interior_color: 'Black', featured: 1,
    features: 'Hybrid drivetrain\nToyota Safety Sense\nPower liftgate\nSmart key', description: 'Excellent fuel economy with Toyota reliability.' },
];

const TESTIMONIALS = [
  { name: 'Kwame A.', role: 'Imported a Lexus RX from the USA', quote: 'They found the exact car I wanted at auction, kept me updated through shipping and handled clearing at Tema. Smooth from start to finish.' },
  { name: 'Abena O.', role: 'Bought a Toyota Camry', quote: 'Very transparent. The car was exactly as described and the team answered every question on WhatsApp quickly.' },
  { name: 'Daniel M.', role: 'Business executive, Accra', quote: 'Professional service and honest advice. I will definitely buy my next vehicle through AutoDiaries.' },
];

async function seedDemo() {
  if (!config.seedDemo || await db.get('SELECT 1 FROM vehicles LIMIT 1')) return;
  // Several serverless instances can start at once: re-check inside the write transaction,
  // which SQLite/Turso serialises, so only one of them inserts the demo data.
  const seeded = await db.tx(async (q) => {
    if (await q.get('SELECT 1 FROM vehicles LIMIT 1')) return false;
    for (const v of DEMO) {
      const { data } = vehicles.fromForm({ transmission: 'Automatic', status: 'available', published: 1, ...v });
      await vehicles.create(data, q);
    }
    if (!await q.get('SELECT 1 FROM testimonials LIMIT 1')) {
      for (const [i, t] of TESTIMONIALS.entries()) await q.run('INSERT INTO testimonials (name, role, quote, position) VALUES (?, ?, ?, ?)', t.name, t.role, t.quote, i);
    }
    return true;
  });
  if (seeded) console.log('[setup] Seeded demo vehicles and testimonials (set SEED_DEMO=0 to disable).');
}

/** Create tables, the first admin and (optionally) demo data. Runs once per process. */
let initPromise = null;
function init() {
  if (!initPromise) {
    initPromise = (async () => {
      // Retry briefly if another instance holds the write lock while it sets things up.
      for (let attempt = 1; ; attempt++) {
        try { await db.ready(); await ensureAdmin(); await seedDemo(); return; } catch (e) {
          if (attempt >= 6 || !/BUSY|locked/i.test(String(e.code || e.message))) throw e;
          await new Promise((r) => setTimeout(r, 250 * attempt));
        }
      }
    })().catch((e) => { initPromise = null; throw e; });
  }
  return initPromise;
}

module.exports = { ensureAdmin, seedDemo, init };
