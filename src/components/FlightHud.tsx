import { Pause, Volume2, VolumeX, RotateCcw } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface FlightHudProps {
  hud: HudSnapshot;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
}

const SURFACE_LABEL: Record<HudSnapshot['groundSurface'], string> = {
  none: 'HAVA',
  carrier: 'TCG ANADOLU',
  runway: 'PİST',
  terrain: 'ARAZİ',
  water: 'DENİZ',
};

const CLOCK_LABEL = (hours: number) => {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

export function FlightHud({ hud, onTogglePause, onToggleMute, onRestart }: FlightHudProps) {
  const isGcs = hud.entity === 'gcs';
  const isPilot = hud.entity === 'pilot';
  const isVehicle = hud.entity === 'vehicle';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4">
      {/* GCS Remote Control Kızılelma tactical screen frame */}
      {isGcs && (
        <div className="pointer-events-none fixed inset-0 border-[3px] border-emerald-400/50">
          <div className="absolute left-1/2 top-3 -translate-x-1/2 bg-slate-950/85 px-4 py-1 text-xs font-semibold tracking-[0.18em] text-emerald-300 uppercase border border-emerald-400/40">
            İHA Yer Kontrol İstasyonu · KIZILELMA Uzaktan Bağlantı
          </div>
          {/* Corner camera reticles */}
          <div className="absolute left-6 top-6 h-8 w-8 border-l-2 border-t-2 border-emerald-400/70" />
          <div className="absolute right-6 top-6 h-8 w-8 border-r-2 border-t-2 border-emerald-400/70" />
          <div className="absolute bottom-24 left-6 h-8 w-8 border-b-2 border-l-2 border-emerald-400/70" />
          <div className="absolute bottom-24 right-6 h-8 w-8 border-b-2 border-r-2 border-emerald-400/70" />
        </div>
      )}

      {/* Top Row: Left Flight Telemetry Cluster · Center Heading · Right Utility Icons */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Primary Readout */}
        <div className="flex items-start gap-5 rounded bg-slate-950/68 px-3.5 py-2 border border-white/10">
          <div>
            <div className="text-[10px] tracking-[0.14em] text-slate-400 uppercase">Hız</div>
            <div className="hud-num text-xl font-semibold leading-tight text-slate-50">
              {hud.speedKnots} <span className="text-[11px] font-normal text-slate-400">kt</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] tracking-[0.14em] text-slate-400 uppercase">İrtifa</div>
            <div className="hud-num text-xl font-semibold leading-tight text-slate-50">
              {hud.altitudeM} <span className="text-[11px] font-normal text-slate-400">m</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] tracking-[0.14em] text-slate-400 uppercase">Gaz</div>
            <div
              className={`hud-num text-xl font-semibold leading-tight ${
                hud.afterburner ? 'text-amber-400' : 'text-slate-50'
              }`}
            >
              {hud.throttlePct}
              <span className="text-[11px] font-normal text-slate-400">%</span>
            </div>
          </div>
          <div className="hidden sm:block border-l border-white/10 pl-4">
            <div className="text-[10px] tracking-[0.14em] text-slate-400 uppercase">
              {hud.aircraftId === 'kaan' ? 'KAAN' : 'KIZILELMA'} · {SURFACE_LABEL[hud.groundSurface]}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-200 hud-num">
              <span className={hud.gearDown ? 'text-emerald-400' : 'text-slate-400'}>
                TK:{hud.gearMoving ? '...' : hud.gearDown ? 'AÇIK' : 'KAPALI'}
              </span>
              <span className="text-slate-600">·</span>
              <span className={hud.canopyOpen ? 'text-amber-300' : 'text-slate-400'}>
                KNP:{hud.canopyOpen ? 'AÇIK' : 'KAPALI'}
              </span>
              <span className="text-slate-600">·</span>
              <span className={hud.fuelPct < 20 ? 'text-rose-400' : 'text-slate-200'}>
                YKT:{hud.fuelPct}%
              </span>
            </div>
          </div>
        </div>

        {/* Center Compact Heading & Carrier/Waypoint Readout */}
        <div className="hidden md:flex flex-col items-center rounded bg-slate-950/65 px-4 py-1.5 border border-white/10">
          <div className="flex items-center gap-4 text-xs hud-num">
            <span className="text-slate-400">HDG</span>
            <span className="text-base font-semibold text-slate-50">{String(hud.headingDeg).padStart(3, '0')}°</span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300">
              L400 <span className="text-amber-300">{hud.carrierDistM}m</span>
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300">{CLOCK_LABEL(hud.clockHours)}</span>
          </div>
          {hud.waypointTotal > 0 && (
            <div className="mt-0.5 text-[11px] text-sky-300 hud-num">
              Hedef {Math.min(hud.waypointIndex + 1, hud.waypointTotal)}/{hud.waypointTotal} · {hud.nextWaypointDist}m
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <span className="mr-1 text-[11px] hud-num text-slate-200/85 hud-text-shadow">
            {hud.fps} FPS
          </span>
          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? 'Sesi Aç' : 'Sesi Kapat'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="flex h-9 w-9 items-center justify-center rounded border border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Yeniden Başlat"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="flex h-9 w-9 items-center justify-center rounded border border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Duraklat"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="flex h-9 w-9 items-center justify-center rounded border border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Center Minimal Boresight Reticle + Stall / Rewind Warnings */}
      <div className="pointer-events-none flex flex-col items-center justify-center">
        {(hud.entity === 'aircraft' || isGcs) && hud.cameraMode !== 'cockpit' && (
          <svg
            viewBox="0 0 64 24"
            className="h-6 w-16 opacity-60"
            aria-hidden="true"
          >
            <line x1="6" y1="12" x2="24" y2="12" stroke="#e2e8f0" strokeWidth="1.5" />
            <circle cx="32" cy="12" r="3.5" fill="none" stroke="#e2e8f0" strokeWidth="1.5" />
            <line x1="40" y1="12" x2="58" y2="12" stroke="#e2e8f0" strokeWidth="1.5" />
          </svg>
        )}

        {hud.rewinding && (
          <div className="mt-4 rounded border border-amber-400/70 bg-slate-950/85 px-4 py-1 text-xs font-semibold tracking-[0.16em] text-amber-300 uppercase">
            ◀ ZAMAN GERİ ALINIYOR
          </div>
        )}

        {hud.stalling && !hud.rewinding && (
          <div className="mt-4 rounded border border-rose-500/80 bg-rose-950/85 px-4 py-1 text-xs font-semibold tracking-[0.16em] text-rose-200 uppercase">
            STALL UYARISI — HIZ ARTIR
          </div>
        )}
      </div>

      {/* Bottom interaction prompt cleanly anchored above dock */}
      <div className="pointer-events-none mb-20 flex flex-col items-center gap-1">
        {hud.nearbyPrompt && (
          <div className="rounded border border-white/15 bg-slate-950/76 px-3.5 py-1 text-xs font-medium text-slate-100">
            {hud.nearbyPrompt}
          </div>
        )}
        {(isPilot || isVehicle) && (
          <div className="text-[11px] text-slate-300/90 hud-text-shadow">
            {isPilot ? 'Pilot Modu' : '4x4 Destek Aracı'}
          </div>
        )}
      </div>
    </div>
  );
}
