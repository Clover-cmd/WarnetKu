export type PcStatus = 'kosong' | 'dipakai' | 'booking' | 'maintenance' | 'rusak';
export type SessionStatus = 'aktif' | 'jeda' | 'selesai' | 'belum-lunas';
export type Role = 'pemilik' | 'admin' | 'operator';
export type PaymentMethod = 'tunai' | 'qris' | 'transfer' | 'saldo';

export interface RepairNote { id: string; date: string; note: string; cost: number }
export interface Pc {
  id: string; name: string; spec: string; monitor: string; keyboard: string; mouse: string; headset: string;
  status: PcStatus; note: string; repairs: RepairNote[]; col: number; row: number;
}
export interface Paket { id: string; name: string; minutes: number; price: number; kind: 'reguler' | 'malam' | 'member' }
export interface Member {
  id: string; name: string; whatsapp: string; balance: number; points: number;
  note: string; flagged: boolean; createdAt: string;
}
export interface BillItem { id: string; name: string; price: number; qty: number; kind: 'produk' | 'layanan' }
export interface Session {
  id: string; pcId: string; memberId: string | null; customerName: string;
  startedAt: string; endedAt: string | null;
  pausedAt: string | null; pausedTotalMs: number;
  packageId: string | null; plannedMinutes: number;
  status: SessionStatus; items: BillItem[];
  discount: number; paymentMethod: PaymentMethod | null; paidAmount: number; total: number;
}
export interface Product {
  id: string; name: string; category: string; stock: number; minStock: number;
  costPrice: number; sellPrice: number;
}
export interface StockMove { id: string; productId: string; type: 'masuk' | 'keluar' | 'jual'; qty: number; date: string; note: string }
export interface Transaction {
  id: string; date: string; type: 'masuk' | 'keluar'; category: string; amount: number; note: string; method: string;
}
export interface Booking { id: string; pcId: string; memberId: string | null; name: string; time: string; note: string; status: 'menunggu' | 'selesai' | 'batal' }
export interface QueueItem { id: string; name: string; people: number; note: string; createdAt: string }
export interface Operator { id: string; name: string; role: Role; pin: string }
export interface Shift { id: string; operatorId: string; startedAt: string; endedAt: string | null; startCash: number; endCash: number | null; note: string }
export interface Activity { id: string; date: string; actor: string; action: string }

export interface Settings {
  name: string; address: string; openHour: string; closeHour: string;
  ratePerHour: number; taxPercent: number; serviceFee: number; theme: 'gelap' | 'terang';
  notificationsEnabled?: boolean; notificationReminder5Min?: boolean;
  notificationSound?: boolean; notificationVibration?: boolean;
}

export interface WarnetState {
  version: 1;
  settings: Settings;
  pcs: Pc[]; packages: Paket[]; members: Member[]; sessions: Session[];
  products: Product[]; stockMoves: StockMove[]; transactions: Transaction[];
  bookings: Booking[]; queue: QueueItem[]; operators: Operator[]; shifts: Shift[];
  activities: Activity[]; currentOperatorId: string;
  onboardingComplete?: boolean;
}
