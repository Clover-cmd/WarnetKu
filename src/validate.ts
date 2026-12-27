import type { WarnetState } from './types';

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isArr = (v: unknown): v is unknown[] => Array.isArray(v);

function checkArray(v: unknown, name: string, itemOk: (item: Record<string, unknown>) => boolean): string | null {
  if (!isArr(v)) return `Field "${name}" harus berupa array.`;
  for (const item of v) {
    if (!isObj(item) || !itemOk(item)) return `Isi "${name}" tidak valid.`;
  }
  return null;
}

/**
 * Validasi ketat file backup WarnetKu.
 * Mengembalikan pesan error, atau null bila valid.
 * State lama tidak disentuh bila validasi gagal (rollback alami).
 */
export function validateState(raw: unknown): string | null {
  if (!isObj(raw)) return 'File bukan objek JSON yang valid.';
  if (raw.version !== 1) return 'Versi backup tidak didukung (harus versi 1).';

  const st = raw.settings;
  if (!isObj(st)) return 'Pengaturan tidak ditemukan.';
  if (!isStr(st.name) || !isStr(st.address) || !isStr(st.openHour) || !isStr(st.closeHour)) return 'Pengaturan warnet tidak valid.';
  if (!isNum(st.ratePerHour) || st.ratePerHour < 0 || !isNum(st.taxPercent) || st.taxPercent < 0 || st.taxPercent > 100 || !isNum(st.serviceFee) || st.serviceFee < 0) return 'Tarif/pajak pada pengaturan tidak valid.';
  if (st.theme !== 'gelap' && st.theme !== 'terang') return 'Tema tidak valid.';
  for (const key of ['notificationsEnabled','notificationReminder5Min','notificationSound','notificationVibration']) {
    if (st[key] !== undefined && !isBool(st[key])) return 'Pengaturan notifikasi tidak valid.';
  }

  const pcStatuses = ['kosong', 'dipakai', 'booking', 'maintenance', 'rusak'];
  let err = checkArray(raw.pcs, 'pcs', (p) =>
    isStr(p.id) && isStr(p.name) && isStr(p.spec) && isStr(p.monitor) && isStr(p.keyboard) &&
    isStr(p.mouse) && isStr(p.headset) && pcStatuses.includes(p.status as string) &&
    isStr(p.note) && isArr(p.repairs) && isNum(p.col) && isNum(p.row));
  if (err) return err;

  err = checkArray(raw.packages, 'packages', (p) =>
    isStr(p.id) && isStr(p.name) && isNum(p.minutes) && p.minutes > 0 && isNum(p.price) && p.price >= 0 &&
    ['reguler', 'malam', 'member'].includes(p.kind as string));
  if (err) return err;

  err = checkArray(raw.members, 'members', (m) =>
    isStr(m.id) && isStr(m.name) && isStr(m.whatsapp) && isNum(m.balance) && m.balance >= 0 &&
    isNum(m.points) && m.points >= 0 && isStr(m.note) && isBool(m.flagged) && isStr(m.createdAt));
  if (err) return err;

  err = checkArray(raw.sessions, 'sessions', (x) =>
    isStr(x.id) && isStr(x.pcId) && (x.memberId === null || isStr(x.memberId)) &&
    isStr(x.customerName) && isStr(x.startedAt) && (x.endedAt === null || isStr(x.endedAt)) &&
    (x.pausedAt === null || isStr(x.pausedAt)) && isNum(x.pausedTotalMs) &&
    (x.packageId === null || isStr(x.packageId)) && isNum(x.plannedMinutes) &&
    ['aktif', 'jeda', 'selesai', 'belum-lunas'].includes(x.status as string) &&
    isArr(x.items) && isNum(x.discount) && isNum(x.paidAmount) && isNum(x.total));
  if (err) return err;

  err = checkArray(raw.products, 'products', (p) =>
    isStr(p.id) && isStr(p.name) && isStr(p.category) && isNum(p.stock) && p.stock >= 0 &&
    isNum(p.minStock) && isNum(p.costPrice) && isNum(p.sellPrice));
  if (err) return err;

  err = checkArray(raw.stockMoves, 'stockMoves', (m) =>
    isStr(m.id) && isStr(m.productId) && ['masuk', 'keluar', 'jual'].includes(m.type as string) &&
    isNum(m.qty) && isStr(m.date) && isStr(m.note));
  if (err) return err;

  err = checkArray(raw.transactions, 'transactions', (t) =>
    isStr(t.id) && isStr(t.date) && ['masuk', 'keluar'].includes(t.type as string) &&
    isStr(t.category) && isNum(t.amount) && t.amount >= 0 && isStr(t.note) && isStr(t.method));
  if (err) return err;

  err = checkArray(raw.bookings, 'bookings', (b) =>
    isStr(b.id) && isStr(b.pcId) && (b.memberId === null || isStr(b.memberId)) &&
    isStr(b.name) && isStr(b.time) && isStr(b.note) &&
    ['menunggu', 'selesai', 'batal'].includes(b.status as string));
  if (err) return err;

  err = checkArray(raw.queue, 'queue', (q) =>
    isStr(q.id) && isStr(q.name) && isNum(q.people) && isStr(q.note) && isStr(q.createdAt));
  if (err) return err;

  err = checkArray(raw.operators, 'operators', (o) =>
    isStr(o.id) && isStr(o.name) && ['pemilik', 'admin', 'operator'].includes(o.role as string) && isStr(o.pin));
  if (err) return err;
  if ((raw.operators as unknown[]).length === 0) return 'Minimal harus ada satu operator.';

  err = checkArray(raw.shifts, 'shifts', (x) =>
    isStr(x.id) && isStr(x.operatorId) && isStr(x.startedAt) &&
    (x.endedAt === null || isStr(x.endedAt)) && isNum(x.startCash) &&
    (x.endCash === null || isNum(x.endCash)) && isStr(x.note));
  if (err) return err;

  err = checkArray(raw.activities, 'activities', (a) =>
    isStr(a.id) && isStr(a.date) && isStr(a.actor) && isStr(a.action));
  if (err) return err;

  if (raw.onboardingComplete !== undefined && !isBool(raw.onboardingComplete)) return 'Status onboarding tidak valid.';
  if (!isStr(raw.currentOperatorId)) return 'Operator aktif tidak valid.';
  const operatorIds = new Set((raw.operators as { id: string }[]).map((o) => o.id));
  if (!operatorIds.has(raw.currentOperatorId)) return 'Operator aktif tidak ditemukan di daftar operator.';

  // Referensi silang dasar
  const pcIds = new Set((raw.pcs as { id: string }[]).map((p) => p.id));
  for (const x of raw.sessions as { pcId: string }[]) {
    if (!pcIds.has(x.pcId)) return 'Ada sesi yang merujuk PC yang tidak ada.';
  }
  return null;
}

export function parseBackup(text: string): { state: WarnetState } | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: 'File bukan JSON yang valid.' };
  }
  const err = validateState(raw);
  if (err) return { error: err };
  return { state: raw as WarnetState };
}
