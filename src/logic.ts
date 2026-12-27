import type { BillItem, Member, Paket, Product, Session, Settings, Transaction } from './types';

export const uid = (): string =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export const rupiah = (n: number): string =>
  'Rp' + Math.round(n).toLocaleString('id-ID');

export const fmtDuration = (ms: number): string => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

export const fmtDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

export const fmtTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

export const fmtDateTime = (iso: string): string => `${fmtDate(iso)} ${fmtTime(iso)}`;

/** Waktu bermain efektif sesi (tidak termasuk jeda). */
export function sessionElapsedMs(session: Session, now: number): number {
  const start = new Date(session.startedAt).getTime();
  const end = session.endedAt ? new Date(session.endedAt).getTime() : now;
  let paused = session.pausedTotalMs;
  if (session.pausedAt && !session.endedAt) paused += now - new Date(session.pausedAt).getTime();
  return Math.max(0, end - start - paused);
}

export function sessionRemainingMs(session: Session, now: number): number {
  return session.plannedMinutes * 60_000 - sessionElapsedMs(session, now);
}

/**
 * Biaya PC:
 * - Jika memakai paket: harga paket; kelebihan waktu dihitung tarif per menit
 *   (tarif per jam / 60, dibulatkan ke atas per menit).
 * - Tanpa paket: tarif per menit dari tarif per jam, minimum 1 menit.
 */
export function pcCost(session: Session, pkg: Paket | undefined, settings: Settings, now: number): number {
  const elapsedMin = sessionElapsedMs(session, now) / 60_000;
  const perMinute = settings.ratePerHour / 60;
  if (pkg) {
    const extra = Math.max(0, Math.ceil(elapsedMin - pkg.minutes));
    return Math.round(pkg.price + extra * perMinute);
  }
  return Math.round(Math.max(1, Math.ceil(elapsedMin)) * perMinute);
}

export function itemsTotal(items: BillItem[]): number {
  return items.reduce((sum, i) => sum + i.price * i.qty, 0);
}

export interface BillBreakdown {
  pc: number; items: number; subtotal: number; discount: number;
  tax: number; serviceFee: number; total: number;
}

export function billBreakdown(
  session: Session, pkg: Paket | undefined, settings: Settings, now: number,
): BillBreakdown {
  const pc = pcCost(session, pkg, settings, now);
  const items = itemsTotal(session.items);
  const subtotal = pc + items;
  const discount = Math.min(Math.max(0, session.discount), subtotal);
  const tax = Math.round((subtotal - discount) * (settings.taxPercent / 100));
  const serviceFee = settings.serviceFee;
  return { pc, items, subtotal, discount, tax, serviceFee, total: subtotal - discount + tax + serviceFee };
}

export function changeAmount(total: number, paid: number): number {
  return Math.max(0, paid - total);
}

export function memberLevel(points: number): string {
  if (points >= 1000) return 'Legenda';
  if (points >= 500) return 'Master';
  if (points >= 200) return 'Pro';
  if (points >= 50) return 'Reguler';
  return 'Pemula';
}

/** Poin dari belanja: 1 poin per Rp1.000. */
export const pointsFor = (amount: number): number => Math.floor(amount / 1000);

export function isLowStock(p: Product): boolean {
  return p.stock <= p.minStock;
}

export function applyStockMove(stock: number, type: 'masuk' | 'keluar' | 'jual', qty: number): number {
  if (type === 'masuk') return stock + qty;
  return Math.max(0, stock - qty);
}

export const productProfit = (p: Product): number => p.sellPrice - p.costPrice;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function revenueBetween(transactions: Transaction[], fromMs: number, toMs: number): number {
  return transactions
    .filter((t) => t.type === 'masuk')
    .filter((t) => { const ms = new Date(t.date).getTime(); return ms >= fromMs && ms < toMs; })
    .reduce((s, t) => s + t.amount, 0);
}

export function expenseBetween(transactions: Transaction[], fromMs: number, toMs: number): number {
  return transactions
    .filter((t) => t.type === 'keluar')
    .filter((t) => { const ms = new Date(t.date).getTime(); return ms >= fromMs && ms < toMs; })
    .reduce((s, t) => s + t.amount, 0);
}

export function revenueToday(transactions: Transaction[], now: number): number {
  const start = startOfDay(new Date(now));
  return revenueBetween(transactions, start, start + 86_400_000);
}

export function revenueThisWeek(transactions: Transaction[], now: number): number {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7; // Senin = 0
  const start = startOfDay(d) - day * 86_400_000;
  return revenueBetween(transactions, start, start + 7 * 86_400_000);
}

export function revenueThisMonth(transactions: Transaction[], now: number): number {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  return revenueBetween(transactions, start, end);
}

/** Pendapatan per hari untuk N hari terakhir (termasuk hari ini). */
export function dailyRevenue(transactions: Transaction[], days: number, now: number): { label: string; value: number }[] {
  const out: { label: string; value: number }[] = [];
  const today = startOfDay(new Date(now));
  for (let i = days - 1; i >= 0; i--) {
    const start = today - i * 86_400_000;
    out.push({
      label: new Date(start).toLocaleDateString('id-ID', { weekday: 'short' }),
      value: revenueBetween(transactions, start, start + 86_400_000),
    });
  }
  return out;
}

/** Distribusi jam mulai sesi (0-23) untuk grafik jam ramai. */
export function busyHours(sessions: Session[]): number[] {
  const hours = new Array(24).fill(0) as number[];
  for (const s of sessions) hours[new Date(s.startedAt).getHours()] += 1;
  return hours;
}

export function topBy<T>(items: T[], key: (item: T) => string, limit = 5): { name: string; count: number }[] {
  const map = new Map<string, number>();
  for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + 1);
  return [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, limit);
}

export function memberSessions(sessions: Session[], memberId: string): Session[] {
  return sessions.filter((s) => s.memberId === memberId).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function canAfford(member: Member, amount: number): boolean {
  return member.balance >= amount;
}
