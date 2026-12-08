import "server-only";
import mysql, { type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";

type Values = unknown[];
const globalForDb = globalThis as unknown as { libraryPool?: Pool };

function createPool(): Pool {
  const host = process.env.DB_HOST || "127.0.0.1";
  const pool = mysql.createPool({
    host,
    // MySQL 8 password login needs the server's public key; only fetch it from a server on this computer.
    allowPublicKeyRetrieval: ["127.0.0.1", "localhost", "::1"].includes(host),
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "department_library",
    connectionLimit: 10,
    timezone: "Z",
    // Dates stay "YYYY-MM-DD", timestamps become ISO strings, TINYINT(1) becomes boolean.
    typeCast(field, next) {
      if (field.type === "DATE") return field.string();
      if (field.type === "DATETIME" || field.type === "TIMESTAMP") {
        const value = field.string();
        return value ? `${value.replace(" ", "T")}Z` : null;
      }
      if (field.type === "TINY" && field.length === 1) {
        const value = field.string();
        return value === null ? null : value === "1";
      }
      if (field.type === "NEWDECIMAL" || field.type === "LONGLONG") {
        const value = field.string();
        return value === null ? null : Number(value);
      }
      return next();
    },
  });
  // Keep CURRENT_TIMESTAMP in UTC, and avoid gap-lock deadlocks between counter transactions.
  pool.pool.on("connection", (connection) => {
    connection.query("SET time_zone = '+00:00'");
    connection.query("SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED");
  });
  return pool;
}

export function db(): Pool {
  return (globalForDb.libraryPool ??= createPool());
}

export type Connection = Pool | PoolConnection;

export async function query<T>(sql: string, values: Values = [], connection: Connection = db()): Promise<T[]> {
  const [rows] = await connection.query<RowDataPacket[]>(sql, values);
  return rows as T[];
}

export async function queryOne<T>(sql: string, values: Values = [], connection: Connection = db()): Promise<T | null> {
  const rows = await query<T>(sql, values, connection);
  return rows[0] ?? null;
}

export async function execute(sql: string, values: Values = [], connection: Connection = db()): Promise<ResultSetHeader> {
  const [result] = await connection.query<ResultSetHeader>(sql, values);
  return result;
}

export async function transaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export function isDuplicate(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "ER_DUP_ENTRY";
}

/** Escapes %, _ and \ so user text is matched literally inside LIKE. */
export function like(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}
