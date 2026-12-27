import { useEffect, useState, type FormEvent } from 'react';
import { Field, download, useApi } from '../ui';
import {
  clearSupabaseConfig, createSupabaseClient, ensureCloudWorkspace, getDeviceId,
  loadSupabaseConfig, loadSyncMeta, pullCloudState, pushCloudState, resetCloudPassword,
  saveSupabaseConfig, saveSyncMeta, signInCloud, signInCloudWithGoogle, signUpCloud,
  testSupabaseConnection, type CloudWorkspaceResult, type SupabaseConfig,
} from '../cloud';
import { validateUsername } from '../auth';

const envConfig = {
  url: import.meta.env.VITE_SUPABASE_URL ?? '',
  anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
};

export function currentSupabaseConfig(): SupabaseConfig | null {
  return loadSupabaseConfig(localStorage, envConfig);
}

export function CloudConfigForm({ onConfigured }: { onConfigured?: (config: SupabaseConfig) => void }) {
  const existing = currentSupabaseConfig();
  const [url, setUrl] = useState(existing?.url ?? '');
  const [anonKey, setAnonKey] = useState(existing?.anonKey ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(existing ? 'Supabase sudah dikonfigurasi di perangkat ini.' : '');
  const [error, setError] = useState('');

  const saveAndTest = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const config = saveSupabaseConfig(localStorage, { url, anonKey });
      setMessage(await testSupabaseConnection(config));
      onConfigured?.(config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Konfigurasi Supabase gagal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cloud-config">
      <Field label="Supabase Project URL">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" autoComplete="off" spellCheck={false} />
      </Field>
      <Field label="Anon / publishable key">
        <textarea rows={3} value={anonKey} onChange={(e) => setAnonKey(e.target.value)} placeholder="sb_publishable_… atau anon JWT" autoComplete="off" spellCheck={false} />
      </Field>
      <p className="muted cloud-help">
        Gunakan hanya anon/publishable key. Jangan pernah memasukkan service-role key atau password database.
        Sebelum login, jalankan <code>supabase/schema.sql</code> di SQL Editor project Supabase.
      </p>
      {message && <p className="login-success" role="status">{message}</p>}
      {error && <p className="login-error" role="alert">{error}</p>}
      <div className="btnrow">
        <button className="btn primary" disabled={busy} onClick={() => void saveAndTest()}>
          {busy ? 'Menguji…' : 'Simpan & Uji Koneksi'}
        </button>
        {existing && (
          <button className="btn" disabled={busy} onClick={() => {
            clearSupabaseConfig(localStorage);
            setUrl(''); setAnonKey('');
            setMessage('Konfigurasi cloud di perangkat ini dihapus. Mode lokal tetap tersedia.');
          }}>Hapus Konfigurasi</button>
        )}
      </div>
    </div>
  );
}

export function CloudAuthForm({
  onCloudLogin,
  compact = false,
}: {
  onCloudLogin: (result: CloudWorkspaceResult) => void;
  compact?: boolean;
}) {
  const [config, setConfig] = useState<SupabaseConfig | null>(() => currentSupabaseConfig());
  const [mode, setMode] = useState<'masuk' | 'daftar' | 'lupa'>('masuk');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [showConfig, setShowConfig] = useState(!config);

  useEffect(() => {
    if (!config) return;
    let cancelled = false;
    const client = createSupabaseClient(config);
    void client.auth.getSession().then(async ({ data }) => {
      if (cancelled || !data.session?.user) return;
      // Hanya auto-masuk dari halaman login. Di Pengaturan, migrasi harus eksplisit.
      if (compact) return;
      try {
        const result = await ensureCloudWorkspace(client, data.session.user, getDeviceId(localStorage));
        if (!cancelled) onCloudLogin(result);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Sesi cloud gagal dibuka.');
      }
    });
    return () => { cancelled = true; };
    // onCloudLogin sengaja tidak menjadi dependensi agar sesi tidak diproses berulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, compact]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!config) { setShowConfig(true); setError('Isi konfigurasi Supabase terlebih dahulu.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const client = createSupabaseClient(config);
      if (mode === 'lupa') {
        await resetCloudPassword(client, email);
        setMessage('Jika email terdaftar, tautan atur ulang password dikirim oleh Supabase.');
        return;
      }
      if (mode === 'daftar') {
        validateUsername(username);
        if (password.length < 8) throw new Error('Password cloud minimal 8 karakter.');
        if (password !== confirmPassword) throw new Error('Konfirmasi password tidak sama.');
        const result = await signUpCloud(client, { displayName, username, email, password });
        if (result.needsEmailConfirmation || !result.user) {
          setMessage('Akun cloud dibuat. Periksa email untuk konfirmasi, lalu masuk kembali.');
          setMode('masuk');
          setIdentifier(email);
          return;
        }
        onCloudLogin(await ensureCloudWorkspace(client, result.user, getDeviceId(localStorage), {
          username, displayName,
        }));
        return;
      }
      const user = await signInCloud(client, identifier, password);
      onCloudLogin(await ensureCloudWorkspace(client, user, getDeviceId(localStorage)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login cloud gagal.');
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    if (!config) { setShowConfig(true); setError('Isi konfigurasi Supabase terlebih dahulu.'); return; }
    setBusy(true); setError('');
    try {
      await signInCloudWithGoogle(createSupabaseClient(config));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login Google melalui Supabase gagal.');
      setBusy(false);
    }
  };

  return (
    <div className="cloud-auth">
      <div className="auth-tabs" role="tablist" aria-label="Akun cloud Supabase">
        <button type="button" className={mode === 'masuk' ? 'active' : ''} onClick={() => setMode('masuk')}>Cloud Masuk</button>
        <button type="button" className={mode === 'daftar' ? 'active' : ''} onClick={() => setMode('daftar')}>Cloud Daftar</button>
      </div>
      <form onSubmit={submit}>
        {mode === 'daftar' && (
          <>
            <Field label="Nama tampilan"><input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" placeholder="Nama pemilik warnet" /></Field>
            <Field label="Username cloud"><input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="fikri.warnet" required /></Field>
            <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="nama@email.com" required /></Field>
          </>
        )}
        {mode === 'masuk' && (
          <Field label="Email atau username cloud">
            <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="email atau username" required />
          </Field>
        )}
        {mode === 'lupa' && (
          <Field label="Email akun cloud">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="nama@email.com" required />
          </Field>
        )}
        {mode !== 'lupa' && (
          <Field label="Password cloud">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'masuk' ? 'current-password' : 'new-password'} placeholder="Minimal 8 karakter" required />
          </Field>
        )}
        {mode === 'daftar' && (
          <Field label="Konfirmasi password">
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
          </Field>
        )}
        {error && <p className="login-error" role="alert">{error}</p>}
        {message && <p className="login-success" role="status">{message}</p>}
        <button className="btn primary login-submit" type="submit" disabled={busy}>
          {busy ? 'Memproses…' : mode === 'masuk' ? 'Masuk & Sinkronkan' : mode === 'daftar' ? 'Buat Akun Cloud' : 'Kirim Email Atur Ulang'}
        </button>
        {mode === 'masuk' && <button type="button" className="auth-link" onClick={() => setMode('lupa')}>Lupa password cloud?</button>}
        {mode === 'lupa' && <button type="button" className="auth-link" onClick={() => setMode('masuk')}>Kembali masuk cloud</button>}
      </form>
      <button className="btn login-submit" disabled={busy} onClick={() => void google()}>
        Masuk dengan Google via Supabase
      </button>
      <button className="btn login-config-toggle" onClick={() => setShowConfig((v) => !v)}>
        {showConfig ? 'Tutup Pengaturan Cloud' : 'Pengaturan Cloud Supabase'}
      </button>
      {showConfig && <CloudConfigForm onConfigured={(next) => { setConfig(next); setError(''); }} />}
      <p className="login-privacy">
        Redirect URL Supabase yang perlu diizinkan: <code>https://clover-cmd.github.io/WarnetKu/</code>
        {' '}dan <code>http://localhost:5173/</code>. Password cloud ditangani Supabase Auth, bukan disimpan WarnetKu.
      </p>
    </div>
  );
}

export default function CloudSettingsCard() {
  const api = useApi();
  const { state, profile, toast, cloud } = api;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const config = currentSupabaseConfig();
  const isCloud = profile.provider === 'cloud';

  const backupCurrent = (label: string) => {
    download(
      `warnetku-backup-sebelum-${label}-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(state, null, 2),
    );
  };

  const migrateUpload = async (result: CloudWorkspaceResult) => {
    if (!config || !result.profile.cloudUserId) return;
    if (!window.confirm('Upload workspace lokal aktif ke cloud? Data cloud saat ini akan diganti setelah backup lokal diunduh.')) return;
    backupCurrent('upload-cloud');
    setBusy(true); setError('');
    try {
      const client = createSupabaseClient(config);
      const pushed = await pushCloudState(client, {
        workspaceId: result.workspaceId,
        userId: result.profile.cloudUserId,
        deviceId: getDeviceId(localStorage),
        state,
        expectedRevision: result.revision,
        kind: 'migrasi',
        message: 'Workspace lokal diupload ke cloud',
      });
      const meta = loadSyncMeta(localStorage, result.workspaceId, getDeviceId(localStorage));
      saveSyncMeta(localStorage, { ...meta, revision: pushed.revision, status: 'tersinkron', pending: null, conflict: null, lastSyncedAt: new Date().toISOString() });
      api.loginCloud({ ...result, state, revision: pushed.revision });
      toast('Workspace lokal berhasil diupload dan tersinkron');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Migrasi ke cloud gagal.');
    } finally {
      setBusy(false);
    }
  };

  const migrateDownload = async (result: CloudWorkspaceResult) => {
    if (!window.confirm('Unduh workspace cloud dan ganti data lokal aktif? Backup data lokal akan diunduh terlebih dahulu.')) return;
    backupCurrent('download-cloud');
    api.loginCloud(result);
    toast('Workspace cloud dibuka di perangkat ini');
  };

  const forceUploadCurrent = async () => {
    if (!config || !profile.workspaceId || !profile.cloudUserId) return;
    if (!window.confirm('Upload data perangkat ini ke cloud dan ganti versi cloud? Backup lokal akan diunduh terlebih dahulu.')) return;
    backupCurrent('upload-cloud');
    setBusy(true); setError('');
    try {
      const client = createSupabaseClient(config);
      const cloudState = await pullCloudState(client, profile.workspaceId);
      const pushed = await pushCloudState(client, {
        workspaceId: profile.workspaceId,
        userId: profile.cloudUserId,
        deviceId: getDeviceId(localStorage),
        state,
        expectedRevision: cloudState.revision,
        kind: 'migrasi',
        message: 'Data perangkat ini dipilih sebagai versi cloud',
      });
      cloud.markSynced(pushed.revision, 'Data perangkat ini diupload ke cloud');
      toast('Data perangkat ini tersinkron ke cloud');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload cloud gagal.');
    } finally {
      setBusy(false);
    }
  };

  const forceDownloadCloud = async () => {
    if (!config || !profile.workspaceId) return;
    if (!window.confirm('Ganti data perangkat ini dengan versi cloud? Backup lokal akan diunduh terlebih dahulu.')) return;
    backupCurrent('download-cloud');
    setBusy(true); setError('');
    try {
      const result = await pullCloudState(createSupabaseClient(config), profile.workspaceId);
      api.replaceState(result.state, 'Mengunduh workspace cloud');
      cloud.markSynced(result.revision, 'Workspace cloud diunduh ke perangkat ini');
      toast('Data cloud berhasil diunduh');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download cloud gagal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass card cloud-card">
      <h3>Cloud & Sinkronisasi Supabase</h3>
      <p className="muted cloud-help">
        Mode lokal tetap dapat dipakai offline. Cloud menyinkronkan workspace yang sama
        antara HP, tablet kasir, dan PC operator setelah Project URL, anon key, dan schema dipasang.
      </p>
      <div className="cloud-status-grid">
        <span>Status<b>{cloud.statusLabel}</b></span>
        <span>Akun<b>{isCloud ? profile.identifier : 'Lokal / belum cloud'}</b></span>
        <span>Revision<b>{cloud.meta?.revision ?? '-'}</b></span>
        <span>Terakhir sinkron<b>{cloud.meta?.lastSyncedAt ? new Date(cloud.meta.lastSyncedAt).toLocaleString('id-ID') : 'Belum pernah'}</b></span>
      </div>
      {error && <p className="login-error" role="alert">{error}</p>}
      {cloud.error && <p className="login-error" role="alert">{cloud.error}</p>}

      {isCloud ? (
        <>
          <div className="btnrow">
            <button className="btn primary" disabled={busy} onClick={() => void cloud.syncNow()}>Sinkronkan Sekarang</button>
            <button className="btn" disabled={busy} onClick={() => void forceUploadCurrent()}>Upload Perangkat Ini</button>
            <button className="btn" disabled={busy} onClick={() => void forceDownloadCloud()}>Download dari Cloud</button>
            <button className="btn" disabled={busy} onClick={() => void cloud.signOut()}>Keluar Cloud</button>
          </div>
          {cloud.meta && cloud.meta.history.length > 0 && (
            <div className="sync-history">
              <h4>Riwayat sinkronisasi</h4>
              {cloud.meta.history.slice(0, 8).map((item) => (
                <div className="bar-row" key={item.id}>
                  <span className="lbl">{new Date(item.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                  <span style={{ flex: 1 }}>{item.message}</span>
                  <span className="muted">rev {item.revision ?? '-'}</span>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted cloud-help">
            Masuk cloud untuk membuka workspace cloud kosong, atau setelah masuk pilih migrasi
            workspace lokal ini. Migrasi tidak berjalan diam-diam dan backup diunduh sebelum menimpa.
          </p>
          <CloudAuthForm compact onCloudLogin={(result) => {
            const choice = window.prompt(
              'Ketik UPLOAD untuk mengganti cloud dengan workspace lokal aktif, DOWNLOAD untuk membuka workspace cloud, atau batalkan untuk tetap lokal.',
              'DOWNLOAD',
            )?.trim().toUpperCase();
            if (choice === 'UPLOAD') void migrateUpload(result);
            else if (choice === 'DOWNLOAD') void migrateDownload(result);
            else toast('Tetap memakai workspace lokal; sesi cloud tidak diterapkan');
          }} />
        </>
      )}

      {isCloud && (
        <details className="cloud-details">
          <summary>Konfigurasi Project URL & anon key</summary>
          <CloudConfigForm />
        </details>
      )}
    </div>
  );
}
