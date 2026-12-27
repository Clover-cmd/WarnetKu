import type { Session, WarnetState } from './types';
import { sessionElapsedMs } from './logic';

export interface HourPrediction {
  hour: number;
  label: string;
  expectedStarts: number;
  expectedOccupiedPcs: number;
  occupancyPercent: number;
  level: 'sepi' | 'sedang' | 'ramai' | 'puncak';
}

export interface DayPrediction {
  date: string;
  dayLabel: string;
  hours: HourPrediction[];
  peak: HourPrediction;
  quiet: HourPrediction;
  expectedSessions: number;
}

export interface BusyPrediction {
  enoughData: boolean;
  confidence: number;
  confidenceLabel: 'rendah' | 'sedang' | 'tinggi';
  basis: {
    sessionsUsed: number;
    distinctDays: number;
    spanDays: number;
    averageDurationMinutes: number;
    pcCount: number;
    explanation: string;
  };
  today: DayPrediction;
  nextSevenDays: DayPrediction[];
  suggestions: string[];
}

const DAY_MS = 86_400_000;
const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}.00`;

function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function dateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function durationMinutes(session: Session, now: number): number {
  const elapsed = sessionElapsedMs(session, now) / 60_000;
  if (elapsed > 0) return Math.min(24 * 60, elapsed);
  return Math.max(1, session.plannedMinutes || 60);
}

/**
 * Prediksi jam ramai dari riwayat sesi nyata.
 *
 * Metode: matriks hari-dalam-seminggu × jam dari 56 hari terakhir,
 * diberi bobot lebih besar untuk data terbaru (half-life 21 hari),
 * lalu dihaluskan dengan jam tetangga. Perkiraan PC terisi diturunkan
 * dari sesi yang mulai per jam × durasi rata-rata, dibatasi jumlah PC.
 * Ini estimasi operasional, bukan janji jumlah pelanggan.
 */
export function predictBusyHours(state: WarnetState, now = Date.now()): BusyPrediction {
  const windowStart = now - 56 * DAY_MS;
  const sessions = state.sessions.filter((s) => {
    const t = new Date(s.startedAt).getTime();
    return Number.isFinite(t) && t >= windowStart && t <= now;
  });
  const distinctDays = new Set(sessions.map((s) => dateKey(new Date(s.startedAt).getTime()))).size;
  const first = sessions.length
    ? Math.min(...sessions.map((s) => new Date(s.startedAt).getTime()))
    : now;
  const spanDays = sessions.length ? Math.max(1, Math.ceil((startOfDay(now) - startOfDay(first)) / DAY_MS) + 1) : 0;
  const averageDurationMinutes = sessions.length
    ? sessions.reduce((sum, s) => sum + durationMinutes(s, now), 0) / sessions.length
    : 0;
  const pcCount = Math.max(1, state.pcs.filter((p) => p.status !== 'rusak' && p.status !== 'maintenance').length || state.pcs.length);

  // weighted[weekday][hour], dan penyebut berupa bobot hari yang teramati.
  const weighted = Array.from({ length: 7 }, () => new Array(24).fill(0) as number[]);
  const dayWeights = new Array(7).fill(0) as number[];
  const seenDayWeight = new Map<string, { weekday: number; weight: number }>();

  for (const session of sessions) {
    const started = new Date(session.startedAt);
    const ageDays = Math.max(0, (now - started.getTime()) / DAY_MS);
    const weight = Math.pow(0.5, ageDays / 21);
    weighted[started.getDay()][started.getHours()] += weight;
    const key = dateKey(started.getTime());
    if (!seenDayWeight.has(key)) seenDayWeight.set(key, { weekday: started.getDay(), weight });
  }
  for (const { weekday, weight } of seenDayWeight.values()) dayWeights[weekday] += weight;

  // Rata-rata semua hari sebagai cadangan untuk weekday yang belum pernah teramati.
  const allHour = new Array(24).fill(0) as number[];
  let allWeight = 0;
  for (let weekday = 0; weekday < 7; weekday++) {
    allWeight += dayWeights[weekday];
    for (let hour = 0; hour < 24; hour++) allHour[hour] += weighted[weekday][hour];
  }

  const rawStarts = (weekday: number, hour: number): number => {
    const own = dayWeights[weekday] > 0 ? weighted[weekday][hour] / dayWeights[weekday] : null;
    const overall = allWeight > 0 ? allHour[hour] / allWeight : 0;
    if (own === null) return overall;
    // Weekday dengan sedikit observasi ditarik ke pola umum agar tidak melonjak.
    const trust = Math.min(1, dayWeights[weekday] / 3);
    return own * trust + overall * (1 - trust);
  };

  const smoothedStarts = (weekday: number, hour: number): number => {
    const prev = rawStarts(weekday, (hour + 23) % 24);
    const current = rawStarts(weekday, hour);
    const next = rawStarts(weekday, (hour + 1) % 24);
    return prev * 0.2 + current * 0.6 + next * 0.2;
  };

  const buildDay = (dayStart: number): DayPrediction => {
    const date = new Date(dayStart);
    const weekday = date.getDay();
    const provisional = Array.from({ length: 24 }, (_, hour) => {
      const expectedStarts = smoothedStarts(weekday, hour);
      const expectedOccupiedPcs = Math.min(
        pcCount,
        expectedStarts * Math.max(0.25, averageDurationMinutes / 60),
      );
      return { hour, expectedStarts, expectedOccupiedPcs };
    });
    const maxOccupied = Math.max(0, ...provisional.map((h) => h.expectedOccupiedPcs));
    const hours: HourPrediction[] = provisional.map((h) => {
      const occupancyPercent = pcCount > 0 ? (h.expectedOccupiedPcs / pcCount) * 100 : 0;
      const ratio = maxOccupied > 0 ? h.expectedOccupiedPcs / maxOccupied : 0;
      const level: HourPrediction['level'] =
        ratio >= 0.9 && h.expectedOccupiedPcs > 0 ? 'puncak'
        : ratio >= 0.65 ? 'ramai'
        : ratio >= 0.35 ? 'sedang' : 'sepi';
      return {
        hour: h.hour,
        label: hourLabel(h.hour),
        expectedStarts: Number(h.expectedStarts.toFixed(2)),
        expectedOccupiedPcs: Number(h.expectedOccupiedPcs.toFixed(2)),
        occupancyPercent: Number(occupancyPercent.toFixed(1)),
        level,
      };
    });
    const operating = hours.filter((h) => h.hour >= 6 && h.hour <= 23);
    const peak = [...operating].sort((a, b) => b.expectedOccupiedPcs - a.expectedOccupiedPcs)[0];
    const quiet = [...operating].sort((a, b) => a.expectedOccupiedPcs - b.expectedOccupiedPcs)[0];
    return {
      date: dateKey(dayStart),
      dayLabel: date.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' }),
      hours,
      peak,
      quiet,
      expectedSessions: Number(hours.reduce((sum, h) => sum + h.expectedStarts, 0).toFixed(1)),
    };
  };

  const todayStart = startOfDay(now);
  const today = buildDay(todayStart);
  const nextSevenDays = Array.from({ length: 7 }, (_, i) => buildDay(todayStart + (i + 1) * DAY_MS));

  const enoughData = sessions.length >= 12 && distinctDays >= 3;
  const confidence = Math.round(Math.min(95,
    Math.min(45, sessions.length * 0.9)
    + Math.min(30, distinctDays * 2.2)
    + Math.min(20, spanDays * 0.7),
  ));
  const confidenceLabel: BusyPrediction['confidenceLabel'] =
    confidence >= 70 ? 'tinggi' : confidence >= 40 ? 'sedang' : 'rendah';

  const suggestions: string[] = [];
  if (!enoughData) {
    suggestions.push('Catat sesi seperti biasa selama beberapa hari. Prediksi akan muncul setelah minimal 12 sesi dari 3 hari berbeda.');
  } else {
    suggestions.push(`Siapkan PC dan operator sebelum ${today.peak.label}; itu perkiraan jam tersibuk hari ini.`);
    suggestions.push(`Gunakan sekitar ${today.quiet.label} untuk bersih-bersih, update game, atau maintenance ringan karena cenderung paling sepi.`);
    const busiestWeek = [...nextSevenDays].sort((a, b) => b.expectedSessions - a.expectedSessions)[0];
    suggestions.push(`${busiestWeek.dayLabel} diperkirakan paling ramai dalam 7 hari ke depan, puncak sekitar ${busiestWeek.peak.label}.`);
  }

  return {
    enoughData,
    confidence: enoughData ? confidence : Math.min(confidence, 35),
    confidenceLabel: enoughData ? confidenceLabel : 'rendah',
    basis: {
      sessionsUsed: sessions.length,
      distinctDays,
      spanDays,
      averageDurationMinutes: Math.round(averageDurationMinutes),
      pcCount,
      explanation: enoughData
        ? `Berdasarkan ${sessions.length} sesi dari ${distinctDays} hari dalam ${spanDays} hari terakhir. Data terbaru diberi bobot lebih besar.`
        : `Baru ada ${sessions.length} sesi dari ${distinctDays} hari. Dibutuhkan minimal 12 sesi dari 3 hari berbeda agar prediksi tidak mengada-ada.`,
    },
    today,
    nextSevenDays,
    suggestions,
  };
}
