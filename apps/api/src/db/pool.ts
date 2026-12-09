import pg from "pg";
import { env } from "../env.js";

let poolInstance: pg.Pool | null = null;

export function isDbConfigured(): boolean {
  return env.DATABASE_URL.trim().length > 0;
}

export function getPool(): pg.Pool {
  const connectionString = env.DATABASE_URL.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured in .env.");
  }
  if (!poolInstance) {
    poolInstance = new pg.Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000
    });
  }
  return poolInstance;
}

export async function checkDbHealth(): Promise<boolean> {
  if (!isDbConfigured()) return false;
  try {
    await getPool().query("select 1");
    return true;
  } catch {
    return false;
  }
}

export async function closePool(): Promise<void> {
  if (poolInstance) {
    const p = poolInstance;
    poolInstance = null;
    await p.end();
  }
}
