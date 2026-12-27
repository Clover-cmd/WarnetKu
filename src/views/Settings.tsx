import { useRef, useState } from 'react';
import { useApi, Modal, Field, Empty, download } from '../ui';
import type { Paket, Settings as SettingsType } from '../types';
import { uid, rupiah } from '../logic';
import { parseBackup } from '../validate';
import { emptyState, seedState } from '../seed';

export default function SettingsView() {
  const { state, update, toast, isOwner, profile } = useApi();
  const [form, setForm] = useState<SettingsType>(state.settings);
  const [editingPkg, setEditingPkg] = useState<Paket | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const saveSettings = () => {
    if (!form.name.trim()) { toast('Nama warnet wajib diisi'); return; }
    update((st) => ({ ...st, settings: form }), 'Mengubah pengaturan warnet');
    toast('Pengaturan tersimpan');
  };

  const exportBackup = () => {
    download(`warnetku-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(state, null, 2));
    toast('Backup JSON diunduh');
  };

  const importBackup = async (file: File) => {
    const text = await file.text();
    const result = parseBackup(text);
    if ('error' in result) {
      toast(`Impor ditolak: ${result.error} Data lama tidak berubah.`);
      return;
    }
    if (!window.confirm('Impor backup akan mengganti seluruh data saat ini. Lanjutkan?')) return;
    update(() => result.state, 'Mengimpor backup data');
    setForm(result.state.settings);
    toast('Backup berhasil diimpor');
  };

  const resetAll = (mode: 'contoh' | 'kosong') => {
    const label = mode === 'contoh' ? 'data contoh' : 'data kosong';
    if (!window.confirm(`Reset ke ${label}? Seluruh data workspace akun ini akan diganti.`)) return;
    const next = mode === 'contoh' ? seedState() : { ...emptyState(profile.name), onboardingComplete: true };
    update(() => next);
    setForm(next.settings);
    toast(`Data direset ke ${label}`);
  };

  if (!isOwner) {
    return (
      <div>
        <div className="topbar"><div><h1>Pengaturan</h1><p>Profil warnet dan tarif.</p></div></div>
        <div className="glass card">
          <Empty title="Khusus pemilik" sub="Pengaturan tarif, paket, dan data hanya bisa diubah akun pemilik. Ganti operator di menu Operator & Shift." />
          <div style={{ textAlign: 'center' }}>
            <p className="muted">{state.settings.name} · {state.settings.address}</p>
            <p className="muted">Tarif {rupiah(state.settings.ratePerHour)}/jam · Buka {state.settings.openHour}–{state.settings.closeHour}</p>
          </div>
        </div>
        <AboutCard />
      </div>
    );
  }

  return (
    <div>
      <div className="topbar"><div><h1>Pengaturan</h1><p>Profil warnet, tarif, paket, dan data.</p></div></div>
      <div className="grid two">
        <div className="glass card">
          <h3>Profil & Tarif</h3>
          <div className="formgrid">
            <Field label="Nama warnet"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Tema">
              <select value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value as 'gelap' | 'terang' })}>
                <option value="gelap">Gelap</option><option value="terang">Terang</option>
              </select>
            </Field>
            <Field label="Alamat" full><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
            <Field label="Jam buka"><input type="time" value={form.openHour} onChange={(e) => setForm({ ...form, openHour: e.target.value })} /></Field>
            <Field label="Jam tutup"><input type="time" value={form.closeHour} onChange={(e) => setForm({ ...form, closeHour: e.target.value })} /></Field>
            <Field label="Tarif per jam (Rp)"><input type="number" min="0" value={form.ratePerHour} onChange={(e) => setForm({ ...form, ratePerHour: Math.max(0, Number(e.target.value) || 0) })} /></Field>
            <Field label="Pajak (%)"><input type="number" min="0" max="100" value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} /></Field>
            <Field label="Biaya layanan (Rp)"><input type="number" min="0" value={form.serviceFee} onChange={(e) => setForm({ ...form, serviceFee: Math.max(0, Number(e.target.value) || 0) })} /></Field>
          </div>
          <button className="btn primary" onClick={saveSettings}>Simpan Pengaturan</button>
        </div>

        <div className="glass card">
          <h3>Paket Bermain</h3>
          {state.packages.map((p) => (
            <div className="bar-row" key={p.id}>
              <span style={{ flex: 1 }}><b>{p.name}</b> <span className="muted">· {p.minutes} menit · {p.kind}</span></span>
              <span>{rupiah(p.price)}</span>
              <button className="btn small" onClick={() => setEditingPkg({ ...p })}>Edit</button>
              <button className="btn small" onClick={() => {
                if (!window.confirm(`Hapus ${p.name}?`)) return;
                update((st) => ({ ...st, packages: st.packages.filter((x) => x.id !== p.id) }), `Menghapus paket ${p.name}`);
              }}>Hapus</button>
            </div>
          ))}
          <button className="btn small primary" style={{ marginTop: 10 }}
            onClick={() => setEditingPkg({ id: uid(), name: '', minutes: 60, price: 5000, kind: 'reguler' })}>
            + Paket Baru
          </button>
        </div>

        <div className="glass card">
          <h3>Data & Backup</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: 13.5 }}>
            Data workspace akun Google ini tersimpan lokal di browser perangkat ini (offline). Backup berkala agar aman. Data contoh tidak dimuat otomatis.
            File impor divalidasi ketat; bila tidak valid, data lama tidak berubah.
          </p>
          <div className="btnrow">
            <button className="btn" onClick={exportBackup}>Ekspor Backup JSON</button>
            <button className="btn" onClick={() => fileRef.current?.click()}>Impor Backup</button>
            <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void importBackup(file);
              }} />
          </div>
          <div className="btnrow" style={{ marginTop: 14 }}>
            <button className="btn" onClick={() => resetAll('contoh')}>Muat Data Contoh</button>
            <button className="btn danger" onClick={() => resetAll('kosong')}>Reset Kosong</button>
          </div>
        </div>

        <AboutCard />
      </div>

      {editingPkg && <PackageModal pkg={editingPkg} onClose={() => setEditingPkg(null)} />}
    </div>
  );
}

function AboutCard() {
  return (
    <div className="glass card">
      <h3>Tentang WarnetKu</h3>
      <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>
        <b>WarnetKu</b> — Kelola warnet sejernih kaca. Aplikasi open source manajemen warnet dan
        game center: billing, member, kasir, stok, keuangan, dan operator dalam satu dashboard.
      </p>
      <p className="muted" style={{ margin: '0 0 8px', lineHeight: 1.6, fontSize: 13.5 }}>
        Versi 0.1.1 · Lisensi MIT · Dibuat oleh <b style={{ color: 'var(--text)' }}>Fikri</b> ·
        TikTok @gtfelaina · GitHub Clover-cmd
      </p>
      <p className="muted" style={{ margin: 0, lineHeight: 1.6, fontSize: 13.5 }}>
        Login Google memisahkan workspace lokal per akun; tanpa backend belum ada verifikasi token server-side atau sinkronisasi cloud. Versi ini mengelola billing dari dashboard operator. Mengunci PC pelanggan
        secara remote membutuhkan aplikasi client terpisah (fase berikutnya). QRIS/transfer
        adalah pencatatan metode pembayaran, bukan payment gateway.
      </p>
    </div>
  );
}

function PackageModal({ pkg: initial, onClose }: { pkg: Paket; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const [p, setP] = useState(initial);
  const isNew = !state.packages.some((x) => x.id === p.id);
  const save = () => {
    if (!p.name.trim()) { toast('Nama paket wajib diisi'); return; }
    if (p.minutes <= 0) { toast('Durasi harus lebih dari 0 menit'); return; }
    update((st) => ({
      ...st,
      packages: isNew ? [...st.packages, p] : st.packages.map((x) => (x.id === p.id ? p : x)),
    }), `${isNew ? 'Menambah' : 'Mengubah'} paket ${p.name}`);
    toast('Paket tersimpan');
    onClose();
  };
  return (
    <Modal title={isNew ? 'Paket Baru' : `Edit ${initial.name}`} onClose={onClose}>
      <Field label="Nama paket"><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} autoFocus placeholder="Paket 2 Jam" /></Field>
      <div className="formgrid">
        <Field label="Durasi (menit)"><input type="number" min="1" value={p.minutes} onChange={(e) => setP({ ...p, minutes: Math.max(0, Number(e.target.value) || 0) })} /></Field>
        <Field label="Harga (Rp)"><input type="number" min="0" value={p.price} onChange={(e) => setP({ ...p, price: Math.max(0, Number(e.target.value) || 0) })} /></Field>
        <Field label="Jenis">
          <select value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value as Paket['kind'] })}>
            <option value="reguler">Reguler</option><option value="malam">Paket malam</option><option value="member">Khusus member</option>
          </select>
        </Field>
      </div>
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={save}>Simpan</button>
      </div>
    </Modal>
  );
}
