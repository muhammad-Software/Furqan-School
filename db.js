require('dotenv').config();
const { Pool, types } = require('pg');
// Return DATE columns as plain 'YYYY-MM-DD' strings (no JS timezone shifting)
types.setTypeParser(1082, (v) => v);

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
});
pool.on('error', (e) => console.error('PG pool error:', e.message));

module.exports = pool;
