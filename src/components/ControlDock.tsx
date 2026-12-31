import { ChevronDown, ChevronUp, Crosshair, Undo2 } from 'lucide-react';
import { AIRPORTS } from '../game/worldMath';
import type {
  AircraftId,
  CameraMode,
  ControlEntity,
  GraphicsPreset,
  HudSnapshot,
  TimeOfDayMode,
  WeatherMode,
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
  onFireMissile: () => void;
  onSetThrottle: (v: number) => void;
  onRewindHold: (active: boolean) => void;
  onTeleport: (loc: string) => void;
  onSetGraphics: (p: GraphicsPreset) => void;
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
  onFireMissile,
  onSetThrottle,
  onRewindHold,
  onTeleport,
  onSetGraphics,
}: ControlDockProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center px-3">
      <button
        type="button"
        tabIndex={-1}
        aria-expanded={!collapsed}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleCollapse();
        }}
        className="pointer-events-auto mb-1 inline-flex items-center gap-1.5 rounded-t border border-b-0 border-white/15 bg-slate-950/88 px-3 py-1 text-[11px] font-medium tracking-wide text-slate-200 hover:bg-slate-900"
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        <span>{collapsed ? 'Kontroller' : 'Gizle'}</span>
      </button>

      {!collapsed && (
        <div className="pointer-events-auto flex max-w-[97vw] flex-nowrap items-center justify-center gap-2 overflow-x-auto rounded border border-white/15 bg-slate-950/88 px-2.5 py-2 text-xs shadow-xl">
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
                e.currentTarget.blur();
                onSetAircraft(e.target.value as AircraftId);
              }}
              className="rounded border border-white/15 bg-slate-900 px-1.5 py-1 text-xs text-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <option value="kaan">KAAN</option>
              <option value="kizilelma">KIZILELMA</option>
            </select>

            <select
              aria-label="Kontrol Modu"
              value={hud.entity}
              onChange={(e) => {
                e.currentTarget.blur();
                onSetEntity(e.target.value as ControlEntity);
              }}
              className="rounded border border-white/15 bg-slate-900 px-1.5 py-1 text-xs text-slate-100"
            >
              <option value="aircraft">Kokpit/Uçak</option>
              <option value="gcs">YKİ Konteyner</option>
              <option value="pilot">Pilot</option>
              <option value="vehicle">4x4 Araç</option>
              <option value="motor">Motor</option>
            </select>
          </div>

          {/* Camera */}
          <div className="flex items-center gap-1">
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
                }}
                className={`rounded px-2 py-1 text-xs transition-colors whitespace-nowrap ${
                  hud.cameraMode === cam.id
                    ? 'bg-slate-100 font-semibold text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          {/* Systems + Lock / Missile */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleGear();
              }}
              className={`rounded border px-1.5 py-1 text-xs whitespace-nowrap ${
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
              }}
              className={`rounded border px-1.5 py-1 text-xs whitespace-nowrap ${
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
              }}
              className={`rounded border px-1.5 py-1 text-xs whitespace-nowrap ${
                hud.flapsOn
                  ? 'border-sky-500/60 bg-sky-950/60 text-sky-300'
                  : 'border-white/15 bg-slate-900 text-slate-300'
              }`}
            >
              Flap [H]
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onLockTarget();
              }}
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-1 text-xs whitespace-nowrap ${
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
              }}
              className="rounded border border-rose-500/70 bg-rose-900/60 px-2 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-800 whitespace-nowrap"
            >
              Füze [Space]
            </button>
          </div>

          {/* Throttle & Rewind */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="thr-slider" className="text-[11px] text-slate-400">
              Gaz
            </label>
            <input
              id="thr-slider"
              type="range"
              min={0}
              max={100}
              value={hud.throttlePct}
              onChange={(e) => onSetThrottle(Number(e.target.value) / 100)}
              className="avi-slider w-16"
            />
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={() => onRewindHold(true)}
              onPointerUp={() => onRewindHold(false)}
              onPointerLeave={() => onRewindHold(false)}
              className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-950/50 px-2 py-1 text-xs font-medium text-amber-300 hover:bg-amber-900/60 whitespace-nowrap"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>[Z]</span>
            </button>
          </div>

          {/* Weather, Time, All 4 Airports & Optimization */}
          <div className="flex items-center gap-1">
            <select
              aria-label="Hava Durumu"
              value={hud.weather}
              onChange={(e) => {
                e.currentTarget.blur();
                onSetWeather(e.target.value as WeatherMode);
              }}
              className="rounded border border-white/15 bg-slate-900 px-1.5 py-1 text-xs text-slate-100"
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
                e.currentTarget.blur();
                onSetTimeOfDay(e.target.value as TimeOfDayMode);
              }}
              className="rounded border border-white/15 bg-slate-900 px-1.5 py-1 text-xs text-slate-100"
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
              className="avi-slider w-12 hidden xl:block"
            />

            <select
              aria-label="Konum"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) onTeleport(e.target.value);
                e.target.value = '';
                e.currentTarget.blur();
              }}
              className="rounded border border-white/15 bg-slate-900 px-1.5 py-1 text-xs text-slate-100"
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
                e.currentTarget.blur();
                onSetGraphics(e.target.value as GraphicsPreset);
              }}
              className="rounded border border-white/15 bg-slate-900 px-1.5 py-1 text-xs text-slate-100"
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
