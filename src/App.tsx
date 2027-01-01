import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, SlidersHorizontal, Star, Undo2, X } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import { FlightHud } from './components/FlightHud';
import { TitleScreen } from './components/TitleScreen';
import { GokvatanEngine } from './game/engine';
import type { HudSnapshot, MissionId, UserSettings } from './game/types';

const DEFAULT_SETTINGS: UserSettings = {
  mouseSensitivity: 1,
  invertY: false,
  engineVol: 0.9,
  sfxVol: 0.9,
  radioVol: 1,
  fpsCap: 0,
  colorGrading: true,
};

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  entity: 'aircraft',
  aircraftId: 'kaan',
  cameraMode: 'chase',
  weather: 'clear',
  timeOfDay: 'day',
  clockHours: 10.5,
  missionId: 'free_flight',
  missionTitle: 'Serbest Uçuş',
  waypointIndex: 0,
  waypointTotal: 0,
  nextWaypointDist: 0,
  nextWaypointBearing: 0,
  missionComplete: false,
  missionOutcome: 'none',
  debriefGrade: 'C',
  lastLandingVsMs: 0,
  playerX: 0,
  playerZ: -96,
  speedKnots: 0,
  speedKmh: 0,
  altitudeM: 19,
  aglM: 0,
  headingDeg: 0,
  pitchDeg: 0,
  rollDeg: 0,
  vsiMs: 0,
  throttlePct: 0,
  afterburner: false,
  gearDown: true,
  gearMoving: false,
  canopyOpen: false,
  flapsOn: true,
  brakesOn: false,
  onGround: true,
  groundSurface: 'carrier',
  aoaDeg: 0,
  gLoad: 1,
  stalling: false,
  pullUpWarning: false,
  crashed: false,
  crashReason: '',
  fuelPct: 100,
  refueling: false,
  rewindAvailable: 0,
  rewinding: false,
  activeWeapon: 'gokdogan',
  ammoMissiles: 12,
  flaresCount: 30,
  lockTargetId: null,
  lockTargetName: '',
  lockDistM: 0,
  lockProgress: 0,
  lockReady: false,
  lockScreenX: 0,
  lockScreenY: 0,
  lockInView: false,
  missileCamActive: false,
  enemiesAlive: 0,
  enemiesKilled: 0,
  enemyKillGoal: 0,
  mapEnemies: [],
  mapMissiles: [],
  atcSubtitle: '',
  actionToast: '',
  nearbyPrompt: '',
  carrierDistM: 96,
  carrierBearingDeg: 0,
  fps: 60,
  graphicsPreset: 'auto',
  muted: false,
  elapsedSec: 0,
  settings: DEFAULT_SETTINGS,
};

const KEY_GUIDE_ITEMS: Array<{ key: string; desc: string }> = [
  { key: 'W / S', desc: 'Yunuslama (İleri / Geri) · Araç gaz/fren' },
  { key: 'A / D', desc: 'Yatış / Dönüş' },
  { key: 'Shift / Ctrl', desc: 'Gaz artır / azalt (Art yakıcı)' },
  { key: 'T', desc: 'Görünen hedefe radar kilidi (hava / deniz / radar)' },
  { key: 'Q', desc: 'Silah yükü değiştir (Gökdoğan / Bozdoğan / SOM / MAM-L / Tolun)' },
  { key: 'Space', desc: 'Kilitli hedefe füze ateşle · Araçta el freni' },
  { key: 'X', desc: 'Karşı tedbir (Flare) fırlat' },
  { key: 'G / K / H', desc: 'İniş takımı / Kanopi / Flap' },
  { key: 'C', desc: 'Kamera açısı değiştir (Takip / Kokpit / Serbest / Gemi)' },
  { key: 'F / E', desc: 'Araca/uçağa bin · İniş yap / Konteynere dön' },
  { key: 'Z', desc: 'Zamanı geri al (Kaza kurtarma)' },
  { key: 'Tab', desc: 'Taktik haritayı büyüt / küçült' },
  { key: 'F1', desc: 'Tuş rehberini aç / kapat' },
  { key: 'Esc / P', desc: 'Duraklatma menüsü' },
];

const GRADE_STARS: Record<HudSnapshot['debriefGrade'], number> = {
  S: 3,
  A: 3,
  B: 2,
  C: 1,
};

const GRADE_COLOR: Record<HudSnapshot['debriefGrade'], string> = {
  S: 'text-amber-300 border-amber-400/70 bg-amber-950/70',
  A: 'text-emerald-300 border-emerald-400/70 bg-emerald-950/70',
  B: 'text-sky-300 border-sky-400/70 bg-sky-950/70',
  C: 'text-slate-300 border-slate-500/70 bg-slate-800/80',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GokvatanEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [showKeyGuide, setShowKeyGuide] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const focusCanvas = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== mountRef.current) {
      active.blur();
    }
    mountRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const autoStart = new URLSearchParams(window.location.search).get('autostart') === '1';
    const engine = new GokvatanEngine(el, (snap) => setHud(snap), autoStart);
    engineRef.current = engine;

    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setMapExpanded((v) => !v);
      } else if (e.code === 'F1') {
        e.preventDefault();
        setShowSettings(false);
        setShowKeyGuide((v) => !v);
      }
    };
    window.addEventListener('keydown', onGlobalKey);

    return () => {
      window.removeEventListener('keydown', onGlobalKey);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!showKeyGuide && !showSettings) return;
    const onModalEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowKeyGuide(false);
        setShowSettings(false);
        focusCanvas();
      }
    };
    window.addEventListener('keydown', onModalEsc, true);
    return () => window.removeEventListener('keydown', onModalEsc, true);
  }, [showKeyGuide, showSettings, focusCanvas]);

  const updateSettings = (partial: Partial<UserSettings>) => {
    engineRef.current?.updateSettings(partial);
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b1220]">
      <div
        ref={mountRef}
        tabIndex={-1}
        data-testid="game-canvas-container"
        className="fixed inset-0 z-0 h-full w-full outline-none"
      />

      {hud.phase === 'title' && (
        <TitleScreen
          selectedMission={hud.missionId}
          selectedAircraft={hud.aircraftId}
          onSelectMission={(id: MissionId) => engineRef.current?.selectMission(id)}
          onSelectAircraft={(id) => engineRef.current?.setAircraft(id)}
          onStart={() => {
            engineRef.current?.startGame();
            setTimeout(focusCanvas, 30);
          }}
        />
      )}

      {hud.phase === 'playing' && (
        <>
          <FlightHud
            hud={hud}
            mapExpanded={mapExpanded}
            dockCollapsed={dockCollapsed}
            onToggleMap={() => {
              setMapExpanded((v) => !v);
              focusCanvas();
            }}
            onTogglePause={() => engineRef.current?.togglePause()}
            onToggleMute={() => {
              engineRef.current?.toggleMute();
              focusCanvas();
            }}
            onRestart={() => {
              engineRef.current?.restartMission();
              focusCanvas();
            }}
            onOpenHelp={() => {
              setShowSettings(false);
              setShowKeyGuide(true);
            }}
            onOpenSettings={() => {
              setShowKeyGuide(false);
              setShowSettings(true);
            }}
          />
          <ControlDock
            hud={hud}
            collapsed={dockCollapsed}
            onToggleCollapse={() => setDockCollapsed((c) => !c)}
            onSetAircraft={(id) => engineRef.current?.setAircraft(id)}
            onSetCamera={(m) => engineRef.current?.setCameraMode(m)}
            onSetEntity={(e) => engineRef.current?.enterEntityMode(e)}
            onSetWeather={(w) => engineRef.current?.setWeather(w)}
            onSetTimeOfDay={(t) => engineRef.current?.setTimeOfDay(t)}
            onSetClockHours={(h) => engineRef.current?.setClockHours(h)}
            onToggleGear={() => engineRef.current?.toggleGear()}
            onToggleCanopy={() => engineRef.current?.toggleCanopy()}
            onToggleFlaps={() => engineRef.current?.toggleFlaps()}
            onLockTarget={() => engineRef.current?.lockNextTarget()}
            onSwitchWeapon={() => engineRef.current?.switchWeapon()}
            onFireMissile={() => engineRef.current?.fireMissile()}
            onLaunchFlares={() => engineRef.current?.launchFlares()}
            onSetThrottle={(v) => engineRef.current?.setThrottle(v)}
            onRewindHold={(a) => engineRef.current?.triggerRewind(a)}
            onTeleport={(l) => engineRef.current?.teleportTo(l)}
            onSetGraphics={(p) => engineRef.current?.setGraphicsPreset(p)}
            onFocusCanvas={focusCanvas}
          />
        </>
      )}

      {/* Key Guide Modal (F1) */}
      {showKeyGuide && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => {
            setShowKeyGuide(false);
            focusCanvas();
          }}
        >
          <div
            className="w-full max-w-lg rounded border border-white/15 bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-slate-50">
                <Keyboard className="h-5 w-5 text-amber-300" />
                <h2
                  className="text-lg font-bold tracking-[0.1em] uppercase"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Tuş Rehberi
                </h2>
              </div>
              <button
                type="button"
                aria-label="Kapat"
                onClick={() => {
                  setShowKeyGuide(false);
                  focusCanvas();
                }}
                className="flex h-8 w-8 items-center justify-center rounded border border-white/15 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid max-h-[65vh] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {KEY_GUIDE_ITEMS.map((item) => (
                <div
                  key={item.key}
                  className="flex items-start gap-2 rounded border border-white/10 bg-slate-950/65 px-2.5 py-1.5"
                >
                  <span className="shrink-0 rounded border border-amber-400/40 bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-bold hud-num text-amber-200">
                    {item.key}
                  </span>
                  <span className="text-[11px] leading-snug text-slate-200">{item.desc}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowKeyGuide(false);
                  focusCanvas();
                }}
                className="rounded bg-slate-100 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white"
              >
                Anlaşıldı
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => {
            setShowSettings(false);
            focusCanvas();
          }}
        >
          <div
            className="w-full max-w-sm rounded border border-white/15 bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-slate-50">
                <SlidersHorizontal className="h-5 w-5 text-sky-300" />
                <h2
                  className="text-lg font-bold tracking-[0.1em] uppercase"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Ayarlar
                </h2>
              </div>
              <button
                type="button"
                aria-label="Kapat"
                onClick={() => {
                  setShowSettings(false);
                  focusCanvas();
                }}
                className="flex h-8 w-8 items-center justify-center rounded border border-white/15 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-200">
              <div>
                <div className="mb-1 flex justify-between">
                  <span>Fare Hassasiyeti</span>
                  <span className="hud-num text-amber-300">
                    {hud.settings.mouseSensitivity.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.1}
                  value={hud.settings.mouseSensitivity}
                  onChange={(e) => updateSettings({ mouseSensitivity: Number(e.target.value) })}
                  className="avi-slider w-full"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded border border-white/10 bg-slate-950/60 px-3 py-2">
                <span>Dikey Eksen Ters (Invert Y)</span>
                <input
                  type="checkbox"
                  checked={hud.settings.invertY}
                  onChange={(e) => updateSettings({ invertY: e.target.checked })}
                  className="h-4 w-4 accent-amber-400"
                />
              </label>

              <div>
                <div className="mb-1 flex justify-between">
                  <span>Motor Sesi</span>
                  <span className="hud-num text-sky-300">
                    %{Math.round(hud.settings.engineVol * 100)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={hud.settings.engineVol}
                  onChange={(e) => updateSettings({ engineVol: Number(e.target.value) })}
                  className="avi-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span>Efekt / Füze / İkaz Sesi</span>
                  <span className="hud-num text-sky-300">
                    %{Math.round(hud.settings.sfxVol * 100)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={hud.settings.sfxVol}
                  onChange={(e) => updateSettings({ sfxVol: Number(e.target.value) })}
                  className="avi-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span>ATC Telsiz Sesi</span>
                  <span className="hud-num text-emerald-300">
                    %{Math.round(hud.settings.radioVol * 100)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={hud.settings.radioVol}
                  onChange={(e) => updateSettings({ radioVol: Number(e.target.value) })}
                  className="avi-slider w-full"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded border border-white/10 bg-slate-950/60 px-3 py-2">
                <span>Sinematik Renk (Color Grading)</span>
                <input
                  type="checkbox"
                  checked={hud.settings.colorGrading}
                  onChange={(e) => updateSettings({ colorGrading: e.target.checked })}
                  className="h-4 w-4 accent-sky-400"
                />
              </label>

              <div className="flex items-center justify-between pt-1">
                <span>FPS Sınırı</span>
                <select
                  value={hud.settings.fpsCap}
                  onChange={(e) =>
                    updateSettings({ fpsCap: Number(e.target.value) as UserSettings['fpsCap'] })
                  }
                  className="rounded border border-white/15 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                >
                  <option value={0}>Sınırsız</option>
                  <option value={60}>60 FPS</option>
                  <option value={30}>30 FPS (HD 620)</option>
                </select>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowSettings(false);
                  focusCanvas();
                }}
                className="rounded bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                Kaydet &amp; Kapat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-sm rounded border border-white/15 bg-slate-900 p-6 text-center shadow-2xl">
            <h2
              className="text-3xl font-bold tracking-[0.12em] text-slate-50 uppercase"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Duraklatıldı
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {hud.missionTitle} · {formatTime(hud.elapsedSec)}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.togglePause();
                  focusCanvas();
                }}
                className="w-full rounded bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500"
              >
                Devam Et
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSettings(true);
                }}
                className="w-full rounded border border-white/15 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
              >
                Ayarlar
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.restartMission();
                  focusCanvas();
                }}
                className="w-full rounded border border-white/15 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-700"
              >
                Yeniden Başlat
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="w-full rounded border border-white/10 bg-transparent px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Ana Menü
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Crash Debriefing Modal with Grade & Instant Rewind Recovery */}
      {hud.phase === 'gameover' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md rounded border border-white/15 bg-slate-900 p-6 text-center shadow-2xl">
            <h2
              className={`text-3xl font-bold tracking-[0.12em] uppercase ${
                hud.missionOutcome === 'victory' ? 'text-emerald-400' : 'text-rose-400'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.missionOutcome === 'victory' ? 'Görev Tamamlandı' : 'Kaza Raporu'}
            </h2>
            <p className="mt-2 text-sm text-slate-200">
              {hud.missionOutcome === 'victory'
                ? `${hud.missionTitle} başarıyla tamamlandı.`
                : hud.crashReason || 'Uçuş sırasında çarpışma meydana geldi.'}
            </p>

            {hud.missionOutcome === 'victory' && (
              <div className="mt-4 flex items-center justify-center gap-4">
                <div
                  className={`flex h-14 w-14 items-center justify-center rounded border-2 text-3xl font-extrabold hud-num ${GRADE_COLOR[hud.debriefGrade]}`}
                >
                  {hud.debriefGrade}
                </div>
                <div className="flex flex-col items-start gap-1">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3].map((idx) => (
                      <Star
                        key={idx}
                        className={`h-5 w-5 ${
                          idx <= GRADE_STARS[hud.debriefGrade]
                            ? 'fill-amber-400 text-amber-300'
                            : 'text-slate-600'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400">
                    Değerlendirme Notu
                  </span>
                </div>
              </div>
            )}

            <div className="mt-5 grid grid-cols-4 gap-2 border-y border-white/10 py-3 hud-num">
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Süre</div>
                <div className="text-base font-semibold text-slate-100">{formatTime(hud.elapsedSec)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 uppercase">İniş Hızı</div>
                <div className="text-base font-semibold text-sky-300">
                  {hud.lastLandingVsMs > 0 ? `${hud.lastLandingVsMs.toFixed(1)} m/s` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 uppercase">İmha</div>
                <div className="text-base font-semibold text-emerald-300">{hud.enemiesKilled}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Yakıt</div>
                <div className="text-base font-semibold text-slate-100">{hud.fuelPct}%</div>
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-2.5">
              {hud.missionOutcome === 'crash' && hud.rewindAvailable > 0 && (
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.triggerRewind(true)}
                  onClick={() => engineRef.current?.triggerRewind(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <Undo2 className="h-4 w-4" />
                  <span>Geri Al ve Kurtar (Z)</span>
                </button>
              )}
              <button
                type="button"
                data-start="true"
                onClick={() => {
                  engineRef.current?.restartMission();
                  focusCanvas();
                }}
                className="w-full rounded bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500"
              >
                Tekrar Başla
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="w-full rounded border border-white/15 bg-slate-800 px-4 py-2 text-xs text-slate-200 hover:bg-slate-700"
              >
                Ana Menü
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
