import { useCallback, useEffect, useRef, useState } from 'react';
import {
  decodeGoogleCredential, isGoogleClientId, loadGoogleClientId, saveGoogleClientId,
  type GoogleProfile,
} from '../auth';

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

export default function Login({ onLogin }: { onLogin: (profile: GoogleProfile) => void }) {
  const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
  const [clientId, setClientId] = useState(() => loadGoogleClientId(localStorage, envClientId));
  const [draftClientId, setDraftClientId] = useState(clientId);
  const [showConfig, setShowConfig] = useState(!clientId);
  const [status, setStatus] = useState(clientId ? 'Memuat tombol resmi Google…' : 'Login Google belum dikonfigurasi untuk demo ini.');
  const [error, setError] = useState('');
  const buttonRef = useRef<HTMLDivElement>(null);
  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const currentOrigin = window.location.origin;

  const handleCredential = useCallback((response: GoogleCredentialResponse) => {
    try {
      if (!response.credential) throw new Error('Google tidak mengembalikan credential.');
      onLogin(decodeGoogleCredential(response.credential, clientId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login Google gagal.');
    }
  }, [clientId, onLogin]);

  useEffect(() => {
    if (!clientId || !buttonRef.current) return;
    let cancelled = false;
    setError('');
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
        setStatus('Pilih akun Google untuk membuka workspace WarnetKu.');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Google Identity Services gagal dimuat.');
      });
    return () => { cancelled = true; };
  }, [clientId, handleCredential]);

  const saveConfig = () => {
    try {
      saveGoogleClientId(localStorage, draftClientId);
      setClientId(draftClientId.trim());
      setShowConfig(false);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Client ID tidak valid.');
    }
  };

  return (
    <div className="login-shell">
      <section className="login-copy">
        <div className="login-brand">
          <img src="./icon.svg" alt="" />
          <div><b>WarnetKu</b><span>Kelola warnet sejernih kaca</span></div>
        </div>
        <h1>Masuk, lalu mulai dari warnet yang benar-benar kosong.</h1>
        <p>
          Akun Google menentukan workspace lokalmu. Saat pertama masuk tidak ada PC,
          member, produk, transaksi, atau pendapatan contoh—semua kamu buat sendiri.
        </p>
        <div className="login-points">
          <div className="glass"><b>Data awal kosong</b><span>Onboarding singkat, tanpa data Warnet Jemi.</span></div>
          <div className="glass"><b>Workspace per akun</b><span>Akun lain di browser ini tidak melihat datamu.</span></div>
          <div className="glass"><b>Tetap local-first</b><span>Data operasional tersimpan di perangkat/browser ini.</span></div>
        </div>
      </section>

      <section className="glass login-card" aria-label="Login WarnetKu">
        <span className="login-eyebrow">Selamat datang</span>
        <h2>Masuk ke WarnetKu</h2>
        <p className="muted">
          Gunakan akun Google pemilik warnet. WarnetKu tidak pernah meminta password Google.
        </p>

        <div className="google-button-wrap">
          {clientId
            ? <div ref={buttonRef} className="google-button" aria-label="Tombol Masuk dengan Google" />
            : <div className="google-placeholder">Tombol resmi Google muncul setelah Web Client ID dikonfigurasi.</div>}
        </div>
        <p className="login-status" role="status">{status}</p>
        {error && <p className="login-error" role="alert">{error}</p>}
        {isNative && (
          <p className="login-note">
            Di aplikasi Android, login web Google dapat dibatasi origin WebView. Jika tombol tidak
            menyelesaikan login, gunakan demo web/PWA; native Google Sign-In belum termasuk versi ini.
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

        <p className="login-privacy">
          Tanpa backend, WarnetKu membaca profil dasar dari ID token untuk memisahkan workspace lokal.
          Verifikasi token server-side dan sinkronisasi cloud belum tersedia.
        </p>
      </section>
    </div>
  );
}
