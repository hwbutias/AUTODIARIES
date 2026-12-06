'use strict';
const config = require('./src/config');
const seed = require('./src/seed');
const app = require('./src/app');

seed.ensureAdmin();
seed.seedDemo();

app.listen(config.port, () => {
  console.log(`AutoDiaries website running at http://localhost:${config.port}  (admin: /admin)`);
});
