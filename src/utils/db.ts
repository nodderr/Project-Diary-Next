/**
 * S P Spices — Neon PostgreSQL Connection Pool Singleton
 * Handles connection pooling robustly for serverless functions,
 * preventing connection leakage during hot reloading in development.
 */

import { Pool } from "pg";

let pool: Pool;

const connectionString = process.env.DATABASE_URL;

if (process.env.NODE_ENV === "production") {
  pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ssl: {
      rejectUnauthorized: false, // Required for secure Neon connections
    },
  });
} else {
  // Prevent multiple connection pools during dev hot-reloads
  const globalWithPg = global as typeof globalThis & {
    pgPool?: Pool;
  };
  
  if (!globalWithPg.pgPool) {
    globalWithPg.pgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      ssl: {
        rejectUnauthorized: false,
      },
    });
  }
  pool = globalWithPg.pgPool;
}

export { pool };

/**
 * Execute a query with connection logging and dynamic parameters.
 */
export async function dbQuery(text: string, params?: any[]) {
  const start = Date.now();
  const res = await pool.query(text, params);
  const duration = Date.now() - start;
  
  if (process.env.NODE_ENV !== "production") {
    console.log(`[DB Query] Duration: ${duration}ms | Rows: ${res.rowCount} | Query: ${text.slice(0, 100)}...`);
  }
  
  return res;
}

/**
 * Run a set of operations in a single secure SQL transaction.
 */
export async function dbTransaction<T>(
  callback: (client: any) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
