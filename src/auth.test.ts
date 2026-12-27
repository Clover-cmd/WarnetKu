import { describe, expect, it } from 'vitest';
import {
  clearGoogleSession, decodeGoogleCredential, isOperationallyEmpty, loadGoogleSession,
  loadOrCreateWorkspace, saveGoogleSession, saveWorkspace, workspaceKey,
  type GoogleProfile, type StorageLike,
} from './auth';
import { seedState } from './seed';

class MemoryStorage implements StorageLike {
  private data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}

const profileA: GoogleProfile = { sub: 'google-a', name: 'Fikri', email: 'fikri@example.com', picture: '' };
const profileB: GoogleProfile = { sub: 'google-b', name: 'Akun Lain', email: 'lain@example.com', picture: '' };

function fakeCredential(payload: Record<string, unknown>): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

describe('login Google', () => {
  it('mendecode payload credential dan memvalidasi audience serta expiry', () => {
    const token = fakeCredential({
      iss: 'https://accounts.google.com',
      aud: '123.apps.googleusercontent.com',
      exp: 2_000_000_000,
      sub: 'google-a',
      name: 'Fikri',
      email: 'fikri@example.com',
      picture: 'https://example.com/avatar.png',
    });
    expect(decodeGoogleCredential(token, '123.apps.googleusercontent.com', 1_900_000_000)).toEqual({
      sub: 'google-a', name: 'Fikri', email: 'fikri@example.com', picture: 'https://example.com/avatar.png',
    });
    expect(() => decodeGoogleCredential(token, 'lain.apps.googleusercontent.com', 1_900_000_000)).toThrow(/Client ID/);
    expect(() => decodeGoogleCredential(token, undefined, 2_000_000_001)).toThrow(/kedaluwarsa/);
  });

  it('akun pertama mendapat workspace benar-benar kosong', () => {
    const storage = new MemoryStorage();
    const state = loadOrCreateWorkspace(storage, profileA);
    expect(isOperationallyEmpty(state)).toBe(true);
    expect(state.settings.name).toBe('WarnetKu');
    expect(state.onboardingComplete).toBe(false);
    expect(state.operators).toHaveLength(1);
    expect(state.operators[0]).toMatchObject({ name: 'Fikri', role: 'pemilik', pin: '' });
    expect(storage.getItem(workspaceKey(profileA.sub))).toContain('"pcs":[]');
  });

  it('workspace terisolasi antar akun dan logout tidak menghapus data', () => {
    const storage = new MemoryStorage();
    const a = loadOrCreateWorkspace(storage, profileA);
    a.settings.name = 'Warnet Milik A';
    a.onboardingComplete = true;
    saveWorkspace(storage, profileA, a);
    saveGoogleSession(storage, profileA);

    const b = loadOrCreateWorkspace(storage, profileB);
    expect(b.settings.name).toBe('WarnetKu');
    expect(isOperationallyEmpty(b)).toBe(true);

    clearGoogleSession(storage);
    expect(loadGoogleSession(storage)).toBeNull();
    expect(loadOrCreateWorkspace(storage, profileA).settings.name).toBe('Warnet Milik A');
  });

  it('data contoh hanya state eksplisit, bukan workspace awal', () => {
    const storage = new MemoryStorage();
    expect(isOperationallyEmpty(loadOrCreateWorkspace(storage, profileA))).toBe(true);
    expect(isOperationallyEmpty(seedState())).toBe(false);
    expect(seedState().settings.name).toBe('Warnet Jemi');
  });
});
