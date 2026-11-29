export type Role = 'farmer' | 'family' | 'coordinator';
export type Process = 'organic' | 'semi-organic' | 'conventional';
export type Grade = 'A' | 'B' | 'C';
export type AlertStatus = 'alert' | 'harvested' | 'graded';
export type InterestStatus = 'interested' | 'ordered' | 'withdrawn';
export type OrderStatus = 'placed' | 'delivered';

// One user profile; role decides what the app shows them.
export interface User {
  id: string;
  name: string;
  role: Role;
  village?: string;      // farmer
  community?: string;    // family — the pooled delivery point
  villages?: string[];   // coordinator cluster (supply side)
  communities?: string[]; // coordinator cluster (demand side)
  feePerKg?: number;     // coordinator earnings per delivered kg
}

// Posted ~5 days before harvest: "be ready to purchase"
export interface HarvestAlert {
  id: string;
  farmerId: string; // -> User (role: farmer)
  crop: string;
  variety: string;
  process: Process;
  quantityKg: number;
  harvestDate: string; // yyyy-mm-dd
  askingPricePerKg: number;
  status: AlertStatus;
  grade?: Grade; // assigned by the coordinator on harvest day
}

// Demand signal only — no money moves
export interface Interest {
  id: string;
  alertId: string;
  familyId: string; // -> User (role: family)
  qtyKg: number;
  status: InterestStatus;
}

// Created on/after harvest day; farmer identity preserved via farmerId
export interface Order {
  id: string;
  alertId: string;
  farmerId: string;
  familyId: string;
  qtyKg: number;
  pricePerKg: number;
  status: OrderStatus;
  rating?: number;
}

export interface AppState {
  users: User[];
  alerts: HarvestAlert[];
  interests: Interest[];
  orders: Order[];
}
