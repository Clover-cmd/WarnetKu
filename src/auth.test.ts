import { describe, expect, it } from 'vitest';
import {
  changeLocalPassword, clearGoogleSession, clearSession, decodeGoogleCredential,
  deleteLocalAccount, googleToAccountProfile, isOperationallyEmpty, loadGoogleSession,
  loadOrCreateWorkspace, loadSession, loginLocalAccount, registerLocalAccount,
  resetLocalPasswordWithRecovery, saveGoogleSession, saveSession, saveWorkspace, workspaceKey,
  LOCAL_ACCOUNTS_KEY, type GoogleProfile, type StorageLike,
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


describe('akun lokal username/password', () => {
  const fast = { iterations: 1_000 };

  it('mendaftar, menyimpan hash bukan plaintext, dan workspace awal kosong', async () => {
    const storage = new MemoryStorage();
    const { profile, recoveryCode } = await registerLocalAccount(storage, {
      displayName: 'Fikri', username: 'Fikri.Warnet', password: 'password-aman', confirmPassword: 'password-aman',
    }, fast);
    expect(profile).toMatchObject({ provider: 'local', name: 'Fikri', username: 'Fikri.Warnet' });
    expect(recoveryCode).toMatch(/^WK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const rawAccounts = storage.getItem(LOCAL_ACCOUNTS_KEY) ?? '';
    expect(rawAccounts).not.toContain('password-aman');
    expect(rawAccounts).not.toContain(recoveryCode);
    expect(rawAccounts).toContain('PBKDF2-SHA256');
    const state = loadOrCreateWorkspace(storage, profile);
    expect(isOperationallyEmpty(state)).toBe(true);
    expect(state.onboardingComplete).toBe(false);
    expect(state.operators[0]).toMatchObject({ name: 'Fikri', role: 'pemilik', pin: '' });
  });

  it('menolak username duplikat case-insensitive dan validasi password', async () => {
    const storage = new MemoryStorage();
    await registerLocalAccount(storage, {
      username: 'operator1', password: 'password-aman', confirmPassword: 'password-aman',
    }, fast);
    await expect(registerLocalAccount(storage, {
      username: 'OPERATOR1', password: 'password-lain', confirmPassword: 'password-lain',
    }, fast)).rejects.toThrow(/sudah dipakai/);
    await expect(registerLocalAccount(storage, {
      username: 'baru', password: 'pendek', confirmPassword: 'pendek',
    }, fast)).rejects.toThrow(/minimal 8/);
    await expect(registerLocalAccount(storage, {
      username: 'baru', password: 'password-aman', confirmPassword: 'tidak-sama',
    }, fast)).rejects.toThrow(/Konfirmasi/);
    await expect(registerLocalAccount(storage, {
      username: 'tidak boleh spasi', password: 'password-aman', confirmPassword: 'password-aman',
    }, fast)).rejects.toThrow(/Username harus/);
  });

  it('login benar berhasil dan salah memberi pesan generik', async () => {
    const storage = new MemoryStorage();
    const { profile } = await registerLocalAccount(storage, {
      username: 'pemilik', password: 'password-aman', confirmPassword: 'password-aman',
    }, fast);
    await expect(loginLocalAccount(storage, 'PEMILIK', 'password-aman', fast)).resolves.toEqual(profile);
    await expect(loginLocalAccount(storage, 'pemilik', 'password-salah', fast)).rejects.toThrow('Username atau password salah.');
    await expect(loginLocalAccount(storage, 'tidak-ada', 'password-aman', fast)).rejects.toThrow('Username atau password salah.');
  });

  it('workspace akun lokal terisolasi dari akun lokal lain dan Google; logout mempertahankan data', async () => {
    const storage = new MemoryStorage();
    const first = await registerLocalAccount(storage, {
      username: 'pertama', password: 'password-aman', confirmPassword: 'password-aman',
    }, fast);
    const second = await registerLocalAccount(storage, {
      username: 'kedua', password: 'password-aman', confirmPassword: 'password-aman',
    }, fast);
    const state = loadOrCreateWorkspace(storage, first.profile);
    state.settings.name = 'Warnet Pertama';
    state.onboardingComplete = true;
    saveWorkspace(storage, first.profile, state);
    saveSession(storage, first.profile);
    expect(loadSession(storage)).toEqual(first.profile);
    expect(isOperationallyEmpty(loadOrCreateWorkspace(storage, second.profile))).toBe(true);
    expect(isOperationallyEmpty(loadOrCreateWorkspace(storage, googleToAccountProfile(profileA)))).toBe(true);
    clearSession(storage);
    expect(loadSession(storage)).toBeNull();
    expect(loadOrCreateWorkspace(storage, first.profile).settings.name).toBe('Warnet Pertama');
  });

  it('recovery code mereset password sekali pakai dan membuat kode baru', async () => {
    const storage = new MemoryStorage();
    const { recoveryCode } = await registerLocalAccount(storage, {
      username: 'pemilik', password: 'password-lama', confirmPassword: 'password-lama',
    }, fast);
    const reset = await resetLocalPasswordWithRecovery(
      storage, 'pemilik', recoveryCode.toLowerCase(), 'password-baru', 'password-baru', fast,
    );
    expect(reset.recoveryCode).not.toBe(recoveryCode);
    await expect(loginLocalAccount(storage, 'pemilik', 'password-lama', fast)).rejects.toThrow(/salah/);
    await expect(loginLocalAccount(storage, 'pemilik', 'password-baru', fast)).resolves.toMatchObject({ username: 'pemilik' });
    await expect(resetLocalPasswordWithRecovery(
      storage, 'pemilik', recoveryCode, 'password-lain', 'password-lain', fast,
    )).rejects.toThrow(/recovery code salah/);
  });

  it('ubah password dan hapus akun memerlukan password yang benar', async () => {
    const storage = new MemoryStorage();
    const { profile } = await registerLocalAccount(storage, {
      username: 'pemilik', password: 'password-lama', confirmPassword: 'password-lama',
    }, fast);
    loadOrCreateWorkspace(storage, profile);
    await expect(changeLocalPassword(storage, profile.id, 'salah', 'password-baru', 'password-baru', fast))
      .rejects.toThrow(/saat ini salah/);
    await changeLocalPassword(storage, profile.id, 'password-lama', 'password-baru', 'password-baru', fast);
    await expect(loginLocalAccount(storage, 'pemilik', 'password-baru', fast)).resolves.toEqual(profile);
    await expect(deleteLocalAccount(storage, profile.id, 'salah')).rejects.toThrow(/tidak dihapus/);
    saveSession(storage, profile);
    await deleteLocalAccount(storage, profile.id, 'password-baru');
    expect(storage.getItem(workspaceKey(profile.id))).toBeNull();
    expect(loadSession(storage)).toBeNull();
    await expect(loginLocalAccount(storage, 'pemilik', 'password-baru', fast)).rejects.toThrow(/salah/);
  });
});
