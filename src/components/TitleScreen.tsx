import { MISSIONS, type AircraftId, type MissionId } from '../game/types';

interface TitleScreenProps {
  selectedMission: MissionId;
  selectedAircraft: AircraftId;
  onSelectMission: (id: MissionId) => void;
  onSelectAircraft: (id: AircraftId) => void;
  onStart: () => void;
}

export function TitleScreen({
  selectedMission,
  selectedAircraft,
  onSelectMission,
  onSelectAircraft,
  onStart,
}: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10">
      {/* Subtle atmospheric left scrim ensuring crisp contrast over the live 3D ocean/carrier scene */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-full max-w-[540px]"
        style={{
          background:
            'linear-gradient(90deg, rgba(7,13,24,0.82) 0%, rgba(7,13,24,0.48) 65%, rgba(7,13,24,0) 100%)',
        }}
      />

      {/* Upper-left Title Lockup & Controls */}
      <div className="relative z-10 max-w-md space-y-6 pt-2">
        {/* Bespoke inline SVG Turkish aviation crest emblem + wordmark */}
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <svg
              viewBox="0 0 48 48"
              className="h-11 w-11 shrink-0"
              aria-hidden="true"
            >
              <polygon
                points="24,2 44,14 44,34 24,46 4,34 4,14"
                fill="rgba(225,29,72,0.16)"
                stroke="#f1f5f9"
                strokeWidth="2"
              />
              {/* Delta stealth fighter silhouette pointing north */}
              <path
                d="M24 9 L28 21 L40 31 L39 34 L27 29 L26 36 L30 39 L24 38 L18 39 L22 36 L21 29 L9 34 L8 31 L20 21 Z"
                fill="#f8fafc"
              />
              <circle cx="24" cy="22" r="2.2" fill="#e11d48" />
            </svg>
            <div>
              <h1
                className="text-5xl font-bold tracking-[0.14em] text-slate-50 hud-text-shadow leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                GÖKVATAN
              </h1>
              <p className="mt-1 text-xs tracking-[0.2em] text-slate-300/90 uppercase">
                TCG Anadolu L400 · KAAN · Kızılelma
              </p>
            </div>
          </div>
        </div>

        {/* Aircraft quick switcher (segmented control) */}
        <div className="pointer-events-auto space-y-1.5">
          <div className="text-[11px] font-medium tracking-[0.16em] text-slate-300 uppercase">
            Hava Aracı
          </div>
          <div className="inline-flex rounded border border-white/15 bg-slate-950/75 p-1">
            {(
              [
                { id: 'kaan', label: 'TAI KAAN (TF-X)' },
                { id: 'kizilelma', label: 'KIZILELMA SİHA' },
              ] as const
            ).map((ac) => (
              <button
                key={ac.id}
                type="button"
                onClick={() => onSelectAircraft(ac.id)}
                className={`px-3.5 py-2 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap rounded-sm ${
                  selectedAircraft === ac.id
                    ? 'bg-slate-100 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {ac.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mission Selector */}
        <div className="pointer-events-auto space-y-1.5">
          <label
            htmlFor="mission-select"
            className="block text-[11px] font-medium tracking-[0.16em] text-slate-300 uppercase"
          >
            Görev Seçimi
          </label>
          <select
            id="mission-select"
            value={selectedMission}
            onChange={(e) => onSelectMission(e.target.value as MissionId)}
            className="w-full max-w-xs rounded border border-white/20 bg-slate-950/80 px-3 py-2.5 text-sm font-medium text-slate-100 focus:border-rose-500"
          >
            {MISSIONS.map((m) => (
              <option key={m.id} value={m.id} className="bg-slate-900 text-slate-100">
                {m.title}
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-300/90 max-w-xs leading-relaxed">
            {MISSIONS.find((m) => m.id === selectedMission)?.subtitle}
          </p>
        </div>

        {/* Primary CTA */}
        <div className="pointer-events-auto pt-1">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="inline-flex items-center gap-3 rounded bg-rose-600 px-8 py-3.5 text-base font-bold tracking-[0.12em] text-white uppercase shadow-lg transition-colors hover:bg-rose-500 active:bg-rose-700"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span>Uçuşa Başla</span>
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
              <path d="M5 12h12m0 0l-5-5m5 5l-5 5" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* Bottom flat inline control hint strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-200/85 hud-text-shadow">
        <div>
          W/S Yunuslama · A/D Yatış · Shift Art Yakıcı · T Kilit · Havada Space Füze · Tab Harita · G Tekerlek · K Kanopi · C Kamera · F Pilot/YKİ · E Araç · Z Geri Al
        </div>
        <div className="text-slate-300/75">
          HD 620 / 4 GB RAM Optimize
        </div>
      </div>
    </div>
  );
}
