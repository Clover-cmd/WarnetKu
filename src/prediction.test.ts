import { describe, expect, it } from 'vitest';
import { predictBusyHours } from './prediction';
import { emptyState, seedState } from './seed';
import type { Session } from './types';

function session(id: string, startedAt: Date, plannedMinutes = 120): Session {
  return {
    id,
    pcId: 'pc-1',
    memberId: null,
    customerName: 'Umum',
    startedAt: startedAt.toISOString(),
    endedAt: new Date(startedAt.getTime() + plannedMinutes * 60_000).toISOString(),
    pausedAt: null,
    pausedTotalMs: 0,
    packageId: null,
    plannedMinutes,
    status: 'selesai',
    items: [],
    discount: 0,
    paymentMethod: 'tunai',
    paidAmount: 10000,
    total: 10000,
  }
}

describe('prediksi jam ramai', () => {
  it('workspace kosong memberi empty state jujur', () => {
    const result = predictBusyHours(emptyState('Fikri'), new Date(2026, 11, 28, 10).getTime());
    expect(result.enoughData).toBe(false);
    expect(result.basis.sessionsUsed).toBe(0);
    expect(result.confidence).toBe(0);
    expect(result.suggestions[0]).toContain('12 sesi');
  });

  it('mendeteksi puncak malam dari riwayat nyata dan membuat 7 hari', () => {
    const state = seedState();
    const sessions: Session[] = [];
    let id = 0;
    for (let day = 1; day <= 14; day++) {
      for (let i = 0; i < 4; i++) {
        sessions.push(session(`s${id++}`, new Date(2026, 11, 28 - day, 19, i * 10)));
      }
      sessions.push(session(`s${id++}`, new Date(2026, 11, 28 - day, 9)));
    }
    state.sessions = sessions;
    const result = predictBusyHours(state, new Date(2026, 11, 28, 8).getTime());
    expect(result.enoughData).toBe(true);
    expect(result.basis.sessionsUsed).toBe(70);
    expect(result.today.peak.hour).toBeGreaterThanOrEqual(18);
    expect(result.today.peak.hour).toBeLessThanOrEqual(20);
    expect(result.today.quiet.expectedOccupiedPcs).toBeLessThan(result.today.peak.expectedOccupiedPcs);
    expect(result.nextSevenDays).toHaveLength(7);
    expect(result.confidence).toBeGreaterThan(50);
  });

  it('data sedikit belum dianggap cukup walau ada pola', () => {
    const state = seedState();
    state.sessions = Array.from({ length: 8 }, (_, i) =>
      session(`x${i}`, new Date(2026, 11, 27, 19, i * 5)));
    const result = predictBusyHours(state, new Date(2026, 11, 28, 8).getTime());
    expect(result.enoughData).toBe(false);
    expect(result.confidenceLabel).toBe('rendah');
  });
});
