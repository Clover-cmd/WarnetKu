import type { WarnetState } from './types';
import { emptyState } from './seed';
import { validateState } from './validate';

export interface GoogleProfile {
  sub: string;
  name: string;
  email: string;
  picture: string;
}

export type AuthProvider = 'google' | 'local' | 'cloud';

export interface AccountProfile {
  /** ID stabil untuk namespace workspace. Google memakai sub; lokal memakai local:<uuid>. */
  id: string;
  provider: AuthProvider;
  name: string;
  /** Email untuk Google, @username untuk akun lokal. */
  identifier: string;
  username?: string;
  picture: string;
  cloudUserId?: string;
  workspaceId?: string;
  email?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface PasswordRecord {
  algorithm: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  hash: string;
}

interface LocalAccountRecord {
  id: string;
  username: string;
  usernameLower: string;
  displayName: string;
  createdAt: string;
  password: PasswordRecord;
  recovery: PasswordRecord;
}

export interface LocalAuthOptions {
  /** Hanya untuk pengujian; aplikasi memakai default yang kuat. */
  iterations?: number;
}

export const GOOGLE_CLIENT_ID_KEY = 'warnetku-google-client-id-v1';
export const GOOGLE_SESSION_KEY = 'warnetku-google-session-v1';
export const SESSION_KEY = 'warnetku-session-v2';
export const LOCAL_ACCOUNTS_KEY = 'warnetku-local-accounts-v1';
export const LEGACY_STATE_KEY = 'warnetku-state-v1';
const WORKSPACE_PREFIX = 'warnetku-workspace-v1:';
const DEFAULT_PBKDF2_ITERATIONS = 600_000;
const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,22}[A-Za-z0-9]$/;

export function workspaceKey(accountId: string): string {
  return `${WORKSPACE_PREFIX}${encodeURIComponent(accountId)}`;
}

export function googleToAccountProfile(profile: GoogleProfile): AccountProfile {
  return {
    id: profile.sub,
    provider: 'google',
    name: profile.name,
    identifier: profile.email,
    picture: profile.picture,
  };
}

function localToAccountProfile(account: LocalAccountRecord): AccountProfile {
  return {
    id: account.id,
    provider: 'local',
    name: account.displayName || account.username,
    identifier: `@${account.username} · Akun lokal`,
    username: account.username,
    picture: '',
  };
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

function parseAccountProfile(value: unknown): AccountProfile | null {
  if (!value || typeof value !== 'object') return null;
  const parsed = value as Partial<AccountProfile>;
  if (!parsed.id || (parsed.provider !== 'google' && parsed.provider !== 'local' && parsed.provider !== 'cloud')) return null;
  if (!parsed.name || !parsed.identifier) return null;
  return {
    id: parsed.id,
    provider: parsed.provider,
    name: parsed.name,
    identifier: parsed.identifier,
    username: typeof parsed.username === 'string' ? parsed.username : undefined,
    picture: typeof parsed.picture === 'string' ? parsed.picture : '',
    cloudUserId: typeof parsed.cloudUserId === 'string' ? parsed.cloudUserId : undefined,
    workspaceId: typeof parsed.workspaceId === 'string' ? parsed.workspaceId : undefined,
    email: typeof parsed.email === 'string' ? parsed.email : undefined,
  };
}

export function loadSession(storage: StorageLike): AccountProfile | null {
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (raw) {
      const profile = parseAccountProfile(JSON.parse(raw) as unknown);
      if (!profile) return null;
      if (profile.provider === 'local') {
        const account = loadLocalAccounts(storage).find((item) => item.id === profile.id);
        return account ? localToAccountProfile(account) : null;
      }
      return profile;
    }
  } catch {
    return null;
  }

  // Migrasi sesi Google v0.1.1 tanpa mengubah workspace-nya.
  const google = loadGoogleSession(storage);
  if (!google) return null;
  const profile = googleToAccountProfile(google);
  saveSession(storage, profile);
  return profile;
}

export function saveSession(storage: StorageLike, profile: AccountProfile): void {
  storage.setItem(SESSION_KEY, JSON.stringify(profile));
  if (profile.provider === 'google') {
    storage.setItem(GOOGLE_SESSION_KEY, JSON.stringify({
      sub: profile.id,
      name: profile.name,
      email: profile.identifier,
      picture: profile.picture,
    } satisfies GoogleProfile));
  } else {
    storage.removeItem(GOOGLE_SESSION_KEY);
  }
}

export function clearSession(storage: StorageLike): void {
  // Logout hanya menghapus sesi. Workspace setiap akun sengaja dipertahankan.
  storage.removeItem(SESSION_KEY);
  storage.removeItem(GOOGLE_SESSION_KEY);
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
  saveSession(storage, googleToAccountProfile(profile));
}

export function clearGoogleSession(storage: StorageLike): void {
  clearSession(storage);
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function validateUsername(username: string): string {
  const value = username.trim();
  if (!USERNAME_PATTERN.test(value)) {
    throw new Error('Username harus 3–24 karakter, hanya huruf, angka, titik, garis bawah, atau tanda hubung, dan diawali/diakhiri huruf atau angka.');
  }
  return value;
}

export function validatePassword(password: string): void {
  if (password.length < 8) throw new Error('Password minimal 8 karakter.');
  if (password.length > 128) throw new Error('Password maksimal 128 karakter.');
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function randomId(): string {
  if (typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return Array.from(randomBytes(16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function deriveHash(secret: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Browser ini tidak mendukung WebCrypto untuk mengamankan password lokal.');
  }
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

async function createPasswordRecord(secret: string, options?: LocalAuthOptions): Promise<PasswordRecord> {
  const iterations = options?.iterations ?? DEFAULT_PBKDF2_ITERATIONS;
  const salt = randomBytes(16);
  const hash = await deriveHash(secret, salt, iterations);
  return {
    algorithm: 'PBKDF2-SHA256',
    iterations,
    salt: bytesToBase64(salt),
    hash: bytesToBase64(hash),
  };
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

async function verifySecret(secret: string, record: PasswordRecord): Promise<boolean> {
  try {
    if (record.algorithm !== 'PBKDF2-SHA256' || !Number.isInteger(record.iterations) || record.iterations < 1) {
      return false;
    }
    const actual = await deriveHash(secret, base64ToBytes(record.salt), record.iterations);
    return constantTimeEqual(actual, base64ToBytes(record.hash));
  } catch {
    return false;
  }
}

async function dummyVerify(secret: string, options?: LocalAuthOptions): Promise<void> {
  // Mengurangi perbedaan waktu antara username yang ada dan tidak ada.
  await deriveHash(secret, new Uint8Array(16), options?.iterations ?? DEFAULT_PBKDF2_ITERATIONS).catch(() => undefined);
}

function isPasswordRecord(value: unknown): value is PasswordRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<PasswordRecord>;
  return record.algorithm === 'PBKDF2-SHA256'
    && Number.isInteger(record.iterations)
    && (record.iterations ?? 0) > 0
    && typeof record.salt === 'string'
    && typeof record.hash === 'string';
}

function isLocalAccountRecord(value: unknown): value is LocalAccountRecord {
  if (!value || typeof value !== 'object') return false;
  const account = value as Partial<LocalAccountRecord>;
  return typeof account.id === 'string'
    && account.id.startsWith('local:')
    && typeof account.username === 'string'
    && typeof account.usernameLower === 'string'
    && typeof account.displayName === 'string'
    && typeof account.createdAt === 'string'
    && isPasswordRecord(account.password)
    && isPasswordRecord(account.recovery);
}

function loadLocalAccounts(storage: StorageLike): LocalAccountRecord[] {
  const raw = storage.getItem(LOCAL_ACCOUNTS_KEY);
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('Data akun lokal rusak dan tidak dapat dibaca. Data tidak ditimpa.');
  }
  if (!Array.isArray(parsed) || !parsed.every(isLocalAccountRecord)) {
    throw new Error('Data akun lokal rusak dan tidak dapat dibaca. Data tidak ditimpa.');
  }
  return parsed;
}

function saveLocalAccounts(storage: StorageLike, accounts: LocalAccountRecord[]): void {
  storage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
}

function generateRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(16);
  const chars = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]);
  return `WK-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`;
}

function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function registerLocalAccount(
  storage: StorageLike,
  input: { displayName?: string; username: string; password: string; confirmPassword: string },
  options?: LocalAuthOptions,
): Promise<{ profile: AccountProfile; recoveryCode: string }> {
  const username = validateUsername(input.username);
  const usernameLower = normalizeUsername(username);
  validatePassword(input.password);
  if (input.password !== input.confirmPassword) throw new Error('Konfirmasi password tidak sama.');
  const displayName = (input.displayName ?? '').trim().slice(0, 60);

  const accounts = loadLocalAccounts(storage);
  if (accounts.some((account) => account.usernameLower === usernameLower)) {
    throw new Error('Username sudah dipakai di perangkat/browser ini. Pilih username lain.');
  }

  const recoveryCode = generateRecoveryCode();
  const account: LocalAccountRecord = {
    id: `local:${randomId()}`,
    username,
    usernameLower,
    displayName,
    createdAt: new Date().toISOString(),
    password: await createPasswordRecord(input.password, options),
    recovery: await createPasswordRecord(normalizeRecoveryCode(recoveryCode), options),
  };
  saveLocalAccounts(storage, [...accounts, account]);
  return { profile: localToAccountProfile(account), recoveryCode };
}

export async function loginLocalAccount(
  storage: StorageLike,
  username: string,
  password: string,
  options?: LocalAuthOptions,
): Promise<AccountProfile> {
  const usernameLower = normalizeUsername(username);
  let account: LocalAccountRecord | undefined;
  try {
    account = loadLocalAccounts(storage).find((item) => item.usernameLower === usernameLower);
  } catch {
    account = undefined;
  }
  if (!account) {
    await dummyVerify(password, options);
    throw new Error('Username atau password salah.');
  }
  if (!(await verifySecret(password, account.password))) {
    throw new Error('Username atau password salah.');
  }
  return localToAccountProfile(account);
}

export async function changeLocalPassword(
  storage: StorageLike,
  accountId: string,
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
  options?: LocalAuthOptions,
): Promise<void> {
  validatePassword(newPassword);
  if (newPassword !== confirmPassword) throw new Error('Konfirmasi password baru tidak sama.');
  const accounts = loadLocalAccounts(storage);
  const index = accounts.findIndex((account) => account.id === accountId);
  if (index < 0 || !(await verifySecret(currentPassword, accounts[index].password))) {
    throw new Error('Password saat ini salah.');
  }
  accounts[index] = {
    ...accounts[index],
    password: await createPasswordRecord(newPassword, options),
  };
  saveLocalAccounts(storage, accounts);
}

export async function resetLocalPasswordWithRecovery(
  storage: StorageLike,
  username: string,
  recoveryCode: string,
  newPassword: string,
  confirmPassword: string,
  options?: LocalAuthOptions,
): Promise<{ profile: AccountProfile; recoveryCode: string }> {
  validatePassword(newPassword);
  if (newPassword !== confirmPassword) throw new Error('Konfirmasi password baru tidak sama.');
  const usernameLower = normalizeUsername(username);
  const accounts = loadLocalAccounts(storage);
  const index = accounts.findIndex((account) => account.usernameLower === usernameLower);
  if (index < 0) {
    await dummyVerify(normalizeRecoveryCode(recoveryCode), options);
    throw new Error('Username atau recovery code salah.');
  }
  if (!(await verifySecret(normalizeRecoveryCode(recoveryCode), accounts[index].recovery))) {
    throw new Error('Username atau recovery code salah.');
  }
  const nextRecoveryCode = generateRecoveryCode();
  accounts[index] = {
    ...accounts[index],
    password: await createPasswordRecord(newPassword, options),
    recovery: await createPasswordRecord(normalizeRecoveryCode(nextRecoveryCode), options),
  };
  saveLocalAccounts(storage, accounts);
  return { profile: localToAccountProfile(accounts[index]), recoveryCode: nextRecoveryCode };
}

export async function deleteLocalAccount(
  storage: StorageLike,
  accountId: string,
  password: string,
): Promise<void> {
  const accounts = loadLocalAccounts(storage);
  const account = accounts.find((item) => item.id === accountId);
  if (!account || !(await verifySecret(password, account.password))) {
    throw new Error('Password salah. Akun tidak dihapus.');
  }
  saveLocalAccounts(storage, accounts.filter((item) => item.id !== accountId));
  storage.removeItem(workspaceKey(accountId));
  const session = loadSession(storage);
  if (session?.id === accountId) clearSession(storage);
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

function profileIdAndName(profile: AccountProfile | GoogleProfile): { id: string; name: string } {
  return 'provider' in profile
    ? { id: profile.id, name: profile.name }
    : { id: profile.sub, name: profile.name };
}

export function loadOrCreateWorkspace(
  storage: StorageLike,
  profile: AccountProfile | GoogleProfile,
): WarnetState {
  const { id, name } = profileIdAndName(profile);
  const key = workspaceKey(id);
  try {
    const raw = storage.getItem(key);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (validateState(parsed) === null) return normalizeWorkspace(parsed as WarnetState);
    }
  } catch {
    // Workspace rusak tidak menimpa data lama v0.1.0; akun ini mulai kosong.
  }
  const fresh = emptyState(name);
  storage.setItem(key, JSON.stringify(fresh));
  return fresh;
}

export function saveWorkspace(
  storage: StorageLike,
  profile: AccountProfile | GoogleProfile,
  state: WarnetState,
): void {
  const { id } = profileIdAndName(profile);
  storage.setItem(workspaceKey(id), JSON.stringify(state));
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
