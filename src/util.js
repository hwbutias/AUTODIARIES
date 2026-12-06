'use strict';

const OPTIONS = {
  bodyTypes: ['Sedan', 'SUV', 'Pickup', 'Hatchback', 'Coupe', 'Convertible', 'Van', 'Wagon', 'Crossover'],
  transmissions: ['Automatic', 'Manual'],
  fuels: ['Petrol', 'Diesel', 'Hybrid', 'Electric'],
  conditions: ['Brand New', 'Foreign Used', 'Locally Used'],
  statuses: ['available', 'reserved', 'sold'],
  enquiryStatuses: ['new', 'contacted', 'in_progress', 'converted', 'closed'],
  enquiryTypes: {
    vehicle: 'Vehicle enquiry',
    callback: 'Call-back request',
    contact: 'Contact form',
    sourcing: 'Vehicle sourcing request',
    import: 'USA import quote',
  },
};

function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

const nf = new Intl.NumberFormat('en-GH');
const cedis = (n) => (n ? 'GH₵ ' + nf.format(n) : 'Price on request');
const num = (n) => (n == null ? '' : nf.format(n));

function vehicleTitle(v) {
  return `${v.year} ${v.make} ${v.model}${v.trim ? ' ' + v.trim : ''}`;
}

function statusLabel(s) {
  return { available: 'Available', reserved: 'Reserved', sold: 'Sold', new: 'New', contacted: 'Contacted', in_progress: 'In progress', converted: 'Converted', closed: 'Closed' }[s] || s;
}

/** Parse a positive integer from user input (accepts "250,000"). */
function int(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = parseInt(String(v).replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);

function waLink(number, text) {
  return `https://wa.me/${String(number).replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`;
}

function fmtDate(s) {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Accra' });
}

module.exports = { OPTIONS, slugify, cedis, num, vehicleTitle, statusLabel, int, str, waLink, fmtDate };
