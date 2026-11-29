import { useState } from 'react';
import type { HarvestAlert, User } from '../types';
import type { Ctx } from '../App';
import { daysUntil, lotTitle } from '../store';

function QtyForm({ label, onGo }: { label: string; onGo: (qty: number) => Promise<unknown> }) {
  const [qty, setQty] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form className="inline" onSubmit={async e => {
      e.preventDefault();
      const q = Number(qty);
      if (!(q > 0) || busy) return;
      setBusy(true);
      setError('');
      try {
        await onGo(q);
        setQty('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'failed');
      } finally {
        setBusy(false);
      }
    }}>
      <div className="field"><label>Qty (kg)</label>
        <input className="num" type="number" min="1" value={qty} onChange={e => setQty(e.target.value)} />
      </div>
      <button className="btn sm" type="submit" disabled={busy}>{busy ? '…' : label}</button>
      {error && <span className="meta" style={{ color: 'var(--red)' }}>{error}</span>}
    </form>
  );
}

export default function FamilyView({ ctx, user: family }: { ctx: Ctx; user: User }) {
  const { state } = ctx;
  const [error, setError] = useState('');
  const run = (p: Promise<unknown>) => { setError(''); p.catch(e => setError(e instanceof Error ? e.message : 'failed')); };

  const upcoming = state.alerts.filter(a => a.status === 'alert').sort((a, b) => a.harvestDate.localeCompare(b.harvestDate));
  const ready = state.alerts.filter(a => a.status === 'graded');
  const myInterests = state.interests.filter(i => i.familyId === family.id && i.status === 'interested');
  const myOrders = state.orders.filter(o => o.familyId === family.id);

  const farmLine = (a: HarvestAlert) => {
    const f = ctx.farmerById(a.farmerId);
    return `${f?.name} · ${f?.village}`;
  };

  return (
    <>
      <h2>Upcoming harvests — mark interest</h2>
      <div className="note" style={{ marginBottom: 12 }}>
        No payment now. On harvest day, the platform team inspects quality at the field —
        you may join the visit. Order only what you saw and liked.
      </div>
      {error && <div className="card meta" style={{ color: 'var(--red)' }}>{error}</div>}
      {upcoming.length === 0 && <div className="empty">No upcoming harvests right now.</div>}
      {upcoming.map(a => {
        const mine = myInterests.find(i => i.alertId === a.id);
        return (
          <div className="card" key={a.id}>
            <div className="farm-line">{farmLine(a)}</div>
            <div className="row">
              <h3>{lotTitle(a)}</h3>
              <span className="badge b-process">{a.process}</span>
              <span className="spacer" />
              <span className="price">₹{a.askingPricePerKg}<small>/kg</small></span>
            </div>
            <div className="meta">
              <span>Harvest in {daysUntil(a.harvestDate)} days ({a.harvestDate})</span>
              <span>Est. qty: {a.quantityKg} kg</span>
              <span>{ctx.demandKg(a.id)} kg already requested</span>
            </div>
            {mine ? (
              <div className="row">
                <span className="signal">You're interested in {mine.qtyKg} kg</span>
                <button className="btn warn sm" onClick={() => run(ctx.withdrawInterest(mine.id))}>Withdraw</button>
              </div>
            ) : (
              <QtyForm label="I'm interested" onGo={q => ctx.addInterest(a.id, q)} />
            )}
          </div>
        );
      })}

      <h2>Ready now — graded on harvest day</h2>
      {ready.length === 0 && <div className="empty">Nothing graded yet.</div>}
      {ready.map(a => {
        const remaining = ctx.remainingKg(a);
        return (
          <div className="card" key={a.id}>
            <div className="farm-line">{farmLine(a)}</div>
            <div className="row">
              <h3>{lotTitle(a)}</h3>
              <span className="badge b-process">{a.process}</span>
              <span className="badge b-grade">Grade {a.grade}</span>
              <span className="spacer" />
              <span className="price">₹{a.askingPricePerKg}<small>/kg</small></span>
            </div>
            <div className="meta">
              <span>Inspected at the field on harvest day</span>
              <span>{remaining} kg remaining</span>
            </div>
            {remaining > 0
              ? <QtyForm label="Order now" onGo={q => ctx.placeOrder(a.id, q)} />
              : <span className="badge b-harvested">sold out</span>}
          </div>
        );
      })}

      <h2>Your orders</h2>
      {myOrders.length === 0 && <div className="empty">No orders yet.</div>}
      {myOrders.map(o => {
        const a = state.alerts.find(x => x.id === o.alertId);
        const f = ctx.farmerById(o.farmerId);
        return (
          <div className="card" key={o.id}>
            <div className="row">
              <span className="who">{o.qtyKg} kg {a ? lotTitle(a) : 'produce'}</span>
              <span className="from">from {f?.name}, {f?.village}</span>
              {a?.grade && <span className="badge b-grade">Grade {a.grade}</span>}
              <span className={`badge b-${o.status}`}>{o.status}</span>
              <span className="spacer" />
              <span className="price">₹{o.qtyKg * o.pricePerKg}</span>
            </div>
            {o.status === 'delivered' && (
              <div className="row" style={{ marginTop: 8 }}>
                <span className="meta">Rate {f?.name}'s produce:</span>
                <span className="stars">
                  {[1, 2, 3, 4, 5].map(n => (
                    <button key={n} className={o.rating && n <= o.rating ? 'on' : ''}
                      onClick={() => run(ctx.rateOrder(o.id, n))}>★</button>
                  ))}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
