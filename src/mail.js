'use strict';
const nodemailer = require('nodemailer');
const config = require('./config');

let transport = null;
if (config.smtp.host) {
  transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

/** Send an email; never throws (enquiries are saved to the DB regardless). */
async function send({ to, subject, text, replyTo }) {
  if (!transport) {
    console.log(`[mail:not-configured] To: ${to} | ${subject}\n${text}\n`);
    return false;
  }
  try {
    await transport.sendMail({ from: config.mailFrom, to, subject, text, replyTo });
    return true;
  } catch (e) {
    console.error('[mail] failed:', e.message);
    return false;
  }
}

module.exports = { send };
