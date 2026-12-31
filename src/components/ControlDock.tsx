import { ChevronDown, ChevronUp, Crosshair, Flame, Undo2 } from 'lucide-react';
import { AIRPORTS } from '../game/worldMath';
import {
  WEAPON_SPECS,
  type AircraftId,
  type CameraMode,
  type ControlEntity,
  type GraphicsPreset,
  type HudSnapshot,
  type TimeOfDayMode,
  type WeatherMode,
} from '../game/types';

interface ControlDockProps {
  hud: HudSnapshot;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSetAircraft: (id: AircraftId) => void;
  onSetCamera: (mode: CameraMode) => void;
  onSetEntity: (entity: ControlEntity) => void;
  onSetWeather: (w: WeatherMode) => void;
  onSetTimeOfDay: (t: TimeOfDayMode) => void;
  onSetClockHours: (h: number) => void;
  onToggleGear: () => void;
  onToggleCanopy: () => void;
  onToggleFlaps: () => void;
  onLockTarget: () => void;
  onSwitchWeapon: () => void;
  onFireMissile: () => void;
  onLaunchFlares: () => void;
  onSetThrottle: (v: number) => void;
  onRewindHold: (active: boolean) => void;
  onTeleport: (loc: string) => void;
  onSetGraphics: (p: GraphicsPreset) => void;
  onFocusCanvas: () => void;
}

export function ControlDock({
  hud,
  collapsed,
  onToggleCollapse,
  onSetAircraft,
  onSetCamera,
  onSetEntity,
  onSetWeather,
  onSetTimeOfDay,
  onSetClockHours,
  onToggleGear,
  onToggleCanopy,
  onToggleFlaps,
  onLockTarget,
  onSwitchWeapon,
  onFireMissile,
  onLaunchFlares,
  onSetThrottle,
  onRewindHold,
  onTeleport,
  onSetGraphics,
  onFocusCanvas,
}: ControlDockProps) {
  const activeWeaponLabel = WEAPON_SPECS[hud.activeWeapon]?.label ?? hud.activeWeapon;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-2 z-20 flex flex-col items-center px-2">
      <button
        type="button"
        tabIndex={-1}
        aria-expanded={!collapsed}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleCollapse();
          onFocusCanvas();
        }}
        className="pointer-events-auto mb-0.5 inline-flex items-center gap-1 rounded-t border border-b-0 border-white/15 bg-slate-950/90 px-2.5 py-0.5 text-[10px] font-medium tracking-wide text-slate-200 hover:bg-slate-900"
      >
        {collapsed ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        <span>{collapsed ? 'Kontroller' : 'Gizle'}</span>
      </button>

      {!collapsed && (
        <div className="pointer-events-auto flex max-w-[calc(100vw-16px)] flex-wrap items-center justify-center gap-x-2 gap-y-1.5 rounded border border-white/15 bg-slate-950/90 px-2.5 py-1.5 text-[11px] shadow-xl">
          {/* Aircraft & Mode */}
          <div className="flex items-center gap-1">
            <select
              aria-label="Hava Aracı"
              value={hud.aircraftId}
              disabled={hud.entity === 'aircraft'}
              title={
                hud.entity === 'aircraft'
                  ? 'Uçak içindeyken geçiş yapılamaz — önce inin [F]'
                  : 'Hava aracı seç'
              }
              onChange={(e) => {
                onSetAircraft(e.target.value as AircraftId);
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              className="rounded border border-white/15 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <option value="kaan">KAAN</option>
              <option value="kizilelma">KIZILELMA</option>
            </select>

            <select
              aria-label="Kontrol Modu"
              value={hud.entity}
              onChange={(e) => {
                onSetEntity(e.target.value as ControlEntity);
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              className="rounded border border-white/15 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-100"
            >
              <option value="aircraft">Kokpit/Uçak</option>
              <option value="gcs">YKİ Konteyner</option>
              <option value="pilot">Pilot</option>
              <option value="vehicle">4x4 Araç</option>
              <option value="motor">Motor</option>
            </select>
          </div>

          {/* Camera */}
          <div className="flex items-center gap-0.5">
            {(
              [
                { id: 'chase', label: 'Takip' },
                { id: 'cockpit', label: 'Kokpit' },
                { id: 'orbit', label: 'Serbest' },
                { id: 'carrier', label: 'Gemi' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetCamera(cam.id);
                  onFocusCanvas();
                }}
                className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] transition-colors ${
                  hud.cameraMode === cam.id
                    ? 'bg-slate-100 font-semibold text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          {/* Systems */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleGear();
                onFocusCanvas();
              }}
              className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] ${
                hud.gearDown
                  ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-300'
                  : 'border-white/15 bg-slate-900 text-slate-300'
              }`}
            >
              TK [G]
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleCanopy();
                onFocusCanvas();
              }}
              className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] ${
                hud.canopyOpen
                  ? 'border-amber-500/60 bg-amber-950/60 text-amber-300'
                  : 'border-white/15 bg-slate-900 text-slate-300'
              }`}
            >
              KNP [K]
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFlaps();
                onFocusCanvas();
              }}
              className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] ${
                hud.flapsOn
                  ? 'border-sky-500/60 bg-sky-950/60 text-sky-300'
                  : 'border-white/15 bg-slate-900 text-slate-300'
              }`}
            >
              Flap [H]
            </button>
          </div>

          {/* Combat: Weapon Switch, Lock, Missile, Flare */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onSwitchWeapon();
                onFocusCanvas();
              }}
              title="Silah Yükü Değiştir [Q]"
              className="whitespace-nowrap rounded border border-sky-400/50 bg-sky-950/60 px-1.5 py-0.5 text-[11px] font-medium text-sky-200 hover:bg-sky-900/70"
            >
              {activeWeaponLabel} [Q]
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onLockTarget();
                onFocusCanvas();
              }}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] ${
                hud.lockReady
                  ? 'border-rose-500 bg-rose-950/80 text-rose-200'
                  : 'border-amber-500/40 bg-slate-900 text-amber-300'
              }`}
            >
              <Crosshair className="h-3 w-3" />
              <span>Kilit [T]</span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onFireMissile();
                onFocusCanvas();
              }}
              className="whitespace-nowrap rounded border border-rose-500/70 bg-rose-900/70 px-1.5 py-0.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-800"
            >
              Füze [Space]
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onLaunchFlares();
                onFocusCanvas();
              }}
              title="Flare Karşı Tedbir [X]"
              className="inline-flex items-center gap-0.5 whitespace-nowrap rounded border border-orange-400/50 bg-orange-950/60 px-1.5 py-0.5 text-[11px] font-medium text-orange-200 hover:bg-orange-900/70"
            >
              <Flame className="h-3 w-3" />
              <span className="hud-num">Flare {hud.flaresCount} [X]</span>
            </button>
          </div>

          {/* Throttle & Rewind */}
          <div className="flex items-center gap-1">
            <label htmlFor="thr-slider" className="text-[10px] text-slate-400">
              Gaz
            </label>
            <input
              id="thr-slider"
              type="range"
              min={0}
              max={100}
              value={hud.throttlePct}
              onChange={(e) => onSetThrottle(Number(e.target.value) / 100)}
              onPointerUp={(e) => {
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              onKeyUp={(e) => {
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              className="avi-slider w-14"
            />
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={() => onRewindHold(true)}
              onPointerUp={() => {
                onRewindHold(false);
                onFocusCanvas();
              }}
              onPointerLeave={() => onRewindHold(false)}
              className="inline-flex items-center gap-0.5 whitespace-nowrap rounded border border-amber-500/50 bg-amber-950/50 px-1.5 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-900/60"
            >
              <Undo2 className="h-3 w-3" />
              <span>[Z]</span>
            </button>
          </div>

          {/* Weather, Time, Location & Optimization */}
          <div className="flex items-center gap-1">
            <select
              aria-label="Hava Durumu"
              value={hud.weather}
              onChange={(e) => {
                onSetWeather(e.target.value as WeatherMode);
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              className="rounded border border-white/15 bg-slate-900 px-1 py-0.5 text-[11px] text-slate-100"
            >
              <option value="clear">Açık</option>
              <option value="fog">Sisli</option>
              <option value="storm">Fırtına</option>
              <option value="snow">Karlı</option>
            </select>

            <select
              aria-label="Saat / Gece Gündüz"
              value={hud.timeOfDay}
              onChange={(e) => {
                onSetTimeOfDay(e.target.value as TimeOfDayMode);
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              className="rounded border border-white/15 bg-slate-900 px-1 py-0.5 text-[11px] text-slate-100"
            >
              <option value="day">Gündüz</option>
              <option value="sunset">Gün Batımı</option>
              <option value="night">Gece</option>
              <option value="auto">Oto</option>
            </select>

            <input
              aria-label="Güneş Saati"
              type="range"
              min={0}
              max={24}
              step={0.25}
              value={hud.clockHours}
              onChange={(e) => onSetClockHours(Number(e.target.value))}
              onPointerUp={(e) => {
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              onKeyUp={(e) => {
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              className="avi-slider hidden w-11 lg:block"
            />

            <select
              aria-label="Konum"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) onTeleport(e.target.value);
                e.target.value = '';
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              className="rounded border border-white/15 bg-slate-900 px-1 py-0.5 text-[11px] text-slate-100"
            >
              <option value="" disabled>
                Konum…
              </option>
              <option value="carrier">TCG Anadolu</option>
              <option value="airborne">Havada Başla</option>
              <option value="container">YKİ Konteyner</option>
              {AIRPORTS.map((ap) => (
                <option key={ap.id} value={ap.id}>
                  {ap.shortName}
                </option>
              ))}
            </select>

            <select
              aria-label="Grafik Optimizasyonu"
              value={hud.graphicsPreset}
              onChange={(e) => {
                onSetGraphics(e.target.value as GraphicsPreset);
                e.currentTarget.blur();
                onFocusCanvas();
              }}
              className="rounded border border-white/15 bg-slate-900 px-1 py-0.5 text-[11px] text-slate-100"
            >
              <option value="auto">Oto</option>
              <option value="hd620">HD 620</option>
              <option value="high">Yüksek</option>
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
