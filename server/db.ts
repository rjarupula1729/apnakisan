import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { AppState, HarvestAlert, Interest, Order, User } from '../src/types.ts';

const dbPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'apnakisan.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL,
    village TEXT, community TEXT, villages TEXT, communities TEXT, feePerKg REAL
  );
  CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY, farmerId TEXT NOT NULL, crop TEXT NOT NULL, variety TEXT NOT NULL,
    process TEXT NOT NULL, quantityKg REAL NOT NULL, harvestDate TEXT NOT NULL,
    askingPricePerKg REAL NOT NULL, status TEXT NOT NULL, grade TEXT
  );
  CREATE TABLE IF NOT EXISTS interests (
    id TEXT PRIMARY KEY, alertId TEXT NOT NULL, familyId TEXT NOT NULL,
    qtyKg REAL NOT NULL, status TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, alertId TEXT NOT NULL, farmerId TEXT NOT NULL, familyId TEXT NOT NULL,
    qtyKg REAL NOT NULL, pricePerKg REAL NOT NULL, status TEXT NOT NULL, rating INTEGER
  );
`);

const j = (s: unknown) => (typeof s === 'string' ? JSON.parse(s) : undefined);

export const rowUser = (r: Record<string, unknown>): User => ({
  id: r.id as string, name: r.name as string, role: r.role as User['role'],
  village: (r.village as string) ?? undefined,
  community: (r.community as string) ?? undefined,
  villages: j(r.villages), communities: j(r.communities),
  feePerKg: (r.feePerKg as number) ?? undefined,
});
export const rowAlert = (r: Record<string, unknown>): HarvestAlert => ({
  id: r.id as string, farmerId: r.farmerId as string, crop: r.crop as string,
  variety: r.variety as string, process: r.process as HarvestAlert['process'],
  quantityKg: r.quantityKg as number, harvestDate: r.harvestDate as string,
  askingPricePerKg: r.askingPricePerKg as number,
  status: r.status as HarvestAlert['status'], grade: (r.grade as HarvestAlert['grade']) ?? undefined,
});
export const rowInterest = (r: Record<string, unknown>): Interest => ({
  id: r.id as string, alertId: r.alertId as string, familyId: r.familyId as string,
  qtyKg: r.qtyKg as number, status: r.status as Interest['status'],
});
export const rowOrder = (r: Record<string, unknown>): Order => ({
  id: r.id as string, alertId: r.alertId as string, farmerId: r.farmerId as string,
  familyId: r.familyId as string, qtyKg: r.qtyKg as number,
  pricePerKg: r.pricePerKg as number, status: r.status as Order['status'],
  rating: (r.rating as number) ?? undefined,
});

const all = <T>(sql: string, map: (r: Record<string, unknown>) => T, ...params: unknown[]) =>
  (db.prepare(sql).all(...params as never[]) as Record<string, unknown>[]).map(map);

const get = <T>(sql: string, map: (r: Record<string, unknown>) => T, ...params: unknown[]) => {
  const r = db.prepare(sql).get(...params as never[]) as Record<string, unknown> | undefined;
  return r ? map(r) : undefined;
};

export const getUser = (id: string) => get(`SELECT * FROM users WHERE id = ?`, rowUser, id);
export const getAlert = (id: string) => get(`SELECT * FROM alerts WHERE id = ?`, rowAlert, id);
export const getInterest = (id: string) => get(`SELECT * FROM interests WHERE id = ?`, rowInterest, id);
export const getOrder = (id: string) => get(`SELECT * FROM orders WHERE id = ?`, rowOrder, id);

export function snapshot(): AppState {
  return {
    users: all(`SELECT * FROM users`, rowUser),
    alerts: all(`SELECT * FROM alerts`, rowAlert),
    interests: all(`SELECT * FROM interests`, rowInterest),
    orders: all(`SELECT * FROM orders`, rowOrder),
  };
}

// Serialized writes: SQLite gives us atomic check-and-write for free.
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

const daysFromNow = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export function seed(force = false) {
  if (force) db.exec(`DELETE FROM orders; DELETE FROM interests; DELETE FROM alerts; DELETE FROM users;`);
  const n = (db.prepare(`SELECT COUNT(*) c FROM users`).get() as { c: number }).c;
  if (n > 0) return;

  const insUser = db.prepare(`INSERT INTO users VALUES (?,?,?,?,?,?,?,?)`);
  const insAlert = db.prepare(`INSERT INTO alerts VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const insInt = db.prepare(`INSERT INTO interests VALUES (?,?,?,?,?)`);
  const insOrd = db.prepare(`INSERT INTO orders VALUES (?,?,?,?,?,?,?,?)`);

  tx(() => {
    insUser.run('f1', 'Ramesh Kumar', 'farmer', 'Rampur', null, null, null, null);
    insUser.run('f2', 'Lakshmamma', 'farmer', 'Kondapur', null, null, null, null);
    insUser.run('u1', 'Priya', 'family', null, 'Greenwood Apartments', null, null, null);
    insUser.run('u2', 'Arun', 'family', null, 'Greenwood Apartments', null, null, null);
    insUser.run('u3', 'Meera', 'family', null, 'Lakeside Colony', null, null, null);
    insUser.run('c1', 'Suresh', 'coordinator', null, null,
      JSON.stringify(['Rampur', 'Kondapur']),
      JSON.stringify(['Greenwood Apartments', 'Lakeside Colony']), 2);

    insAlert.run('a1', 'f1', 'Paddy', 'Ponni', 'semi-organic', 2000, daysFromNow(3), 24, 'alert', null);
    insAlert.run('a3', 'f1', 'Groundnut', 'Kadiri-6', 'conventional', 400, daysFromNow(0), 62, 'harvested', null);
    insAlert.run('a2', 'f2', 'Rice', 'Sona Masoori', 'organic', 800, daysFromNow(0), 32, 'graded', 'A');

    insInt.run('i1', 'a1', 'u1', 15, 'interested');
    insInt.run('i2', 'a1', 'u2', 25, 'interested');

    insOrd.run('o1', 'a2', 'f2', 'u3', 20, 32, 'delivered', 5);
    insOrd.run('o2', 'a2', 'f2', 'u2', 10, 32, 'placed', null);
  });
}
