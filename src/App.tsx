import { useEffect, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import { FlightHud } from './components/FlightHud';
import { TitleScreen } from './components/TitleScreen';
import { GokvatanEngine } from './game/engine';
import type { HudSnapshot, MissionId } from './game/types';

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
  crashed: false,
  crashReason: '',
  fuelPct: 100,
  rewindAvailable: 0,
  rewinding: false,
  ammoMissiles: 12,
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
  nearbyPrompt: '',
  carrierDistM: 96,
  carrierBearingDeg: 0,
  fps: 60,
  graphicsPreset: 'auto',
  muted: false,
  elapsedSec: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GokvatanEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const autoStart = new URLSearchParams(window.location.search).get('autostart') === '1';
    const engine = new GokvatanEngine(el, (snap) => setHud(snap), autoStart);
    engineRef.current = engine;

    const onTab = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setMapExpanded((v) => !v);
      }
    };
    window.addEventListener('keydown', onTab);

    return () => {
      window.removeEventListener('keydown', onTab);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b1220]">
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 z-0 h-full w-full"
      />

      {hud.phase === 'title' && (
        <TitleScreen
          selectedMission={hud.missionId}
          selectedAircraft={hud.aircraftId}
          onSelectMission={(id: MissionId) => engineRef.current?.selectMission(id)}
          onSelectAircraft={(id) => engineRef.current?.setAircraft(id)}
          onStart={() => engineRef.current?.startGame()}
        />
      )}

      {hud.phase === 'playing' && (
        <>
          <FlightHud
            hud={hud}
            mapExpanded={mapExpanded}
            onToggleMap={() => setMapExpanded((v) => !v)}
            onTogglePause={() => engineRef.current?.togglePause()}
            onToggleMute={() => engineRef.current?.toggleMute()}
            onRestart={() => engineRef.current?.restartMission()}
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
            onFireMissile={() => engineRef.current?.fireMissile()}
            onSetThrottle={(v) => engineRef.current?.setThrottle(v)}
            onRewindHold={(a) => engineRef.current?.triggerRewind(a)}
            onTeleport={(l) => engineRef.current?.teleportTo(l)}
            onSetGraphics={(p) => engineRef.current?.setGraphicsPreset(p)}
          />
        </>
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
                onClick={() => engineRef.current?.togglePause()}
                className="w-full rounded bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500"
              >
                Devam Et
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.restartMission()}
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

      {/* Victory / Crash Modal with Instant Rewind Recovery */}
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
            <div className="mt-5 grid grid-cols-4 gap-2 border-y border-white/10 py-3 hud-num">
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Süre</div>
                <div className="text-base font-semibold text-slate-100">{formatTime(hud.elapsedSec)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Hız</div>
                <div className="text-base font-semibold text-slate-100">{hud.speedKnots} kt</div>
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
                onClick={() => engineRef.current?.restartMission()}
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
