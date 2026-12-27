import type { WarnetState } from './types';
import { emptyState } from './seed';
import { validateState } from './validate';

export interface GoogleProfile {
  sub: string;
  name: string;
  email: string;
  picture: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const GOOGLE_CLIENT_ID_KEY = 'warnetku-google-client-id-v1';
export const GOOGLE_SESSION_KEY = 'warnetku-google-session-v1';
export const LEGACY_STATE_KEY = 'warnetku-state-v1';
const WORKSPACE_PREFIX = 'warnetku-workspace-v1:';

export function workspaceKey(sub: string): string {
  return `${WORKSPACE_PREFIX}${encodeURIComponent(sub)}`;
}

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Membaca payload ID token Google Identity Services di browser.
 * Ini bukan verifikasi kriptografis server-side; aplikasi tidak memiliki backend.
 */
export function decodeGoogleCredential(
  credential: string,
  expectedClientId?: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): GoogleProfile {
  const parts = credential.split('.');
  if (parts.length !== 3) throw new Error('Credential Google tidak valid.');

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(decodeBase64Url(parts[1])) as Record<string, unknown>;
  } catch {
    throw new Error('Payload credential Google tidak dapat dibaca.');
  }

  const issuer = payload.iss;
  if (issuer !== 'accounts.google.com' && issuer !== 'https://accounts.google.com') {
    throw new Error('Issuer credential Google tidak dikenali.');
  }
  if (expectedClientId && payload.aud !== expectedClientId) {
    throw new Error('Credential Google bukan untuk Client ID WarnetKu ini.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
    throw new Error('Sesi Google sudah kedaluwarsa. Masuk kembali.');
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new Error('Akun Google tidak memiliki ID akun.');
  }
  if (typeof payload.email !== 'string' || !payload.email.includes('@')) {
    throw new Error('Akun Google tidak memberikan alamat email.');
  }

  return {
    sub: payload.sub,
    name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : payload.email,
    email: payload.email,
    picture: typeof payload.picture === 'string' ? payload.picture : '',
  };
}

export function isGoogleClientId(value: string): boolean {
  return /^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(value.trim());
}

export function loadGoogleClientId(storage: StorageLike, envClientId = ''): string {
  const fromEnv = envClientId.trim();
  if (isGoogleClientId(fromEnv)) return fromEnv;
  const saved = storage.getItem(GOOGLE_CLIENT_ID_KEY)?.trim() ?? '';
  return isGoogleClientId(saved) ? saved : '';
}

export function saveGoogleClientId(storage: StorageLike, clientId: string): void {
  const value = clientId.trim();
  if (!isGoogleClientId(value)) throw new Error('Format Web Client ID tidak valid.');
  storage.setItem(GOOGLE_CLIENT_ID_KEY, value);
}

export function loadGoogleSession(storage: StorageLike): GoogleProfile | null {
  try {
    const raw = storage.getItem(GOOGLE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleProfile>;
    if (!parsed.sub || !parsed.email) return null;
    return {
      sub: parsed.sub,
      name: parsed.name?.trim() || parsed.email,
      email: parsed.email,
      picture: parsed.picture ?? '',
    };
  } catch {
    return null;
  }
}

export function saveGoogleSession(storage: StorageLike, profile: GoogleProfile): void {
  storage.setItem(GOOGLE_SESSION_KEY, JSON.stringify(profile));
}

export function clearGoogleSession(storage: StorageLike): void {
  // Logout hanya menghapus sesi. Workspace setiap akun sengaja dipertahankan.
  storage.removeItem(GOOGLE_SESSION_KEY);
}

export function normalizeWorkspace(state: WarnetState): WarnetState {
  return {
    ...state,
    onboardingComplete: state.onboardingComplete ?? true,
    settings: {
      ...state.settings,
      notificationsEnabled: state.settings.notificationsEnabled ?? true,
      notificationReminder5Min: state.settings.notificationReminder5Min ?? true,
      notificationSound: state.settings.notificationSound ?? true,
      notificationVibration: state.settings.notificationVibration ?? true,
    },
  };
}

export function loadOrCreateWorkspace(storage: StorageLike, profile: GoogleProfile): WarnetState {
  const key = workspaceKey(profile.sub);
  try {
    const raw = storage.getItem(key);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (validateState(parsed) === null) return normalizeWorkspace(parsed as WarnetState);
    }
  } catch {
    // Workspace rusak tidak menimpa data lama v0.1.0; akun ini mulai kosong.
  }
  const fresh = emptyState(profile.name);
  storage.setItem(key, JSON.stringify(fresh));
  return fresh;
}

export function saveWorkspace(storage: StorageLike, profile: GoogleProfile, state: WarnetState): void {
  storage.setItem(workspaceKey(profile.sub), JSON.stringify(state));
}

export function isOperationallyEmpty(state: WarnetState): boolean {
  return state.pcs.length === 0
    && state.packages.length === 0
    && state.members.length === 0
    && state.sessions.length === 0
    && state.products.length === 0
    && state.stockMoves.length === 0
    && state.transactions.length === 0
    && state.bookings.length === 0
    && state.queue.length === 0
    && state.shifts.length === 0
    && state.activities.length === 0;
}
