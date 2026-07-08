import { DatabaseSync } from "node:sqlite";
import { config } from "../config";

export const db = new DatabaseSync(config.dbFile);

db.exec("PRAGMA journal_mode = WAL");

export function transaction<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");

  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function isUniqueConstraintError(err: unknown): boolean {
  return (err as { errcode?: number })?.errcode === 2067;
}
