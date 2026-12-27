import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  SyncConflictError, decideSyncAction, emptySyncMeta, loadSupabaseConfig,
  pushCloudState, queuePendingState, validateSupabaseConfig,
} from './cloud';
import { emptyState } from './seed';
import type { StorageLike } from './auth';

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
  };
}

const anonJwt = [
  btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
  btoa(JSON.stringify({ role: 'anon', iss: 'supabase' })),
  'signature-yang-cukup-panjang',
].join('.');

describe('konfigurasi Supabase', () => {
  it('menerima Project URL dan anon key', () => {
    expect(validateSupabaseConfig({
      url: 'https://abcdefgh.supabase.co/',
      anonKey: anonJwt,
    })).toEqual({ url: 'https://abcdefgh.supabase.co', anonKey: anonJwt });
  });

  it('menolak service-role key dan URL bukan Supabase', () => {
    const serviceJwt = [
      btoa(JSON.stringify({ alg: 'HS256' })),
      btoa(JSON.stringify({ role: 'service_role' })),
      'signature-yang-cukup-panjang',
    ].join('.');
    expect(() => validateSupabaseConfig({
      url: 'https://abcdefgh.supabase.co', anonKey: serviceJwt,
    })).toThrow(/bukan anon/);
    expect(() => validateSupabaseConfig({
      url: 'https://example.com', anonKey: anonJwt,
    })).toThrow(/supabase\.co/);
  });

  it('env kosong tidak mengunci mode lokal', () => {
    expect(loadSupabaseConfig(memoryStorage(), { url: '', anonKey: '' })).toBeNull();
  });
});

describe('antrean dan keputusan sinkronisasi', () => {
  it('offline menyimpan pending dengan base revision', () => {
    const meta = queuePendingState(emptySyncMeta('ws-1', 'device-1', 7), emptyState('Fikri'), false);
    expect(meta.status).toBe('offline');
    expect(meta.pending?.baseRevision).toBe(7);
  });

  it('membedakan push, pull, dan konflik', () => {
    expect(decideSyncAction({ localRevision: 3, cloudRevision: 3, hasPending: true })).toBe('push');
    expect(decideSyncAction({ localRevision: 3, cloudRevision: 4, hasPending: false })).toBe('pull');
    expect(decideSyncAction({ localRevision: 3, cloudRevision: 4, hasPending: true })).toBe('conflict');
    expect(decideSyncAction({ localRevision: 4, cloudRevision: 4, hasPending: false })).toBe('none');
  });
});

function mockClient(options: { updateRevision: number | null; cloudRevision?: number }) {
  const calls: Array<{ table: string; action: string; payload?: unknown }> = [];
  const client = {
    from(table: string) {
      return {
        update(payload: unknown) {
          calls.push({ table, action: 'update', payload });
          return this;
        },
        insert(payload: unknown) {
          calls.push({ table, action: 'insert', payload });
          return Promise.resolve({ data: null, error: null });
        },
        select() { return this; },
        eq() { return this; },
        maybeSingle() {
          return Promise.resolve({
            data: options.updateRevision ? { revision: options.updateRevision } : null,
            error: null,
          });
        },
        single() {
          return Promise.resolve({
            data: {
              state: emptyState('Cloud'),
              revision: options.cloudRevision ?? 9,
              updated_at: new Date().toISOString(),
            },
            error: null,
          });
        },
      };
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe('push cloud dengan mock client', () => {
  it('migrasi lokal ke cloud menaikkan revision secara bersyarat', async () => {
    const { client, calls } = mockClient({ updateRevision: 8 });
    const result = await pushCloudState(client, {
      workspaceId: 'ws-1',
      userId: 'user-1',
      deviceId: 'device-1',
      state: emptyState('Fikri'),
      expectedRevision: 7,
      kind: 'migrasi',
      message: 'Workspace lokal diupload ke cloud',
    });
    expect(result.revision).toBe(8);
    expect(calls.some((call) => call.table === 'workspace_state' && call.action === 'update')).toBe(true);
    expect(calls.some((call) => call.table === 'sync_events' && call.action === 'insert')).toBe(true);
  });

  it('revision berubah menghasilkan konflik eksplisit, bukan overwrite', async () => {
    const { client } = mockClient({ updateRevision: null, cloudRevision: 12 });
    await expect(pushCloudState(client, {
      workspaceId: 'ws-1',
      userId: 'user-1',
      deviceId: 'device-1',
      state: emptyState('Fikri'),
      expectedRevision: 7,
    })).rejects.toBeInstanceOf(SyncConflictError);
  });
});
