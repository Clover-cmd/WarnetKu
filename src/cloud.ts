import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { WarnetState } from './types';
import type { AccountProfile, StorageLike } from './auth';
import { emptyState } from './seed';
import { normalizeWorkspace } from './auth';
import { validateState } from './validate';

export interface SupabaseConfig { url: string; anonKey: string }
export type SyncStatus = 'belum-dikonfigurasi' | 'offline' | 'tersinkron' | 'menyinkronkan' | 'menunggu' | 'konflik' | 'error';

export interface SyncHistoryItem {
  id: string;
  at: string;
  kind: 'push' | 'pull' | 'migrasi' | 'konflik' | 'error' | 'realtime';
  message: string;
  revision?: number;
}

export interface SyncMeta {
  workspaceId: string;
  revision: number;
  deviceId: string;
  status: SyncStatus;
  lastSyncedAt: string | null;
  pending: { state: WarnetState; baseRevision: number; queuedAt: string } | null;
  conflict: {
    localState: WarnetState;
    cloudState: WarnetState;
    cloudRevision: number;
    detectedAt: string;
  } | null;
  history: SyncHistoryItem[];
}

export interface CloudWorkspaceResult {
  profile: AccountProfile;
  state: WarnetState;
  workspaceId: string;
  revision: number;
  created: boolean;
}

export class SyncConflictError extends Error {
  cloudState: WarnetState;
  cloudRevision: number;
  constructor(cloudState: WarnetState, cloudRevision: number) {
    super('Data cloud berubah dari perangkat lain. Pilih versi yang akan dipakai.');
    this.name = 'SyncConflictError';
    this.cloudState = cloudState;
    this.cloudRevision = cloudRevision;
  }
}

export const SUPABASE_CONFIG_KEY = 'warnetku-supabase-config-v1';
export const DEVICE_ID_KEY = 'warnetku-device-id-v1';
const SYNC_META_PREFIX = 'warnetku-sync-meta-v1:';

export function validateSupabaseConfig(input: Partial<SupabaseConfig>): SupabaseConfig {
  const url = (input.url ?? '').trim().replace(/\/+$/, '');
  const anonKey = (input.anonKey ?? '').trim();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Project URL Supabase tidak valid.');
  }
  const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !local) {
    throw new Error('Project URL Supabase harus memakai https.');
  }
  if (!local && !parsed.hostname.endsWith('.supabase.co')) {
    throw new Error('Project URL harus berakhiran .supabase.co, atau localhost untuk pengembangan.');
  }
  if (anonKey.length < 30) {
    throw new Error('Anon/public key terlalu pendek atau belum diisi.');
  }
  if (/service[_-]?role/i.test(anonKey)) {
    throw new Error('Jangan masukkan service-role key. Gunakan anon/public key.');
  }
  // JWT anon lama memiliki role anon; publishable key baru diawali sb_publishable_.
  if (!anonKey.startsWith('sb_publishable_')) {
    const parts = anonKey.split('.');
    if (parts.length !== 3) throw new Error('Format anon/public key tidak dikenali.');
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string };
      if (payload.role && payload.role !== 'anon') {
        throw new Error('Key ini bukan anon key. Jangan gunakan service-role key di aplikasi.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('bukan anon')) throw err;
      throw new Error('Format anon/public key tidak dapat dibaca.');
    }
  }
  return { url, anonKey };
}

export function loadSupabaseConfig(
  storage: StorageLike,
  env: Partial<SupabaseConfig> = {},
): SupabaseConfig | null {
  try {
    if (env.url && env.anonKey) return validateSupabaseConfig(env);
  } catch {
    // Env yang salah tidak boleh mengunci mode lokal; panel konfigurasi tetap tersedia.
  }
  try {
    const raw = storage.getItem(SUPABASE_CONFIG_KEY);
    if (!raw) return null;
    return validateSupabaseConfig(JSON.parse(raw) as Partial<SupabaseConfig>);
  } catch {
    return null;
  }
}

export function saveSupabaseConfig(storage: StorageLike, config: SupabaseConfig): SupabaseConfig {
  const valid = validateSupabaseConfig(config);
  storage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(valid));
  return valid;
}

export function clearSupabaseConfig(storage: StorageLike): void {
  storage.removeItem(SUPABASE_CONFIG_KEY);
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export function createSupabaseClient(config: SupabaseConfig): SupabaseClient {
  const valid = validateSupabaseConfig(config);
  const key = `${valid.url}|${valid.anonKey}`;
  if (cachedClient && cachedConfigKey === key) return cachedClient;
  cachedClient = createClient(valid.url, valid.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'warnetku-supabase-auth-v1',
    },
  });
  cachedConfigKey = key;
  return cachedClient;
}

export async function testSupabaseConnection(
  config: SupabaseConfig,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const valid = validateSupabaseConfig(config);
  const response = await fetchFn(`${valid.url}/auth/v1/health`, {
    headers: { apikey: valid.anonKey },
  });
  if (!response.ok) {
    throw new Error(`Supabase merespons ${response.status}. Periksa Project URL dan anon key.`);
  }
  return 'Koneksi Supabase berhasil. Pastikan schema.sql sudah dijalankan sebelum login cloud.';
}

export function getDeviceId(storage: StorageLike): string {
  const existing = storage.getItem(DEVICE_ID_KEY);
  if (existing) return existing;
  const id = typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  storage.setItem(DEVICE_ID_KEY, id);
  return id;
}

export function emptySyncMeta(workspaceId: string, deviceId: string, revision = 0): SyncMeta {
  return {
    workspaceId,
    revision,
    deviceId,
    status: 'tersinkron',
    lastSyncedAt: null,
    pending: null,
    conflict: null,
    history: [],
  };
}

export function loadSyncMeta(storage: StorageLike, workspaceId: string, deviceId: string): SyncMeta {
  try {
    const raw = storage.getItem(`${SYNC_META_PREFIX}${workspaceId}`);
    if (!raw) return emptySyncMeta(workspaceId, deviceId);
    const parsed = JSON.parse(raw) as Partial<SyncMeta>;
    return {
      ...emptySyncMeta(workspaceId, deviceId),
      ...parsed,
      workspaceId,
      deviceId: parsed.deviceId || deviceId,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 50) : [],
      pending: parsed.pending ?? null,
      conflict: parsed.conflict ?? null,
    };
  } catch {
    return emptySyncMeta(workspaceId, deviceId);
  }
}

export function saveSyncMeta(storage: StorageLike, meta: SyncMeta): void {
  storage.setItem(`${SYNC_META_PREFIX}${meta.workspaceId}`, JSON.stringify({
    ...meta,
    history: meta.history.slice(0, 50),
  }));
}

export function addSyncHistory(
  meta: SyncMeta,
  kind: SyncHistoryItem['kind'],
  message: string,
  revision = meta.revision,
): SyncMeta {
  return {
    ...meta,
    history: [{
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      kind,
      message,
      revision,
    }, ...meta.history].slice(0, 50),
  };
}

export function queuePendingState(meta: SyncMeta, state: WarnetState, online: boolean): SyncMeta {
  return {
    ...meta,
    status: online ? 'menunggu' : 'offline',
    pending: { state, baseRevision: meta.revision, queuedAt: new Date().toISOString() },
  };
}

export function decideSyncAction(input: {
  localRevision: number;
  cloudRevision: number;
  hasPending: boolean;
}): 'push' | 'pull' | 'conflict' | 'none' {
  if (input.hasPending && input.cloudRevision !== input.localRevision) return 'conflict';
  if (input.hasPending) return 'push';
  if (input.cloudRevision > input.localRevision) return 'pull';
  return 'none';
}

function assertValidState(value: unknown): WarnetState {
  const error = validateState(value);
  if (error) throw new Error(`Data workspace cloud tidak valid: ${error}`);
  return normalizeWorkspace(value as WarnetState);
}

function cloudProfile(user: User, workspaceId: string, username?: string): AccountProfile {
  const metadata = user.user_metadata ?? {};
  const name = String(metadata.display_name || metadata.full_name || metadata.name || user.email || 'Pemilik');
  const resolvedUsername = username || String(metadata.username || '');
  return {
    id: `cloud:${user.id}:${workspaceId}`,
    provider: 'cloud',
    name,
    identifier: resolvedUsername ? `@${resolvedUsername} · Cloud` : `${user.email ?? 'Akun cloud'} · Cloud`,
    username: resolvedUsername || undefined,
    picture: String(metadata.avatar_url || metadata.picture || ''),
    cloudUserId: user.id,
    workspaceId,
    email: user.email ?? undefined,
  };
}

async function recordSyncEvent(
  client: SupabaseClient,
  workspaceId: string,
  userId: string,
  kind: SyncHistoryItem['kind'],
  message: string,
  revision: number,
  deviceId: string,
): Promise<void> {
  await client.from('sync_events').insert({
    workspace_id: workspaceId,
    actor_id: userId,
    device_id: deviceId,
    kind,
    message,
    revision,
  });
}

export async function ensureCloudWorkspace(
  client: SupabaseClient,
  user: User,
  deviceId: string,
  preferred?: { username?: string; displayName?: string },
): Promise<CloudWorkspaceResult> {
  const metadata = user.user_metadata ?? {};
  const username = (preferred?.username || String(metadata.username || '')).trim().toLowerCase() || null;
  const displayName = (preferred?.displayName || String(metadata.display_name || metadata.full_name || metadata.name || '')).trim()
    || user.email || 'Pemilik';

  const { error: profileError } = await client.from('profiles').upsert({
    id: user.id,
    email: user.email,
    username,
    display_name: displayName,
    avatar_url: String(metadata.avatar_url || metadata.picture || '') || null,
  }, { onConflict: 'id' });
  if (profileError) {
    if (/duplicate|unique/i.test(profileError.message)) {
      throw new Error('Username cloud sudah dipakai. Pilih username lain.');
    }
    throw new Error(`Profil cloud gagal dibuat: ${profileError.message}. Pastikan schema.sql sudah dijalankan.`);
  }

  const { data: memberships, error: memberError } = await client
    .from('workspace_members')
    .select('workspace_id, role, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })
    .limit(1);
  if (memberError) throw new Error(`Workspace cloud gagal dibaca: ${memberError.message}`);

  let workspaceId = memberships?.[0]?.workspace_id as string | undefined;
  let created = false;
  if (!workspaceId) {
    const { data: workspace, error: workspaceError } = await client
      .from('workspaces')
      .insert({ owner_id: user.id, name: 'WarnetKu' })
      .select('id')
      .single();
    if (workspaceError || !workspace) {
      throw new Error(`Workspace cloud gagal dibuat: ${workspaceError?.message ?? 'tidak ada data'}`);
    }
    workspaceId = workspace.id as string;
    created = true;
    const { error: insertMemberError } = await client.from('workspace_members').insert({
      workspace_id: workspaceId,
      user_id: user.id,
      role: 'pemilik',
    });
    if (insertMemberError) throw new Error(`Anggota workspace gagal dibuat: ${insertMemberError.message}`);
  }

  const { data: row, error: stateError } = await client
    .from('workspace_state')
    .select('state, revision, updated_at')
    .eq('workspace_id', workspaceId)
    .maybeSingle();
  if (stateError) throw new Error(`State cloud gagal dibaca: ${stateError.message}`);

  if (!row) {
    const state = emptyState(displayName);
    const { error: insertError } = await client.from('workspace_state').insert({
      workspace_id: workspaceId,
      state,
      revision: 1,
      updated_by: user.id,
      device_id: deviceId,
    });
    if (insertError) throw new Error(`State cloud awal gagal dibuat: ${insertError.message}`);
    await recordSyncEvent(client, workspaceId, user.id, 'migrasi', 'Workspace cloud kosong dibuat', 1, deviceId).catch(() => undefined);
    return { profile: cloudProfile(user, workspaceId, username ?? undefined), state, workspaceId, revision: 1, created: true };
  }

  return {
    profile: cloudProfile(user, workspaceId, username ?? undefined),
    state: assertValidState(row.state),
    workspaceId,
    revision: Number(row.revision ?? 0),
    created,
  };
}

export async function pullCloudState(
  client: SupabaseClient,
  workspaceId: string,
): Promise<{ state: WarnetState; revision: number; updatedAt: string | null }> {
  const { data, error } = await client
    .from('workspace_state')
    .select('state, revision, updated_at')
    .eq('workspace_id', workspaceId)
    .single();
  if (error || !data) throw new Error(`Data cloud gagal diunduh: ${error?.message ?? 'workspace tidak ditemukan'}`);
  return {
    state: assertValidState(data.state),
    revision: Number(data.revision ?? 0),
    updatedAt: typeof data.updated_at === 'string' ? data.updated_at : null,
  };
}

export async function pushCloudState(
  client: SupabaseClient,
  input: {
    workspaceId: string;
    userId: string;
    deviceId: string;
    state: WarnetState;
    expectedRevision: number;
    kind?: SyncHistoryItem['kind'];
    message?: string;
  },
): Promise<{ revision: number }> {
  const valid = assertValidState(input.state);
  const nextRevision = input.expectedRevision + 1;
  const { data, error } = await client
    .from('workspace_state')
    .update({
      state: valid,
      revision: nextRevision,
      updated_by: input.userId,
      device_id: input.deviceId,
    })
    .eq('workspace_id', input.workspaceId)
    .eq('revision', input.expectedRevision)
    .select('revision')
    .maybeSingle();
  if (error) throw new Error(`Sinkronisasi cloud gagal: ${error.message}`);
  if (!data) {
    const cloud = await pullCloudState(client, input.workspaceId);
    throw new SyncConflictError(cloud.state, cloud.revision);
  }
  await recordSyncEvent(
    client,
    input.workspaceId,
    input.userId,
    input.kind ?? 'push',
    input.message ?? 'Perubahan perangkat ini tersinkron',
    nextRevision,
    input.deviceId,
  ).catch(() => undefined);
  return { revision: nextRevision };
}

export async function resolveCloudEmail(
  client: SupabaseClient,
  identifier: string,
): Promise<string> {
  const value = identifier.trim();
  if (value.includes('@')) return value;
  const { data, error } = await client.rpc('resolve_username_email', {
    p_username: value.toLowerCase(),
  });
  if (error || !data) throw new Error('Username atau password salah.');
  return String(data);
}

export async function signInCloud(
  client: SupabaseClient,
  identifier: string,
  password: string,
): Promise<User> {
  const email = await resolveCloudEmail(client, identifier);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw new Error('Username/email atau password salah.');
  return data.user;
}

export async function signUpCloud(
  client: SupabaseClient,
  input: { displayName: string; username: string; email: string; password: string },
): Promise<{ user: User | null; needsEmailConfirmation: boolean }> {
  const { data, error } = await client.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      emailRedirectTo: window.location.href.split('#')[0],
      data: {
        username: input.username.trim().toLowerCase(),
        display_name: input.displayName.trim(),
      },
    },
  });
  if (error) throw new Error(error.message);
  return { user: data.user, needsEmailConfirmation: !data.session };
}

export async function resetCloudPassword(client: SupabaseClient, email: string): Promise<void> {
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.href.split('#')[0],
  });
  if (error) throw new Error(error.message);
}

export async function signInCloudWithGoogle(client: SupabaseClient): Promise<void> {
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.href.split('#')[0] },
  });
  if (error) throw new Error(error.message);
}

export function subscribeCloudState(
  client: SupabaseClient,
  workspaceId: string,
  onChange: (revision: number) => void,
): () => void {
  const channel = client
    .channel(`warnetku-workspace-${workspaceId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'workspace_state',
        filter: `workspace_id=eq.${workspaceId}`,
      },
      (payload) => {
        const revision = Number((payload.new as { revision?: number }).revision ?? 0);
        if (revision > 0) onChange(revision);
      },
    )
    .subscribe();
  return () => { void client.removeChannel(channel); };
}
