// In-browser backend for the static demo build (GitHub Pages has no server).
// Mirrors server/index.ts semantics: same validation, same state machine,
// same conflict rules — single-threaded so writes are naturally serialized.
// Cross-tab sync via BroadcastChannel; persistence via localStorage.
import type { AppState, Grade, HarvestAlert } from './types';
import { loadState, saveState, seedState, uid } from './store';

let state: AppState = loadState();
let currentUser = 'u1';
export const setDemoUser = (id: string) => { currentUser = id; };

const bc = 'BroadcastChannel' in window ? new BroadcastChannel('apnakisan') : null;
const listeners = new Set<(s: AppState) => void>();
const emit = () => {
  saveState(state);
  bc?.postMessage(state);
  listeners.forEach(l => l(state));
};
if (bc) bc.onmessage = e => { state = e.data as AppState; listeners.forEach(l => l(state)); };

export const subscribe = (l: (s: AppState) => void) => {
  listeners.add(l);
  l(state);
  return () => listeners.delete(l);
};

const fail = (msg: string, extra?: Record<string, unknown>): never => {
  const e = new Error(extra?.remainingKg !== undefined ? `${msg} — refreshed` : msg);
  Object.assign(e, extra ?? {});
  throw e;
};

const me = () => state.users.find(x => x.id === currentUser) ?? fail('unknown user');
const need = (role: string) => {
  const u = me();
  if (u.role !== role) fail(`requires ${role} role`);
  return u;
};
const alert = (id: string) => state.alerts.find(a => a.id === id) ?? fail('alert not found');

const ok = <T>(v: T): Promise<T> => { emit(); return Promise.resolve(v); };

export const demo = {
  setUser: setDemoUser,
  subscribe,

  reset() {
    state = seedState();
    return ok(state);
  },

  addAlert(d: Omit<HarvestAlert, 'id' | 'farmerId' | 'status'>) {
    const u = need('farmer');
    if (!d.crop.trim() || !d.variety.trim() || !d.harvestDate || !(d.quantityKg > 0) || !(d.askingPricePerKg > 0))
      fail('missing or invalid fields');
    const a: HarvestAlert = { ...d, id: uid(), farmerId: u.id, status: 'alert' };
    state = { ...state, alerts: [...state.alerts, a] };
    return ok(a);
  },

  markHarvested(alertId: string) {
    const u = need('farmer');
    const a = alert(alertId);
    if (a.farmerId !== u.id) fail('not your lot');
    if (a.status !== 'alert') fail(`cannot harvest: lot is ${a.status}`);
    state = { ...state, alerts: state.alerts.map(x => x.id === alertId ? { ...x, status: 'harvested' as const } : x) };
    return ok(a);
  },

  gradeAlert(alertId: string, grade: Grade) {
    const u = need('coordinator');
    const a = alert(alertId);
    const f = state.users.find(x => x.id === a.farmerId);
    if (!f?.village || !(u.villages ?? []).includes(f.village)) fail('outside your cluster');
    if (a.status !== 'harvested') fail(`cannot grade: lot is ${a.status}`);
    state = { ...state, alerts: state.alerts.map(x => x.id === alertId ? { ...x, status: 'graded' as const, grade } : x) };
    return ok(a);
  },

  addInterest(alertId: string, qtyKg: number) {
    const u = need('family');
    const a = alert(alertId);
    if (!(qtyKg > 0)) fail('qtyKg must be positive');
    if (a.status !== 'alert') fail(`cannot mark interest: lot is ${a.status}`);
    if (state.interests.some(i => i.alertId === alertId && i.familyId === u.id && i.status === 'interested'))
      fail('interest already registered');
    const i = { id: uid(), alertId, familyId: u.id, qtyKg, status: 'interested' as const };
    state = { ...state, interests: [...state.interests, i] };
    return ok(i);
  },

  withdrawInterest(interestId: string) {
    const u = need('family');
    const i = state.interests.find(x => x.id === interestId) ?? fail('interest not found');
    if (i.familyId !== u.id) fail('not yours');
    if (i.status !== 'interested') fail(`cannot withdraw: ${i.status}`);
    state = { ...state, interests: state.interests.map(x => x.id === interestId ? { ...x, status: 'withdrawn' as const } : x) };
    return ok(i);
  },

  placeOrder(alertId: string, qtyKg: number) {
    const u = need('family');
    const a = alert(alertId);
    if (!(qtyKg > 0)) fail('qtyKg must be positive');
    if (a.status !== 'graded') fail(`cannot order: lot is ${a.status}`);
    const ordered = state.orders.filter(o => o.alertId === alertId).reduce((s, o) => s + o.qtyKg, 0);
    const remaining = a.quantityKg - ordered;
    if (qtyKg > remaining) fail(`only ${remaining} kg left`, { remainingKg: remaining });
    const o = {
      id: uid(), alertId, farmerId: a.farmerId, familyId: u.id,
      qtyKg, pricePerKg: a.askingPricePerKg, status: 'placed' as const,
    };
    state = {
      ...state,
      orders: [...state.orders, o],
      interests: state.interests.map(i =>
        i.alertId === alertId && i.familyId === u.id && i.status === 'interested'
          ? { ...i, status: 'ordered' as const } : i),
    };
    return ok(o);
  },

  markDelivered(orderId: string) {
    const u = need('coordinator');
    const o = state.orders.find(x => x.id === orderId) ?? fail('order not found');
    const fam = state.users.find(x => x.id === o.familyId);
    if (!fam?.community || !(u.communities ?? []).includes(fam.community)) fail('outside your cluster');
    if (o.status !== 'placed') fail(`cannot deliver: order is ${o.status}`);
    state = { ...state, orders: state.orders.map(x => x.id === orderId ? { ...x, status: 'delivered' as const } : x) };
    return ok(o);
  },

  rateOrder(orderId: string, rating: number) {
    const u = need('family');
    const o = state.orders.find(x => x.id === orderId) ?? fail('order not found');
    if (o.familyId !== u.id) fail('not your order');
    if (o.status !== 'delivered') fail('rate after delivery');
    if (!(rating >= 1 && rating <= 5)) fail('rating must be 1-5');
    state = { ...state, orders: state.orders.map(x => x.id === orderId ? { ...x, rating } : x) };
    return ok(o);
  },
};
