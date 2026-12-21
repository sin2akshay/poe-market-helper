// Keeps the database small enough to persist between scheduled runs:
//  - sparkline blobs are only needed for the newest snapshot (history charts
//    use primary_value), so they are cleared from older snapshots;
//  - snapshots older than RETAIN_DAYS (default 14) are deleted.
import { openDb, getLatestFetchedAt } from "./db.ts";

const retainDays = Number(process.env.RETAIN_DAYS ?? 14);
const db = openDb();
const latest = getLatestFetchedAt(db);

if (latest !== null) {
  const cutoff = latest - retainDays * 24 * 3600 * 1000;
  for (const table of ["currency_snapshots", "item_snapshots"]) {
    db.prepare(`UPDATE ${table} SET sparkline_json = NULL WHERE fetched_at < ?`).run(latest);
    db.prepare(`DELETE FROM ${table} WHERE fetched_at < ?`).run(cutoff);
  }
  // Per-pair prices are only used for the newest snapshot.
  db.prepare(`DELETE FROM pair_snapshots WHERE fetched_at < ?`).run(latest);
  db.exec("VACUUM");
  console.log(`Pruned: kept ${retainDays} days of history, sparklines only for the latest snapshot.`);
}
db.close();
