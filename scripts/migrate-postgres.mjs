import { neon } from "@neondatabase/serverless";
import { readFile } from "node:fs/promises";
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL is required");
const sql = neon(process.env.DATABASE_URL);
for (const statement of (await readFile("migrations/postgres.sql", "utf8"))
  .split(";")
  .filter((x) => x.trim()))
  await sql.query(statement);
console.log("Yahtzee database schema is ready");
