import { describe, expect, it } from 'vitest';
import { emptyState } from './seed';
import type { Session } from './types';
import { buildBillingNotificationPlans, notificationId, sessionEndsAt } from './notifications';

const now = new Date('2026-12-28T10:00:00').getTime();

function stateWithSession(patch: Partial<Session> = {}) {
  const state = emptyState('Fikri');
  state.onboardingComplete = true;
  state.pcs = [{
    id: 'pc1', name: 'PC-01', spec: '', monitor: '', keyboard: '', mouse: '', headset: '',
    status: 'dipakai', note: '', repairs: [], col: 0, row: 0,
  }];
  state.packages = [{ id: 'pkg1', name: 'Paket 1 Jam', minutes: 60, price: 5000, kind: 'reguler' }];
  state.sessions = [{
    id: 'session1', pcId: 'pc1', memberId: null, customerName: 'Raka Pradana',
    startedAt: new Date(now).toISOString(), endedAt: null, pausedAt: null, pausedTotalMs: 0,
    packageId: 'pkg1', plannedMinutes: 60, status: 'aktif', items: [],
    discount: 0, paymentMethod: null, paidAmount: 0, total: 0, ...patch,
  }];
  return state;
}

describe('notifikasi billing', () => {
  it('menjadwalkan pengingat 5 menit dan notifikasi selesai dengan total', () => {
    const plans = buildBillingNotificationPlans(stateWithSession(), 'account-a', now);
    expect(plans).toHaveLength(2);
    expect(plans[0]).toMatchObject({ kind: 'reminder', at: now + 55 * 60_000 });
    expect(plans[1]).toMatchObject({ kind: 'finished', at: now + 60 * 60_000 });
    expect(plans[1].title).toBe('Billing PC-01 selesai');
    expect(plans[1].body).toContain('Raka Pradana');
    expect(plans[1].body).toContain('Rp5.000');
  });

  it('jeda, selesai manual, dan notifikasi nonaktif tidak dijadwalkan', () => {
    expect(buildBillingNotificationPlans(stateWithSession({ status: 'jeda', pausedAt: new Date(now).toISOString() }), 'a', now)).toEqual([]);
    expect(buildBillingNotificationPlans(stateWithSession({ status: 'selesai', endedAt: new Date(now).toISOString() }), 'a', now)).toEqual([]);
    const disabled = stateWithSession();
    disabled.settings.notificationsEnabled = false;
    expect(buildBillingNotificationPlans(disabled, 'a', now)).toEqual([]);
  });

  it('tambah waktu dan pindah PC menghasilkan jadwal serta isi baru', () => {
    const before = buildBillingNotificationPlans(stateWithSession(), 'account-a', now);
    const changed = stateWithSession({ plannedMinutes: 90 });
    changed.pcs[0].name = 'PC-02';
    const after = buildBillingNotificationPlans(changed, 'account-a', now);
    expect(after[1].at).toBe(before[1].at + 30 * 60_000);
    expect(after[1].title).toBe('Billing PC-02 selesai');
    expect(after[1].id).toBe(before[1].id);
  });

  it('ID stabil per akun dan berbeda antar akun', () => {
    expect(notificationId('a', 's1', 'finished')).toBe(notificationId('a', 's1', 'finished'));
    expect(notificationId('a', 's1', 'finished')).not.toBe(notificationId('b', 's1', 'finished'));
    expect(sessionEndsAt(stateWithSession().sessions[0])).toBe(now + 60 * 60_000);
  });

  it('pengingat dapat dimatikan tanpa mematikan notifikasi selesai', () => {
    const state = stateWithSession();
    state.settings.notificationReminder5Min = false;
    expect(buildBillingNotificationPlans(state, 'a', now).map((plan) => plan.kind)).toEqual(['finished']);
  });
});
