import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  decodeGoogleCredential, googleToAccountProfile, isGoogleClientId, loadGoogleClientId,
  loginLocalAccount, registerLocalAccount, resetLocalPasswordWithRecovery, saveGoogleClientId,
  type AccountProfile,
} from '../auth';
import { CloudAuthForm } from './CloudPanel';
import type { CloudWorkspaceResult } from '../cloud';

interface GoogleCredentialResponse { credential?: string }

interface GoogleIdentity {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
  disableAutoSelect(): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
    Capacitor?: { isNativePlatform?: () => boolean };
  }
}

let gisPromise: Promise<void> | null = null;

function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisPromise = null;
      reject(new Error('Google Identity Services gagal dimuat. Periksa koneksi internet.'));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

type Mode = 'masuk' | 'daftar' | 'lupa' | 'recovery';

function PasswordField({ label, value, onChange, autoComplete, placeholder }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="password-wrap">
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-label={label}
          required
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Sembunyikan ${label.toLowerCase()}` : `Tampilkan ${label.toLowerCase()}`}
        >
          {visible ? 'Sembunyi' : 'Lihat'}
        </button>
      </span>
    </label>
  );
}

export default function Login({ onLogin, onCloudLogin }: { onLogin: (profile: AccountProfile) => void; onCloudLogin: (result: CloudWorkspaceResult) => void }) {
  const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
  const [mode, setMode] = useState<Mode>('masuk');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [pendingProfile, setPendingProfile] = useState<AccountProfile | null>(null);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoverySaved, setRecoverySaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [localSuccess, setLocalSuccess] = useState('');

  const [clientId, setClientId] = useState(() => loadGoogleClientId(localStorage, envClientId));
  const [draftClientId, setDraftClientId] = useState(clientId);
  const [showConfig, setShowConfig] = useState(false);
  const [status, setStatus] = useState(clientId ? 'Memuat tombol resmi Google…' : 'Google opsional dan belum dikonfigurasi. Kamu tetap bisa masuk dengan akun lokal.');
  const [googleError, setGoogleError] = useState('');
  const buttonRef = useRef<HTMLDivElement>(null);
  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const currentOrigin = window.location.origin;

  const switchMode = (next: Mode) => {
    setMode(next);
    setLocalError('');
    setLocalSuccess('');
    setPassword('');
    setConfirmPassword('');
    setRecoveryInput('');
  };

  const submitLocal = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setLocalError('');
    setLocalSuccess('');
    try {
      if (mode === 'masuk') {
        onLogin(await loginLocalAccount(localStorage, username, password));
      } else if (mode === 'daftar') {
        const result = await registerLocalAccount(localStorage, {
          displayName, username, password, confirmPassword,
        });
        setPendingProfile(result.profile);
        setRecoveryCode(result.recoveryCode);
        setRecoverySaved(false);
        setMode('recovery');
      } else if (mode === 'lupa') {
        const result = await resetLocalPasswordWithRecovery(
          localStorage, username, recoveryInput, password, confirmPassword,
        );
        setPendingProfile(result.profile);
        setRecoveryCode(result.recoveryCode);
        setRecoverySaved(false);
        setMode('recovery');
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Proses akun lokal gagal.');
    } finally {
      setBusy(false);
    }
  };

  const handleCredential = useCallback((response: GoogleCredentialResponse) => {
    try {
      if (!response.credential) throw new Error('Google tidak mengembalikan credential.');
      onLogin(googleToAccountProfile(decodeGoogleCredential(response.credential, clientId)));
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Login Google gagal.');
    }
  }, [clientId, onLogin]);

  useEffect(() => {
    if (!clientId || mode === 'recovery' || !buttonRef.current) return;
    let cancelled = false;
    setGoogleError('');
    setStatus('Memuat tombol resmi Google…');
    loadGoogleIdentity()
      .then(() => {
        if (cancelled || !buttonRef.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: handleCredential,
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        buttonRef.current.replaceChildren();
        window.google.accounts.id.renderButton(buttonRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'pill',
          logo_alignment: 'left',
          locale: 'id',
          width: Math.min(360, Math.max(260, buttonRef.current.clientWidth || 320)),
        });
        setStatus('Atau pilih akun Google untuk membuka workspace WarnetKu.');
      })
      .catch((err: unknown) => {
        if (!cancelled) setGoogleError(err instanceof Error ? err.message : 'Google Identity Services gagal dimuat.');
      });
    return () => { cancelled = true; };
  }, [clientId, handleCredential, mode]);

  const saveConfig = () => {
    try {
      saveGoogleClientId(localStorage, draftClientId);
      setClientId(draftClientId.trim());
      setShowConfig(false);
      setGoogleError('');
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Client ID tidak valid.');
    }
  };

  return (
    <div className="login-shell">
      <section className="login-copy">
        <div className="login-brand">
          <img src="./icon.svg" alt="" />
          <div><b>WarnetKu</b><span>Kelola warnet sejernih kaca</span></div>
        </div>
        <h1>Masuk dengan username, atau gunakan Google.</h1>
        <p>
          Buat akun lokal langsung di perangkat ini tanpa menunggu konfigurasi Google.
          Akun baru mulai dari workspace yang benar-benar kosong—semua data kamu buat sendiri.
        </p>
        <div className="login-points">
          <div className="glass"><b>Username &amp; password</b><span>Daftar dan masuk langsung, termasuk di APK Android.</span></div>
          <div className="glass"><b>Data awal kosong</b><span>Onboarding singkat, tanpa data Warnet Jemi.</span></div>
          <div className="glass"><b>Workspace per akun</b><span>Akun lokal dan Google lain tidak melihat datamu.</span></div>
        </div>
      </section>

      <section className="glass login-card" aria-label="Login WarnetKu">
        <span className="login-eyebrow">Selamat datang</span>
        <h2>{mode === 'daftar' ? 'Buat akun WarnetKu' : mode === 'lupa' ? 'Atur ulang password' : mode === 'recovery' ? 'Simpan recovery code' : 'Masuk ke WarnetKu'}</h2>
        <p className="muted">
          {mode === 'recovery'
            ? 'Kode ini hanya ditampilkan sekarang. Simpan di tempat aman sebelum melanjutkan.'
            : 'Akun lokal tersimpan di perangkat/browser ini dan tidak sinkron ke perangkat lain. Google tetap tersedia sebagai alternatif.'}
        </p>

        {mode !== 'recovery' && (
          <div className="auth-tabs" role="tablist" aria-label="Pilihan akun lokal">
            <button type="button" role="tab" aria-selected={mode === 'masuk'} className={mode === 'masuk' ? 'active' : ''} onClick={() => switchMode('masuk')}>Masuk</button>
            <button type="button" role="tab" aria-selected={mode === 'daftar'} className={mode === 'daftar' ? 'active' : ''} onClick={() => switchMode('daftar')}>Buat Akun</button>
          </div>
        )}

        {mode === 'recovery' ? (
          <div className="recovery-box">
            <span>Recovery code akun @{pendingProfile?.username}</span>
            <code>{recoveryCode}</code>
            <p>
              Gunakan kode ini bila lupa password. Setelah dipakai, kode lama tidak berlaku dan
              WarnetKu membuat kode baru. Tanpa kode ini, password lokal tidak dapat dipulihkan
              karena tidak ada server atau email pemulihan.
            </p>
            <label className="recovery-check">
              <input type="checkbox" checked={recoverySaved} onChange={(e) => setRecoverySaved(e.target.checked)} />
              <span>Saya sudah menyimpan recovery code ini.</span>
            </label>
            <button
              className="btn primary login-submit"
              disabled={!recoverySaved || !pendingProfile}
              onClick={() => pendingProfile && onLogin(pendingProfile)}
            >
              Lanjut Masuk
            </button>
          </div>
        ) : (
          <form onSubmit={submitLocal} className="local-auth-form">
            {mode === 'daftar' && (
              <label className="field">
                <span>Nama tampilan (opsional)</span>
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" placeholder="Nama pemilik warnet" maxLength={60} />
              </label>
            )}
            <label className="field">
              <span>Username</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="mis. fikri.warnet"
                required
              />
            </label>
            {mode === 'daftar' && <p className="field-hint">3–24 karakter: huruf, angka, titik, garis bawah, atau tanda hubung.</p>}
            {mode === 'lupa' && (
              <label className="field">
                <span>Recovery code</span>
                <input value={recoveryInput} onChange={(e) => setRecoveryInput(e.target.value)} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} placeholder="WK-XXXX-XXXX-XXXX-XXXX" required />
              </label>
            )}
            <PasswordField
              label={mode === 'lupa' ? 'Password baru' : 'Password'}
              value={password}
              onChange={setPassword}
              autoComplete={mode === 'masuk' ? 'current-password' : 'new-password'}
              placeholder={mode === 'masuk' ? 'Password akun lokal' : 'Minimal 8 karakter'}
            />
            {mode !== 'masuk' && (
              <PasswordField label="Konfirmasi password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" placeholder="Ulangi password" />
            )}
            {localError && <p className="login-error" role="alert">{localError}</p>}
            {localSuccess && <p className="login-success" role="status">{localSuccess}</p>}
            <button className="btn primary login-submit" type="submit" disabled={busy}>
              {busy ? 'Memproses…' : mode === 'masuk' ? 'Masuk dengan Akun Lokal' : mode === 'daftar' ? 'Buat Akun Lokal' : 'Atur Ulang Password'}
            </button>
            {mode === 'masuk' && (
              <button type="button" className="auth-link" onClick={() => switchMode('lupa')}>Lupa password? Gunakan recovery code</button>
            )}
            {mode === 'lupa' && (
              <button type="button" className="auth-link" onClick={() => switchMode('masuk')}>Kembali masuk</button>
            )}
          </form>
        )}

        {mode !== 'recovery' && (
          <>
            <div className="auth-divider"><span>atau</span></div>
            <div className="google-button-wrap">
              {clientId
                ? <div ref={buttonRef} className="google-button" aria-label="Tombol Masuk dengan Google" />
                : <div className="google-placeholder">Tombol resmi Google muncul setelah Web Client ID dikonfigurasi. Akun lokal tetap bisa dipakai sekarang.</div>}
            </div>
            <p className="login-status" role="status">{status}</p>
            {googleError && <p className="login-error" role="alert">{googleError}</p>}
            {isNative && (
              <p className="login-note">
                Di aplikasi Android, gunakan akun lokal untuk masuk langsung. Login web Google dapat
                dibatasi origin WebView; native Google Sign-In belum termasuk versi ini.
              </p>
            )}

            <button className="btn login-config-toggle" onClick={() => setShowConfig((v) => !v)}>
              {showConfig ? 'Tutup Pengaturan Login Google' : 'Pengaturan Login Google'}
            </button>

            {showConfig && (
              <div className="login-config">
                <h3>Pengaturan Login Google</h3>
                <p>
                  Demo publik belum membawa OAuth Client ID milik pemilik. Buat <b>OAuth 2.0 Client ID</b>
                  {' '}tipe <b>Web application</b> di Google Cloud Console, lalu tempel Client ID-nya di sini.
                  Client ID disimpan lokal di browser ini.
                </p>
                <label className="field">
                  <span>Google Web Client ID</span>
                  <input
                    value={draftClientId}
                    onChange={(e) => setDraftClientId(e.target.value)}
                    placeholder="1234567890-xxxx.apps.googleusercontent.com"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <button className="btn primary" onClick={saveConfig} disabled={!isGoogleClientId(draftClientId)}>
                  Simpan Client ID
                </button>
                <div className="origin-list">
                  <b>Authorized JavaScript origins</b>
                  <code>https://clover-cmd.github.io</code>
                  <code>http://localhost:5173</code>
                  {currentOrigin !== 'https://clover-cmd.github.io' && currentOrigin !== 'http://localhost:5173' && (
                    <code>{currentOrigin}</code>
                  )}
                </div>
                <ol>
                  <li>Google Cloud Console → APIs &amp; Services → Credentials.</li>
                  <li>Create Credentials → OAuth client ID → Web application.</li>
                  <li>Tambahkan origin di atas, simpan, lalu salin Client ID.</li>
                </ol>
              </div>
            )}
          </>
        )}

        <div className="login-cloud-divider"><span>atau sinkronisasi antar perangkat</span></div>
        <CloudAuthForm onCloudLogin={onCloudLogin} />
        <p className="login-privacy">
          Password lokal tidak disimpan sebagai teks asli; WarnetKu menyimpan hash PBKDF2-SHA256
          dengan salt acak. Ini bukan akun cloud/server dan tidak sinkron antar perangkat.
          Lakukan backup JSON berkala.
        </p>
      </section>
    </div>
  );
}
