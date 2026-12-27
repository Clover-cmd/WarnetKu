import { useMemo, useState } from 'react';
import { useApi, Modal, Field, Empty, StatusChip, download } from '../ui';
import type { PaymentMethod, Session } from '../types';
import { getNotificationPermission, requestNotificationPermission } from '../notifications';
import {
  uid, rupiah, fmtDuration, sessionElapsedMs, sessionRemainingMs, billBreakdown,
  changeAmount, pointsFor, fmtDateTime,
} from '../logic';

const SERVICES = [
  { name: 'Print hitam putih', price: 1000 }, { name: 'Print warna', price: 3000 },
  { name: 'Fotokopi', price: 500 }, { name: 'Scan dokumen', price: 2000 },
  { name: 'Top-up game', price: 11000 },
];

export default function Billing() {
  const { state, now, update, toast } = useApi();
  const [search, setSearch] = useState('');
  const [startPcId, setStartPcId] = useState<string | null>(null);
  const [paySessionId, setPaySessionId] = useState<string | null>(null);
  const [itemSessionId, setItemSessionId] = useState<string | null>(null);
  const [moveSessionId, setMoveSessionId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Session | null>(null);

  const sessionOf = (pcId: string) =>
    state.sessions.find((s) => s.pcId === pcId && (s.status === 'aktif' || s.status === 'jeda'));
  const unpaid = state.sessions.filter((s) => s.status === 'belum-lunas');
  const pcs = useMemo(
    () => state.pcs.filter((p) => p.name.toLowerCase().includes(search.toLowerCase())),
    [state.pcs, search],
  );

  const patchSession = (id: string, fn: (s: Session) => Session, activity?: string) =>
    update((st) => ({ ...st, sessions: st.sessions.map((s) => (s.id === id ? fn(s) : s)) }), activity);

  const togglePause = (s: Session) => {
    if (s.status === 'aktif') {
      patchSession(s.id, (x) => ({ ...x, status: 'jeda', pausedAt: new Date().toISOString() }), `Menjeda sesi ${s.customerName}`);
    } else {
      patchSession(s.id, (x) => ({
        ...x, status: 'aktif', pausedAt: null,
        pausedTotalMs: x.pausedTotalMs + (x.pausedAt ? Date.now() - new Date(x.pausedAt).getTime() : 0),
      }), `Melanjutkan sesi ${s.customerName}`);
    }
  };

  const addTime = (s: Session, minutes: number) => {
    patchSession(s.id, (x) => ({ ...x, plannedMinutes: x.plannedMinutes + minutes }), `Tambah ${minutes} menit untuk ${s.customerName}`);
    toast(`Ditambah ${minutes} menit`);
  };

  return (
    <div>
      <div className="topbar">
        <div><h1>Billing & Sesi</h1><p>Timer real-time, paket, jeda, pindah PC, dan pembayaran.</p></div>
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Cari PC…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {pcs.length === 0
        ? <div className="glass card"><Empty title="Belum ada PC" sub="Tambahkan PC dulu di menu PC & Denah." /></div>
        : (
          <div className="pcgrid">
            {pcs.map((pc) => {
              const s = sessionOf(pc.id);
              const remain = s ? sessionRemainingMs(s, now) : 0;
              const pkg = s?.packageId ? state.packages.find((p) => p.id === s.packageId) : undefined;
              const bill = s ? billBreakdown(s, pkg, state.settings, now) : null;
              return (
                <div className="glass pccard" key={pc.id}>
                  <div className="head"><span className="name">{pc.name}</span><StatusChip status={pc.status} /></div>
                  <div className="spec">{pc.spec}</div>
                  {s && bill ? (
                    <>
                      <div className={`timer${remain < 0 ? ' over' : remain < 600_000 ? ' warn' : ''}`}>
                        {remain < 0 ? `+${fmtDuration(-remain)}` : fmtDuration(remain)}
                      </div>
                      <div className="who">
                        {s.customerName} · {pkg ? pkg.name : 'Tarif reguler'} · berjalan {fmtDuration(sessionElapsedMs(s, now))}
                        {s.status === 'jeda' && ' · DIJEDA'}
                      </div>
                      <div className="who">Tagihan sementara <b style={{ color: 'var(--text)' }}>{rupiah(bill.total)}</b></div>
                      <div className="btnrow" style={{ marginTop: 12 }}>
                        <button className="btn small" onClick={() => togglePause(s)}>{s.status === 'aktif' ? 'Jeda' : 'Lanjut'}</button>
                        <button className="btn small" onClick={() => addTime(s, 30)}>+30 mnt</button>
                        <button className="btn small" onClick={() => addTime(s, 60)}>+1 jam</button>
                        <button className="btn small" onClick={() => setItemSessionId(s.id)}>+ Item</button>
                        <button className="btn small" onClick={() => setMoveSessionId(s.id)}>Pindah PC</button>
                        <button className="btn small primary" onClick={() => setPaySessionId(s.id)}>Akhiri & Bayar</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="timer muted">--:--</div>
                      <div className="who">{pc.note || 'Siap dipakai'}</div>
                      <div className="btnrow" style={{ marginTop: 12 }}>
                        <button className="btn small primary" disabled={pc.status === 'rusak' || pc.status === 'maintenance'}
                          onClick={() => setStartPcId(pc.id)}>Mulai Sesi</button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

      {unpaid.length > 0 && (
        <div className="glass card" style={{ marginTop: 16 }}>
          <h3>Belum Lunas</h3>
          <div className="tablewrap"><table>
            <thead><tr><th>Pelanggan</th><th>PC</th><th>Selesai</th><th className="right">Tagihan</th><th /></tr></thead>
            <tbody>
              {unpaid.map((s) => (
                <tr key={s.id}>
                  <td><b>{s.customerName}</b></td>
                  <td>{state.pcs.find((p) => p.id === s.pcId)?.name ?? '-'}</td>
                  <td>{s.endedAt ? fmtDateTime(s.endedAt) : '-'}</td>
                  <td className="right">{rupiah(s.total)}</td>
                  <td className="right"><button className="btn small primary" onClick={() => setPaySessionId(s.id)}>Bayar</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      )}

      {startPcId && <StartSessionModal pcId={startPcId} onClose={() => setStartPcId(null)} />}
      {paySessionId && (
        <PayModal sessionId={paySessionId} onClose={() => setPaySessionId(null)}
          onReceipt={(s) => { setPaySessionId(null); setReceipt(s); }} />
      )}
      {itemSessionId && <AddItemModal sessionId={itemSessionId} onClose={() => setItemSessionId(null)} />}
      {moveSessionId && <MoveModal sessionId={moveSessionId} onClose={() => setMoveSessionId(null)} />}
      {receipt && <ReceiptModal session={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

function StartSessionModal({ pcId, onClose }: { pcId: string; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const pc = state.pcs.find((p) => p.id === pcId);
  const [name, setName] = useState('');
  const [memberId, setMemberId] = useState('');
  const [packageId, setPackageId] = useState(state.packages[0]?.id ?? '');
  const member = state.members.find((m) => m.id === memberId);

  const submit = async () => {
    const pkg = state.packages.find((p) => p.id === packageId);
    const customer = member ? member.name : name.trim();
    if (!customer) { toast('Isi nama pelanggan atau pilih member'); return; }
    if (pkg?.kind === 'member' && !member) { toast('Paket member hanya untuk member'); return; }
    const session: Session = {
      id: uid(), pcId, memberId: member?.id ?? null, customerName: customer,
      startedAt: new Date().toISOString(), endedAt: null, pausedAt: null, pausedTotalMs: 0,
      packageId: pkg?.id ?? null, plannedMinutes: pkg?.minutes ?? 60,
      status: 'aktif', items: [], discount: 0, paymentMethod: null, paidAmount: 0, total: 0,
    };
    if (state.settings.notificationsEnabled !== false) {
      const permission = await getNotificationPermission().catch(() => 'unsupported' as const);
      if (permission === 'prompt') {
        const result = await requestNotificationPermission().catch(() => 'unsupported' as const);
        if (result !== 'granted') toast('Sesi tetap dimulai; izin notifikasi belum diberikan');
      }
    }
    update((st) => ({
      ...st,
      sessions: [session, ...st.sessions],
      pcs: st.pcs.map((p) => (p.id === pcId ? { ...p, status: 'dipakai' as const } : p)),
      queue: st.queue.filter((q) => q.name.toLowerCase() !== customer.toLowerCase()),
    }), `Memulai sesi ${pc?.name} untuk ${customer}${pkg ? ` (${pkg.name})` : ''}`);
    toast(`Sesi ${pc?.name} dimulai`);
    onClose();
  };

  return (
    <Modal title={`Mulai Sesi ${pc?.name ?? ''}`} sub="Pilih pelanggan dan paket bermain." onClose={onClose}>
      <Field label="Member (opsional)">
        <select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
          <option value="">— Bukan member —</option>
          {state.members.map((m) => <option key={m.id} value={m.id}>{m.name} · saldo {rupiah(m.balance)}</option>)}
        </select>
      </Field>
      {!member && (
        <Field label="Nama pelanggan">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama pelanggan" autoFocus />
        </Field>
      )}
      {member?.flagged && <p className="chip st-rusak" style={{ marginBottom: 12 }}>Perhatian: {member.note || 'member ditandai bermasalah'}</p>}
      <Field label="Paket">
        <select value={packageId} onChange={(e) => setPackageId(e.target.value)}>
          <option value="">Tarif reguler ({rupiah(state.settings.ratePerHour)}/jam)</option>
          {state.packages.map((p) => (
            <option key={p.id} value={p.id}>{p.name} · {p.minutes} menit · {rupiah(p.price)}</option>
          ))}
        </select>
      </Field>
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={() => void submit()}>Mulai Bermain</button>
      </div>
    </Modal>
  );
}

function AddItemModal({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const session = state.sessions.find((s) => s.id === sessionId);
  const [productId, setProductId] = useState(state.products[0]?.id ?? '');
  const [serviceIdx, setServiceIdx] = useState('0');
  const [tab, setTab] = useState<'produk' | 'layanan'>('produk');

  const add = () => {
    if (!session) return;
    if (tab === 'produk') {
      const product = state.products.find((p) => p.id === productId);
      if (!product) { toast('Pilih produk dulu'); return; }
      if (product.stock <= 0) { toast('Stok habis'); return; }
      update((st) => ({
        ...st,
        sessions: st.sessions.map((s) => s.id === sessionId
          ? { ...s, items: [...s.items, { id: uid(), name: product.name, price: product.sellPrice, qty: 1, kind: 'produk' as const }] }
          : s),
        products: st.products.map((p) => (p.id === product.id ? { ...p, stock: p.stock - 1 } : p)),
        stockMoves: [{ id: uid(), productId: product.id, type: 'jual' as const, qty: 1, date: new Date().toISOString(), note: `Tagihan ${session.customerName}` }, ...st.stockMoves],
      }), `Menambah ${product.name} ke tagihan ${session.customerName}`);
      toast(`${product.name} masuk tagihan`);
    } else {
      const svc = SERVICES[Number(serviceIdx)];
      update((st) => ({
        ...st,
        sessions: st.sessions.map((s) => s.id === sessionId
          ? { ...s, items: [...s.items, { id: uid(), name: svc.name, price: svc.price, qty: 1, kind: 'layanan' as const }] }
          : s),
      }), `Menambah layanan ${svc.name} ke tagihan ${session.customerName}`);
      toast(`${svc.name} masuk tagihan`);
    }
    onClose();
  };

  return (
    <Modal title="Tambah ke Tagihan" sub={`Untuk ${session?.customerName ?? ''}`} onClose={onClose}>
      <div className="btnrow" style={{ marginBottom: 14 }}>
        <button className={`btn small${tab === 'produk' ? ' primary' : ''}`} onClick={() => setTab('produk')}>Produk</button>
        <button className={`btn small${tab === 'layanan' ? ' primary' : ''}`} onClick={() => setTab('layanan')}>Layanan</button>
      </div>
      {tab === 'produk' ? (
        <Field label="Produk">
          <select value={productId} onChange={(e) => setProductId(e.target.value)}>
            {state.products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} · {rupiah(p.sellPrice)} · stok {p.stock}</option>
            ))}
          </select>
        </Field>
      ) : (
        <Field label="Layanan">
          <select value={serviceIdx} onChange={(e) => setServiceIdx(e.target.value)}>
            {SERVICES.map((s, i) => <option key={s.name} value={i}>{s.name} · {rupiah(s.price)}</option>)}
          </select>
        </Field>
      )}
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={add}>Tambahkan</button>
      </div>
    </Modal>
  );
}

function MoveModal({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const session = state.sessions.find((s) => s.id === sessionId);
  const free = state.pcs.filter((p) => p.status === 'kosong');
  const [target, setTarget] = useState(free[0]?.id ?? '');
  const move = () => {
    if (!session || !target) return;
    const from = state.pcs.find((p) => p.id === session.pcId);
    const to = state.pcs.find((p) => p.id === target);
    update((st) => ({
      ...st,
      sessions: st.sessions.map((s) => (s.id === sessionId ? { ...s, pcId: target } : s)),
      pcs: st.pcs.map((p) =>
        p.id === session.pcId ? { ...p, status: 'kosong' as const }
        : p.id === target ? { ...p, status: 'dipakai' as const } : p),
    }), `Memindah ${session.customerName} dari ${from?.name} ke ${to?.name}`);
    toast(`Pindah ke ${to?.name}`);
    onClose();
  };
  return (
    <Modal title="Pindah PC" sub={`${session?.customerName ?? ''} pindah ke PC kosong.`} onClose={onClose}>
      {free.length === 0
        ? <Empty title="Tidak ada PC kosong" sub="Semua PC sedang dipakai atau tidak tersedia." />
        : (
          <Field label="PC tujuan">
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {free.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.spec}</option>)}
            </select>
          </Field>
        )}
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" disabled={free.length === 0} onClick={move}>Pindahkan</button>
      </div>
    </Modal>
  );
}

function PayModal({ sessionId, onClose, onReceipt }: {
  sessionId: string; onClose: () => void; onReceipt: (s: Session) => void;
}) {
  const { state, now, update, toast } = useApi();
  const session = state.sessions.find((s) => s.id === sessionId);
  const [discount, setDiscount] = useState(String(session?.discount ?? 0));
  const [method, setMethod] = useState<PaymentMethod>('tunai');
  const [paid, setPaid] = useState('');
  if (!session) return null;
  const pc = state.pcs.find((p) => p.id === session.pcId);
  const pkg = session.packageId ? state.packages.find((p) => p.id === session.packageId) : undefined;
  const member = session.memberId ? state.members.find((m) => m.id === session.memberId) : undefined;
  const draft: Session = { ...session, discount: Number(discount) || 0 };
  const bill = billBreakdown(draft, pkg, state.settings, now);
  const paidNum = method === 'saldo' ? bill.total : Number(paid) || 0;
  const change = changeAmount(bill.total, paidNum);
  const isUnpaidFlow = session.status === 'belum-lunas';

  const finish = (lunas: boolean) => {
    if (lunas && method === 'saldo') {
      if (!member) { toast('Bayar saldo hanya untuk member'); return; }
      if (member.balance < bill.total) { toast(`Saldo member kurang (${rupiah(member.balance)})`); return; }
    }
    if (lunas && method === 'tunai' && paidNum < bill.total) {
      toast('Uang diterima kurang dari total'); return;
    }
    const ended: Session = {
      ...draft,
      endedAt: session.endedAt ?? new Date().toISOString(),
      status: lunas ? 'selesai' : 'belum-lunas',
      paymentMethod: lunas ? method : null,
      paidAmount: lunas ? paidNum : 0,
      total: bill.total,
    };
    update((st) => ({
      ...st,
      sessions: st.sessions.map((s) => (s.id === sessionId ? ended : s)),
      pcs: isUnpaidFlow ? st.pcs : st.pcs.map((p) => (p.id === session.pcId ? { ...p, status: 'kosong' as const } : p)),
      members: member && lunas
        ? st.members.map((m) => m.id === member.id
          ? { ...m, balance: method === 'saldo' ? m.balance - bill.total : m.balance, points: m.points + pointsFor(bill.total) }
          : m)
        : st.members,
      transactions: lunas
        ? [{
            id: uid(), date: new Date().toISOString(), type: 'masuk' as const, category: 'Billing',
            amount: bill.total, note: `Sesi ${pc?.name ?? ''} · ${session.customerName}`, method,
          }, ...st.transactions]
        : st.transactions,
    }), lunas
      ? `Pembayaran ${session.customerName} ${rupiah(bill.total)} via ${method}`
      : `Sesi ${session.customerName} ditutup belum lunas ${rupiah(bill.total)}`);
    toast(lunas ? `Lunas ${rupiah(bill.total)}${change > 0 ? ` · kembalian ${rupiah(change)}` : ''}` : 'Ditandai belum lunas');
    if (lunas) onReceipt(ended); else onClose();
  };

  return (
    <Modal title={`Tagihan ${pc?.name ?? ''}`} sub={`${session.customerName} · mulai ${fmtDateTime(session.startedAt)}`} onClose={onClose}>
      <div className="receipt">
        <div className="row"><span>PC ({pkg ? pkg.name : 'tarif reguler'}, {fmtDuration(sessionElapsedMs(session, now))})</span><span>{rupiah(bill.pc)}</span></div>
        {session.items.map((i) => (
          <div className="row" key={i.id}><span>{i.name} ×{i.qty}</span><span>{rupiah(i.price * i.qty)}</span></div>
        ))}
        <hr />
        <div className="row"><span>Subtotal</span><span>{rupiah(bill.subtotal)}</span></div>
        {bill.discount > 0 && <div className="row"><span>Diskon</span><span>-{rupiah(bill.discount)}</span></div>}
        {bill.tax > 0 && <div className="row"><span>Pajak {state.settings.taxPercent}%</span><span>{rupiah(bill.tax)}</span></div>}
        {bill.serviceFee > 0 && <div className="row"><span>Biaya layanan</span><span>{rupiah(bill.serviceFee)}</span></div>}
        <div className="row" style={{ fontWeight: 800, fontSize: 16 }}><span>Total</span><span>{rupiah(bill.total)}</span></div>
      </div>
      <div className="formgrid" style={{ marginTop: 14 }}>
        <Field label="Diskon (Rp)">
          <input type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
        </Field>
        <Field label="Metode pembayaran">
          <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            <option value="tunai">Tunai</option>
            <option value="qris">QRIS (catat)</option>
            <option value="transfer">Transfer (catat)</option>
            {member && <option value="saldo">Saldo member ({rupiah(member.balance)})</option>}
          </select>
        </Field>
        {method === 'tunai' && (
          <Field label="Uang diterima (Rp)">
            <input type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={String(bill.total)} />
          </Field>
        )}
        {method === 'tunai' && paidNum > 0 && (
          <Field label="Kembalian">
            <input value={rupiah(change)} readOnly />
          </Field>
        )}
      </div>
      <div className="actions">
        {!isUnpaidFlow && <button className="btn" onClick={() => finish(false)}>Tutup, Belum Lunas</button>}
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={() => finish(true)}>Bayar Lunas</button>
      </div>
    </Modal>
  );
}

function ReceiptModal({ session, onClose }: { session: Session; onClose: () => void }) {
  const { state } = useApi();
  const pc = state.pcs.find((p) => p.id === session.pcId);
  const pkg = session.packageId ? state.packages.find((p) => p.id === session.packageId) : undefined;
  const lines = [
    state.settings.name,
    state.settings.address,
    '--------------------------------',
    `PC       : ${pc?.name ?? '-'}`,
    `Pelanggan: ${session.customerName}`,
    `Paket    : ${pkg ? pkg.name : 'Tarif reguler'}`,
    `Mulai    : ${fmtDateTime(session.startedAt)}`,
    `Selesai  : ${session.endedAt ? fmtDateTime(session.endedAt) : '-'}`,
    ...session.items.map((i) => `${i.name} x${i.qty} : ${rupiah(i.price * i.qty)}`),
    '--------------------------------',
    `TOTAL    : ${rupiah(session.total)}`,
    `Bayar    : ${rupiah(session.paidAmount)} (${session.paymentMethod ?? '-'})`,
    `Kembali  : ${rupiah(changeAmount(session.total, session.paidAmount))}`,
    'Terima kasih sudah bermain!',
  ].filter(Boolean);

  return (
    <Modal title="Struk Digital" onClose={onClose}>
      <div className="receipt receipt-print">
        {lines.map((l, i) => <div key={i} className={i < 2 ? 'center' : ''}>{l}</div>)}
      </div>
      <div className="actions">
        <button className="btn" onClick={() => download(`struk-${session.id}.txt`, lines.join('\n'), 'text/plain')}>Simpan Struk</button>
        <button className="btn" onClick={() => window.print()}>Cetak</button>
        <button className="btn primary" onClick={onClose}>Selesai</button>
      </div>
    </Modal>
  );
}
