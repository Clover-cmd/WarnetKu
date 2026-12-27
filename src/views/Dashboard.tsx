import { useApi, Bars, StatusChip, Empty } from '../ui';
import {
  rupiah, revenueToday, revenueThisWeek, revenueThisMonth, dailyRevenue, busyHours,
  sessionRemainingMs, fmtDuration, isLowStock, fmtTime,
} from '../logic';

export default function Dashboard({ go }: { go: (v: string) => void }) {
  const { state, now } = useApi();
  const active = state.sessions.filter((s) => s.status === 'aktif' || s.status === 'jeda');
  const endingSoon = active.filter((s) => sessionRemainingMs(s, now) < 10 * 60_000);
  const lowStock = state.products.filter(isLowStock);
  const pcCount = (st: string) => state.pcs.filter((p) => p.status === st).length;
  const hours = busyHours(state.sessions);
  const hourData = hours
    .map((value, h) => ({ label: `${String(h).padStart(2, '0')}.00`, value }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6)
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <div>
      <div className="topbar">
        <div>
          <h1>{state.settings.name}</h1>
          <p>{state.settings.address || 'Dashboard operasional warnet'} · Buka {state.settings.openHour}–{state.settings.closeHour}</p>
        </div>
        <button className="btn primary" onClick={() => go('billing')}>Mulai Sesi</button>
      </div>

      {state.pcs.length === 0 && state.products.length === 0 && state.packages.length === 0 && (
        <div className="glass card empty-start">
          <div>
            <h3>Dashboard masih kosong</h3>
            <p className="muted">Belum ada data contoh di workspace ini. Mulai dari PC, paket, atau produk pertama.</p>
          </div>
          <div className="btnrow">
            <button className="btn primary" onClick={() => go('pc')}>Tambah PC</button>
            <button className="btn" onClick={() => go('pengaturan')}>Buat Paket</button>
            <button className="btn" onClick={() => go('kasir')}>Tambah Produk</button>
          </div>
        </div>
      )}

      <div className="grid stats" style={{ marginBottom: 16 }}>
        <div className="glass card stat hero">
          <div className="label">Pendapatan Hari Ini</div>
          <div className="value">{rupiah(revenueToday(state.transactions, now))}</div>
          <div className="sub">Minggu ini {rupiah(revenueThisWeek(state.transactions, now))} · Bulan ini {rupiah(revenueThisMonth(state.transactions, now))}</div>
        </div>
        <div className="glass card stat">
          <div className="label">PC Dipakai</div>
          <div className="value">{pcCount('dipakai')} / {state.pcs.length}</div>
          <div className="sub">Kosong {pcCount('kosong')} · Booking {pcCount('booking')} · Bermasalah {pcCount('rusak') + pcCount('maintenance')}</div>
        </div>
        <div className="glass card stat">
          <div className="label">Pelanggan Aktif</div>
          <div className="value">{active.length}</div>
          <div className="sub">Antrean {state.queue.length} rombongan · Booking menunggu {state.bookings.filter((b) => b.status === 'menunggu').length}</div>
        </div>
        <div className="glass card stat">
          <div className="label">Perlu Perhatian</div>
          <div className="value">{endingSoon.length + lowStock.length}</div>
          <div className="sub">{endingSoon.length} sesi hampir habis · {lowStock.length} stok rendah</div>
        </div>
      </div>

      <div className="grid two">
        <div className="glass card">
          <h3>Pendapatan 7 Hari Terakhir</h3>
          <Bars data={dailyRevenue(state.transactions, 7, now)} format={rupiah} />
        </div>
        <div className="glass card">
          <h3>Jam Paling Ramai</h3>
          {hourData.length === 0
            ? <Empty title="Belum ada data sesi" sub="Grafik jam ramai muncul setelah ada sesi bermain." />
            : <Bars data={hourData} format={(n) => `${n} sesi`} />}
        </div>
        <div className="glass card">
          <h3>Sesi Berjalan</h3>
          {active.length === 0
            ? <Empty title="Tidak ada sesi aktif" sub="Mulai sesi dari menu Billing." />
            : (
              <div className="tablewrap"><table>
                <thead><tr><th>PC</th><th>Pelanggan</th><th>Sisa Waktu</th><th>Status</th></tr></thead>
                <tbody>
                  {active.map((s) => {
                    const pc = state.pcs.find((p) => p.id === s.pcId);
                    const remain = sessionRemainingMs(s, now);
                    return (
                      <tr key={s.id}>
                        <td><b>{pc?.name ?? '-'}</b></td>
                        <td>{s.customerName}</td>
                        <td className={remain < 0 ? 'timer over' : remain < 600_000 ? 'timer warn' : ''}>
                          {remain < 0 ? `+${fmtDuration(-remain)}` : fmtDuration(remain)}
                        </td>
                        <td>{pc && <StatusChip status={pc.status} />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            )}
        </div>
        <div className="glass card">
          <h3>Antrean & Stok Rendah</h3>
          {state.queue.length === 0 && lowStock.length === 0
            ? <Empty title="Semua aman" sub="Tidak ada antrean dan stok masih cukup." />
            : (
              <div>
                {state.queue.map((q) => (
                  <div className="bar-row" key={q.id}>
                    <span className="lbl">{fmtTime(q.createdAt)}</span>
                    <span style={{ flex: 1 }}><b>{q.name}</b> · {q.people} orang {q.note && <span className="muted">— {q.note}</span>}</span>
                    <span className="chip st-booking">Antre</span>
                  </div>
                ))}
                {lowStock.map((p) => (
                  <div className="bar-row" key={p.id}>
                    <span className="lbl">Stok</span>
                    <span style={{ flex: 1 }}><b>{p.name}</b> <span className="muted">tersisa {p.stock} (minimum {p.minStock})</span></span>
                    <span className="chip st-rusak">Rendah</span>
                  </div>
                ))}
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
