'use strict';
const db = require('./db');

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|curl|wget|python|headless/i;

function trackView(req, vehicleId = null) {
  if (BOT.test(req.get('user-agent') || '')) return;
  if (req.session && req.session.userId) return; // don't count admins
  try {
    db.run('INSERT INTO page_views(path, visitor_id, vehicle_id) VALUES (?, ?, ?)', req.path.slice(0, 200), req.visitorId || '', vehicleId);
    if (vehicleId) db.run('UPDATE vehicles SET views = views + 1 WHERE id = ?', vehicleId);
  } catch (e) { console.error('[analytics]', e.message); }
}

function trackEvent(req, type, vehicleId = null) {
  if (BOT.test(req.get('user-agent') || '')) return;
  try { db.run('INSERT INTO events(type, vehicle_id, visitor_id) VALUES (?, ?, ?)', type, vehicleId, req.visitorId || ''); } catch (e) { /* ignore */ }
}

/** Dashboard summary for the last `days` days. */
function summary(days = 30) {
  const since = `-${Number(days)} days`;
  const one = (sql, ...p) => Object.values(db.get(sql, ...p) || { v: 0 })[0] || 0;
  const visitors = one("SELECT COUNT(DISTINCT visitor_id) v FROM page_views WHERE created_at >= datetime('now', ?)", since);
  const views = one("SELECT COUNT(*) v FROM page_views WHERE created_at >= datetime('now', ?)", since);
  const enquiries = one("SELECT COUNT(*) v FROM enquiries WHERE type IN ('vehicle','callback','contact') AND created_at >= datetime('now', ?)", since);
  const sourcing = one("SELECT COUNT(*) v FROM enquiries WHERE type IN ('sourcing','import') AND created_at >= datetime('now', ?)", since);
  const whatsapp = one("SELECT COUNT(*) v FROM events WHERE type = 'whatsapp_click' AND created_at >= datetime('now', ?)", since);
  const leads = enquiries + sourcing;
  const converted = one("SELECT COUNT(*) v FROM enquiries WHERE status = 'converted' AND created_at >= datetime('now', ?)", since);
  const daily = db.all(`
    WITH RECURSIVE d(day) AS (SELECT date('now', ?) UNION ALL SELECT date(day, '+1 day') FROM d WHERE day < date('now'))
    SELECT d.day,
      (SELECT COUNT(DISTINCT visitor_id) FROM page_views WHERE date(created_at) = d.day) AS visitors,
      (SELECT COUNT(*) FROM enquiries WHERE date(created_at) = d.day) AS leads
    FROM d`, `-${Number(days) - 1} days`);
  const topVehicles = db.all(`
    SELECT v.id, v.slug, v.year, v.make, v.model, v.trim, v.status, COUNT(p.id) AS period_views, v.views AS total_views
    FROM vehicles v LEFT JOIN page_views p ON p.vehicle_id = v.id AND p.created_at >= datetime('now', ?)
    GROUP BY v.id ORDER BY period_views DESC, total_views DESC LIMIT 8`, since);
  const byType = db.all("SELECT type, COUNT(*) n FROM enquiries WHERE created_at >= datetime('now', ?) GROUP BY type ORDER BY n DESC", since);
  return {
    days, visitors, views, enquiries, sourcing, whatsapp, leads, converted,
    visitorConversion: visitors ? (leads / visitors) * 100 : 0,
    leadConversion: leads ? (converted / leads) * 100 : 0,
    daily, topVehicles, byType,
  };
}

module.exports = { trackView, trackEvent, summary };
