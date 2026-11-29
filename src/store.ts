import type { AppState, HarvestAlert } from './types';

const KEY = 'apnakisan-state-v2';

export const uid = () => Math.random().toString(36).slice(2, 9);

const daysFromNow = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export const daysUntil = (dateStr: string) =>
  Math.ceil((new Date(dateStr + 'T00:00:00').getTime() - Date.now()) / 86400000);

export const lotTitle = (a: HarvestAlert) => `${a.variety} ${a.crop}`;

export const seedState = (): AppState => ({
  users: [
    { id: 'f1', name: 'Ramesh Kumar', role: 'farmer', village: 'Rampur' },
    { id: 'f2', name: 'Lakshmamma', role: 'farmer', village: 'Kondapur' },
    { id: 'u1', name: 'Priya', role: 'family', community: 'Greenwood Apartments' },
    { id: 'u2', name: 'Arun', role: 'family', community: 'Greenwood Apartments' },
    { id: 'u3', name: 'Meera', role: 'family', community: 'Lakeside Colony' },
    {
      id: 'c1', name: 'Suresh', role: 'coordinator',
      villages: ['Rampur', 'Kondapur'],
      communities: ['Greenwood Apartments', 'Lakeside Colony'],
      feePerKg: 2,
    },
  ],
  alerts: [
    // demand-signal stage: posted before harvest
    {
      id: 'a1', farmerId: 'f1', crop: 'Paddy', variety: 'Ponni',
      process: 'semi-organic', quantityKg: 2000, harvestDate: daysFromNow(3),
      askingPricePerKg: 24, status: 'alert',
    },
    // harvested, waiting for the coordinator's field grading
    {
      id: 'a3', farmerId: 'f1', crop: 'Groundnut', variety: 'Kadiri-6',
      process: 'conventional', quantityKg: 400, harvestDate: daysFromNow(0),
      askingPricePerKg: 62, status: 'harvested',
    },
    // graded on harvest day — orderable, carries the farmer's name
    {
      id: 'a2', farmerId: 'f2', crop: 'Rice', variety: 'Sona Masoori',
      process: 'organic', quantityKg: 800, harvestDate: daysFromNow(0),
      askingPricePerKg: 32, status: 'graded', grade: 'A',
    },
  ],
  interests: [
    { id: 'i1', alertId: 'a1', familyId: 'u1', qtyKg: 15, status: 'interested' },
    { id: 'i2', alertId: 'a1', familyId: 'u2', qtyKg: 25, status: 'interested' },
  ],
  orders: [
    { id: 'o1', alertId: 'a2', farmerId: 'f2', familyId: 'u3', qtyKg: 20, pricePerKg: 32, status: 'delivered', rating: 5 },
    { id: 'o2', alertId: 'a2', farmerId: 'f2', familyId: 'u2', qtyKg: 10, pricePerKg: 32, status: 'placed' },
  ],
});

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* corrupted storage -> reseed */
  }
  return seedState();
}

export function saveState(s: AppState) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function resetState() {
  localStorage.removeItem(KEY);
  location.reload();
}
