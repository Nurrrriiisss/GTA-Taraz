import { SPOTS, TAGS } from '../game/streetPlaces';
import { spotColor } from './StreetLife';
import { drawCheckpoint } from './policeRadar';
import { drawCity } from './drawCity';
import { activeDestination } from '../game/navigation';
import { useEffect, useRef } from 'react';
import { SAFEHOUSE_POS, TARAZ_PAYNSPRAYS, TARAZ_STREET_RACE_START } from '../game/tarazMapData';
import type { HudSnapshot } from '../game/types';

interface RadarMinimapProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
}

export function RadarMinimap({ hud, onOpenMap }: RadarMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 156;
    const half = size / 2;
    const scale = hud.inVehicle ? 0.44 : 0.69;

    ctx.clearRect(0, 0, size, size);

    // Classic Silk Road light gray/concrete city terrain base
    ctx.fillStyle = '#c5cad1';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);
    // Rotate radar so player heading points UP on screen
    ctx.rotate(hud.playerYaw - Math.PI);

    const px = hud.playerX;
    const pz = hud.playerZ;

    drawCity(ctx, hud, px, pz, scale, size);
    // The dashed ring marks the last report only, never the hidden player.
    if (hud.police.last) {
      const { x, z } = hud.police.last;
      ctx.save();
      ctx.translate((x - px) * scale, (z - pz) * scale);
      ctx.fillStyle = '#1743812b';
      ctx.strokeStyle = '#20395f';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 22 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#17263d';
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    }
    // Tulpar Garage Bays (teal wrench badge)
    for (const pns of TARAZ_PAYNSPRAYS) {
      const sx = (pns.x - px) * scale;
      const sz = (pns.z - pz) * scale;
      ctx.fillStyle = '#0d9488';
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1.4;
      ctx.fillRect(sx - 4, sz - 4, 8, 8);
      ctx.strokeRect(sx - 4, sz - 4, 8, 8);
    }

    // Shops, property and tags within reach
    for (const s of SPOTS) {
      const sx = (s.x - px) * scale,
        sz = (s.z - pz) * scale;
      if (Math.hypot(sx, sz) > half + 6) continue;
      ctx.fillStyle = spotColor[s.kind];
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx, sz - 5.4);
      ctx.lineTo(sx + 5.4, sz);
      ctx.lineTo(sx, sz + 5.4);
      ctx.lineTo(sx - 5.4, sz);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    for (const t of TAGS) {
      if (hud.street.tagIds.includes(t.id)) continue;
      const sx = (t.x - px) * scale,
        sz = (t.z - pz) * scale;
      if (Math.hypot(sx, sz) > half) continue;
      ctx.fillStyle = '#ff63c1';
      ctx.fillRect(sx - 2.4, sz - 2.4, 4.8, 4.8);
    }
    // Crew members
    for (const n of hud.street.crew) {
      ctx.fillStyle = n.hostile ? '#ff3b2f' : n.color;
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc((n.x - px) * scale, (n.z - pz) * scale, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Safehouse Green Square Icon
    const shx = (SAFEHOUSE_POS.x - px) * scale;
    const shz = (SAFEHOUSE_POS.z - pz) * scale;
    ctx.fillStyle = '#22c55e';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.5;
    ctx.fillRect(shx - 4.2, shz - 4.2, 8.4, 8.4);
    ctx.strokeRect(shx - 4.2, shz - 4.2, 8.4, 8.4);

    // Street Race Target Crosshair Dot
    const rx = (TARAZ_STREET_RACE_START.x - px) * scale;
    const rz = (TARAZ_STREET_RACE_START.z - pz) * scale;
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(rx, rz, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Mission Start Beacons
    for (const m of hud.radarMissions) {
      if (m.completed) continue;
      const mx = (m.x - px) * scale;
      const mz = (m.z - pz) * scale;
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(mx, mz, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Traffic, Police & Street Racer Vehicles
    for (const v of hud.radarVehicles) {
      const vx = (v.x - px) * scale;
      const vz = (v.z - pz) * scale;
      if (v.checkpoint) {
        drawCheckpoint(ctx, vx, vz);
      } else if (v.passive) {
        ctx.fillStyle = '#17498b';
        ctx.fillRect(vx - 2, vz - 2, 4, 4);
      } else if (v.isBus) {
        ctx.fillStyle = '#07827d';
        ctx.strokeStyle = '#f9ca64';
        ctx.lineWidth = 1.2;
        ctx.fillRect(vx - 5, vz - 4, 10, 8);
        ctx.strokeRect(vx - 5, vz - 4, 10, 8);
        ctx.fillStyle = '#effeff';
        for (const x of [-3.5, -0.8, 1.9]) ctx.fillRect(vx + x, vz - 2.5, 1.8, 3);
      } else if (v.role === 'police') {
        ctx.fillStyle = '#0284c7';
        ctx.strokeStyle = '#090b10';
        ctx.lineWidth = 1;
        ctx.fillRect(vx - 3, vz - 3, 6, 6);
        ctx.strokeRect(vx - 3, vz - 3, 6, 6);
      } else if (v.role === 'target' || v.role === 'racer') {
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#090b10';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(vx, vz, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = '#64748b';
        ctx.fillRect(vx - 1.4, vz - 1.4, 2.8, 2.8);
      }
    }

    // Walking Taraz Citizens & Student Friends
    for (const n of hud.radarNpcs) {
      const nx = (n.x - px) * scale;
      const nz = (n.z - pz) * scale;
      if (n.isOfficer) {
        const angle = Math.atan2(nz, nx),
          r = Math.max(11, Math.hypot(nx, nz));
        ctx.save();
        ctx.translate(r * Math.cos(angle), r * Math.sin(angle));
        ctx.fillStyle = '#389cff';
        ctx.strokeStyle = '#08111c';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.fillRect(-2, -0.8, 4, 1.6);
        ctx.restore();
      } else if (n.isFriend) {
        ctx.fillStyle = n.recruited ? '#06b6d4' : '#22c55e';
        ctx.strokeStyle = '#090b10';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(nx, nz, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = '#475569';
        ctx.fillRect(nx - 1, nz - 1, 2, 2);
      }
    }

    // Active Mission, Side-Job, or Custom Waypoint Marker (clamped cleanly to radar rim)
    const targetPoint = activeDestination(hud);
    if (targetPoint) {
      let tx = (targetPoint.x - px) * scale;
      let tz = (targetPoint.z - pz) * scale;
      const dist = Math.hypot(tx, tz);
      const maxR = half - 10;
      if (dist > maxR) {
        tx = (tx / dist) * maxR;
        tz = (tz / dist) * maxR;
      }
      ctx.fillStyle = targetPoint.color;
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(tx, tz, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // Crisp White Silk Road Player Chevron at center
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(6, 6.5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud]);

  // Orbiting 'N' North badge position along the circular perimeter rim
  const radarOuterPx = 164;
  const centerPx = radarOuterPx / 2;
  const rimRadiusPx = centerPx - 3;
  const northAngle = hud.playerYaw - Math.PI;
  const northLeft = centerPx + Math.sin(northAngle) * rimRadiusPx;
  const northTop = centerPx - Math.cos(northAngle) * rimRadiusPx;

  return (
    <div className="pointer-events-auto relative street-radar shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenMap();
        }}
        tabIndex={-1}
        aria-label="Open Taraz Satellite Map"
        title="Taraz Satellite Map [M]"
        className="group relative block w-full h-full rounded-full border-[5px] border-[#090b10] bg-[#c5cad1] shadow-[0_6px_18px_rgba(0,0,0,0.72)] overflow-hidden transition-transform hover:scale-[1.03] focus:outline-none cursor-pointer"
      >
        <canvas ref={canvasRef} width={156} height={156} className="w-full h-full block" />
        <span className="absolute bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#090b10]/85 text-[9px] font-sa font-bold tracking-wider text-slate-100 uppercase">
          [M] GPS
        </span>
      </button>

      {/* Orbiting Silk Road North 'N' Rim Badge */}
      <div
        aria-hidden="true"
        style={{
          left: `${(northLeft / 164) * 100}%`,
          top: `${(northTop / 164) * 100}%`,
          transform: 'translate(-50%, -50%)',
        }}
        className="pointer-events-none absolute w-5 h-5 rounded-full bg-[#090b10] border-2 border-[#f8fafc] flex items-center justify-center font-sa text-[11px] font-bold text-white leading-none shadow"
      >
        N
      </div>
    </div>
  );
}
