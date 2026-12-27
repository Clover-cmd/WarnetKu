import { useState } from 'react';
import { useApi, Modal, Field, Empty } from '../ui';
import type { Operator, Role } from '../types';
import { uid, rupiah, fmtDateTime, revenueBetween } from '../logic';

export default function Operators() {
  const { state, update, toast, operator, isOwner } = useApi();
  const [editing, setEditing] = useState<Operator | null>(null);
  const [switchTo, setSwitchTo] = useState<Operator | null>(null);
  const [pin, setPin] = useState('');
  const [shiftCash, setShiftCash] = useState('');
  const activeShift = state.shifts.find((s) => !s.endedAt);

  const doSwitch = () => {
    if (!switchTo) return;
    if (pin !== switchTo.pin) { toast('PIN salah'); return; }
    update((st) => ({ ...st, currentOperatorId: switchTo.id }), `Berganti operator ke ${switchTo.name}`);
    toast(`Sekarang bertugas: ${switchTo.name}`);
    setSwitchTo(null); setPin('');
  };

  const startShift = () => {
    update((st) => ({
      ...st,
      shifts: [{ id: uid(), operatorId: operator.id, startedAt: new Date().toISOString(), endedAt: null, startCash: Number(shiftCash) || 0, endCash: null, note: '' }, ...st.shifts],
    }), `Memulai shift ${operator.name} dengan kas awal ${rupiah(Number(shiftCash) || 0)}`);
    setShiftCash('');
    toast('Shift dimulai');
  };

  const endShift = () => {
    if (!activeShift) return;
    const endCash = Number(shiftCash) || 0;
    const cashIn = state.transactions
      .filter((t) => t.method === 'tunai' && new Date(t.date).getTime() >= new Date(activeShift.startedAt).getTime())
      .reduce((sum, t) => sum + (t.type === 'masuk' ? t.amount : -t.amount), 0);
    const expected = activeShift.startCash + cashIn;
    update((st) => ({
      ...st,
      shifts: st.shifts.map((s) => (s.id === activeShift.id
        ? { ...s, endedAt: new Date().toISOString(), endCash, note: `Kas seharusnya ${rupiah(expected)}, selisih ${rupiah(endCash - expected)}` }
        : s)),
    }), `Mengakhiri shift, kas akhir ${rupiah(endCash)} (seharusnya ${rupiah(expected)})`);
    setShiftCash('');
    toast(`Shift selesai. Kas seharusnya ${rupiah(expected)}, selisih ${rupiah(endCash - expected)}`);
  };

  const shiftRevenue = activeShift
    ? revenueBetween(state.transactions, new Date(activeShift.startedAt).getTime(), Date.now() + 1)
    : 0;

  return (
    <div>
      <div className="topbar">
        <div><h1>Operator & Shift</h1><p>Peran, PIN lokal, serah terima kas, dan riwayat aktivitas.</p></div>
        {isOwner && (
          <button className="btn primary" onClick={() => setEditing({ id: uid(), name: '', role: 'operator', pin: '' })}>
            + Operator Baru
          </button>
        )}
      </div>
      <p className="muted" style={{ marginTop: -6, fontSize: 13.5 }}>
        Akun Google pemilik tidak wajib memakai PIN. PIN operator lain adalah pengaman lokal di perangkat ini, bukan autentikasi server.
        Pengaturan tarif dan data sensitif hanya bisa diubah pemilik/admin.
      </p>

      <div className="grid two">
        <div className="glass card">
          <h3>Operator</h3>
          {state.operators.map((o) => (
            <div className="bar-row" key={o.id}>
              <span style={{ flex: 1 }}>
                <b>{o.name}</b> <span className="chip st-booking" style={{ textTransform: 'capitalize' }}>{o.role}</span>
                {o.id === operator.id && <> <span className="chip st-kosong">Sedang bertugas</span></>}
              </span>
              {o.id !== operator.id && <button className="btn small" onClick={() => o.pin ? setSwitchTo(o) : update((st) => ({ ...st, currentOperatorId: o.id }), `Berganti operator ke ${o.name}`)}>Ganti ke sini</button>}
              {isOwner && <button className="btn small" onClick={() => setEditing({ ...o })}>Edit</button>}
            </div>
          ))}
        </div>

        <div className="glass card">
          <h3>Shift & Kas</h3>
          {activeShift ? (
            <div>
              <p style={{ margin: '0 0 8px' }}>
                Shift <b>{state.operators.find((o) => o.id === activeShift.operatorId)?.name}</b> sejak {fmtDateTime(activeShift.startedAt)}<br />
                <span className="muted">Kas awal {rupiah(activeShift.startCash)} · pemasukan shift ini {rupiah(shiftRevenue)}</span>
              </p>
              <Field label="Kas akhir hasil hitung (Rp)">
                <input type="number" min="0" value={shiftCash} onChange={(e) => setShiftCash(e.target.value)} placeholder="Hitung uang di laci" />
              </Field>
              <button className="btn primary" onClick={endShift}>Akhiri Shift & Serah Terima</button>
            </div>
          ) : (
            <div>
              <p className="muted" style={{ marginTop: 0 }}>Tidak ada shift aktif.</p>
              <Field label="Kas awal (Rp)">
                <input type="number" min="0" value={shiftCash} onChange={(e) => setShiftCash(e.target.value)} placeholder="Uang modal di laci" />
              </Field>
              <button className="btn primary" onClick={startShift}>Mulai Shift sebagai {operator.name}</button>
            </div>
          )}
          {state.shifts.filter((s) => s.endedAt).slice(0, 4).map((s) => (
            <div className="bar-row" key={s.id} style={{ marginTop: 10 }}>
              <span className="lbl">{fmtDateTime(s.startedAt)}</span>
              <span style={{ flex: 1 }}>{state.operators.find((o) => o.id === s.operatorId)?.name} · kas akhir {rupiah(s.endCash ?? 0)}
                {s.note && <span className="muted"> — {s.note}</span>}</span>
            </div>
          ))}
        </div>

        <div className="glass card" style={{ gridColumn: '1 / -1' }}>
          <h3>Riwayat Aktivitas</h3>
          {state.activities.length === 0
            ? <Empty title="Belum ada aktivitas" sub="Setiap aksi penting operator tercatat di sini." />
            : state.activities.slice(0, 30).map((a) => (
              <div className="bar-row" key={a.id}>
                <span className="lbl">{fmtDateTime(a.date)}</span>
                <span style={{ flex: 1 }}><b>{a.actor}</b> — {a.action}</span>
              </div>
            ))}
        </div>
      </div>

      {editing && <OperatorModal operator={editing} onClose={() => setEditing(null)} />}
      {switchTo && (
        <Modal title={`Ganti ke ${switchTo.name}`} sub="Masukkan PIN operator tersebut." onClose={() => setSwitchTo(null)}>
          <Field label="PIN">
            <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') doSwitch(); }} />
          </Field>
          <div className="actions">
            <button className="btn" onClick={() => setSwitchTo(null)}>Batal</button>
            <button className="btn primary" onClick={doSwitch}>Ganti Operator</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function OperatorModal({ operator: initial, onClose }: { operator: Operator; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const [o, setO] = useState(initial);
  const isNew = !state.operators.some((x) => x.id === o.id);
  const save = () => {
    if (!o.name.trim()) { toast('Nama operator wajib diisi'); return; }
    if (o.pin && o.pin.length < 4) { toast('PIN minimal 4 digit, atau kosongkan untuk tanpa PIN'); return; }
    update((st) => ({
      ...st,
      operators: isNew ? [...st.operators, o] : st.operators.map((x) => (x.id === o.id ? o : x)),
    }), `${isNew ? 'Menambah' : 'Mengubah'} operator ${o.name} (${o.role})`);
    toast('Operator tersimpan');
    onClose();
  };
  const remove = () => {
    if (o.id === state.currentOperatorId) { toast('Tidak bisa menghapus operator yang sedang bertugas'); return; }
    if (o.role === 'pemilik' && state.operators.filter((x) => x.role === 'pemilik').length <= 1) {
      toast('Harus ada minimal satu pemilik'); return;
    }
    if (!window.confirm(`Hapus operator ${o.name}?`)) return;
    update((st) => ({ ...st, operators: st.operators.filter((x) => x.id !== o.id) }), `Menghapus operator ${o.name}`);
    onClose();
  };
  return (
    <Modal title={isNew ? 'Operator Baru' : `Edit ${initial.name}`} onClose={onClose}>
      <Field label="Nama"><input value={o.name} onChange={(e) => setO({ ...o, name: e.target.value })} autoFocus /></Field>
      <Field label="Peran">
        <select value={o.role} onChange={(e) => setO({ ...o, role: e.target.value as Role })}>
          <option value="pemilik">Pemilik — akses penuh</option>
          <option value="admin">Admin — kelola data & keuangan</option>
          <option value="operator">Operator — billing & kasir</option>
        </select>
      </Field>
      <Field label="PIN opsional (kosongkan bila tidak dipakai)">
        <input type="password" inputMode="numeric" value={o.pin} onChange={(e) => setO({ ...o, pin: e.target.value })} />
      </Field>
      <div className="actions">
        {!isNew && <button className="btn danger" onClick={remove}>Hapus</button>}
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={save}>Simpan</button>
      </div>
    </Modal>
  );
}
