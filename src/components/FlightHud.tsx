import {
  Crosshair,
  HelpCircle,
  Pause,
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { WEAPON_SPECS, type HudSnapshot } from '../game/types';
import { TacticalMap } from './TacticalMap';

interface FlightHudProps {
  hud: HudSnapshot;
  mapExpanded: boolean;
  dockCollapsed: boolean;
  onToggleMap: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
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

export function FlightHud({
  hud,
  mapExpanded,
  dockCollapsed,
  onToggleMap,
  onTogglePause,
  onToggleMute,
  onRestart,
  onOpenHelp,
  onOpenSettings,
}: FlightHudProps) {
  const isGcs = hud.entity === 'gcs';
  const isPilot = hud.entity === 'pilot';
  const isVehicle = hud.entity === 'vehicle';
  const isMotor = hud.entity === 'motor';
  const weaponLabel = WEAPON_SPECS[hud.activeWeapon]?.label ?? hud.activeWeapon;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3">
      {/* GCS Remote Control Kızılelma tactical corner frame (banner sits inside center HUD flow to prevent overlap) */}
      {isGcs && (
        <div className="pointer-events-none fixed inset-0 border-[3px] border-emerald-400/45">
          <div className="absolute left-5 top-5 h-7 w-7 border-l-2 border-t-2 border-emerald-400/70" />
          <div className="absolute right-5 top-5 h-7 w-7 border-r-2 border-t-2 border-emerald-400/70" />
          <div className="absolute bottom-28 left-5 h-7 w-7 border-b-2 border-l-2 border-emerald-400/70" />
          <div className="absolute bottom-28 right-5 h-7 w-7 border-b-2 border-r-2 border-emerald-400/70" />
        </div>
      )}

      {/* Projected Screen-Space Enemy Lock Diamond */}
      {(hud.entity === 'aircraft' || isGcs) && hud.lockInView && hud.lockTargetId !== null && (
        <div
          className="pointer-events-none fixed z-10 -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${(hud.lockScreenX * 0.5 + 0.5) * 100}%`,
            top: `${(-hud.lockScreenY * 0.5 + 0.5) * 100}%`,
          }}
        >
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-sm border-2 ${
              hud.lockReady ? 'animate-pulse border-rose-500' : 'border-amber-400'
            }`}
          >
            <Crosshair className={`h-5 w-5 ${hud.lockReady ? 'text-rose-400' : 'text-amber-300'}`} />
          </div>
          <div className="mt-1 whitespace-nowrap rounded bg-slate-950/85 px-1.5 py-0.5 text-center text-[10px] font-semibold hud-num text-rose-300">
            {hud.lockTargetName} · {hud.lockDistM}m{' '}
            {hud.lockReady ? '· KİLİT' : `· %${Math.round(hud.lockProgress * 100)}`}
          </div>
        </div>
      )}

      {/* Missile Chase Camera Badge */}
      {hud.missileCamActive && (
        <div className="pointer-events-none fixed left-1/2 top-28 z-20 -translate-x-1/2 rounded border border-amber-400/80 bg-slate-950/88 px-4 py-1 text-xs font-bold tracking-[0.16em] text-amber-300 uppercase">
          {weaponLabel} Füze Takip Kamerası [C: Çık]
        </div>
      )}

      {/* Transient Action Toast */}
      {hud.actionToast && (
        <div className="pointer-events-none fixed left-1/2 top-40 z-20 -translate-x-1/2 whitespace-nowrap rounded border border-sky-400/50 bg-slate-950/88 px-3.5 py-1 text-xs font-semibold tracking-wide text-sky-200 shadow-lg">
          {hud.actionToast}
        </div>
      )}

      {/* Top Row: Left Telemetry · Center Heading & ATC · Right Controls + Map */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-start gap-4 rounded border border-white/10 bg-slate-950/75 px-3 py-1.5">
            <div>
              <div className="text-[10px] tracking-[0.14em] text-slate-400 uppercase">Hız</div>
              <div className="hud-num text-lg font-semibold leading-tight text-slate-50">
                {hud.speedKnots} <span className="text-[10px] font-normal text-slate-400">kt</span>
              </div>
            </div>
            <div>
              <div className="text-[10px] tracking-[0.14em] text-slate-400 uppercase">İrtifa</div>
              <div className="hud-num text-lg font-semibold leading-tight text-slate-50">
                {hud.altitudeM} <span className="text-[10px] font-normal text-slate-400">m</span>
              </div>
            </div>
            <div>
              <div className="text-[10px] tracking-[0.14em] text-slate-400 uppercase">Gaz</div>
              <div
                className={`hud-num text-lg font-semibold leading-tight ${
                  hud.afterburner ? 'text-amber-400' : 'text-slate-50'
                }`}
              >
                {hud.throttlePct}
                <span className="text-[10px] font-normal text-slate-400">%</span>
              </div>
            </div>
            <div className="hidden border-l border-white/10 pl-3 sm:block">
              <div className="text-[10px] tracking-[0.12em] text-slate-400 uppercase">
                {hud.aircraftId === 'kaan' ? 'KAAN' : 'KIZILELMA'} · {SURFACE_LABEL[hud.groundSurface]}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] hud-num text-slate-200">
                <span className={hud.gearDown ? 'text-emerald-400' : 'text-slate-400'}>
                  TK:{hud.gearMoving ? '...' : hud.gearDown ? 'AÇIK' : 'KAPALI'}
                </span>
                <span className="text-slate-600">·</span>
                <span className={hud.canopyOpen ? 'text-amber-300' : 'text-slate-400'}>
                  KNP:{hud.canopyOpen ? 'AÇIK' : 'KAPALI'}
                </span>
                <span className="text-slate-600">·</span>
                <span className={hud.fuelPct < 20 ? 'text-rose-400 font-bold' : 'text-slate-200'}>
                  YKT:{hud.fuelPct}%
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-sky-300">{weaponLabel}</span>
                <span className={hud.ammoMissiles > 0 ? 'text-amber-300' : 'text-rose-400'}>
                  FZ:{hud.ammoMissiles}
                </span>
                <span className="text-orange-300">FL:{hud.flaresCount}</span>
              </div>
            </div>
          </div>

          {/* Radar Lock, Refuel & Mission Kill Counter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] hud-num">
            {(hud.entity === 'aircraft' || isGcs) &&
              (hud.lockTargetId !== null ? (
                <div
                  className={`rounded border px-2 py-0.5 font-semibold ${
                    hud.lockReady
                      ? 'border-rose-500/80 bg-rose-950/85 text-rose-200'
                      : 'border-amber-400/70 bg-amber-950/80 text-amber-200'
                  }`}
                >
                  {hud.lockReady
                    ? `KİLİTLENDİ: ${hud.lockTargetName} (${hud.lockDistM}m) · Space`
                    : `KİLİTLENİYOR %${Math.round(hud.lockProgress * 100)}: ${hud.lockTargetName} (${hud.lockDistM}m)`}
                </div>
              ) : (
                <div className="rounded border border-white/10 bg-slate-950/65 px-2 py-0.5 text-slate-300">
                  T: Kilit · Q: Silah · Space: Füze · X: Flare
                </div>
              ))}
            {hud.enemyKillGoal > 0 && (
              <div className="rounded border border-emerald-500/40 bg-slate-950/75 px-2 py-0.5 text-emerald-300">
                İmha: {hud.enemiesKilled}/{hud.enemyKillGoal}
              </div>
            )}
            {hud.refueling && (
              <div className="animate-pulse rounded border border-emerald-400/70 bg-emerald-950/85 px-2 py-0.5 font-semibold text-emerald-200">
                İKMAL YAPILIYOR
              </div>
            )}
          </div>
        </div>

        {/* Center Compact Heading, Carrier Distance & Live ATC Subtitle */}
        <div className="hidden flex-col items-center gap-1.5 md:flex">
          <div className="flex flex-col items-center rounded border border-white/10 bg-slate-950/70 px-3.5 py-1">
            <div className="flex items-center gap-3 text-xs hud-num">
              <span className="text-slate-400">HDG</span>
              <span className="text-base font-semibold text-slate-50">
                {String(hud.headingDeg).padStart(3, '0')}°
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-300">
                L400 <span className="text-amber-300">{hud.carrierDistM}m</span>
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-300">{CLOCK_LABEL(hud.clockHours)}</span>
            </div>
            {hud.waypointTotal > 0 && (
              <div className="mt-0.5 text-[10px] hud-num text-sky-300">
                Hedef {Math.min(hud.waypointIndex + 1, hud.waypointTotal)}/{hud.waypointTotal} ·{' '}
                {hud.nextWaypointDist}m
              </div>
            )}
          </div>

          {isGcs && (
            <div className="whitespace-nowrap rounded border border-emerald-400/50 bg-slate-950/90 px-3 py-0.5 text-[10px] font-semibold tracking-[0.12em] text-emerald-300 uppercase">
              YKİ Yer Kontrol · KIZILELMA [F: Konteyner]
            </div>
          )}

          {hud.atcSubtitle && (
            <div className="max-w-md rounded border border-sky-400/35 bg-slate-950/84 px-3 py-1 text-center text-[11px] font-medium text-sky-200">
              <span className="mr-1.5 font-bold text-amber-300">ATC:</span>
              {hud.atcSubtitle}
            </div>
          )}
        </div>

        {/* Top-Right Controls + Collapsible Tactical Radar Map */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="pointer-events-auto flex items-center gap-1">
            <span className="mr-1 text-[11px] hud-num text-slate-200/85 hud-text-shadow">
              {hud.fps} FPS
            </span>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Tuş Rehberi"
              title="Tuş Rehberi [F1]"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenHelp();
              }}
              className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Ayarlar"
              title="Ayarlar"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSettings();
              }}
              className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Sesi Aç' : 'Sesi Kapat'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-white"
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
              className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-white"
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
              className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>

          <TacticalMap hud={hud} expanded={mapExpanded} onToggleExpand={onToggleMap} />
        </div>
      </div>

      {/* Center Minimal Boresight Reticle + Stall / Pull Up / Rewind Warnings */}
      <div className="pointer-events-none flex flex-col items-center justify-center">
        {(hud.entity === 'aircraft' || isGcs) &&
          hud.cameraMode !== 'cockpit' &&
          !hud.missileCamActive && (
            <svg viewBox="0 0 64 24" className="h-6 w-16 opacity-60" aria-hidden="true">
              <line x1="6" y1="12" x2="24" y2="12" stroke="#e2e8f0" strokeWidth="1.5" />
              <circle cx="32" cy="12" r="3.5" fill="none" stroke="#e2e8f0" strokeWidth="1.5" />
              <line x1="40" y1="12" x2="58" y2="12" stroke="#e2e8f0" strokeWidth="1.5" />
            </svg>
          )}

        {hud.rewinding && (
          <div className="mt-4 rounded border border-amber-400/70 bg-slate-950/88 px-4 py-1 text-xs font-semibold tracking-[0.16em] text-amber-300 uppercase">
            ◀ ZAMAN GERİ ALINIYOR
          </div>
        )}

        {hud.pullUpWarning && !hud.rewinding && (
          <div className="mt-3 animate-pulse rounded border-2 border-rose-500 bg-rose-950/90 px-4 py-1 text-xs font-bold tracking-[0.18em] text-rose-100 uppercase">
            İRTİFA ALÇAK — PULL UP
          </div>
        )}

        {hud.stalling && !hud.rewinding && (
          <div className="mt-2 rounded border border-rose-500/80 bg-rose-950/85 px-4 py-1 text-xs font-semibold tracking-[0.16em] text-rose-200 uppercase">
            STALL UYARISI — HIZ ARTIR
          </div>
        )}
      </div>

      {/* Bottom interaction prompt raised well clear of Gizle button and wrapped dock */}
      <div
        className={`pointer-events-none flex flex-col items-center gap-1 transition-all ${
          dockCollapsed ? 'mb-11' : 'mb-28'
        }`}
      >
        {hud.nearbyPrompt && (
          <div className="rounded border border-white/15 bg-slate-950/82 px-3.5 py-1 text-xs font-medium text-slate-100 shadow-md">
            {hud.nearbyPrompt}
          </div>
        )}
        {(isPilot || isVehicle || isMotor) && (
          <div className="rounded bg-slate-950/60 px-2.5 py-0.5 text-[11px] font-medium text-slate-200 hud-text-shadow">
            {isPilot ? 'Pilot Modu' : isMotor ? 'Spor Motosiklet' : '4x4 Destek Aracı'}
          </div>
        )}
      </div>
    </div>
  );
}
