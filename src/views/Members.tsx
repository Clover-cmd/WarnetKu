import { useMemo, useState } from 'react';
import { useApi, Modal, Field, Empty } from '../ui';
import type { Member } from '../types';
import { uid, rupiah, memberLevel, memberSessions, fmtDateTime, fmtTime } from '../logic';

export default function Members() {
  const { state, update, toast } = useApi();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Member | null>(null);
  const [topupId, setTopupId] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [queueName, setQueueName] = useState('');
  const [queuePeople, setQueuePeople] = useState('1');

  const members = useMemo(() => state.members.filter((m) =>
    (m.name + m.whatsapp).toLowerCase().includes(search.toLowerCase())), [state.members, search]);

  const addQueue = () => {
    if (!queueName.trim()) { toast('Isi nama antrean'); return; }
    update((st) => ({
      ...st,
      queue: [...st.queue, { id: uid(), name: queueName.trim(), people: Math.max(1, Number(queuePeople) || 1), note: '', createdAt: new Date().toISOString() }],
    }), `Menambah antrean ${queueName.trim()}`);
    setQueueName(''); setQueuePeople('1');
    toast('Antrean ditambahkan');
  };

  return (
    <div>
      <div className="topbar">
        <div><h1>Member & Pelanggan</h1><p>Saldo, poin, booking PC, dan antrean.</p></div>
        <div className="btnrow">
          <button className="btn" onClick={() => setBookingOpen(true)}>Booking PC</button>
          <button className="btn primary" onClick={() => setEditing({
            id: uid(), name: '', whatsapp: '', balance: 0, points: 0, note: '', flagged: false,
            createdAt: new Date().toISOString(),
          })}>+ Member Baru</button>
        </div>
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Cari nama atau WhatsApp…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="grid two">
        <div className="glass card" style={{ gridColumn: '1 / -1' }}>
          <h3>Daftar Member ({members.length})</h3>
          {members.length === 0
            ? <Empty title="Belum ada member" sub="Daftarkan member untuk saldo, poin, dan paket khusus." />
            : (
              <div className="tablewrap"><table>
                <thead><tr><th>Nama</th><th>WhatsApp</th><th>Level</th><th className="right">Saldo</th><th className="right">Poin</th><th /></tr></thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td><b>{m.name}</b>{m.flagged && <> <span className="chip st-rusak">Perhatian</span></>}
                        {m.note && <div className="muted" style={{ fontSize: 12 }}>{m.note}</div>}</td>
                      <td className="nowrap">{m.whatsapp || '-'}</td>
                      <td><span className="chip st-booking">{memberLevel(m.points)}</span></td>
                      <td className="right nowrap"><b>{rupiah(m.balance)}</b></td>
                      <td className="right">{m.points}</td>
                      <td className="right nowrap">
                        <button className="btn small" onClick={() => setTopupId(m.id)}>Top-up</button>{' '}
                        <button className="btn small" onClick={() => setHistoryId(m.id)}>Riwayat</button>{' '}
                        <button className="btn small" onClick={() => setEditing({ ...m })}>Edit</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
        </div>

        <div className="glass card">
          <h3>Antrean ({state.queue.length})</h3>
          <div className="formgrid">
            <Field label="Nama"><input value={queueName} onChange={(e) => setQueueName(e.target.value)} placeholder="Nama pelanggan" /></Field>
            <Field label="Jumlah orang"><input type="number" min="1" value={queuePeople} onChange={(e) => setQueuePeople(e.target.value)} /></Field>
          </div>
          <button className="btn primary small" onClick={addQueue}>Tambah Antrean</button>
          <div style={{ marginTop: 14 }}>
            {state.queue.length === 0
              ? <p className="muted">Tidak ada antrean.</p>
              : state.queue.map((q, i) => (
                <div className="bar-row" key={q.id}>
                  <span className="lbl">#{i + 1} · {fmtTime(q.createdAt)}</span>
                  <span style={{ flex: 1 }}><b>{q.name}</b> · {q.people} orang</span>
                  <button className="btn small" onClick={() => update((st) => ({ ...st, queue: st.queue.filter((x) => x.id !== q.id) }))}>Selesai</button>
                </div>
              ))}
          </div>
        </div>

        <div className="glass card">
          <h3>Booking PC</h3>
          {state.bookings.filter((b) => b.status === 'menunggu').length === 0
            ? <p className="muted">Tidak ada booking menunggu.</p>
            : state.bookings.filter((b) => b.status === 'menunggu').map((b) => (
              <div className="bar-row" key={b.id}>
                <span className="lbl">{state.pcs.find((p) => p.id === b.pcId)?.name ?? '-'}</span>
                <span style={{ flex: 1 }}><b>{b.name}</b> · {fmtDateTime(b.time)}{b.note && <span className="muted"> — {b.note}</span>}</span>
                <button className="btn small" onClick={() => update((st) => ({
                  ...st,
                  bookings: st.bookings.map((x) => (x.id === b.id ? { ...x, status: 'batal' as const } : x)),
                  pcs: st.pcs.map((p) => (p.id === b.pcId && p.status === 'booking' ? { ...p, status: 'kosong' as const } : p)),
                }), `Membatalkan booking ${b.name}`)}>Batalkan</button>
              </div>
            ))}
        </div>
      </div>

      {editing && <MemberModal member={editing} onClose={() => setEditing(null)} />}
      {topupId && <TopupModal memberId={topupId} onClose={() => setTopupId(null)} />}
      {historyId && <HistoryModal memberId={historyId} onClose={() => setHistoryId(null)} />}
      {bookingOpen && <BookingModal onClose={() => setBookingOpen(false)} />}
    </div>
  );
}

function MemberModal({ member: initial, onClose }: { member: Member; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const [m, setM] = useState(initial);
  const isNew = !state.members.some((x) => x.id === m.id);
  const save = () => {
    if (!m.name.trim()) { toast('Nama member wajib diisi'); return; }
    update((st) => ({
      ...st,
      members: isNew ? [...st.members, m] : st.members.map((x) => (x.id === m.id ? m : x)),
    }), `${isNew ? 'Mendaftarkan' : 'Mengubah'} member ${m.name}`);
    toast('Member tersimpan');
    onClose();
  };
  const remove = () => {
    if (!window.confirm(`Hapus member ${m.name}? Saldo ${rupiah(m.balance)} akan hilang dari catatan.`)) return;
    update((st) => ({ ...st, members: st.members.filter((x) => x.id !== m.id) }), `Menghapus member ${m.name}`);
    onClose();
  };
  return (
    <Modal title={isNew ? 'Member Baru' : `Edit ${initial.name}`} onClose={onClose}>
      <Field label="Nama"><input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} autoFocus /></Field>
      <Field label="WhatsApp"><input value={m.whatsapp} onChange={(e) => setM({ ...m, whatsapp: e.target.value })} placeholder="08…" /></Field>
      <Field label="Catatan"><textarea rows={2} value={m.note} onChange={(e) => setM({ ...m, note: e.target.value })} placeholder="Mis. sering telat bayar" /></Field>
      <label className="field">
        <span>Tandai bermasalah</span>
        <select value={m.flagged ? 'ya' : 'tidak'} onChange={(e) => setM({ ...m, flagged: e.target.value === 'ya' })}>
          <option value="tidak">Tidak</option><option value="ya">Ya, beri peringatan</option>
        </select>
      </label>
      <div className="actions">
        {!isNew && <button className="btn danger" onClick={remove}>Hapus</button>}
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={save}>Simpan</button>
      </div>
    </Modal>
  );
}

function TopupModal({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const member = state.members.find((m) => m.id === memberId);
  const [amount, setAmount] = useState('20000');
  const [method, setMethod] = useState('tunai');
  if (!member) return null;
  const submit = () => {
    const value = Number(amount) || 0;
    if (value <= 0) { toast('Nominal tidak valid'); return; }
    update((st) => ({
      ...st,
      members: st.members.map((m) => (m.id === memberId ? { ...m, balance: m.balance + value } : m)),
      transactions: [{
        id: uid(), date: new Date().toISOString(), type: 'masuk' as const, category: 'Top-up member',
        amount: value, note: `Top-up ${member.name}`, method,
      }, ...st.transactions],
    }), `Top-up saldo ${member.name} ${rupiah(value)}`);
    toast(`Saldo ${member.name} menjadi ${rupiah(member.balance + value)}`);
    onClose();
  };
  return (
    <Modal title={`Top-up ${member.name}`} sub={`Saldo sekarang ${rupiah(member.balance)}`} onClose={onClose}>
      <div className="btnrow" style={{ marginBottom: 14 }}>
        {[10000, 20000, 50000, 100000].map((v) => (
          <button key={v} className={`btn small${Number(amount) === v ? ' primary' : ''}`} onClick={() => setAmount(String(v))}>{rupiah(v)}</button>
        ))}
      </div>
      <Field label="Nominal (Rp)"><input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Metode">
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="tunai">Tunai</option><option value="qris">QRIS (catat)</option><option value="transfer">Transfer (catat)</option>
        </select>
      </Field>
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={submit}>Top-up</button>
      </div>
    </Modal>
  );
}

function HistoryModal({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { state } = useApi();
  const member = state.members.find((m) => m.id === memberId);
  const sessions = memberSessions(state.sessions, memberId);
  if (!member) return null;
  return (
    <Modal title={`Riwayat ${member.name}`} sub={`Level ${memberLevel(member.points)} · ${member.points} poin · saldo ${rupiah(member.balance)}`} onClose={onClose} wide>
      {sessions.length === 0
        ? <Empty title="Belum pernah bermain" sub="Riwayat sesi member akan muncul di sini." />
        : (
          <div className="tablewrap"><table>
            <thead><tr><th>Mulai</th><th>PC</th><th>Status</th><th className="right">Total</th></tr></thead>
            <tbody>
              {sessions.slice(0, 20).map((s) => (
                <tr key={s.id}>
                  <td className="nowrap">{fmtDateTime(s.startedAt)}</td>
                  <td>{state.pcs.find((p) => p.id === s.pcId)?.name ?? '-'}</td>
                  <td>{s.status}</td>
                  <td className="right">{s.total > 0 ? rupiah(s.total) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      <div className="actions"><button className="btn primary" onClick={onClose}>Tutup</button></div>
    </Modal>
  );
}

function BookingModal({ onClose }: { onClose: () => void }) {
  const { state, update, toast } = useApi();
  const free = state.pcs.filter((p) => p.status === 'kosong');
  const [pcId, setPcId] = useState(free[0]?.id ?? '');
  const [memberId, setMemberId] = useState('');
  const [name, setName] = useState('');
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const submit = () => {
    const member = state.members.find((m) => m.id === memberId);
    const customer = member ? member.name : name.trim();
    if (!pcId) { toast('Tidak ada PC kosong untuk dibooking'); return; }
    if (!customer) { toast('Isi nama atau pilih member'); return; }
    if (!time) { toast('Pilih waktu booking'); return; }
    update((st) => ({
      ...st,
      bookings: [{ id: uid(), pcId, memberId: member?.id ?? null, name: customer, time: new Date(time).toISOString(), note, status: 'menunggu' as const }, ...st.bookings],
      pcs: st.pcs.map((p) => (p.id === pcId ? { ...p, status: 'booking' as const } : p)),
    }), `Booking ${state.pcs.find((p) => p.id === pcId)?.name} untuk ${customer}`);
    toast('Booking tersimpan');
    onClose();
  };
  return (
    <Modal title="Booking PC" onClose={onClose}>
      <Field label="PC">
        <select value={pcId} onChange={(e) => setPcId(e.target.value)}>
          {free.length === 0 && <option value="">Tidak ada PC kosong</option>}
          {free.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.spec}</option>)}
        </select>
      </Field>
      <Field label="Member (opsional)">
        <select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
          <option value="">— Bukan member —</option>
          {state.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </Field>
      {!memberId && <Field label="Nama"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>}
      <Field label="Waktu"><input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
      <Field label="Catatan"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mis. paket malam" /></Field>
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={submit}>Simpan Booking</button>
      </div>
    </Modal>
  );
}
