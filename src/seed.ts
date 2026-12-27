import type { WarnetState } from './types';
import { uid } from './logic';

const iso = (ms: number) => new Date(ms).toISOString();

export function emptyState(ownerName = 'Pemilik'): WarnetState {
  const ownerId = uid();
  return {
    version: 1,
    settings: {
      name: 'WarnetKu', address: '', openHour: '08:00', closeHour: '23:00',
      ratePerHour: 5000, taxPercent: 0, serviceFee: 0, theme: 'gelap',
      notificationsEnabled: true, notificationReminder5Min: true,
      notificationSound: true, notificationVibration: true,
    },
    pcs: [], packages: [], members: [], sessions: [], products: [], stockMoves: [], transactions: [],
    bookings: [], queue: [], shifts: [], activities: [],
    operators: [{ id: ownerId, name: ownerName.trim() || 'Pemilik', role: 'pemilik', pin: '' }],
    currentOperatorId: ownerId,
    onboardingComplete: false,
  };
}

export function seedState(): WarnetState {
  const now = Date.now();
  const s = emptyState();
  s.onboardingComplete = true;
  s.operators[0] = { ...s.operators[0], name: 'Pemilik', pin: '1234' };
  s.packages = [
    { id: uid(), name: 'Paket 1 Jam', minutes: 60, price: 5000, kind: 'reguler' },
    { id: uid(), name: 'Paket 3 Jam', minutes: 180, price: 12000, kind: 'reguler' },
    { id: uid(), name: 'Paket 5 Jam', minutes: 300, price: 18000, kind: 'reguler' },
    { id: uid(), name: 'Paket Malam', minutes: 480, price: 20000, kind: 'malam' },
    { id: uid(), name: 'Paket Member 3 Jam', minutes: 180, price: 10000, kind: 'member' },
  ];
  s.settings = {
    name: 'Warnet Jemi', address: 'Parung Panjang Atas, samping Anata Gift, Leuwiliang, Bogor',
    openHour: '08:00', closeHour: '02:00', ratePerHour: 5000, taxPercent: 0, serviceFee: 0, theme: 'gelap',
    notificationsEnabled: true, notificationReminder5Min: true, notificationSound: true, notificationVibration: true,
  };

  const specs = [
    'Ryzen 5 5600 · RTX 3060 · RAM 16GB', 'Intel i5-12400F · GTX 1660S · RAM 16GB',
    'Ryzen 3 4100 · GTX 1650 · RAM 8GB', 'Intel i3-10100F · GT 1030 · RAM 8GB',
  ];
  const statuses = ['dipakai', 'dipakai', 'kosong', 'dipakai', 'kosong', 'booking', 'dipakai', 'kosong', 'rusak', 'kosong', 'dipakai', 'maintenance'] as const;
  s.pcs = statuses.map((status, i) => ({
    id: uid(), name: `PC-${String(i + 1).padStart(2, '0')}`,
    spec: specs[i % specs.length],
    monitor: i % 3 === 0 ? '24" 144Hz' : '22" 75Hz',
    keyboard: 'Mechanical RGB', mouse: 'Gaming 6400 DPI', headset: 'Headset + mic',
    status, note: status === 'rusak' ? 'PSU mati, menunggu ganti' : status === 'maintenance' ? 'Update game & bersih-bersih' : '',
    repairs: status === 'rusak' ? [{ id: uid(), date: iso(now - 2 * 86_400_000), note: 'PSU terdiagnosa mati', cost: 0 }] : [],
    col: i % 4, row: Math.floor(i / 4),
  }));

  const memberNames: [string, string, number, number][] = [
    ['Raka Pradana', '081234567801', 45000, 320], ['Sinta Laras', '081234567802', 20000, 145],
    ['Bimo Arka', '081234567803', 0, 60], ['Dimas Saputra', '081234567804', 75000, 540],
    ['Putri Ayu', '081234567805', 15000, 88], ['Galih Nugraha', '081234567806', 30000, 210],
  ];
  s.members = memberNames.map(([name, whatsapp, balance, points], i) => ({
    id: uid(), name, whatsapp, balance, points,
    note: i === 2 ? 'Sering telat bayar, minta DP dulu' : '', flagged: i === 2,
    createdAt: iso(now - (60 - i * 7) * 86_400_000),
  }));

  const pkg3 = s.packages[1];
  const pkg1 = s.packages[0];
  const usedPcs = s.pcs.filter((p) => p.status === 'dipakai');
  const activeStarts = [42, 48, 9, 52, 55];
  s.sessions = usedPcs.map((pc, i) => ({
    id: uid(), pcId: pc.id,
    memberId: i % 2 === 0 ? s.members[i % s.members.length].id : null,
    customerName: i % 2 === 0 ? s.members[i % s.members.length].name : ['Andi', 'Fajar', 'Rian'][i % 3],
    startedAt: iso(now - activeStarts[i % activeStarts.length] * 60_000),
    endedAt: null, pausedAt: null, pausedTotalMs: 0,
    packageId: i % 2 === 0 ? pkg3.id : pkg1.id,
    plannedMinutes: i % 2 === 0 ? pkg3.minutes : pkg1.minutes,
    status: 'aktif' as const,
    items: i === 0 ? [{ id: uid(), name: 'Es Teh', price: 5000, qty: 1, kind: 'produk' as const }] : [],
    discount: 0, paymentMethod: null, paidAmount: 0, total: 0,
  }));

  // Riwayat sesi selesai untuk grafik jam ramai & laporan
  for (let d = 13; d >= 0; d--) {
    const count = 4 + ((d * 7) % 5);
    for (let k = 0; k < count; k++) {
      const hour = 9 + ((k * 3 + d) % 13);
      const start = new Date(now - d * 86_400_000);
      start.setHours(hour, (k * 17) % 60, 0, 0);
      if (start.getTime() > now) continue;
      const total = [5000, 10000, 12000, 15000, 20000][(k + d) % 5];
      s.sessions.push({
        id: uid(), pcId: s.pcs[(k + d) % s.pcs.length].id,
        memberId: k % 3 === 0 ? s.members[(k + d) % s.members.length].id : null,
        customerName: k % 3 === 0 ? s.members[(k + d) % s.members.length].name : 'Pelanggan',
        startedAt: start.toISOString(), endedAt: iso(start.getTime() + 120 * 60_000),
        pausedAt: null, pausedTotalMs: 0,
        packageId: (k + d) % 2 === 0 ? pkg3.id : pkg1.id,
        plannedMinutes: (k + d) % 2 === 0 ? 180 : 60,
        status: 'selesai', items: [], discount: 0,
        paymentMethod: (['tunai', 'qris', 'transfer'] as const)[(k + d) % 3],
        paidAmount: total, total,
      });
      s.transactions.push({
        id: uid(), date: iso(start.getTime() + 120 * 60_000), type: 'masuk', category: 'Billing',
        amount: total, note: `Sesi ${s.pcs[(k + d) % s.pcs.length].name}`, method: (['tunai', 'qris', 'transfer'] as const)[(k + d) % 3],
      });
    }
  }
  // Penjualan kasir + pengeluaran contoh
  for (let d = 13; d >= 0; d -= 2) {
    s.transactions.push({ id: uid(), date: iso(now - d * 86_400_000 - 3_600_000), type: 'masuk', category: 'Kasir', amount: 35000 + d * 1000, note: 'Penjualan makanan & minuman', method: 'tunai' });
  }
  s.transactions.push(
    { id: uid(), date: iso(now - 5 * 86_400_000), type: 'keluar', category: 'Internet', amount: 350000, note: 'Tagihan internet bulanan', method: 'transfer' },
    { id: uid(), date: iso(now - 4 * 86_400_000), type: 'keluar', category: 'Listrik', amount: 500000, note: 'Token listrik', method: 'qris' },
    { id: uid(), date: iso(now - 2 * 86_400_000), type: 'keluar', category: 'Maintenance', amount: 150000, note: 'Beli mouse & kabel LAN', method: 'tunai' },
    { id: uid(), date: iso(now - 86_400_000), type: 'keluar', category: 'Gaji operator', amount: 300000, note: 'Gaji mingguan operator', method: 'tunai' },
  );

  const products: [string, string, number, number, number, number][] = [
    ['Indomie Goreng', 'Makanan', 24, 10, 2800, 5000], ['Indomie Kuah', 'Makanan', 18, 10, 2800, 5000],
    ['Nasi Telur', 'Makanan', 8, 5, 7000, 12000], ['Es Teh', 'Minuman', 30, 10, 2000, 5000],
    ['Kopi Sachet', 'Minuman', 4, 10, 1500, 4000], ['Air Mineral 600ml', 'Minuman', 36, 12, 2500, 5000],
    ['Voucher Game 10rb', 'Voucher', 15, 5, 9500, 11000], ['Pulsa 10rb', 'Voucher', 10, 5, 10500, 12000],
    ['Mouse Gaming', 'Aksesoris', 3, 2, 65000, 90000], ['Headset', 'Aksesoris', 2, 2, 85000, 120000],
  ];
  s.products = products.map(([name, category, stock, minStock, costPrice, sellPrice]) => ({
    id: uid(), name, category, stock, minStock, costPrice, sellPrice,
  }));

  const bookingPc = s.pcs.find((p) => p.status === 'booking');
  if (bookingPc) {
    s.bookings = [{
      id: uid(), pcId: bookingPc.id, memberId: s.members[3].id, name: s.members[3].name,
      time: iso(now + 60 * 60_000), note: 'Paket malam bareng teman', status: 'menunggu',
    }];
  }
  s.queue = [
    { id: uid(), name: 'Eko', people: 2, note: 'Mau PC sebelahan', createdAt: iso(now - 12 * 60_000) },
    { id: uid(), name: 'Wulan', people: 1, note: 'Ngerjain tugas', createdAt: iso(now - 5 * 60_000) },
  ];

  const adminId = uid(); const operatorId = uid();
  s.operators.push(
    { id: adminId, name: 'Admin', role: 'admin', pin: '2222' },
    { id: operatorId, name: 'Operator Jaga', role: 'operator', pin: '0000' },
  );
  s.shifts = [{
    id: uid(), operatorId: s.currentOperatorId, startedAt: iso(now - 5 * 3_600_000),
    endedAt: null, startCash: 200000, endCash: null, note: 'Shift pagi',
  }];
  s.activities = [
    { id: uid(), date: iso(now - 42 * 60_000), actor: 'Pemilik', action: 'Memulai sesi PC-01 untuk Raka Pradana' },
    { id: uid(), date: iso(now - 30 * 60_000), actor: 'Pemilik', action: 'Top-up saldo Dimas Saputra Rp50.000' },
    { id: uid(), date: iso(now - 12 * 60_000), actor: 'Pemilik', action: 'Menambah antrean Eko (2 orang)' },
  ];
  return s;
}
