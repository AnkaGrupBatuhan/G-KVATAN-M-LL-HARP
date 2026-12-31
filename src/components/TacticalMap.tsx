import { useEffect, useRef } from 'react';
import { AIRPORTS, CARRIER, HIGHWAYS, WORLD_RADIUS, terrainHeightAt } from '../game/worldMath';
import type { HudSnapshot } from '../game/types';

interface TacticalMapProps {
  hud: HudSnapshot;
  expanded: boolean;
  onToggleExpand: () => void;
}

const MAP_RES = 160;
let cachedBackdrop: HTMLCanvasElement | null = null;

function getTerrainBackdrop(): HTMLCanvasElement {
  if (cachedBackdrop) return cachedBackdrop;
  const c = document.createElement('canvas');
  c.width = MAP_RES;
  c.height = MAP_RES;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(MAP_RES, MAP_RES);
  const d = img.data;
  const span = WORLD_RADIUS * 1.15;

  for (let py = 0; py < MAP_RES; py++) {
    // North (-Z) on top, South (+Z) on bottom; West (-X) left, East (+X) right
    const wz = ((py / (MAP_RES - 1)) * 2 - 1) * span;
    for (let px = 0; px < MAP_RES; px++) {
      const wx = ((px / (MAP_RES - 1)) * 2 - 1) * span;
      const h = terrainHeightAt(wx, wz);
      const i = (py * MAP_RES + px) * 4;
      if (h <= 0.2) {
        d[i] = 10;
        d[i + 1] = 28;
        d[i + 2] = 48;
        d[i + 3] = 235;
      } else if (h < 42) {
        d[i] = 42;
        d[i + 1] = 76;
        d[i + 2] = 48;
        d[i + 3] = 240;
      } else if (h < 115) {
        d[i] = 68;
        d[i + 1] = 92;
        d[i + 2] = 56;
        d[i + 3] = 245;
      } else if (h < 185) {
        d[i] = 104;
        d[i + 1] = 96;
        d[i + 2] = 82;
        d[i + 3] = 245;
      } else {
        d[i] = 166;
        d[i + 1] = 164;
        d[i + 2] = 158;
        d[i + 3] = 248;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedBackdrop = c;
  return c;
}

export function TacticalMap({ hud, expanded, onToggleExpand }: TacticalMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const size = expanded ? 320 : 148;
  const span = WORLD_RADIUS * 1.15;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const toPx = (wx: number, wz: number) => ({
      x: ((wx / span) * 0.5 + 0.5) * size,
      y: ((wz / span) * 0.5 + 0.5) * size,
    });

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(getTerrainBackdrop(), 0, 0, size, size);

    // Subtle radar grid rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.25, 0, Math.PI * 2);
    ctx.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    // TCG Anadolu L400 icon (open sea center)
    const cp = toPx(CARRIER.x, CARRIER.z);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(cp.x - (expanded ? 4 : 3), cp.y - (expanded ? 8 : 5), expanded ? 8 : 6, expanded ? 16 : 10);
    if (expanded) {
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#fde68a';
      ctx.fillText('L400', cp.x + 8, cp.y + 4);
    }

    // Scenic Coastal Highways (Otoban)
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.lineWidth = expanded ? 2.2 : 1.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const seg of HIGHWAYS) {
      if (seg.points.length < 2) continue;
      ctx.beginPath();
      seg.points.forEach(([hx, hz], idx) => {
        const hp = toPx(hx, hz);
        if (idx === 0) ctx.moveTo(hp.x, hp.y);
        else ctx.lineTo(hp.x, hp.y);
      });
      ctx.stroke();
    }

    // Ege Ana Hava Üssü (single large paved airport)
    for (const ap of AIRPORTS) {
      const p = toPx(ap.x, ap.z);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(p.x - 3, p.y - 6, 6, 12);
      ctx.strokeStyle = '#0c4a6e';
      ctx.strokeRect(p.x - 3, p.y - 6, 6, 12);
      if (expanded) {
        ctx.font = '600 10px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#bae6fd';
        ctx.fillText(ap.shortName, p.x + 8, p.y + 3);
      }
    }

    // Active missiles (white-orange dots)
    ctx.fillStyle = '#fb923c';
    for (const m of hud.mapMissiles) {
      const mp = toPx(m.x, m.z);
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hostile targets: air (crimson triangle), sea (cyan-red square), ground radar (amber diamond)
    for (const e of hud.mapEnemies) {
      const ep = toPx(e.x, e.z);
      ctx.save();
      ctx.translate(ep.x, ep.y);
      if (e.locked) {
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, expanded ? 9 : 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (e.kind === 'sea') {
        ctx.fillStyle = '#0ea5e9';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.4;
        ctx.fillRect(-3.5, -3.5, 7, 7);
        ctx.strokeRect(-3.5, -3.5, 7, 7);
      } else if (e.kind === 'ground') {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 1;
        ctx.fillRect(-3.5, -3.5, 7, 7);
        ctx.strokeRect(-3.5, -3.5, 7, 7);
      } else {
        ctx.rotate(Math.atan2(Math.sin(e.yaw), -Math.cos(e.yaw)));
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(0, -4.5);
        ctx.lineTo(3.5, 3.5);
        ctx.lineTo(-3.5, 3.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Player aircraft heading chevron (bright emerald/white)
    const pp = toPx(hud.playerX, hud.playerZ);
    ctx.save();
    ctx.translate(pp.x, pp.y);
    // yaw=0 faces +Z (south/down on map), yaw=PI faces -Z (north/up)
    ctx.rotate(Math.atan2(Math.sin(hud.headingDeg * (Math.PI / 180)), -Math.cos(hud.headingDeg * (Math.PI / 180))));
    ctx.fillStyle = '#4ade80';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, expanded ? -7 : -5.5);
    ctx.lineTo(expanded ? 5 : 4, expanded ? 6 : 4.5);
    ctx.lineTo(0, expanded ? 3 : 2);
    ctx.lineTo(expanded ? -5 : -4, expanded ? 6 : 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud, expanded, size, span]);

  return (
    <button
      type="button"
      tabIndex={-1}
      title="Haritayı Büyüt/Küçült (Tab)"
      onClick={(e) => {
        e.currentTarget.blur();
        onToggleExpand();
      }}
      className="pointer-events-auto relative overflow-hidden rounded border border-white/20 bg-slate-950/80 shadow-lg transition-all"
      style={{ width: size, height: size }}
    >
      <canvas ref={canvasRef} width={size} height={size} className="block h-full w-full" />
      <div className="pointer-events-none absolute left-1.5 top-1 text-[9px] font-semibold tracking-wider text-slate-200/90 hud-text-shadow uppercase">
        {expanded ? 'Taktik Harita [Tab]' : 'Harita [Tab]'}
      </div>
      <div className="pointer-events-none absolute bottom-1 right-1.5 text-[9px] hud-num text-rose-300/95 hud-text-shadow">
        {hud.enemiesAlive > 0 ? `Düşman: ${hud.enemiesAlive}` : 'Hava Temiz'}
      </div>
    </button>
  );
}
