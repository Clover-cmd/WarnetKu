import { useMemo } from 'react';
import { useApi, Empty } from '../ui';
import { predictBusyHours, type HourPrediction } from '../prediction';

function levelLabel(level: HourPrediction['level']): string {
  return level === 'puncak' ? 'Puncak' : level === 'ramai' ? 'Ramai' : level === 'sedang' ? 'Sedang' : 'Sepi';
}

export default function Prediction() {
  const { state, now } = useApi();
  const prediction = useMemo(() => predictBusyHours(state, now), [state, now]);
  const visibleHours = prediction.today.hours.filter((h) => h.hour >= 6 && h.hour <= 23);
  const maxOccupied = Math.max(0.01, ...visibleHours.map((h) => h.expectedOccupiedPcs));

  return (
    <div>
      <div className="topbar">
        <div>
          <h1>Prediksi Jam Ramai</h1>
          <p>Perkiraan okupansi PC dari riwayat sesi nyata workspace ini.</p>
        </div>
        <span className="chip st-booking">
          Keyakinan {prediction.confidenceLabel} · {prediction.confidence}%
        </span>
      </div>

      {!prediction.enoughData ? (
        <div className="glass card prediction-empty">
          <Empty
            title="Riwayat belum cukup untuk prediksi"
            sub={prediction.basis.explanation}
          />
          <div className="prediction-basis">
            <span><b>{prediction.basis.sessionsUsed}</b> sesi tercatat</span>
            <span><b>{prediction.basis.distinctDays}</b> hari berbeda</span>
            <span>Target awal <b>12 sesi / 3 hari</b></span>
          </div>
          <p className="muted prediction-note">
            WarnetKu tidak menampilkan angka contoh. Jalankan billing seperti biasa;
            prediksi hari ini dan 7 hari ke depan muncul otomatis setelah datanya cukup.
          </p>
        </div>
      ) : (
        <>
          <div className="grid stats">
            <div className="glass card stat hero">
              <div className="label">Puncak hari ini</div>
              <div className="value">{prediction.today.peak.label}</div>
              <div className="sub">
                Sekitar {prediction.today.peak.expectedOccupiedPcs.toFixed(1)} dari {prediction.basis.pcCount} PC terisi
                {' '}({prediction.today.peak.occupancyPercent.toFixed(0)}%)
              </div>
            </div>
            <div className="glass card stat">
              <div className="label">Jam tersepi</div>
              <div className="value">{prediction.today.quiet.label}</div>
              <div className="sub">Cocok untuk maintenance dan bersih-bersih</div>
            </div>
            <div className="glass card stat">
              <div className="label">Perkiraan sesi hari ini</div>
              <div className="value">{prediction.today.expectedSessions.toFixed(0)}</div>
              <div className="sub">Durasi rata-rata {prediction.basis.averageDurationMinutes} menit</div>
            </div>
            <div className="glass card stat">
              <div className="label">Dasar data</div>
              <div className="value">{prediction.basis.sessionsUsed} sesi</div>
              <div className="sub">{prediction.basis.distinctDays} hari · {prediction.basis.spanDays} hari terakhir</div>
            </div>
          </div>

          <div className="grid two prediction-grid">
            <section className="glass card prediction-chart-card">
              <h3>Okupansi per jam hari ini</h3>
              <p className="muted prediction-note">{prediction.basis.explanation}</p>
              <div className="prediction-chart" aria-label="Grafik prediksi okupansi per jam">
                {visibleHours.map((hour) => (
                  <div className="prediction-column" key={hour.hour} title={`${hour.label}: ${hour.expectedOccupiedPcs.toFixed(1)} PC, ${levelLabel(hour.level)}`}>
                    <span className="prediction-value">{hour.expectedOccupiedPcs >= 0.95 ? hour.expectedOccupiedPcs.toFixed(0) : ''}</span>
                    <div className="prediction-track">
                      <div
                        className={`prediction-fill level-${hour.level}`}
                        style={{ height: `${Math.max(3, (hour.expectedOccupiedPcs / maxOccupied) * 100)}%` }}
                      />
                    </div>
                    <span className="prediction-hour">{String(hour.hour).padStart(2, '0')}</span>
                  </div>
                ))}
              </div>
              <div className="prediction-legend">
                <span><i className="level-sepi" />Sepi</span>
                <span><i className="level-sedang" />Sedang</span>
                <span><i className="level-ramai" />Ramai</span>
                <span><i className="level-puncak" />Puncak</span>
              </div>
            </section>

            <section className="glass card">
              <h3>Saran operasional</h3>
              <ul className="prediction-suggestions">
                {prediction.suggestions.map((suggestion) => <li key={suggestion}>{suggestion}</li>)}
              </ul>
              <p className="muted prediction-note">
                Ini estimasi dari pola sesi sebelumnya, bukan jaminan jumlah pelanggan.
                Hari libur, cuaca, dan event lokal dapat mengubah hasil.
              </p>
            </section>
          </div>

          <section className="glass card prediction-week">
            <h3>7 hari ke depan</h3>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Hari</th><th>Jam puncak</th><th className="right">PC terisi</th>
                    <th>Jam sepi</th><th className="right">Perkiraan sesi</th>
                  </tr>
                </thead>
                <tbody>
                  {prediction.nextSevenDays.map((day) => (
                    <tr key={day.date}>
                      <td><b>{day.dayLabel}</b></td>
                      <td>{day.peak.label} <span className="chip st-dipakai">{levelLabel(day.peak.level)}</span></td>
                      <td className="right">{day.peak.expectedOccupiedPcs.toFixed(1)} / {prediction.basis.pcCount}</td>
                      <td>{day.quiet.label}</td>
                      <td className="right">{day.expectedSessions.toFixed(0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
