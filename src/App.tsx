import { useEffect, useMemo, useState } from 'react';
import type { AppState, Grade, HarvestAlert, Role, User } from './types';
import { api, connectWS, setCurrentUser } from './client';
import type { ServerMsg } from './client';
import { demo } from './demo';
import FarmerView from './views/FarmerView';
import FamilyView from './views/FamilyView';
import CoordinatorView from './views/CoordinatorView';

// Static builds (GitHub Pages) run the backend in-browser; dev builds use the real API server.
const DEMO = import.meta.env.VITE_DEMO === '1';

// All actions go through the server; state updates arrive via WS deltas.
// The server is authoritative — the client never writes local state directly.
export interface Ctx {
  state: AppState;
  farmerById: (id: string) => User | undefined;
  familyById: (id: string) => User | undefined;
  demandKg: (alertId: string) => number;
  orderedKg: (alertId: string) => number;
  remainingKg: (a: HarvestAlert) => number;
  farmerRating: (farmerId: string) => number | null;
  addAlert: (data: Parameters<typeof api.addAlert>[0]) => Promise<unknown>;
  markHarvested: (alertId: string) => Promise<unknown>;
  gradeAlert: (alertId: string, grade: Grade) => Promise<unknown>;
  addInterest: (alertId: string, qtyKg: number) => Promise<unknown>;
  withdrawInterest: (interestId: string) => Promise<unknown>;
  placeOrder: (alertId: string, qtyKg: number) => Promise<unknown>;
  markDelivered: (orderId: string) => Promise<unknown>;
  rateOrder: (orderId: string, rating: number) => Promise<unknown>;
}

const empty: AppState = { users: [], alerts: [], interests: [], orders: [] };

const upsert = <T extends { id: string }>(arr: T[], row: T) => {
  const i = arr.findIndex(x => x.id === row.id);
  return i >= 0 ? arr.map((x, j) => (j === i ? row : x)) : [...arr, row];
};

const roleLabel = (u: User) =>
  u.role === 'farmer' ? `Farmer · ${u.village}`
    : u.role === 'family' ? `Family · ${u.community}`
    : 'Coordinator';

export default function App() {
  const [state, setState] = useState<AppState>(empty);
  const [userId, setUserId] = useState('u1');
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (DEMO) {
      setConnected(true);
      return demo.subscribe(setState);
    }
    api.state().then(setState).catch(() => {});
    return connectWS((m: ServerMsg) => {
      setState(s => {
        if (m.type === 'snapshot') return m.state;
        return { ...s, [m.table]: upsert(s[m.table] as never[], m.row as never) };
      });
    }, setConnected);
  }, []);

  const user = state.users.find(u => u.id === userId) ?? state.users[0];
  useEffect(() => {
    if (!user) return;
    if (DEMO) demo.setUser(user.id);
    else setCurrentUser(user.id);
  }, [user]);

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
    return {
      state, farmerById, familyById, demandKg, orderedKg, remainingKg, farmerRating,
      addAlert: DEMO ? demo.addAlert : api.addAlert,
      markHarvested: DEMO ? demo.markHarvested : api.markHarvested,
      gradeAlert: DEMO ? demo.gradeAlert : api.gradeAlert,
      addInterest: DEMO ? demo.addInterest : api.addInterest,
      withdrawInterest: DEMO ? demo.withdrawInterest : api.withdrawInterest,
      placeOrder: DEMO ? demo.placeOrder : api.placeOrder,
      markDelivered: DEMO ? demo.markDelivered : api.markDelivered,
      rateOrder: DEMO ? demo.rateOrder : api.rateOrder,
    };
  }, [state]);

  if (!user) return <main><div className="empty">Connecting to ApnaKisan server…</div></main>;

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
        <span className={`conn ${connected ? 'on' : 'off'}`} title={connected ? 'live' : 'offline'} />
        {DEMO && <span className="badge b-harvested">static demo</span>}
        <button className="reset" onClick={() => DEMO ? demo.reset() : api.reset()}>Reset demo</button>
      </header>
      <main>
        {user.role === 'farmer' && <FarmerView ctx={ctx} user={user} />}
        {user.role === 'family' && <FamilyView ctx={ctx} user={user} />}
        {user.role === 'coordinator' && <CoordinatorView ctx={ctx} user={user} />}
      </main>
      <footer className="appfoot">ApnaKisan · © 2026 MaanukotaGenNext · free to use</footer>
    </>
  );
}
