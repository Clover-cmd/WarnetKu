import { useMemo, useState } from 'react';
import { useApi, Modal, Field, Empty } from '../ui';
import type { Product } from '../types';
import { uid, rupiah, isLowStock, productProfit, applyStockMove, fmtDateTime } from '../logic';

const CATEGORIES = ['Makanan', 'Minuman', 'Voucher', 'Aksesoris', 'Lainnya'];
const SERVICES = [
  { name: 'Print hitam putih', price: 1000 }, { name: 'Print warna', price: 3000 },
  { name: 'Fotokopi', price: 500 }, { name: 'Scan dokumen', price: 2000 },
  { name: 'Top-up game', price: 11000 },
];

export default function Kasir() {
  const { state, update, toast, canAdmin } = useApi();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('semua');
  const [editing, setEditing] = useState<Product | null>(null);
  const [stockId, setStockId] = useState<string | null>(null);
  const [cart, setCart] = useState<{ productId: string; qty: number }[]>([]);
  const [serviceSales, setServiceSales] = useState<{ name: string; price: number; qty: number }[]>([]);
  const [method, setMethod] = useState('tunai');
  const [paid, setPaid] = useState('');

  const products = useMemo(() => state.products.filter((p) =>
    (category === 'semua' || p.category === category) &&
    p.name.toLowerCase().includes(search.toLowerCase())), [state.products, search, category]);

  const cartTotal = cart.reduce((sum, c) => {
    const p = state.products.find((x) => x.id === c.productId);
    return sum + (p ? p.sellPrice * c.qty : 0);
  }, 0) + serviceSales.reduce((sum, s) => sum + s.price * s.qty, 0);

  const addToCart = (p: Product) => {
    const existing = cart.find((c) => c.productId === p.id);
    const qty = (existing?.qty ?? 0) + 1;
    if (qty > p.stock) { toast('Stok tidak cukup'); return; }
    setCart(existing ? cart.map((c) => (c.productId === p.id ? { ...c, qty } : c)) : [...cart, { productId: p.id, qty }]);
  };

  const checkout = () => {
    if (cartTotal <= 0) { toast('Keranjang kosong'); return; }
    const paidNum = method === 'tunai' ? Number(paid) || 0 : cartTotal;
    if (method === 'tunai' && paidNum < cartTotal) { toast('Uang diterima kurang'); return; }
    const names = [
      ...cart.map((c) => `${state.products.find((p) => p.id === c.productId)?.name} ×${c.qty}`),
      ...serviceSales.map((s) => `${s.name} ×${s.qty}`),
    ].join(', ');
    update((st) => ({
      ...st,
      products: st.products.map((p) => {
        const c = cart.find((x) => x.productId === p.id);
        return c ? { ...p, stock: applyStockMove(p.stock, 'jual', c.qty) } : p;
      }),
      stockMoves: [
        ...cart.map((c) => ({
          id: uid(), productId: c.productId, type: 'jual' as const, qty: c.qty,
          date: new Date().toISOString(), note: 'Penjualan kasir',
        })),
        ...st.stockMoves,
      ],
      transactions: [{
        id: uid(), date: new Date().toISOString(), type: 'masuk' as const, category: 'Kasir',
        amount: cartTotal, note: names, method,
      }, ...st.transactions],
    }), `Penjualan kasir ${rupiah(cartTotal)}`);
    toast(`Terjual ${rupiah(cartTotal)}${paidNum > cartTotal ? ` · kembalian ${rupiah(paidNum - cartTotal)}` : ''}`);
    setCart([]); setServiceSales([]); setPaid('');
  };

  return (
    <div>
      <div className="topbar">
        <div><h1>Kasir & Stok</h1><p>Makanan, minuman, voucher, aksesoris, dan layanan print.</p></div>
        {canAdmin && (
          <button className="btn primary" onClick={() => setEditing({
            id: uid(), name: '', category: 'Makanan', stock: 0, minStock: 5, costPrice: 0, sellPrice: 0,
          })}>+ Produk Baru</button>
        )}
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Cari produk…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="semua">Semua kategori</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="grid two">
        <div className="glass card" style={{ gridColumn: '1 / -1' }}>
          <h3>Produk ({products.length})</h3>
          {products.length === 0
            ? <Empty title="Tidak ada produk" sub="Tambahkan produk untuk mulai berjualan." />
            : (
              <div className="tablewrap"><table>
                <thead><tr><th>Produk</th><th>Kategori</th><th className="right">Stok</th><th className="right">Modal</th><th className="right">Jual</th><th className="right">Untung</th><th /></tr></thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td><b>{p.name}</b>{isLowStock(p) && <> <span className="chip st-rusak">Stok rendah</span></>}</td>
                      <td>{p.category}</td>
                      <td className="right">{p.stock}</td>
                      <td className="right nowrap">{rupiah(p.costPrice)}</td>
                      <td className="right nowrap"><b>{rupiah(p.sellPrice)}</b></td>
                      <td className="right nowrap">{rupiah(productProfit(p))}</td>
                      <td className="right nowrap">
                        <button className="btn small primary" disabled={p.stock <= 0} onClick={() => addToCart(p)}>+ Keranjang</button>{' '}
                        {canAdmin && <button className="btn small" onClick={() => setStockId(p.id)}>Stok</button>}{' '}
                        {canAdmin && <button className="btn small" onClick={() => setEditing({ ...p })}>Edit</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
        </div>

        <div className="glass card">
          <h3>Layanan Cepat</h3>
          <div className="btnrow">
            {SERVICES.map((s) => (
              <button key={s.name} className="btn small" onClick={() => {
                const existing = serviceSales.find((x) => x.name === s.name);
                setServiceSales(existing
                  ? serviceSales.map((x) => (x.name === s.name ? { ...x, qty: x.qty + 1 } : x))
                  : [...serviceSales, { ...s, qty: 1 }]);
              }}>{s.name} · {rupiah(s.price)}</button>
            ))}
          </div>
          <h3 style={{ marginTop: 20 }}>Riwayat Stok Terakhir</h3>
          {state.stockMoves.length === 0
            ? <p className="muted">Belum ada pergerakan stok.</p>
            : state.stockMoves.slice(0, 6).map((m) => (
              <div className="bar-row" key={m.id}>
                <span className="lbl">{m.type}</span>
                <span style={{ flex: 1 }}>{state.products.find((p) => p.id === m.productId)?.name ?? '-'} ×{m.qty}
                  <span className="muted"> · {fmtDateTime(m.date)}</span></span>
              </div>
            ))}
        </div>

        <div className="glass card">
          <h3>Keranjang</h3>
          {cart.length === 0 && serviceSales.length === 0
            ? <Empty title="Keranjang kosong" sub="Klik + Keranjang pada produk atau layanan." />
            : (
              <div>
                {cart.map((c) => {
                  const p = state.products.find((x) => x.id === c.productId);
                  if (!p) return null;
                  return (
                    <div className="bar-row" key={c.productId}>
                      <span style={{ flex: 1 }}><b>{p.name}</b> ×{c.qty}</span>
                      <span>{rupiah(p.sellPrice * c.qty)}</span>
                      <button className="btn small" onClick={() => setCart(cart.filter((x) => x.productId !== c.productId))}>Hapus</button>
                    </div>
                  );
                })}
                {serviceSales.map((s) => (
                  <div className="bar-row" key={s.name}>
                    <span style={{ flex: 1 }}><b>{s.name}</b> ×{s.qty}</span>
                    <span>{rupiah(s.price * s.qty)}</span>
                    <button className="btn small" onClick={() => setServiceSales(serviceSales.filter((x) => x.name !== s.name))}>Hapus</button>
                  </div>
                ))}
                <div className="bar-row" style={{ fontSize: 17 }}>
                  <span style={{ flex: 1 }}><b>Total</b></span><b>{rupiah(cartTotal)}</b>
                </div>
                <div className="formgrid" style={{ marginTop: 10 }}>
                  <Field label="Metode">
                    <select value={method} onChange={(e) => setMethod(e.target.value)}>
                      <option value="tunai">Tunai</option><option value="qris">QRIS (catat)</option><option value="transfer">Transfer (catat)</option>
                    </select>
                  </Field>
                  {method === 'tunai' && (
                    <Field label="Uang diterima (Rp)">
                      <input type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={String(cartTotal)} />
                    </Field>
                  )}
                </div>
                <button className="btn primary" style={{ width: '100%' }} onClick={checkout}>Bayar & Selesai</button>
              </div>
            )}
        </div>
      </div>

      {editing && <ProductModal product={editing} onClose={() => setEditing(null)} />}
      {stockId && <StockModal productId={stockId} onClose={() => setStockId(null)} />}
    </div>
  );
}

function ProductModal({ product: initial, onClose }: { product: Product; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const [p, setP] = useState(initial);
  const isNew = !state.products.some((x) => x.id === p.id);
  const save = () => {
    if (!p.name.trim()) { toast('Nama produk wajib diisi'); return; }
    update((st) => ({
      ...st,
      products: isNew ? [...st.products, p] : st.products.map((x) => (x.id === p.id ? p : x)),
    }), `${isNew ? 'Menambah' : 'Mengubah'} produk ${p.name}`);
    toast('Produk tersimpan');
    onClose();
  };
  const remove = () => {
    if (!window.confirm(`Hapus produk ${p.name}?`)) return;
    update((st) => ({ ...st, products: st.products.filter((x) => x.id !== p.id) }), `Menghapus produk ${p.name}`);
    onClose();
  };
  const num = (v: string) => Math.max(0, Number(v) || 0);
  return (
    <Modal title={isNew ? 'Produk Baru' : `Edit ${initial.name}`} onClose={onClose}>
      <div className="formgrid">
        <Field label="Nama produk"><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} autoFocus /></Field>
        <Field label="Kategori">
          <select value={p.category} onChange={(e) => setP({ ...p, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Stok"><input type="number" min="0" value={p.stock} onChange={(e) => setP({ ...p, stock: num(e.target.value) })} /></Field>
        <Field label="Stok minimum"><input type="number" min="0" value={p.minStock} onChange={(e) => setP({ ...p, minStock: num(e.target.value) })} /></Field>
        <Field label="Harga modal (Rp)"><input type="number" min="0" value={p.costPrice} onChange={(e) => setP({ ...p, costPrice: num(e.target.value) })} /></Field>
        <Field label="Harga jual (Rp)"><input type="number" min="0" value={p.sellPrice} onChange={(e) => setP({ ...p, sellPrice: num(e.target.value) })} /></Field>
      </div>
      <p className="muted">Keuntungan per item: <b style={{ color: 'var(--text)' }}>{rupiah(productProfit(p))}</b></p>
      <div className="actions">
        {!isNew && <button className="btn danger" onClick={remove}>Hapus</button>}
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={save}>Simpan</button>
      </div>
    </Modal>
  );
}

function StockModal({ productId, onClose }: { productId: string; onClose: () => void }) {
  const { state, update, toast } = useApi();
  const product = state.products.find((p) => p.id === productId);
  const [type, setType] = useState<'masuk' | 'keluar'>('masuk');
  const [qty, setQty] = useState('10');
  const [note, setNote] = useState('');
  if (!product) return null;
  const submit = () => {
    const value = Math.max(0, Number(qty) || 0);
    if (value <= 0) { toast('Jumlah tidak valid'); return; }
    update((st) => ({
      ...st,
      products: st.products.map((p) => (p.id === productId ? { ...p, stock: applyStockMove(p.stock, type, value) } : p)),
      stockMoves: [{ id: uid(), productId, type, qty: value, date: new Date().toISOString(), note: note || (type === 'masuk' ? 'Restock' : 'Stok keluar') }, ...st.stockMoves],
    }), `Stok ${type} ${product.name} ×${value}`);
    toast('Stok diperbarui');
    onClose();
  };
  return (
    <Modal title={`Stok ${product.name}`} sub={`Stok sekarang ${product.stock}`} onClose={onClose}>
      <div className="formgrid">
        <Field label="Jenis">
          <select value={type} onChange={(e) => setType(e.target.value as 'masuk' | 'keluar')}>
            <option value="masuk">Stok masuk</option><option value="keluar">Stok keluar</option>
          </select>
        </Field>
        <Field label="Jumlah"><input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label="Catatan" full><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mis. belanja di grosir" /></Field>
      </div>
      <div className="actions">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn primary" onClick={submit}>Simpan Stok</button>
      </div>
    </Modal>
  );
}
