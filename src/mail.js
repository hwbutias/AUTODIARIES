'use strict';
const nodemailer = require('nodemailer');
const config = require('./config');

// Configured only when the SMTP host is set (and, if a username is given, its password too).
const configured = Boolean(config.smtp.host && (!config.smtp.user || config.smtp.pass));
let transport = null;
if (configured) {
  transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    // Keep form submissions fast even if the mail server is slow or unreachable.
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
  });
} else if (config.smtp.host) {
  console.warn('[mail] SMTP_HOST is set but SMTP_PASS is missing: enquiry emails are disabled.');
}

/** Send an email; never throws (enquiries are saved to the DB regardless). */
async function send({ to, subject, text, replyTo }) {
  if (!transport) {
    console.log(`[mail:not-configured] To: ${to} | ${subject}`);
    return false;
  }
  try {
    await transport.sendMail({ from: config.mailFrom, to, subject, text, replyTo });
    console.log(`[mail] sent: ${subject}`);
    return true;
  } catch (e) {
    console.error('[mail] failed:', e.code || '', e.message);
    return false;
  }
}

module.exports = { send, configured };
