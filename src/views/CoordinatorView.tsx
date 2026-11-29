import { useState } from 'react';
import type { Grade, User } from '../types';
import type { Ctx } from '../App';
import { lotTitle } from '../store';

export default function CoordinatorView({ ctx, user: coordinator }: { ctx: Ctx; user: User }) {
  const { state } = ctx;
  const [error, setError] = useState('');
  const run = (p: Promise<unknown>) => { setError(''); p.catch(e => setError(e instanceof Error ? e.message : 'failed')); };

  const villages = coordinator.villages ?? [];
  const communities = coordinator.communities ?? [];
  const feePerKg = coordinator.feePerKg ?? 0;
  const inVillage = (farmerId: string) => {
    const f = ctx.farmerById(farmerId);
    return !!f?.village && villages.includes(f.village);
  };
  const inCommunity = (familyId: string) => {
    const u = ctx.familyById(familyId);
    return !!u?.community && communities.includes(u.community);
  };

  const gradeQueue = state.alerts.filter(a => a.status === 'harvested' && inVillage(a.farmerId));
  const myOrders = state.orders.filter(o => inCommunity(o.familyId) && inVillage(o.farmerId));
  const deliveredKg = myOrders.filter(o => o.status === 'delivered').reduce((s, o) => s + o.qtyKg, 0);

  const byCommunity = new Map<string, typeof myOrders>();
  for (const o of myOrders) {
    const c = ctx.familyById(o.familyId)?.community;
    if (c) byCommunity.set(c, [...(byCommunity.get(c) ?? []), o]);
  }

  return (
    <>
      <h2>Your cluster</h2>
      <div className="card">
        <div className="row">
          <h3>{coordinator.name}</h3>
          <span className="spacer" />
          <span className="signal">₹{feePerKg}/kg · {deliveredKg} kg delivered · est. ₹{deliveredKg * feePerKg}</span>
        </div>
        <div className="meta">
          <span>Villages: {villages.join(', ')}</span>
          <span>Communities: {communities.join(', ')}</span>
        </div>
        <div className="note">You coordinate between farmers and families in this cluster — field grading on
          harvest day, then pooled delivery runs to each community.</div>
      </div>

      {error && <div className="card meta" style={{ color: 'var(--red)' }}>{error}</div>}

      <h2>Harvest-day grading queue</h2>
      {gradeQueue.length === 0 && <div className="empty">No lots waiting for grading.</div>}
      {gradeQueue.map(a => {
        const f = ctx.farmerById(a.farmerId)!;
        return (
          <div className="card" key={a.id}>
            <div className="farm-line">{f.name} · {f.village}</div>
            <div className="row">
              <h3>{lotTitle(a)}</h3>
              <span className="badge b-process">{a.process}</span>
              <span className="badge b-harvested">harvested</span>
              <span className="spacer" />
              <span className="price">₹{a.askingPricePerKg}<small>/kg</small></span>
            </div>
            <div className="meta">
              <span>Est. {a.quantityKg} kg</span>
              <span>{ctx.demandKg(a.id)} kg pre-registered interest</span>
            </div>
            <div className="row">
              <span className="meta">Inspect at the field, then grade:</span>
              {(['A', 'B', 'C'] as Grade[]).map(g => (
                <button key={g} className="btn ghost sm" onClick={() => run(ctx.gradeAlert(a.id, g))}>Grade {g}</button>
              ))}
            </div>
          </div>
        );
      })}

      <h2>Pooled deliveries — lots keep the farmer's name</h2>
      {byCommunity.size === 0 && <div className="empty">No orders in your cluster yet.</div>}
      {[...byCommunity.entries()].map(([community, orders]) => (
        <div className="card" key={community}>
          <div className="row"><h3>Drop point: {community}</h3><span className="meta">one shared run</span></div>
          {orders.map(o => {
            const a = state.alerts.find(x => x.id === o.alertId);
            const f = ctx.farmerById(o.farmerId)!;
            const u = ctx.familyById(o.familyId)!;
            return (
              <div className="order-line" key={o.id}>
                <span className="who">{u.name}</span>
                <span>{o.qtyKg} kg {a ? lotTitle(a) : ''}</span>
                {a?.grade && <span className="badge b-grade">Grade {a.grade}</span>}
                <span className="from">← {f.name}, {f.village}</span>
                <span className={`badge b-${o.status}`}>{o.status}</span>
                <span className="spacer" />
                {o.status === 'placed' && (
                  <button className="btn sm" onClick={() => run(ctx.markDelivered(o.id))}>Mark delivered</button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}
