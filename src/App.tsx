import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Pc, WarnetState } from './types';
import { ApiCtx, Field, Icon, type Api } from './ui';
import { uid } from './logic';
import {
  clearSession, loadOrCreateWorkspace, loadSession, saveSession,
  saveWorkspace, type AccountProfile,
} from './auth';
import Login from './views/Login';
import {
  buildBillingNotificationPlans, cancelAccountNotifications, hasFiredWebNotification,
  isNativeApp, markWebNotificationFired, sessionEndsAt, showWebNotification,
  syncNativeBillingNotifications,
} from './notifications';
import Dashboard from './views/Dashboard';
import Billing from './views/Billing';
import Pcs from './views/Pcs';
import Members from './views/Members';
import Kasir from './views/Kasir';
import Finance from './views/Finance';
import Operators from './views/Operators';
import SettingsView from './views/Settings';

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

export default function App() {
  const [profile, setProfile] = useState<AccountProfile | null>(() => loadSession(localStorage));
  const [state, setState] = useState<WarnetState | null>(() => {
    const session = loadSession(localStorage);
    return session ? loadOrCreateWorkspace(localStorage, session) : null;
  });
  const [view, setView] = useState('dashboard');
  const [now, setNow] = useState(Date.now());
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!profile || !state) return;
    try {
      saveWorkspace(localStorage, profile, state);
    } catch {
      // Penyimpanan penuh: data tetap tersedia di memori selama sesi ini.
    }
    document.documentElement.dataset.theme = state.settings.theme;
  }, [profile, state]);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3400);
  }, []);

  const login = useCallback((nextProfile: AccountProfile) => {
    saveSession(localStorage, nextProfile);
    setProfile(nextProfile);
    setState(loadOrCreateWorkspace(localStorage, nextProfile));
    setView('dashboard');
  }, []);

  const logout = useCallback(() => {
    const accountSub = profile?.id;
    window.google?.accounts.id.disableAutoSelect();
    clearSession(localStorage);
    setProfile(null);
    setState(null);
    setView('dashboard');
    if (accountSub) void cancelAccountNotifications(localStorage, accountSub).catch(() => undefined);
  }, [profile]);

  const update = useCallback((fn: (s: WarnetState) => WarnetState, activity?: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      if (!activity) return next;
      const actor = next.operators.find((o) => o.id === next.currentOperatorId)?.name ?? 'Operator';
      return {
        ...next,
        activities: [{ id: uid(), date: new Date().toISOString(), actor, action: activity }, ...next.activities].slice(0, 300),
      };
    });
  }, []);

  const operator = state?.operators.find((o) => o.id === state.currentOperatorId) ?? state?.operators[0];
  const notificationPlans = useMemo(
    () => (profile && state ? buildBillingNotificationPlans(state, profile.id) : []),
    [profile, state],
  );

  useEffect(() => {
    if (!profile || !state || !isNativeApp()) return;
    void syncNativeBillingNotifications(localStorage, profile.id, state, notificationPlans)
      .catch(() => undefined);
  }, [profile, state, notificationPlans]);

  useEffect(() => {
    if (!profile || !state || isNativeApp()) return;
    const timers = notificationPlans.map((plan) => window.setTimeout(() => {
      if (hasFiredWebNotification(localStorage, profile.id, plan.key)) return;
      markWebNotificationFired(localStorage, profile.id, plan.key);
      toast(plan.title);
      void showWebNotification(plan, state).catch(() => undefined);
    }, Math.max(0, plan.at - Date.now())));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [profile, state, notificationPlans, toast]);

  useEffect(() => {
    if (!profile || !state || isNativeApp() || state.settings.notificationsEnabled === false) return;
    for (const session of state.sessions) {
      const endsAt = sessionEndsAt(session);
      if (!endsAt || endsAt > now) continue;
      const key = `${session.id}:finished:${endsAt}`;
      if (hasFiredWebNotification(localStorage, profile.id, key)) continue;
      const pc = state.pcs.find((item) => item.id === session.pcId);
      const plan = {
        key,
        title: `Billing ${pc?.name ?? 'PC'} selesai`,
        body: `${session.customerName}, waktu bermain berakhir. Periksa tagihan di WarnetKu.`,
      };
      markWebNotificationFired(localStorage, profile.id, key);
      toast(plan.title);
      void showWebNotification(plan, state).catch(() => undefined);
    }
  }, [profile, state, now, toast]);

  const api: Api | null = useMemo(() => {
    if (!state || !profile || !operator) return null;
    return {
      state, now, operator, profile, logout,
      canAdmin: operator.role === 'pemilik' || operator.role === 'admin',
      isOwner: operator.role === 'pemilik',
      update, toast,
    };
  }, [state, now, operator, profile, logout, update, toast]);

  if (!profile || !state || !api || !operator) {
    return (
      <>
        <div className="aurora" aria-hidden="true"><i /><i /><i /><i /></div>
        <Login onLogin={login} />
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </>
    );
  }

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
          <AccountChip profile={profile} operatorName={operator.name} role={operator.role} onLogout={logout} />
        </aside>

        <main className="main">
          <div className="mobile-account glass">
            <ProfileAvatar profile={profile} />
            <div>
              <b>{profile.name}</b>
              <span>{profile.identifier} · {profile.provider === 'google' ? 'Google' : 'Lokal'}</span>
            </div>
            <button className="btn small" onClick={logout}>Keluar</button>
          </div>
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
        {!state.onboardingComplete && <Onboarding state={state} update={update} toast={toast} />}
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </div>
    </ApiCtx.Provider>
  );
}

function ProfileAvatar({ profile }: { profile: AccountProfile }) {
  if (profile.picture) return <img className="profile-avatar" src={profile.picture} alt="" referrerPolicy="no-referrer" />;
  return <span className="profile-avatar profile-initial">{profile.name.slice(0, 1).toUpperCase()}</span>;
}

function AccountChip({ profile, operatorName, role, onLogout }: {
  profile: AccountProfile; operatorName: string; role: string; onLogout: () => void;
}) {
  return (
    <div className="operator-chip glass account-chip">
      <div className="account-row">
        <ProfileAvatar profile={profile} />
        <div>
          <b>{profile.name}</b>
          <span>{profile.identifier} · {profile.provider === 'google' ? 'Google' : 'Lokal'}</span>
        </div>
      </div>
      <span className="account-role">{operatorName} · {role} · sedang bertugas</span>
      <button className="btn small" onClick={onLogout}>Keluar / Ganti Akun</button>
    </div>
  );
}

function Onboarding({ state, update, toast }: {
  state: WarnetState;
  update: Api['update'];
  toast: (msg: string) => void;
}) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [openHour, setOpenHour] = useState(state.settings.openHour);
  const [closeHour, setCloseHour] = useState(state.settings.closeHour);
  const [ratePerHour, setRatePerHour] = useState(state.settings.ratePerHour);
  const [pcCount, setPcCount] = useState(0);

  const finish = (skip = false) => {
    const count = skip ? 0 : Math.min(100, Math.max(0, Math.floor(pcCount) || 0));
    const pcs: Pc[] = Array.from({ length: count }, (_, i) => ({
      id: uid(),
      name: `PC-${String(i + 1).padStart(2, '0')}`,
      spec: '', monitor: '', keyboard: '', mouse: '', headset: '',
      status: 'kosong', note: '', repairs: [], col: i % 4, row: Math.floor(i / 4),
    }));
    update((st) => ({
      ...st,
      onboardingComplete: true,
      pcs: skip ? st.pcs : [...st.pcs, ...pcs],
      settings: skip ? st.settings : {
        ...st.settings,
        name: name.trim() || 'WarnetKu',
        address: address.trim(),
        openHour,
        closeHour,
        ratePerHour: Math.max(0, ratePerHour || 0),
      },
    }));
    toast(skip ? 'Masuk ke dashboard kosong' : 'Warnet siap dikelola dari data kosong');
  };

  return (
    <div className="modal-back onboarding-back">
      <div className="modal wide onboarding" role="dialog" aria-label="Pengaturan awal warnet">
        <span className="login-eyebrow">Workspace baru</span>
        <h2>Atur warnetmu</h2>
        <p className="sub">
          Data awalmu kosong. Isi profil dasar sekarang, atau lewati dan tambahkan semuanya nanti.
        </p>
        <div className="formgrid">
          <Field label="Nama warnet">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama warnet kamu" autoFocus />
          </Field>
          <Field label="Jumlah PC awal (opsional)">
            <input type="number" min="0" max="100" value={pcCount} onChange={(e) => setPcCount(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Alamat" full>
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Alamat warnet" />
          </Field>
          <Field label="Jam buka"><input type="time" value={openHour} onChange={(e) => setOpenHour(e.target.value)} /></Field>
          <Field label="Jam tutup"><input type="time" value={closeHour} onChange={(e) => setCloseHour(e.target.value)} /></Field>
          <Field label="Tarif dasar per jam (Rp)">
            <input type="number" min="0" value={ratePerHour} onChange={(e) => setRatePerHour(Number(e.target.value) || 0)} />
          </Field>
        </div>
        <p className="muted onboarding-note">
          PC awal dibuat berstatus kosong tanpa spesifikasi contoh. Paket, member, produk, dan transaksi tetap kosong.
        </p>
        <div className="actions">
          <button className="btn" onClick={() => finish(true)}>Lewati, Dashboard Kosong</button>
          <button className="btn primary" onClick={() => finish(false)}>Simpan &amp; Mulai</button>
        </div>
      </div>
    </div>
  );
}
