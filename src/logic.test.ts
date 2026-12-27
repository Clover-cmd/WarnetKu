import { describe, expect, it } from 'vitest';
import type { Session } from './types';
import {
  billBreakdown, pcCost, sessionElapsedMs, sessionRemainingMs, changeAmount,
  memberLevel, pointsFor, applyStockMove, isLowStock, revenueToday, revenueThisMonth,
  dailyRevenue, busyHours, topBy,
} from './logic';
import { seedState, emptyState } from './seed';
import { validateState, parseBackup } from './validate';

const settings = emptyState().settings; // tarif 5000/jam
const t0 = new Date('2026-12-28T10:00:00').getTime();

function makeSession(patch: Partial<Session> = {}): Session {
  return {
    id: 's1', pcId: 'pc1', memberId: null, customerName: 'Uji',
    startedAt: new Date(t0).toISOString(), endedAt: null, pausedAt: null, pausedTotalMs: 0,
    packageId: null, plannedMinutes: 60, status: 'aktif', items: [],
    discount: 0, paymentMethod: null, paidAmount: 0, total: 0, ...patch,
  };
}

describe('billing', () => {
  it('tarif reguler dihitung per menit dari tarif per jam', () => {
    const s = makeSession();
    // 30 menit pada 5000/jam = 2500
    expect(pcCost(s, undefined, settings, t0 + 30 * 60_000)).toBe(2500);
    // 61 menit dibulatkan ke atas per menit: 61 * 83.33 = 5083
    expect(pcCost(s, undefined, settings, t0 + 61 * 60_000)).toBe(5083);
  });

  it('paket: harga tetap, kelebihan waktu kena tarif per menit', () => {
    const pkg = { id: 'p', name: 'Paket 1 Jam', minutes: 60, price: 5000, kind: 'reguler' as const };
    const s = makeSession({ packageId: 'p' });
    expect(pcCost(s, pkg, settings, t0 + 45 * 60_000)).toBe(5000);
    expect(pcCost(s, pkg, settings, t0 + 90 * 60_000)).toBe(5000 + 2500);
  });

  it('jeda tidak dihitung sebagai waktu bermain', () => {
    const s = makeSession({ pausedTotalMs: 10 * 60_000 });
    expect(sessionElapsedMs(s, t0 + 40 * 60_000)).toBe(30 * 60_000);
    expect(sessionRemainingMs(s, t0 + 40 * 60_000)).toBe(30 * 60_000);
  });

  it('tagihan: item, diskon, pajak, biaya layanan', () => {
    const s = makeSession({
      items: [{ id: 'i', name: 'Es Teh', price: 5000, qty: 2, kind: 'produk' }],
      discount: 2000,
    });
    const bill = billBreakdown(s, undefined, { ...settings, taxPercent: 10, serviceFee: 1000 }, t0 + 60 * 60_000);
    expect(bill.pc).toBe(5000);
    expect(bill.items).toBe(10000);
    expect(bill.subtotal).toBe(15000);
    expect(bill.tax).toBe(1300);
    expect(bill.total).toBe(15000 - 2000 + 1300 + 1000);
  });

  it('diskon tidak melebihi subtotal dan kembalian tidak negatif', () => {
    const s = makeSession({ discount: 999_999 });
    const bill = billBreakdown(s, undefined, settings, t0 + 60 * 60_000);
    expect(bill.discount).toBe(bill.subtotal);
    expect(changeAmount(12000, 20000)).toBe(8000);
    expect(changeAmount(12000, 10000)).toBe(0);
  });
});

describe('member & stok', () => {
  it('level dan poin member', () => {
    expect(memberLevel(0)).toBe('Pemula');
    expect(memberLevel(320)).toBe('Pro');
    expect(memberLevel(1500)).toBe('Legenda');
    expect(pointsFor(12500)).toBe(12);
  });

  it('pergerakan stok tidak membuat stok negatif', () => {
    expect(applyStockMove(10, 'masuk', 5)).toBe(15);
    expect(applyStockMove(3, 'jual', 5)).toBe(0);
    expect(isLowStock({ id: 'x', name: 'Kopi', category: 'Minuman', stock: 4, minStock: 10, costPrice: 1, sellPrice: 2 })).toBe(true);
  });
});

describe('laporan', () => {
  const tx = (date: string, amount: number, type: 'masuk' | 'keluar' = 'masuk') => ({
    id: date + amount, date, type, category: 'Billing', amount, note: '', method: 'tunai',
  });
  const now = new Date('2026-12-28T20:00:00').getTime();
  const transactions = [
    tx('2026-12-28T10:00:00', 50000), tx('2026-12-28T12:00:00', 30000),
    tx('2026-12-27T10:00:00', 40000), tx('2026-12-01T10:00:00', 100000),
    tx('2026-12-28T09:00:00', 20000, 'keluar'),
  ];

  it('pendapatan hari dan bulan ini', () => {
    expect(revenueToday(transactions, now)).toBe(80000);
    expect(revenueThisMonth(transactions, now)).toBe(220000);
  });

  it('grafik harian dan jam ramai', () => {
    const daily = dailyRevenue(transactions, 7, now);
    expect(daily).toHaveLength(7);
    expect(daily[6].value).toBe(80000);
    const hours = busyHours([makeSession(), makeSession({ id: 's2' })]);
    expect(hours[10]).toBe(2);
  });

  it('terlaris', () => {
    const top = topBy(['a', 'b', 'a', 'c', 'a', 'b'], (x) => x);
    expect(top[0]).toEqual({ name: 'a', count: 3 });
  });
});

describe('validasi backup', () => {
  it('data contoh dan kosong valid', () => {
    expect(validateState(seedState())).toBeNull();
    expect(validateState(emptyState())).toBeNull();
  });

  it('menolak JSON rusak dan versi salah', () => {
    expect('error' in parseBackup('{bukan json')).toBe(true);
    expect(validateState({ version: 2 })).toMatch(/Versi/);
    expect(validateState(null)).not.toBeNull();
    expect(validateState('halo')).not.toBeNull();
  });

  it('menolak field hilang, tipe salah, dan referensi putus', () => {
    const good = seedState();
    const missing = { ...good } as Record<string, unknown>;
    delete missing.members;
    expect(validateState(missing)).not.toBeNull();

    const wrongType = JSON.parse(JSON.stringify(good)) as Record<string, unknown>;
    (wrongType.pcs as Record<string, unknown>[])[0].status = 'terbang';
    expect(validateState(wrongType)).not.toBeNull();

    const brokenRef = JSON.parse(JSON.stringify(good)) as Record<string, unknown>;
    (brokenRef.sessions as Record<string, unknown>[])[0].pcId = 'tidak-ada';
    expect(validateState(brokenRef)).toMatch(/PC/);

    const negative = JSON.parse(JSON.stringify(good)) as Record<string, unknown>;
    (negative.members as Record<string, unknown>[])[0].balance = -5000;
    expect(validateState(negative)).not.toBeNull();
  });

  it('round-trip ekspor-impor utuh', () => {
    const original = seedState();
    const result = parseBackup(JSON.stringify(original));
    expect('state' in result && result.state.pcs.length).toBe(original.pcs.length);
  });
});
