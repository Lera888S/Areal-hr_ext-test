'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { runner } = require('node-pg-migrate');

const direction = process.argv[2] || 'up';
if (!['up', 'down'].includes(direction)) {
  console.error('Usage: npm run db:migrate [up|down]');
  process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL || (() => {
  const host = process.env.DB_HOST || process.env.POSTGRES_HOST || 'localhost';
  const port = process.env.DB_PORT || process.env.POSTGRES_PORT || '5432';
  const database = process.env.DB_NAME || process.env.POSTGRES_DB || 'areal_hr';
  const user = process.env.DB_USER || process.env.POSTGRES_USER || 'areal_hr_user';
  const password = process.env.DB_PASSWORD || process.env.POSTGRES_PASSWORD || 'change_me_locally';
  return `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
})();

runner({
  databaseUrl,
  dir: path.resolve(__dirname, '../migrations'),
  // Only actual migration modules belong in this directory. Keep Markdown docs out.
  ignorePattern: '\\.md$',
  direction,
  migrationsTable: 'pgmigrations',
  verbose: true,
  singleTransaction: true,
  ...(direction === 'down' ? { count: 1 } : {}),
})
  .then(() => {
    console.log(`[migrations] ${direction} completed`);
  })
  .catch((error) => {
    console.error('[migrations] failed:', error);
    process.exitCode = 1;
  });
