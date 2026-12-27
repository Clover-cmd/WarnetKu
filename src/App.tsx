import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WarnetState } from './types';
import { ApiCtx, Icon, type Api } from './ui';
import { uid } from './logic';
import { seedState } from './seed';
import { validateState } from './validate';
import Dashboard from './views/Dashboard';
import Billing from './views/Billing';
import Pcs from './views/Pcs';
import Members from './views/Members';
import Kasir from './views/Kasir';
import Finance from './views/Finance';
import Operators from './views/Operators';
import SettingsView from './views/Settings';

const STORAGE_KEY = 'warnetku-state-v1';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'billing', label: 'Billing', icon: 'billing' },
  { id: 'pc', label: 'PC & Denah', icon: 'pc' },
  { id: 'member', label: 'Member', icon: 'member' },
  { id: 'kasir', label: 'Kasir & Stok', icon: 'kasir' },
  { id: 'keuangan', label: 'Keuangan', icon: 'keuangan' },
  { id: 'operator', label: 'Operator', icon: 'operator' },
  { id: 'pengaturan', label: 'Pengaturan', icon: 'pengaturan' },
];

function loadState(): WarnetState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (validateState(parsed) === null) return parsed as WarnetState;
    }
  } catch {
    // data rusak -> mulai dari data contoh
  }
  return seedState();
}

export default function App() {
  const [state, setState] = useState<WarnetState>(loadState);
  const [view, setView] = useState('dashboard');
  const [now, setNow] = useState(Date.now());
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // penyimpanan penuh: abaikan, data tetap di memori
    }
    document.documentElement.dataset.theme = state.settings.theme;
  }, [state]);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3400);
  }, []);

  const operator = state.operators.find((o) => o.id === state.currentOperatorId) ?? state.operators[0];

  const update = useCallback((fn: (s: WarnetState) => WarnetState, activity?: string) => {
    setState((prev) => {
      const next = fn(prev);
      if (!activity) return next;
      const actor = next.operators.find((o) => o.id === next.currentOperatorId)?.name ?? 'Operator';
      return {
        ...next,
        activities: [{ id: uid(), date: new Date().toISOString(), actor, action: activity }, ...next.activities].slice(0, 300),
      };
    });
  }, []);

  const api: Api = useMemo(() => ({
    state, now, operator,
    canAdmin: operator.role === 'pemilik' || operator.role === 'admin',
    isOwner: operator.role === 'pemilik',
    update, toast,
  }), [state, now, operator, update, toast]);

  return (
    <ApiCtx.Provider value={api}>
      <div className="aurora" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="app">
        <aside className="sidebar glass">
          <div className="brand">
            <img src="./icon.svg" alt="" />
            <div><b>WarnetKu</b><span>Kelola warnet sejernih kaca</span></div>
          </div>
          {NAV.map((n) => (
            <button key={n.id} className={`navbtn${view === n.id ? ' active' : ''}`} onClick={() => setView(n.id)}>
              <Icon name={n.icon} />{n.label}
            </button>
          ))}
          <div className="spacer" />
          <div className="operator-chip glass">
            <b>{operator.name}</b>
            <span>{operator.role} · sedang bertugas</span>
          </div>
        </aside>

        <main className="main">
          {view === 'dashboard' && <Dashboard go={setView} />}
          {view === 'billing' && <Billing />}
          {view === 'pc' && <Pcs />}
          {view === 'member' && <Members />}
          {view === 'kasir' && <Kasir />}
          {view === 'keuangan' && <Finance />}
          {view === 'operator' && <Operators />}
          {view === 'pengaturan' && <SettingsView />}
        </main>

        <nav className="bottomnav glass">
          {NAV.map((n) => (
            <button key={n.id} className={view === n.id ? 'active' : ''} onClick={() => setView(n.id)}>
              <Icon name={n.icon} />{n.label.split(' ')[0]}
            </button>
          ))}
        </nav>
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </div>
    </ApiCtx.Provider>
  );
}
