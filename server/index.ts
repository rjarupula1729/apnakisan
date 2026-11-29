import express from 'express';
import type { Request, Response } from 'express';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import crypto from 'node:crypto';
import { db, seed, snapshot, tx, getUser, getAlert, getInterest, getOrder,
  rowAlert, rowInterest, rowOrder } from './db.ts';
import type { Grade, User } from '../src/types.ts';

const uid = () => crypto.randomBytes(4).toString('hex');
const PORT = 3001;

seed();

const app = express();
app.use(express.json());
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const broadcast = (msg: object) => {
  const s = JSON.stringify(msg);
  for (const c of wss.clients) if (c.readyState === 1) c.send(s);
};
wss.on('connection', ws => {
  ws.send(JSON.stringify({ type: 'snapshot', state: snapshot() }));
});

class Http extends Error {
  status: number;
  extra?: object;
  constructor(status: number, message: string, extra?: object) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Actor identity: demo-auth via header; a real deployment swaps this for JWT/session.
const actor = (req: Request, role?: User['role']): User => {
  const u = getUser(String(req.headers['x-user-id'] ?? ''));
  if (!u) throw new Http(401, 'unknown user');
  if (role && u.role !== role) throw new Http(403, `requires ${role} role`);
  return u;
};

const h = (fn: (req: Request, res: Response) => void) => (req: Request, res: Response) => {
  try {
    fn(req, res);
  } catch (e) {
    if (e instanceof Http) res.status(e.status).json({ error: e.message, ...(e.extra ?? {}) });
    else {
      console.error(e);
      res.status(500).json({ error: 'internal error' });
    }
  }
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

app.get('/api/state', (_req, res) => res.json(snapshot()));

app.post('/api/reset', (_req, res) => {
  seed(true);
  const state = snapshot();
  broadcast({ type: 'snapshot', state });
  res.json(state);
});

// ---- Farmer ----

app.post('/api/alerts', h((req, res) => {
  const me = actor(req, 'farmer');
  const { crop, variety, process, harvestDate } = req.body ?? {};
  const quantityKg = num(req.body?.quantityKg);
  const askingPricePerKg = num(req.body?.askingPricePerKg);
  if (!crop?.trim() || !variety?.trim() || !harvestDate || !(quantityKg > 0) || !(askingPricePerKg > 0))
    throw new Http(400, 'missing or invalid fields');
  if (!['organic', 'semi-organic', 'conventional'].includes(process))
    throw new Http(400, 'invalid process');

  const alert = tx(() => {
    const id = uid();
    db.prepare(`INSERT INTO alerts VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(id, me.id, crop.trim(), variety.trim(), process, quantityKg, harvestDate,
        askingPricePerKg, 'alert', null);
    return getAlert(id)!;
  });
  broadcast({ type: 'upsert', table: 'alerts', row: alert });
  res.status(201).json(alert);
}));

// State machine: only 'alert' -> 'harvested', and only by the owning farmer.
app.post('/api/alerts/:id/harvest', h((req, res) => {
  const me = actor(req, 'farmer');
  const alert = tx(() => {
    const a = getAlert(req.params.id);
    if (!a) throw new Http(404, 'alert not found');
    if (a.farmerId !== me.id) throw new Http(403, 'not your lot');
    if (a.status !== 'alert') throw new Http(409, `cannot harvest: lot is ${a.status}`);
    db.prepare(`UPDATE alerts SET status = 'harvested' WHERE id = ?`).run(a.id);
    return getAlert(a.id)!;
  });
  broadcast({ type: 'upsert', table: 'alerts', row: alert });
  res.json(alert);
}));

// ---- Coordinator ----

// Only 'harvested' -> 'graded', only by the coordinator whose cluster covers the village.
app.post('/api/alerts/:id/grade', h((req, res) => {
  const me = actor(req, 'coordinator');
  const grade = req.body?.grade as Grade;
  if (!['A', 'B', 'C'].includes(grade)) throw new Http(400, 'grade must be A, B or C');
  const alert = tx(() => {
    const a = getAlert(req.params.id);
    if (!a) throw new Http(404, 'alert not found');
    const farmer = getUser(a.farmerId)!;
    if (!farmer.village || !(me.villages ?? []).includes(farmer.village))
      throw new Http(403, 'outside your cluster');
    if (a.status !== 'harvested') throw new Http(409, `cannot grade: lot is ${a.status}`);
    db.prepare(`UPDATE alerts SET status = 'graded', grade = ? WHERE id = ?`).run(grade, a.id);
    return getAlert(a.id)!;
  });
  broadcast({ type: 'upsert', table: 'alerts', row: alert });
  res.json(alert);
}));

// ---- Family ----

// Interest is a demand signal — over-interest is allowed by design.
app.post('/api/alerts/:id/interest', h((req, res) => {
  const me = actor(req, 'family');
  const qtyKg = num(req.body?.qtyKg);
  if (!(qtyKg > 0)) throw new Http(400, 'qtyKg must be positive');
  const interest = tx(() => {
    const a = getAlert(req.params.id);
    if (!a) throw new Http(404, 'alert not found');
    if (a.status !== 'alert') throw new Http(409, `cannot mark interest: lot is ${a.status}`);
    const existing = db.prepare(
      `SELECT id FROM interests WHERE alertId = ? AND familyId = ? AND status = 'interested'`
    ).get(a.id, me.id);
    if (existing) throw new Http(409, 'interest already registered');
    const id = uid();
    db.prepare(`INSERT INTO interests VALUES (?,?,?,?,?)`).run(id, a.id, me.id, qtyKg, 'interested');
    return getInterest(id)!;
  });
  broadcast({ type: 'upsert', table: 'interests', row: interest });
  res.status(201).json(interest);
}));

app.post('/api/interests/:id/withdraw', h((req, res) => {
  const me = actor(req, 'family');
  const interest = tx(() => {
    const i = getInterest(req.params.id);
    if (!i) throw new Http(404, 'interest not found');
    if (i.familyId !== me.id) throw new Http(403, 'not yours');
    if (i.status !== 'interested') throw new Http(409, `cannot withdraw: ${i.status}`);
    db.prepare(`UPDATE interests SET status = 'withdrawn' WHERE id = ?`).run(i.id);
    return getInterest(i.id)!;
  });
  broadcast({ type: 'upsert', table: 'interests', row: interest });
  res.json(interest);
}));

// The core race: two families ordering against the same remaining kg.
// Solved atomically — remaining is computed and consumed inside one transaction.
app.post('/api/alerts/:id/orders', h((req, res) => {
  const me = actor(req, 'family');
  const qtyKg = num(req.body?.qtyKg);
  if (!(qtyKg > 0)) throw new Http(400, 'qtyKg must be positive');
  const order = tx(() => {
    const a = getAlert(req.params.id);
    if (!a) throw new Http(404, 'alert not found');
    if (a.status !== 'graded') throw new Http(409, `cannot order: lot is ${a.status}`);
    const { s } = db.prepare(
      `SELECT COALESCE(SUM(qtyKg),0) s FROM orders WHERE alertId = ?`).get(a.id) as { s: number };
    const remaining = a.quantityKg - s;
    if (qtyKg > remaining)
      throw new Http(409, `only ${remaining} kg left`, { remainingKg: remaining });
    const id = uid();
    db.prepare(`INSERT INTO orders VALUES (?,?,?,?,?,?,?,?)`)
      .run(id, a.id, a.farmerId, me.id, qtyKg, a.askingPricePerKg, 'placed', null);
    db.prepare(
      `UPDATE interests SET status = 'ordered'
       WHERE alertId = ? AND familyId = ? AND status = 'interested'`).run(a.id, me.id);
    return getOrder(id)!;
  });
  broadcast({ type: 'upsert', table: 'orders', row: order });
  res.status(201).json(order);
}));

app.post('/api/orders/:id/deliver', h((req, res) => {
  const me = actor(req, 'coordinator');
  const order = tx(() => {
    const o = getOrder(req.params.id);
    if (!o) throw new Http(404, 'order not found');
    const fam = getUser(o.familyId)!;
    if (!fam.community || !(me.communities ?? []).includes(fam.community))
      throw new Http(403, 'outside your cluster');
    if (o.status !== 'placed') throw new Http(409, `cannot deliver: order is ${o.status}`);
    db.prepare(`UPDATE orders SET status = 'delivered' WHERE id = ?`).run(o.id);
    return getOrder(o.id)!;
  });
  broadcast({ type: 'upsert', table: 'orders', row: order });
  res.json(order);
}));

app.post('/api/orders/:id/rate', h((req, res) => {
  const me = actor(req, 'family');
  const rating = num(req.body?.rating);
  if (!(rating >= 1 && rating <= 5)) throw new Http(400, 'rating must be 1-5');
  const order = tx(() => {
    const o = getOrder(req.params.id);
    if (!o) throw new Http(404, 'order not found');
    if (o.familyId !== me.id) throw new Http(403, 'not your order');
    if (o.status !== 'delivered') throw new Http(409, 'rate after delivery');
    db.prepare(`UPDATE orders SET rating = ? WHERE id = ?`).run(rating, o.id);
    return getOrder(o.id)!;
  });
  broadcast({ type: 'upsert', table: 'orders', row: order });
  res.json(order);
}));

server.listen(PORT, () => console.log(`ApnaKisan API on http://localhost:${PORT}`));
