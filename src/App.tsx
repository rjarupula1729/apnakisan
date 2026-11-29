import { useEffect, useMemo, useState } from 'react';
import type { AppState, Grade, HarvestAlert, Role, User } from './types';
import { loadState, resetState, saveState, uid } from './store';
import FarmerView from './views/FarmerView';
import FamilyView from './views/FamilyView';
import CoordinatorView from './views/CoordinatorView';

export interface Ctx {
  state: AppState;
  farmerById: (id: string) => User | undefined;
  familyById: (id: string) => User | undefined;
  demandKg: (alertId: string) => number;
  orderedKg: (alertId: string) => number;
  remainingKg: (a: HarvestAlert) => number;
  farmerRating: (farmerId: string) => number | null;
  addAlert: (farmerId: string, data: Omit<HarvestAlert, 'id' | 'farmerId' | 'status'>) => void;
  markHarvested: (alertId: string) => void;
  gradeAlert: (alertId: string, grade: Grade) => void;
  addInterest: (alertId: string, familyId: string, qtyKg: number) => void;
  withdrawInterest: (interestId: string) => void;
  placeOrder: (alertId: string, familyId: string, qtyKg: number) => void;
  markDelivered: (orderId: string) => void;
  rateOrder: (orderId: string, rating: number) => void;
}

const roleLabel = (u: User) =>
  u.role === 'farmer' ? `Farmer · ${u.village}`
    : u.role === 'family' ? `Family · ${u.community}`
    : 'Coordinator';

export default function App() {
  const [state, setState] = useState<AppState>(loadState);
  const [userId, setUserId] = useState('u1');

  useEffect(() => { saveState(state); }, [state]);

  const ctx: Ctx = useMemo(() => {
    const farmerById = (id: string) => state.users.find(u => u.id === id && u.role === 'farmer');
    const familyById = (id: string) => state.users.find(u => u.id === id && u.role === 'family');
    const demandKg = (alertId: string) =>
      state.interests.filter(i => i.alertId === alertId && i.status === 'interested')
        .reduce((s, i) => s + i.qtyKg, 0);
    const orderedKg = (alertId: string) =>
      state.orders.filter(o => o.alertId === alertId).reduce((s, o) => s + o.qtyKg, 0);
    const remainingKg = (a: HarvestAlert) => Math.max(0, a.quantityKg - orderedKg(a.id));
    const farmerRating = (farmerId: string) => {
      const rated = state.orders.filter(o => o.farmerId === farmerId && o.rating);
      return rated.length ? rated.reduce((s, o) => s + (o.rating ?? 0), 0) / rated.length : null;
    };
    const update = (fn: (s: AppState) => AppState) => setState(prev => fn(prev));

    return {
      state, farmerById, familyById, demandKg, orderedKg, remainingKg, farmerRating,
      addAlert: (farmerId, data) => update(s => ({
        ...s, alerts: [...s.alerts, { ...data, id: uid(), farmerId, status: 'alert' as const }],
      })),
      markHarvested: alertId => update(s => ({
        ...s, alerts: s.alerts.map(a => a.id === alertId ? { ...a, status: 'harvested' as const } : a),
      })),
      gradeAlert: (alertId, grade) => update(s => ({
        ...s, alerts: s.alerts.map(a => a.id === alertId ? { ...a, status: 'graded' as const, grade } : a),
      })),
      addInterest: (alertId, familyId, qtyKg) => update(s => ({
        ...s, interests: [...s.interests, { id: uid(), alertId, familyId, qtyKg, status: 'interested' as const }],
      })),
      withdrawInterest: id => update(s => ({
        ...s, interests: s.interests.map(i => i.id === id ? { ...i, status: 'withdrawn' as const } : i),
      })),
      placeOrder: (alertId, familyId, qtyKg) => update(s => {
        const a = s.alerts.find(x => x.id === alertId);
        if (!a) return s;
        return {
          ...s,
          orders: [...s.orders, {
            id: uid(), alertId, farmerId: a.farmerId, familyId,
            qtyKg, pricePerKg: a.askingPricePerKg, status: 'placed' as const,
          }],
          interests: s.interests.map(i =>
            i.alertId === alertId && i.familyId === familyId && i.status === 'interested'
              ? { ...i, status: 'ordered' as const } : i),
        };
      }),
      markDelivered: orderId => update(s => ({
        ...s, orders: s.orders.map(o => o.id === orderId ? { ...o, status: 'delivered' as const } : o),
      })),
      rateOrder: (orderId, rating) => update(s => ({
        ...s, orders: s.orders.map(o => o.id === orderId ? { ...o, rating } : o),
      })),
    };
  }, [state]);

  const user = state.users.find(u => u.id === userId) ?? state.users[0];
  const byRole = (role: Role) => state.users.filter(u => u.role === role);

  return (
    <>
      <header className="top">
        <span className="brand">ApnaKisan</span>
        <span className="tag">from the field to your family</span>
        <label style={{ fontSize: 13 }}>Signed in as</label>
        <select value={user.id} onChange={e => setUserId(e.target.value)}>
          <optgroup label="Families">
            {byRole('family').map(u => <option key={u.id} value={u.id}>{u.name} — {u.community}</option>)}
          </optgroup>
          <optgroup label="Farmers">
            {byRole('farmer').map(u => <option key={u.id} value={u.id}>{u.name} — {u.village}</option>)}
          </optgroup>
          <optgroup label="Coordinators">
            {byRole('coordinator').map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </optgroup>
        </select>
        <span className="badge b-graded">{roleLabel(user)}</span>
        <button className="reset" onClick={resetState}>Reset demo</button>
      </header>
      <main>
        {user.role === 'farmer' && <FarmerView ctx={ctx} user={user} />}
        {user.role === 'family' && <FamilyView ctx={ctx} user={user} />}
        {user.role === 'coordinator' && <CoordinatorView ctx={ctx} user={user} />}
      </main>
    </>
  );
}
