import { useMemo, useState } from 'react';
import { useApi, Modal, Field, Empty, Bars, download } from '../ui';
import {
  uid, rupiah, revenueBetween, expenseBetween, dailyRevenue, topBy, fmtDateTime,
} from '../logic';

const EXPENSE_CATEGORIES = ['Listrik', 'Internet', 'Sewa', 'Gaji operator', 'Maintenance', 'Belanja stok', 'Lainnya'];
const INCOME_CATEGORIES = ['Billing', 'Kasir', 'Top-up member', 'Lainnya'];

type Period = 'harian' | 'mingguan' | 'bulanan';

export default function Finance() {
  const { state, now, update, toast, canAdmin } = useApi();
  const [period, setPeriod] = useState<Period>('harian');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState<'masuk' | 'keluar' | null>(null);

  const [from, to] = useMemo<[number, number]>(() => {
    const d = new Date(now);
    const startDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (period === 'harian') return [startDay, startDay + 86_400_000];
    if (period === 'mingguan') {
      const day = (d.getDay() + 6) % 7;
      const start = startDay - day * 86_400_000;
      return [start, start + 7 * 86_400_000];
    }
    return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()];
  }, [period, now]);

  const income = revenueBetween(state.transactions, from, to);
  const expense = expenseBetween(state.transactions, from, to);
  const inPeriod = state.transactions.filter((t) => {
    const ms = new Date(t.date).getTime();
    return ms >= from && ms < to && (t.category + t.note).toLowerCase().includes(search.toLowerCase());
  }).sort((a, b) => b.date.localeCompare(a.date));

  const doneSessions = state.sessions.filter((s) => s.status === 'selesai');
  const topPcs = topBy(doneSessions, (s) => state.pcs.find((p) => p.id === s.pcId)?.name ?? 'PC terhapus');
  const topPackages = topBy(doneSessions.filter((s) => s.packageId),
    (s) => state.packages.find((p) => p.id === s.packageId)?.name ?? 'Paket terhapus');
  const soldMoves = state.stockMoves.filter((m) => m.type === 'jual');
  const topProducts = topBy(soldMoves, (m) => state.products.find((p) => p.id === m.productId)?.name ?? 'Produk terhapus');

  const exportCsv = () => {
    const rows = [
      ['Tanggal', 'Jenis', 'Kategori', 'Jumlah', 'Metode', 'Catatan'],
      ...[...state.transactions].sort((a, b) => a.date.localeCompare(b.date)).map((t) => [
        t.date, t.type, t.category, String(t.amount), t.method, `"${t.note.replace(/"/g, '""')}"`,
      ]),
    ];
    download('warnetku-transaksi.csv', rows.map((r) => r.join(',')).join('\n'), 'text/csv');
    toast('CSV transaksi diunduh');
  };

  return (
    <div>
      <div className="topbar">
        <div><h1>Keuangan</h1><p>Laporan pemasukan, pengeluaran, dan produk terlaris.</p></div>
        <div className="btnrow">
          <button className="btn" onClick={exportCsv}>Ekspor CSV</button>
          {canAdmin && <button className="btn" onClick={() => setAddOpen('masuk')}>+ Pemasukan</button>}
          {canAdmin && <button className="btn primary" onClick={() => setAddOpen('keluar')}>+ Pengeluaran</button>}
        </div>
      </div>
      <div className="toolbar">
        <div className="btnrow">
          {(['harian', 'mingguan', 'bulanan'] as Period[]).map((p) => (
            <button key={p} className={`btn small${period === p ? ' primary' : ''}`} onClick={() => setPeriod(p)}>
              {p[0].toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
        <input className="search" placeholder="Cari transaksi…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="grid stats" style={{ marginBottom: 16 }}>
        <div className="glass card stat">
          <div className="label">Pemasukan</div>
          <div className="value" style={{ color: 'var(--ok)' }}>{rupiah(income)}</div>
        </div>
        <div className="glass card stat">
          <div className="label">Pengeluaran</div>
          <div className="value" style={{ color: 'var(--danger)' }}>{rupiah(expense)}</div>
        </div>
        <div className="glass card stat hero">
          <div className="label">Laba Periode Ini</div>
          <div className="value">{rupiah(income - expense)}</div>
        </div>
      </div>

      <div className="grid two">
        <div className="glass card">
          <h3>Pendapatan 14 Hari</h3>
          <Bars data={dailyRevenue(state.transactions, 14, now)} format={rupiah} />
        </div>
        <div className="glass card">
          <h3>Terlaris</h3>
          <p className="muted" style={{ margin: '0 0 6px', fontSize: 12.5, fontWeight: 700 }}>PC</p>
          {topPcs.length === 0 ? <p className="muted">Belum ada sesi selesai.</p>
            : <Bars data={topPcs.map((t) => ({ label: t.name, value: t.count }))} format={(n) => `${n} sesi`} />}
          <p className="muted" style={{ margin: '14px 0 6px', fontSize: 12.5, fontWeight: 700 }}>PAKET</p>
          {topPackages.length === 0 ? <p className="muted">Belum ada paket terjual.</p>
            : <Bars data={topPackages.map((t) => ({ label: t.name, value: t.count }))} format={(n) => `${n}×`} />}
          <p className="muted" style={{ margin: '14px 0 6px', fontSize: 12.5, fontWeight: 700 }}>PRODUK</p>
          {topProducts.length === 0 ? <p className="muted">Belum ada penjualan produk.</p>
            : <Bars data={topProducts.map((t) => ({ label: t.name, value: t.count }))} format={(n) => `${n}×`} />}
        </div>
        <div className="glass card" style={{ gridColumn: '1 / -1' }}>
          <h3>Transaksi Periode Ini ({inPeriod.length})</h3>
          {inPeriod.length === 0
            ? <Empty title="Tidak ada transaksi" sub="Transaksi billing, kasir, dan top-up tercatat otomatis di sini." />
            : (
              <div className="tablewrap"><table>
                <thead><tr><th>Waktu</th><th>Kategori</th><th>Catatan</th><th>Metode</th><th className="right">Jumlah</th><th /></tr></thead>
                <tbody>
                  {inPeriod.slice(0, 50).map((t) => (
                    <tr key={t.id}>
                      <td className="nowrap">{fmtDateTime(t.date)}</td>
                      <td>{t.category}</td>
                      <td>{t.note}</td>
                      <td>{t.method}</td>
                      <td className="right nowrap" style={{ color: t.type === 'masuk' ? 'var(--ok)' : 'var(--danger)', fontWeight: 700 }}>
                        {t.type === 'masuk' ? '+' : '-'}{rupiah(t.amount)}
                      </td>
                      <td className="right">
                        {canAdmin && (
                          <button className="btn small" onClick={() => {
                            if (!window.confirm('Hapus transaksi ini?')) return;
                            update((st) => ({ ...st, transactions: st.transactions.filter((x) => x.id !== t.id) }), `Menghapus transaksi ${t.category} ${rupiah(t.amount)}`);
                          }}>Hapus</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
        </div>
      </div>

      {addOpen && <TransactionModal type={addOpen} onClose={() => setAddOpen(null)} />}
    </div>
  );
}

function TransactionModal({ type, onClose }: { type: 'masuk' | 'keluar'; onClose: () => void }) {
  const { update, toast } = useApi();
  const categories = type === 'masuk' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const [category, setCategory] = useState(categories[0]);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState('tunai');
  const submit = () => {
    const value = Number(amount) || 0;
    if (value <= 0) { toast('Nominal tidak valid'); return; }
    update((st) => ({
      ...st,
      transactions: [{
        id: uid(), date: new Date().toISOString(), type, category, amount: value,
        note: note || category, method,
      }, ...st.transactions],
    }), `Mencatat ${type === 'masuk' ? 'pemasukan' : 'pengeluaran'} ${category} ${rupiah(value)}`);
    toast('Transaksi tercatat');
    onClose();
  };
  return (
    <Modal title={type === 'masuk' ? 'Tambah Pemasukan' : 'Tambah Pengeluaran'} onClose={onClose}>
      <div className="formgrid">
        <Field label="Kategori">
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Nominal (Rp)"><input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Metode">
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="tunai">Tunai</option><option value="qris">QRIS (catat)</option><option value="transfer">Transfer (catat)</option>
          </select>
        </Field>
        <Field label="Catatan"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mis. token listrik" /></Field>
      </div>
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={submit}>Simpan</button>
      </div>
    </Modal>
  );
}
