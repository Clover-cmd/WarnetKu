import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Pc, WarnetState } from './types';
import { ApiCtx, Field, Icon, download, type Api } from './ui';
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
import Prediction from './views/Prediction';
import {
  SyncConflictError, addSyncHistory, createSupabaseClient, getDeviceId, loadSupabaseConfig,
  loadSyncMeta, pullCloudState, pushCloudState, queuePendingState, saveSyncMeta,
  subscribeCloudState, type CloudWorkspaceResult, type SyncMeta, type SyncStatus,
} from './cloud';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'billing', label: 'Billing', icon: 'billing' },
  { id: 'pc', label: 'PC & Denah', icon: 'pc' },
  { id: 'member', label: 'Member', icon: 'member' },
  { id: 'kasir', label: 'Kasir & Stok', icon: 'kasir' },
  { id: 'keuangan', label: 'Keuangan', icon: 'keuangan' },
  { id: 'prediksi', label: 'Prediksi Jam Ramai', icon: 'prediksi' },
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
  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);
  const [syncError, setSyncError] = useState('');
  const stateRef = useRef<WarnetState | null>(state);
  const profileRef = useRef<AccountProfile | null>(profile);
  const syncMetaRef = useRef<SyncMeta | null>(null);
  const lastSyncedJsonRef = useRef('');
  const applyingRemoteRef = useRef(false);
  const syncTimerRef = useRef<number | undefined>(undefined);
  const syncingRef = useRef(false);

  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { profileRef.current = profile; }, [profile]);
  useEffect(() => { syncMetaRef.current = syncMeta; }, [syncMeta]);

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

  const login = useCallback((nextProfile: AccountProfile, initialState?: WarnetState, revision?: number) => {
    saveSession(localStorage, nextProfile);
    setProfile(nextProfile);
    const workspace = initialState ?? loadOrCreateWorkspace(localStorage, nextProfile);
    setState(workspace);
    lastSyncedJsonRef.current = JSON.stringify(workspace);
    if (nextProfile.provider === 'cloud' && nextProfile.workspaceId) {
      const deviceId = getDeviceId(localStorage);
      const meta = loadSyncMeta(localStorage, nextProfile.workspaceId, deviceId);
      const nextMeta = {
        ...meta,
        revision: revision ?? meta.revision,
        status: navigator.onLine ? 'tersinkron' as const : 'offline' as const,
        lastSyncedAt: revision ? new Date().toISOString() : meta.lastSyncedAt,
      };
      saveSyncMeta(localStorage, nextMeta);
      setSyncMeta(nextMeta);
    } else {
      setSyncMeta(null);
    }
    setSyncError('');
    setView('dashboard');
  }, []);

  const loginCloud = useCallback((result: CloudWorkspaceResult) => {
    login(result.profile, result.state, result.revision);
  }, [login]);

  const logout = useCallback(() => {
    const accountSub = profile?.id;
    if (profile?.provider === 'cloud') {
      const config = loadSupabaseConfig(localStorage, {
        url: import.meta.env.VITE_SUPABASE_URL ?? '',
        anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
      });
      if (config) void createSupabaseClient(config).auth.signOut().catch(() => undefined);
    }
    window.google?.accounts.id.disableAutoSelect();
    clearSession(localStorage);
    setProfile(null);
    setState(null);
    setSyncMeta(null);
    setSyncError('');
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


  const persistMeta = useCallback((meta: SyncMeta) => {
    saveSyncMeta(localStorage, meta);
    syncMetaRef.current = meta;
    setSyncMeta(meta);
    return meta;
  }, []);

  const applyRemoteState = useCallback((nextState: WarnetState, revision: number, message: string) => {
    applyingRemoteRef.current = true;
    lastSyncedJsonRef.current = JSON.stringify(nextState);
    setState(nextState);
    const current = syncMetaRef.current;
    if (current) {
      persistMeta(addSyncHistory({
        ...current,
        revision,
        status: 'tersinkron',
        pending: null,
        conflict: null,
        lastSyncedAt: new Date().toISOString(),
      }, 'pull', message, revision));
    }
    window.setTimeout(() => { applyingRemoteRef.current = false; }, 0);
  }, [persistMeta]);

  const syncNow = useCallback(async () => {
    const currentProfile = profileRef.current;
    const currentState = stateRef.current;
    const currentMeta = syncMetaRef.current;
    if (!currentProfile || currentProfile.provider !== 'cloud' || !currentProfile.workspaceId || !currentProfile.cloudUserId || !currentState || !currentMeta) return;
    if (syncingRef.current) return;
    const config = loadSupabaseConfig(localStorage, {
      url: import.meta.env.VITE_SUPABASE_URL ?? '',
      anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
    });
    if (!config) {
      setSyncError('Konfigurasi Supabase belum tersedia di perangkat ini.');
      persistMeta({ ...currentMeta, status: 'belum-dikonfigurasi' });
      return;
    }
    if (!navigator.onLine) {
      const queued = queuePendingState(currentMeta, currentState, false);
      persistMeta(queued);
      setSyncError('Sedang offline. Perubahan disimpan di antrean perangkat ini.');
      return;
    }
    syncingRef.current = true;
    setSyncError('');
    persistMeta({ ...currentMeta, status: 'menyinkronkan' });
    try {
      const client = createSupabaseClient(config);
      const pendingState = currentMeta.pending?.state ?? currentState;
      const hasLocalChange = Boolean(currentMeta.pending)
        || JSON.stringify(currentState) !== lastSyncedJsonRef.current;
      if (hasLocalChange) {
        const pushed = await pushCloudState(client, {
          workspaceId: currentProfile.workspaceId,
          userId: currentProfile.cloudUserId,
          deviceId: getDeviceId(localStorage),
          state: pendingState,
          expectedRevision: currentMeta.pending?.baseRevision ?? currentMeta.revision,
        });
        lastSyncedJsonRef.current = JSON.stringify(pendingState);
        persistMeta(addSyncHistory({
          ...currentMeta,
          revision: pushed.revision,
          status: 'tersinkron',
          pending: null,
          conflict: null,
          lastSyncedAt: new Date().toISOString(),
        }, 'push', 'Perubahan perangkat ini tersinkron', pushed.revision));
      } else {
        const cloud = await pullCloudState(client, currentProfile.workspaceId);
        if (cloud.revision > currentMeta.revision) {
          applyRemoteState(cloud.state, cloud.revision, 'Perubahan perangkat lain diterima');
        } else {
          persistMeta({
            ...currentMeta,
            status: 'tersinkron',
            lastSyncedAt: new Date().toISOString(),
          });
        }
      }
    } catch (err) {
      if (err instanceof SyncConflictError) {
        const conflictMeta = addSyncHistory({
          ...currentMeta,
          status: 'konflik',
          pending: { state: currentState, baseRevision: currentMeta.revision, queuedAt: new Date().toISOString() },
          conflict: {
            localState: currentState,
            cloudState: err.cloudState,
            cloudRevision: err.cloudRevision,
            detectedAt: new Date().toISOString(),
          },
        }, 'konflik', 'Konflik revision terdeteksi; menunggu pilihan pengguna', err.cloudRevision);
        persistMeta(conflictMeta);
        setSyncError('Data cloud berubah dari perangkat lain. Pilih versi yang akan dipakai.');
      } else {
        const message = err instanceof Error ? err.message : 'Sinkronisasi gagal.';
        persistMeta(addSyncHistory({
          ...queuePendingState(currentMeta, currentState, navigator.onLine),
          status: navigator.onLine ? 'error' : 'offline',
        }, 'error', message));
        setSyncError(message);
      }
    } finally {
      syncingRef.current = false;
    }
  }, [applyRemoteState, persistMeta]);

  // Inisialisasi meta + tarik perubahan saat akun cloud dibuka kembali.
  useEffect(() => {
    if (!profile || profile.provider !== 'cloud' || !profile.workspaceId) return;
    const deviceId = getDeviceId(localStorage);
    const meta = loadSyncMeta(localStorage, profile.workspaceId, deviceId);
    syncMetaRef.current = meta;
    setSyncMeta(meta);
    if (stateRef.current) lastSyncedJsonRef.current = JSON.stringify(stateRef.current);
    const timer = window.setTimeout(() => { void syncNow(); }, 350);
    return () => window.clearTimeout(timer);
    // Hanya saat akun cloud berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  // Autosync debounce + antrean offline.
  useEffect(() => {
    if (!profile || profile.provider !== 'cloud' || !state || applyingRemoteRef.current) return;
    if (JSON.stringify(state) === lastSyncedJsonRef.current) return;
    const meta = syncMetaRef.current;
    if (!meta || meta.conflict) return;
    persistMeta(queuePendingState(meta, state, navigator.onLine));
    window.clearTimeout(syncTimerRef.current);
    if (navigator.onLine) {
      syncTimerRef.current = window.setTimeout(() => { void syncNow(); }, 1200);
    }
    return () => window.clearTimeout(syncTimerRef.current);
  }, [profile, state, persistMeta, syncNow]);

  // Online kembali: flush antrean. Polling ringan menjadi fallback realtime.
  useEffect(() => {
    if (!profile || profile.provider !== 'cloud') return;
    const onOnline = () => { void syncNow(); };
    const onOffline = () => {
      const meta = syncMetaRef.current;
      const currentState = stateRef.current;
      if (meta && currentState) persistMeta(queuePendingState(meta, currentState, false));
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const poll = window.setInterval(() => { if (navigator.onLine) void syncNow(); }, 60_000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(poll);
    };
  }, [profile, persistMeta, syncNow]);

  // Realtime Supabase: perubahan perangkat lain ditarik bila tidak ada konflik lokal.
  useEffect(() => {
    if (!profile || profile.provider !== 'cloud' || !profile.workspaceId) return;
    const config = loadSupabaseConfig(localStorage, {
      url: import.meta.env.VITE_SUPABASE_URL ?? '',
      anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
    });
    if (!config) return;
    return subscribeCloudState(createSupabaseClient(config), profile.workspaceId, (revision) => {
      const meta = syncMetaRef.current;
      if (!meta || revision <= meta.revision) return;
      if (meta.pending || meta.conflict) {
        void syncNow();
        return;
      }
      void pullCloudState(createSupabaseClient(config), profile.workspaceId!)
        .then((cloud) => applyRemoteState(cloud.state, cloud.revision, 'Perubahan realtime dari perangkat lain diterima'))
        .catch(() => undefined);
    });
  }, [profile, applyRemoteState, syncNow]);

  const resolveConflict = useCallback(async (choice: 'cloud' | 'local' | 'backup') => {
    const meta = syncMetaRef.current;
    const currentProfile = profileRef.current;
    if (!meta?.conflict || !currentProfile?.workspaceId || !currentProfile.cloudUserId) return;
    if (choice === 'backup') {
      download('warnetku-konflik-perangkat-ini.json', JSON.stringify(meta.conflict.localState, null, 2));
      download('warnetku-konflik-cloud.json', JSON.stringify(meta.conflict.cloudState, null, 2));
      toast('Backup kedua versi diunduh. Pilih versi yang akan dipakai.');
      return;
    }
    if (choice === 'cloud') {
      applyRemoteState(meta.conflict.cloudState, meta.conflict.cloudRevision, 'Versi cloud dipilih setelah konflik');
      setSyncError('');
      toast('Versi cloud dipakai');
      return;
    }
    const config = loadSupabaseConfig(localStorage, {
      url: import.meta.env.VITE_SUPABASE_URL ?? '',
      anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
    });
    if (!config) return;
    try {
      const pushed = await pushCloudState(createSupabaseClient(config), {
        workspaceId: currentProfile.workspaceId,
        userId: currentProfile.cloudUserId,
        deviceId: getDeviceId(localStorage),
        state: meta.conflict.localState,
        expectedRevision: meta.conflict.cloudRevision,
        kind: 'konflik',
        message: 'Versi perangkat ini dipilih setelah konflik',
      });
      lastSyncedJsonRef.current = JSON.stringify(meta.conflict.localState);
      persistMeta(addSyncHistory({
        ...meta,
        revision: pushed.revision,
        status: 'tersinkron',
        pending: null,
        conflict: null,
        lastSyncedAt: new Date().toISOString(),
      }, 'push', 'Versi perangkat ini dipilih setelah konflik', pushed.revision));
      setSyncError('');
      toast('Versi perangkat ini tersinkron');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Konflik gagal diselesaikan.');
    }
  }, [applyRemoteState, persistMeta, toast]);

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
      replaceState: (nextState, activity) => update(() => nextState, activity),
      loginCloud,
      cloud: {
        status: profile.provider === 'cloud' ? (syncMeta?.status ?? 'menunggu') : 'belum-dikonfigurasi',
        statusLabel: profile.provider !== 'cloud'
          ? 'Mode lokal'
          : syncMeta?.status === 'tersinkron' ? 'Tersinkron'
          : syncMeta?.status === 'menyinkronkan' ? 'Menyinkronkan'
          : syncMeta?.status === 'offline' ? 'Offline · antrean tersimpan'
          : syncMeta?.status === 'konflik' ? 'Konflik perlu dipilih'
          : syncMeta?.status === 'error' ? 'Sinkronisasi error'
          : 'Menunggu sinkronisasi',
        meta: syncMeta,
        error: syncError,
        syncNow,
        signOut: async () => { logout(); },
        markSynced: (revision, message) => {
          lastSyncedJsonRef.current = JSON.stringify(stateRef.current);
          const meta = syncMetaRef.current;
          if (meta) {
            persistMeta(addSyncHistory({
              ...meta, revision, status: 'tersinkron', pending: null, conflict: null,
              lastSyncedAt: new Date().toISOString(),
            }, 'migrasi', message, revision));
          }
          setSyncError('');
        },
      },
    };
  }, [state, now, operator, profile, logout, update, toast, loginCloud, syncMeta, syncError, syncNow, persistMeta]);

  if (!profile || !state || !api || !operator) {
    return (
      <>
        <div className="aurora" aria-hidden="true"><i /><i /><i /><i /></div>
        <Login onLogin={login} onCloudLogin={loginCloud} />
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
              <span>{profile.identifier} · {profile.provider === 'google' ? 'Google' : profile.provider === 'cloud' ? 'Cloud' : 'Lokal'}</span>
            </div>
            <button className="btn small" onClick={logout}>Keluar</button>
          </div>
          {view === 'dashboard' && <Dashboard go={setView} />}
          {view === 'billing' && <Billing />}
          {view === 'pc' && <Pcs />}
          {view === 'member' && <Members />}
          {view === 'kasir' && <Kasir />}
          {view === 'keuangan' && <Finance />}
          {view === 'prediksi' && <Prediction />}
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
        {syncMeta?.conflict && (
          <div className="modal-back onboarding-back">
            <div className="modal wide" role="dialog" aria-label="Konflik sinkronisasi cloud">
              <span className="login-eyebrow">Konflik cloud</span>
              <h2>Data berubah di perangkat lain</h2>
              <p className="sub">
                Versi cloud revision {syncMeta.conflict.cloudRevision} berbeda dari perubahan perangkat ini.
                WarnetKu tidak menimpa diam-diam. Unduh backup keduanya bila ragu, lalu pilih versi yang dipakai.
              </p>
              <div className="actions">
                <button className="btn" onClick={() => void resolveConflict('backup')}>Unduh Backup Keduanya</button>
                <button className="btn" onClick={() => void resolveConflict('cloud')}>Pakai Versi Cloud</button>
                <button className="btn primary" onClick={() => void resolveConflict('local')}>Pakai Perangkat Ini</button>
              </div>
            </div>
          </div>
        )}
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
          <span>{profile.identifier} · {profile.provider === 'google' ? 'Google' : profile.provider === 'cloud' ? 'Cloud' : 'Lokal'}</span>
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
