'use strict';
// Local / VPS entry point. On Vercel, api/index.js exports the same app instead.
const config = require('./src/config');
const seed = require('./src/seed');
const app = require('./src/app');

seed.init().then(() => {
  app.listen(config.port, () => {
    console.log(`AutoDiaries website running at http://localhost:${config.port}  (admin: /admin)`);
  });
}).catch((e) => { console.error('Failed to start:', e); process.exit(1); });
