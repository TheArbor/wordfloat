import dotenv from "dotenv";
import { migrateDatabase, openDatabase } from "../db/database";

dotenv.config({ quiet: true });

const databasePath = process.env.DATABASE_PATH ?? "./data/wordfloat.db";
const db = openDatabase(databasePath);
const executed = migrateDatabase(db);
db.close();

if (executed.length === 0) {
  console.log(`[migrate] 数据库已是最新：${databasePath}`);
} else {
  console.log(`[migrate] 已执行迁移：${executed.join(", ")}（${databasePath}）`);
}