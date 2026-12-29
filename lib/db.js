import { Pool } from 'pg';

// Postgres is optional: if DATABASE_URL is absent (or unreachable) the app still
// works, it just won't persist history. This keeps the Vercel deployment usable
// even before a database is attached to the project.
const connectionString = process.env.DATABASE_URL;
export const isDbConfigured = Boolean(connectionString);

const pool = isDbConfigured
  ? new Pool({
      connectionString,
      max: 5,
      // Neon/Vercel Postgres poolers require SSL; local sockets don't.
      ssl: /localhost|127\.0\.0\.1/.test(connectionString) ? false : { rejectUnauthorized: false },
    })
  : null;

// Auto-initialize tables (best effort, never throws)
const initDb = async () => {
  if (!pool) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id VARCHAR(255) PRIMARY KEY,
        title VARCHAR(255),
        created_at BIGINT
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id VARCHAR(255) PRIMARY KEY,
        conversation_id VARCHAR(255),
        parent_id VARCHAR(255),
        role VARCHAR(50),
        content TEXT,
        created_at BIGINT
      );
    `);

    await pool.query(`
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS conversation_id VARCHAR(255);
    `);
  } catch (err) {
    console.error("DB Initialization Error:", err);
  }
};

initDb();

// Safe query helper: returns { rows: [] } instead of throwing when the database
// is not configured or temporarily unavailable.
export async function query(text, params) {
  if (!pool) return { rows: [] };
  try {
    return await pool.query(text, params);
  } catch (err) {
    console.error("DB Query Error:", err.message);
    return { rows: [] };
  }
}

export default pool;
