'use strict';
const db = require('./db');
const mail = require('./mail');
const config = require('./config');
const { OPTIONS, str } = require('./util');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+0-9][0-9 ()-]{6,19}$/;

/** Validate a public form. Returns { data, errors } with errors keyed by field. */
function validate(type, b) {
  const data = {
    type,
    name: str(b.name, 100), phone: str(b.phone, 30), email: str(b.email, 120).toLowerCase(),
    subject: str(b.subject, 150), message: str(b.message, 3000),
    pref_make: str(b.pref_make, 50), pref_model: str(b.pref_model, 60),
    year_range: str(b.year_range, 30), budget: str(b.budget, 40),
  };
  const e = {};
  if (data.name.length < 2) e.name = 'Please enter your full name.';
  const needsPhone = type !== 'contact';
  if (needsPhone && !PHONE_RE.test(data.phone)) e.phone = 'Please enter a valid phone number.';
  if (!needsPhone && data.phone && !PHONE_RE.test(data.phone)) e.phone = 'Please enter a valid phone number.';
  if (type === 'contact' || type === 'sourcing' || type === 'import') {
    if (!EMAIL_RE.test(data.email)) e.email = 'Please enter a valid email address.';
  } else if (data.email && !EMAIL_RE.test(data.email)) e.email = 'Please enter a valid email address.';
  if (type === 'contact' && data.message.length < 5) e.message = 'Please enter a message.';
  if (type === 'sourcing' || type === 'import') {
    if (!data.pref_make) e.pref_make = 'Which make are you looking for?';
    if (!data.pref_model) e.pref_model = 'Which model are you looking for?';
  }
  return { data, errors: e };
}

async function create(data, vehicle = null) {
  const r = await db.run(`INSERT INTO enquiries (type, vehicle_id, vehicle_label, name, phone, email, subject, message, pref_make, pref_model, year_range, budget)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    data.type, vehicle ? vehicle.id : null, vehicle ? vehicle.title : '', data.name, data.phone, data.email,
    data.subject, data.message, data.pref_make, data.pref_model, data.year_range, data.budget);
  const id = Number(r.lastInsertRowid);
  // Awaited: on serverless hosts work after the response may be cut off.
  await notify(id, data, vehicle);
  return id;
}

async function notify(id, d, vehicle) {
  const label = OPTIONS.enquiryTypes[d.type];
  const lines = [
    `New ${label.toLowerCase()} from the AutoDiaries website.`, '',
    `Name:   ${d.name}`, `Phone:  ${d.phone || '-'}`, `Email:  ${d.email || '-'}`,
  ];
  if (vehicle) lines.push(`Vehicle: ${vehicle.title} (${config.siteUrl}/inventory/${vehicle.slug})`);
  if (d.pref_make || d.pref_model) lines.push(`Wanted: ${d.pref_make} ${d.pref_model}`.trim());
  if (d.year_range) lines.push(`Year(s): ${d.year_range}`);
  if (d.budget) lines.push(`Budget: GH₵ ${d.budget}`);
  if (d.subject) lines.push(`Subject: ${d.subject}`);
  if (d.message) lines.push('', d.message);
  lines.push('', `Manage it here: ${config.siteUrl}/admin/enquiries/${id}`);
  await mail.send({
    to: config.notifyEmail,
    subject: `[AutoDiaries] ${label}: ${d.name}${vehicle ? ' – ' + vehicle.title : d.pref_make ? ' – ' + d.pref_make + ' ' + d.pref_model : ''}`,
    text: lines.join('\n'),
    replyTo: d.email || undefined,
  });
}

module.exports = { validate, create };
