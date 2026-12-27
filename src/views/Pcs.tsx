import { useMemo, useState } from 'react';
import { useApi, Modal, Field, Empty, StatusChip, statusLabel } from '../ui';
import type { Pc, PcStatus } from '../types';
import { uid, rupiah, fmtDate } from '../logic';

const blankPc = (): Pc => ({
  id: uid(), name: '', spec: '', monitor: '', keyboard: '', mouse: '', headset: '',
  status: 'kosong', note: '', repairs: [], col: 0, row: 0,
});

export default function Pcs() {
  const { state, update, toast, canAdmin } = useApi();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('semua');
  const [editing, setEditing] = useState<Pc | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'daftar' | 'denah'>('daftar');

  const pcs = useMemo(() => state.pcs.filter((p) =>
    (filter === 'semua' || p.status === filter) &&
    (p.name + p.spec).toLowerCase().includes(search.toLowerCase())), [state.pcs, search, filter]);

  const cols = Math.max(4, ...state.pcs.map((p) => p.col + 1));
  const rows = Math.max(3, ...state.pcs.map((p) => p.row + 1));

  const placeAt = (col: number, row: number) => {
    if (!selectedId) { toast('Pilih PC dulu, lalu klik posisi tujuan'); return; }
    const occupant = state.pcs.find((p) => p.col === col && p.row === row && p.id !== selectedId);
    if (occupant) { toast(`Posisi dipakai ${occupant.name}`); return; }
    update((st) => ({ ...st, pcs: st.pcs.map((p) => (p.id === selectedId ? { ...p, col, row } : p)) }));
    toast('Posisi PC diperbarui');
  };

  const remove = (pc: Pc) => {
    const active = state.sessions.some((s) => s.pcId === pc.id && (s.status === 'aktif' || s.status === 'jeda'));
    if (active) { toast('PC sedang dipakai, akhiri sesi dulu'); return; }
    if (!window.confirm(`Hapus ${pc.name}? Riwayat sesi lama tetap tersimpan.`)) return;
    update((st) => ({ ...st, pcs: st.pcs.filter((p) => p.id !== pc.id) }), `Menghapus ${pc.name}`);
    toast(`${pc.name} dihapus`);
  };

  return (
    <div>
      <div className="topbar">
        <div><h1>PC & Denah</h1><p>Spesifikasi, status, kerusakan, dan tata letak ruangan.</p></div>
        {canAdmin && <button className="btn primary" onClick={() => setEditing(blankPc())}>+ Tambah PC</button>}
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Cari PC atau spesifikasi…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="semua">Semua status</option>
          {(Object.keys(statusLabel) as PcStatus[]).map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
        </select>
        <div className="btnrow">
          <button className={`btn small${tab === 'daftar' ? ' primary' : ''}`} onClick={() => setTab('daftar')}>Daftar</button>
          <button className={`btn small${tab === 'denah' ? ' primary' : ''}`} onClick={() => setTab('denah')}>Denah</button>
        </div>
      </div>

      {tab === 'denah' ? (
        <div className="glass card">
          <h3>Denah Ruangan</h3>
          <p className="muted" style={{ marginTop: -6, fontSize: 13.5 }}>
            Klik PC untuk memilih, lalu klik kotak kosong untuk memindahkannya.
            {selectedId && <> Terpilih: <b>{state.pcs.find((p) => p.id === selectedId)?.name}</b></>}
          </p>
          <div className="denah" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {Array.from({ length: rows * cols }, (_, i) => {
              const col = i % cols; const row = Math.floor(i / cols);
              const pc = state.pcs.find((p) => p.col === col && p.row === row);
              return pc ? (
                <button key={i} className={`cell st-${pc.status}${selectedId === pc.id ? ' selected' : ''}`}
                  onClick={() => setSelectedId(selectedId === pc.id ? null : pc.id)}>
                  <span style={{ fontSize: 16 }}>{pc.name}</span>
                  <span>{statusLabel[pc.status]}</span>
                </button>
              ) : (
                <button key={i} className="cell empty" onClick={() => placeAt(col, row)}>Kosong</button>
              );
            })}
          </div>
        </div>
      ) : pcs.length === 0 ? (
        <div className="glass card"><Empty title="Tidak ada PC" sub="Tambahkan PC pertama untuk mulai mengelola warnet." /></div>
      ) : (
        <div className="pcgrid">
          {pcs.map((pc) => (
            <div className="glass pccard" key={pc.id}>
              <div className="head"><span className="name">{pc.name}</span><StatusChip status={pc.status} /></div>
              <div className="spec">
                {pc.spec}<br />
                Monitor {pc.monitor} · {pc.keyboard}<br />
                {pc.mouse} · {pc.headset}
                {pc.note && <><br /><span style={{ color: 'var(--warn)' }}>{pc.note}</span></>}
              </div>
              {pc.repairs.length > 0 && (
                <div className="spec">Perbaikan terakhir: {pc.repairs[pc.repairs.length - 1].note} ({fmtDate(pc.repairs[pc.repairs.length - 1].date)})</div>
              )}
              {canAdmin && (
                <div className="btnrow" style={{ marginTop: 12 }}>
                  <button className="btn small" onClick={() => setEditing({ ...pc })}>Edit</button>
                  <button className="btn small danger" onClick={() => remove(pc)}>Hapus</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && <PcModal pc={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function PcModal({ pc: initial, onClose }: { pc: Pc; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const [pc, setPc] = useState(initial);
  const [repairNote, setRepairNote] = useState('');
  const [repairCost, setRepairCost] = useState('');
  const isNew = !state.pcs.some((p) => p.id === pc.id);
  const set = (patch: Partial<Pc>) => setPc((p) => ({ ...p, ...patch }));

  const save = () => {
    if (!pc.name.trim()) { toast('Nama PC wajib diisi'); return; }
    let toSave = pc;
    if (repairNote.trim()) {
      toSave = { ...pc, repairs: [...pc.repairs, { id: uid(), date: new Date().toISOString(), note: repairNote.trim(), cost: Number(repairCost) || 0 }] };
    }
    if (isNew) {
      const occupied = new Set(state.pcs.map((p) => `${p.col},${p.row}`));
      let col = 0; let row = 0;
      while (occupied.has(`${col},${row}`)) { col += 1; if (col > 7) { col = 0; row += 1; } }
      toSave = { ...toSave, col, row };
    }
    update((st) => ({
      ...st,
      pcs: isNew ? [...st.pcs, toSave] : st.pcs.map((p) => (p.id === pc.id ? toSave : p)),
      transactions: repairNote.trim() && Number(repairCost) > 0
        ? [{ id: uid(), date: new Date().toISOString(), type: 'keluar' as const, category: 'Maintenance', amount: Number(repairCost), note: `Perbaikan ${pc.name}: ${repairNote.trim()}`, method: 'tunai' }, ...st.transactions]
        : st.transactions,
    }), `${isNew ? 'Menambah' : 'Mengubah'} PC ${pc.name}`);
    toast(`${pc.name} tersimpan`);
    onClose();
  };

  return (
    <Modal title={isNew ? 'Tambah PC' : `Edit ${initial.name}`} onClose={onClose} wide>
      <div className="formgrid">
        <Field label="Nama PC"><input value={pc.name} onChange={(e) => set({ name: e.target.value })} placeholder="PC-13" /></Field>
        <Field label="Status">
          <select value={pc.status} onChange={(e) => set({ status: e.target.value as PcStatus })}>
            {(Object.keys(statusLabel) as PcStatus[]).map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
          </select>
        </Field>
        <Field label="Spesifikasi" full><input value={pc.spec} onChange={(e) => set({ spec: e.target.value })} placeholder="Ryzen 5 · RTX 3060 · RAM 16GB" /></Field>
        <Field label="Monitor"><input value={pc.monitor} onChange={(e) => set({ monitor: e.target.value })} /></Field>
        <Field label="Keyboard"><input value={pc.keyboard} onChange={(e) => set({ keyboard: e.target.value })} /></Field>
        <Field label="Mouse"><input value={pc.mouse} onChange={(e) => set({ mouse: e.target.value })} /></Field>
        <Field label="Headset"><input value={pc.headset} onChange={(e) => set({ headset: e.target.value })} /></Field>
        <Field label="Catatan kerusakan / kondisi" full>
          <textarea rows={2} value={pc.note} onChange={(e) => set({ note: e.target.value })} placeholder="Mis. PSU mati, menunggu ganti" />
        </Field>
      </div>
      {pc.repairs.length > 0 && (
        <>
          <h3 style={{ margin: '6px 0 8px', fontSize: 14 }}>Riwayat Perbaikan</h3>
          {pc.repairs.map((r) => (
            <div className="bar-row" key={r.id}>
              <span className="lbl">{fmtDate(r.date)}</span>
              <span style={{ flex: 1 }}>{r.note}</span>
              <span>{r.cost > 0 ? rupiah(r.cost) : '-'}</span>
            </div>
          ))}
        </>
      )}
      <div className="formgrid" style={{ marginTop: 10 }}>
        <Field label="Catat perbaikan baru"><input value={repairNote} onChange={(e) => setRepairNote(e.target.value)} placeholder="Mis. ganti PSU 550W" /></Field>
        <Field label="Biaya perbaikan (Rp)"><input type="number" min="0" value={repairCost} onChange={(e) => setRepairCost(e.target.value)} /></Field>
      </div>
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={save}>Simpan PC</button>
      </div>
    </Modal>
  );
}
