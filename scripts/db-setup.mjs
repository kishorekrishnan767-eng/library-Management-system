// Creates the database, tables, default settings and the first administrator.
// Usage: npm run db:setup                       (asks for the administrator details)
//        npm run db:setup -- --name "A" --email a@srmist.edu.in --password "…"
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import mysql from "mysql2/promise";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const { DB_HOST = "127.0.0.1", DB_PORT = "3306", DB_USER = "root", DB_PASSWORD = "", DB_NAME = "department_library" } = process.env;
if (!/^[A-Za-z0-9_]+$/.test(DB_NAME)) throw new Error("DB_NAME may contain only letters, numbers and underscores.");

const args = {};
for (let index = 2; index < process.argv.length; index += 2) args[process.argv[index].replace(/^--/, "")] = process.argv[index + 1];

let connection;
try {
  connection = await mysql.createConnection({ host: DB_HOST, port: Number(DB_PORT), user: DB_USER, password: DB_PASSWORD, multipleStatements: true, allowPublicKeyRetrieval: ["127.0.0.1", "localhost", "::1"].includes(DB_HOST) });
} catch (error) {
  console.error(`Could not connect to MySQL at ${DB_HOST}:${DB_PORT} as ${DB_USER}: ${error.message}`);
  console.error("Check DB_USER and DB_PASSWORD in .env.local.");
  process.exit(1);
}
await connection.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
await connection.query(`USE \`${DB_NAME}\``);
await connection.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
await connection.query(readFileSync(new URL("../db/seed.sql", import.meta.url), "utf8"));
console.log(`Database "${DB_NAME}" is ready.`);

const [[{ admins }]] = await connection.query("SELECT COUNT(*) AS admins FROM profiles WHERE role IN ('admin','super_admin') AND password_hash IS NOT NULL");
if (admins && !args.email) {
  console.log("An administrator account already exists.");
} else {
  let { name, email, password } = args;
  if (!name || !email || !password) {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    console.log("\nCreate the administrator account used to sign in.");
    name ||= (await prompt.question("Name: ")).trim();
    email ||= (await prompt.question("Email: ")).trim();
    password ||= await prompt.question("Password (at least 8 characters, shown as you type): ");
    prompt.close();
  }
  email = email.toLowerCase();
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 8) {
    console.error("Enter a name, a valid email and a password of at least 8 characters.");
    process.exit(1);
  }
  const salt = randomBytes(16);
  const hash = `scrypt:${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`;
  await connection.query(
    "INSERT INTO profiles (id, name, email, role, status, password_hash) VALUES (?, ?, ?, 'admin', 'active', ?) ON DUPLICATE KEY UPDATE name = VALUES(name), role = 'admin', status = 'active', password_hash = VALUES(password_hash)",
    [randomUUID(), name, email, hash],
  );
  console.log(`Administrator ${email} can now sign in.`);
}
await connection.end();
