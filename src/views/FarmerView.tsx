import { useState } from 'react';
import type { Process, User } from '../types';
import type { Ctx } from '../App';
import { daysUntil, lotTitle } from '../store';

export default function FarmerView({ ctx, user: farmer }: { ctx: Ctx; user: User }) {
  const [form, setForm] = useState({
    crop: '', variety: '', process: 'semi-organic' as Process,
    quantityKg: '', harvestDate: '', askingPricePerKg: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = (p: Promise<unknown>) => { setError(''); p.catch(e => setError(e instanceof Error ? e.message : 'failed')); };

  const myAlerts = ctx.state.alerts
    .filter(a => a.farmerId === farmer.id)
    .sort((a, b) => a.harvestDate.localeCompare(b.harvestDate));
  const rating = ctx.farmerRating(farmer.id);
  const deliveredKg = ctx.state.orders
    .filter(o => o.farmerId === farmer.id && o.status === 'delivered')
    .reduce((s, o) => s + o.qtyKg, 0);

  const submit = async () => {
    const qty = Number(form.quantityKg);
    const price = Number(form.askingPricePerKg);
    if (!form.crop.trim() || !form.variety.trim() || !form.harvestDate || !(qty > 0) || !(price > 0)) {
      setError('Fill all fields with valid values.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await ctx.addAlert({
        crop: form.crop.trim(), variety: form.variety.trim(), process: form.process,
        quantityKg: qty, harvestDate: form.harvestDate, askingPricePerKg: price,
      });
      setForm({ crop: '', variety: '', process: 'semi-organic', quantityKg: '', harvestDate: '', askingPricePerKg: '' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, node: React.ReactNode) => (
    <div className="field"><label>{label}</label>{node}</div>
  );

  return (
    <>
      <h2>Your farm profile</h2>
      <div className="card">
        <div className="row">
          <h3>{farmer.name}</h3>
          <span className="meta">{farmer.village}</span>
          <span className="spacer" />
          {rating !== null && <span className="stars"><span className="readonly">★ {rating.toFixed(1)}</span></span>}
        </div>
        <div className="meta">
          <span>{deliveredKg} kg delivered through ApnaKisan</span>
          <span>Your name travels with every lot — your brand builds trust and repeat demand.</span>
        </div>
      </div>

      <h2>Post a harvest alert</h2>
      <div className="card">
        <div className="note">Post a few days before harvest. Family pools get notified and mark interest —
          you see the demand before you cut a single crop. No payment is taken.</div>
        <form className="inline" onSubmit={e => { e.preventDefault(); void submit(); }}>
          {field('Crop', <input value={form.crop} placeholder="Paddy" onChange={e => setForm({ ...form, crop: e.target.value })} />)}
          {field('Variety', <input value={form.variety} placeholder="Ponni" onChange={e => setForm({ ...form, variety: e.target.value })} />)}
          {field('Process', (
            <select value={form.process} onChange={e => setForm({ ...form, process: e.target.value as Process })}>
              <option value="organic">Organic</option>
              <option value="semi-organic">Semi-organic</option>
              <option value="conventional">Conventional</option>
            </select>
          ))}
          {field('Est. qty (kg)', <input className="num" type="number" min="1" value={form.quantityKg} onChange={e => setForm({ ...form, quantityKg: e.target.value })} />)}
          {field('Harvest date', <input type="date" value={form.harvestDate} onChange={e => setForm({ ...form, harvestDate: e.target.value })} />)}
          {field('Price ₹/kg', <input className="num" type="number" min="1" value={form.askingPricePerKg} onChange={e => setForm({ ...form, askingPricePerKg: e.target.value })} />)}
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Posting…' : 'Post alert'}</button>
        </form>
        {error && <div className="meta" style={{ color: 'var(--red)' }}>{error}</div>}
      </div>

      <h2>Your alerts</h2>
      {myAlerts.length === 0 && <div className="empty">No alerts yet — post your first harvest above.</div>}
      {myAlerts.map(a => {
        const demand = ctx.demandKg(a.id);
        const nFamilies = ctx.state.interests.filter(i => i.alertId === a.id && i.status === 'interested').length;
        const remaining = ctx.remainingKg(a);
        return (
          <div className="card" key={a.id}>
            <div className="row">
              <h3>{lotTitle(a)}</h3>
              <span className="badge b-process">{a.process}</span>
              <span className={`badge b-${a.status}`}>
                {a.status === 'alert' ? 'posted' : a.status}
                {a.status === 'graded' && a.grade ? ` · Grade ${a.grade}` : ''}
              </span>
              <span className="spacer" />
              <span className="price">₹{a.askingPricePerKg}<small>/kg</small></span>
            </div>
            <div className="meta">
              <span>Harvest: {a.harvestDate} ({daysUntil(a.harvestDate) >= 0 ? `in ${daysUntil(a.harvestDate)}d` : 'done'})</span>
              <span>Est. qty: {a.quantityKg} kg</span>
              {a.status === 'graded' && <span>Remaining: {remaining} kg</span>}
            </div>
            <div className="row">
              {a.status === 'alert' && (
                <>
                  <span className="signal">
                    {demand > 0 ? `${demand} kg interest from ${nFamilies} famil${nFamilies === 1 ? 'y' : 'ies'}` : 'No interest yet'}
                  </span>
                  <span className="spacer" />
                  <button className="btn sm" onClick={() => run(ctx.markHarvested(a.id))}>Mark harvested</button>
                </>
              )}
              {a.status === 'harvested' && (
                <span className="note">Harvest day — your cluster coordinator will visit the field, inspect quality and assign the grade.</span>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}
