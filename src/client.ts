import type { AppState, Grade, Process } from './types';

let currentUser = 'u1';
export const setCurrentUser = (id: string) => { currentUser = id; };

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
  constructor(status: number, message: string, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-user-id': currentUser },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data as { error?: string; remainingKg?: number };
    const msg = d.remainingKg !== undefined ? `${d.error} — refreshed` : (d.error ?? `HTTP ${res.status}`);
    throw new ApiError(res.status, msg, d);
  }
  return data as T;
}

export const api = {
  state: () => req<AppState>('GET', '/api/state'),
  reset: () => req<AppState>('POST', '/api/reset'),
  addAlert: (d: {
    crop: string; variety: string; process: Process;
    quantityKg: number; harvestDate: string; askingPricePerKg: number;
  }) => req('POST', '/api/alerts', d),
  markHarvested: (alertId: string) => req('POST', `/api/alerts/${alertId}/harvest`),
  gradeAlert: (alertId: string, grade: Grade) => req('POST', `/api/alerts/${alertId}/grade`, { grade }),
  addInterest: (alertId: string, qtyKg: number) => req('POST', `/api/alerts/${alertId}/interest`, { qtyKg }),
  withdrawInterest: (interestId: string) => req('POST', `/api/interests/${interestId}/withdraw`),
  placeOrder: (alertId: string, qtyKg: number) => req('POST', `/api/alerts/${alertId}/orders`, { qtyKg }),
  markDelivered: (orderId: string) => req('POST', `/api/orders/${orderId}/deliver`),
  rateOrder: (orderId: string, rating: number) => req('POST', `/api/orders/${orderId}/rate`, { rating }),
};

export type ServerMsg =
  | { type: 'snapshot'; state: AppState }
  | { type: 'upsert'; table: 'users' | 'alerts' | 'interests' | 'orders'; row: { id: string } };

// Auto-reconnects; on reconnect the server resends a full snapshot, healing any missed events.
export function connectWS(onMsg: (m: ServerMsg) => void, onStatus: (open: boolean) => void) {
  let ws: WebSocket | null = null;
  let closed = false;
  const open = () => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => onStatus(true);
    ws.onmessage = e => onMsg(JSON.parse(e.data) as ServerMsg);
    ws.onclose = () => { onStatus(false); if (!closed) setTimeout(open, 1000); };
    ws.onerror = () => ws?.close();
  };
  open();
  return () => { closed = true; ws?.close(); };
}
