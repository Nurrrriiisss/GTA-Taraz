import { drawCheckpoint } from './policeRadar';
import { drawCity } from './drawCity';
import { activeDestination, inCity, driveRoute } from '../game/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Crosshair,
  Maximize2,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Route as RouteIcon,
  X,
} from 'lucide-react';
import {
  latLngToWorld,
  SAFEHOUSE_POS,
  CITY_GUIDE,
  TARAZ_PAYNSPRAYS,
  TARAZ_ROADS,
  WORLD_PLAY_BOUNDS as bounds,
  TARAZ_STREET_RACE_START,
  worldToLatLng,
} from '../game/tarazMapData';
import type { HudSnapshot, TarazLandmark } from '../game/types';

interface TarazSatelliteMapProps {
  hud: HudSnapshot;
  onClose: () => void;
  onClearWaypoint: () => void;
  onSetWaypoint: (label: string, x: number, z: number) => void;
}

type MapStyleMode = 'radar' | 'hybrid' | 'satellite' | 'roadmap';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

function LandmarkMarker({
  landmark,
  isSelected,
  onSelect,
  onSetWaypoint,
  onComputeRoute,
}: {
  landmark: TarazLandmark;
  isSelected: boolean;
  onSelect: (lm: TarazLandmark | null) => void;
  onSetWaypoint: (label: string, x: number, z: number) => void;
  onComputeRoute: (dest: { lat: number; lng: number }, label: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: landmark.lat, lng: landmark.lng }}
        title={landmark.name}
        onClick={() => onSelect(landmark)}
      >
        <Pin background="#d97706" borderColor="#78350f" glyphColor="#fffbeb" scale={1.05} />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={() => onSelect(null)}>
          <div className="text-slate-900 p-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              {landmark.district}
            </div>
            <div className="text-sm font-bold text-slate-950 mt-0.5">{landmark.name}</div>
            <div className="text-[11px] text-slate-600 mb-1.5">{landmark.kazakhName}</div>
            <p className="text-xs text-slate-700 leading-snug mb-2.5">{landmark.description}</p>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onSetWaypoint(landmark.name, landmark.x, landmark.z);
                  onSelect(null);
                }}
                className="flex-1 px-2 py-1.5 rounded bg-slate-900 text-amber-300 text-xs font-semibold hover:bg-slate-800"
              >
                Set 3D Waypoint
              </button>
              <button
                type="button"
                onClick={() => onComputeRoute({ lat: landmark.lat, lng: landmark.lng }, landmark.name)}
                className="px-2 py-1.5 rounded bg-sky-700 text-white text-xs font-semibold hover:bg-sky-600"
              >
                Route
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface LatLngLiteral {
  lat: number;
  lng: number;
}

function RouteOverlayController({ routePath }: { routePath: LatLngLiteral[] | null }) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');

  useEffect(() => {
    if (!map || !mapsLib || !routePath || routePath.length === 0) return;
    const poly = new mapsLib.Polyline({
      path: routePath,
      geodesic: true,
      strokeColor: '#38bdf8',
      strokeOpacity: 0.92,
      strokeWeight: 5,
      map,
    });
    return () => {
      poly.setMap(null);
    };
  }, [map, mapsLib, routePath]);

  return null;
}

/**
 * Interactive full-city Taraz map matching the crisp City Silk Road vector radar style:
 * cool-grey concrete terrain, dark asphalt avenues, green parks, blue Talas River, dashed railway,
 * outlined buildings, landmark badges, and click-to-set 3D GPS waypoint.
 */
function TarazCityRadarMap({
  hud,
  onSetWaypoint,
  focusCenter,
}: {
  hud: HudSnapshot;
  onSetWaypoint: (label: string, x: number, z: number) => void;
  focusCenter: { x: number; z: number; seq: number } | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(0.23);
  const [center, setCenter] = useState<{ x: number; z: number }>(() => ({
    x: hud.playerX,
    z: Math.min(bounds.maxZ - 980, hud.playerZ),
  }));
  const [hoverWorld, setHoverWorld] = useState<{ x: number; z: number } | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origCx: number;
    origCz: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origCx: 0, origCz: 0 });

  useEffect(() => {
    if (!focusCenter || !containerRef.current) return;
    const el = containerRef.current;
    const route = driveRoute({ x: hud.playerX, z: hud.playerZ }, focusCenter);
    const xs = [...route.map((p) => p.x), focusCenter.x, hud.playerX];
    const zs = [...route.map((p) => p.z), focusCenter.z, hud.playerZ];
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...zs),
      bottom = Math.max(...zs);
    setCenter({ x: (left + right) / 2, z: (top + bottom) / 2 });
    setZoom(
      Math.min(
        1.25,
        Math.max(80, el.clientWidth - 100) / (right - left + 20),
        Math.max(80, el.clientHeight - 132) / (bottom - top + 20)
      )
    );
  }, [focusCenter, hud.playerX, hud.playerZ]);

  const drawRadarMap = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = container.clientWidth || 720;
    const height = container.clientHeight || 520;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Classic Silk Road light gray/concrete city terrain base
    ctx.fillStyle = '#aebac0';
    ctx.fillRect(0, 0, width, height);

    const cxScreen = width / 2;
    const cyScreen = height / 2;
    const worldToScreen = (wx: number, wz: number): [number, number] => [
      cxScreen + (wx - center.x) * zoom,
      cyScreen + (wz - center.z) * zoom,
    ];

    ctx.save();
    ctx.translate(cxScreen, cyScreen);
    drawCity(ctx, hud, center.x, center.z, zoom);
    ctx.restore();
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const used = new Set<string>();
    const occupied: number[][] = [];
    const canLabel = (x: number, y: number, w: number) => {
      if (
        x < w / 2 ||
        x > width - w / 2 ||
        y < 55 ||
        y > height - 52 ||
        occupied.some(([u, v, l]) => Math.abs(u - x) < (w + l) / 2 + 8 && Math.abs(v - y) < 19)
      )
        return false;
      occupied.push([x, y, w]);
      return true;
    };
    if (zoom > 0.19)
      for (const r of TARAZ_ROADS) {
        if (used.has(r.name) || r.name === 'Taraz' || (zoom < 0.65 && r.width < 8)) continue;
        const [x, y] = worldToScreen((r.x1 + r.x2) / 2, (r.z1 + r.z2) / 2);
        if (
          Math.hypot(r.x2 - r.x1, r.z2 - r.z1) * zoom < 40 ||
          !canLabel(x, y, ctx.measureText(r.name).width)
        )
          continue;
        ctx.strokeStyle = '#f5f3e9';
        ctx.lineWidth = 3;
        ctx.strokeText(r.name, x, y);
        ctx.fillStyle = '#283549';
        ctx.fillText(r.name, x, y);
        used.add(r.name);
      }

    // Tulpar Garage Badges (teal square)
    for (const pns of TARAZ_PAYNSPRAYS) {
      const [sx, sy] = worldToScreen(pns.x, pns.z);
      ctx.fillStyle = '#0d9488';
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1.8;
      ctx.fillRect(sx - 6, sy - 6, 12, 12);
      ctx.strokeRect(sx - 6, sy - 6, 12, 12);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px sans-serif';
      ctx.fillText('S', sx, sy + 0.5);
    }

    // Safehouse Green Badge
    const [shx, shy] = worldToScreen(SAFEHOUSE_POS.x, SAFEHOUSE_POS.z);
    ctx.fillStyle = '#22c55e';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.8;
    ctx.fillRect(shx - 6, shy - 6, 12, 12);
    ctx.strokeRect(shx - 6, shy - 6, 12, 12);
    ctx.fillStyle = '#090b10';
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText('H', shx, shy + 0.5);

    // Street Race Crimson Target
    const [srx, sry] = worldToScreen(TARAZ_STREET_RACE_START.x, TARAZ_STREET_RACE_START.z);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(srx, sry, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Mission Beacons
    for (const m of hud.radarMissions) {
      if (m.completed) continue;
      const [mx, my] = worldToScreen(m.x, m.z);
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.font = 'bold 9px "Space Grotesk", sans-serif';
    for (const lm of CITY_GUIDE) {
      const station = lm.id === 'taraz_rail';
      const major =
        lm.kazakhName === 'Interiors' || lm.kazakhName === 'Landmarks' || lm.kazakhName === 'Street life';
      if (!station && !major && zoom < 0.6 && hud.customWaypoint?.label !== lm.name) continue;
      const [lx, ly] = worldToScreen(lm.x, lm.z);
      ctx.fillStyle = station
        ? '#ffc65f'
        : lm.kazakhName === 'Interiors'
          ? '#ef92ff'
          : lm.kazakhName === 'Street life'
            ? '#ffe066'
            : major
              ? '#ff9b4a'
              : '#71dcca';
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (
        station ||
        zoom >= 0.24 ||
        (hud.customWaypoint?.label === lm.name && hud.customWaypoint.x === lm.x)
      ) {
        const shortName = lm.name.replace(/ \(.*\)/, '').replace('Taraz ', '');
        const [ox, oy] = [0, station ? 28 : -10];
        if (!canLabel(lx + ox, ly + oy, ctx.measureText(shortName).width)) continue;
        ctx.strokeStyle = '#090b10';
        ctx.lineWidth = 2.8;
        ctx.strokeText(shortName, lx + ox, ly + oy);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(shortName, lx + ox, ly + oy);
      }
    }

    // Avoid hiding landmarks behind parked cars at city scale.
    if (zoom >= 0.32)
      for (const v of hud.radarVehicles) {
        const [vx, vy] = worldToScreen(v.x, v.z);
        if (v.checkpoint) {
          drawCheckpoint(ctx, vx, vy);
        } else if (v.passive) {
          ctx.fillStyle = '#17498b';
          ctx.fillRect(vx - 2, vy - 2, 4, 4);
        } else if (v.isBus) {
          ctx.fillStyle = '#07827d';
          ctx.strokeStyle = '#f9ca64';
          ctx.lineWidth = 1.2;
          ctx.fillRect(vx - 5, vy - 4, 10, 8);
          ctx.strokeRect(vx - 5, vy - 4, 10, 8);
          ctx.fillStyle = '#effeff';
          for (const x of [-3.5, -0.8, 1.9]) ctx.fillRect(vx + x, vy - 2.5, 1.8, 3);
        } else if (v.role === 'police') {
          ctx.fillStyle = '#0284c7';
          ctx.strokeStyle = '#090b10';
          ctx.lineWidth = 1.2;
          ctx.fillRect(vx - 3.5, vy - 3.5, 7, 7);
          ctx.strokeRect(vx - 3.5, vy - 3.5, 7, 7);
        } else if (v.role === 'target' || v.role === 'racer') {
          ctx.fillStyle = '#dc2626';
          ctx.strokeStyle = '#090b10';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(vx, vy, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = '#475569';
          ctx.fillRect(vx - 2, vy - 2, 4, 4);
        }
      }

    // Student Friends & Citizens
    if (zoom >= 0.4)
      for (const n of hud.radarNpcs) {
        const [nx, ny] = worldToScreen(n.x, n.z);
        if (n.isFriend || n.isOfficer) {
          ctx.fillStyle = n.isOfficer ? '#389cff' : n.recruited ? '#06b6d4' : '#22c55e';
          ctx.strokeStyle = '#090b10';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(nx, ny, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

    // Active Mission / Side-Job / Custom Purple Waypoint Marker
    const targetPoint = activeDestination(hud);
    if (targetPoint) {
      const [tx, ty] = worldToScreen(targetPoint.x, targetPoint.z);
      ctx.strokeStyle = '#090b10';
      ctx.fillStyle = targetPoint.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(tx, ty, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = targetPoint.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(tx, ty, 13, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Live Player White Chevron (rotated to match player's world heading)
    const [pxScreen, pyScreen] = worldToScreen(hud.playerX, hud.playerZ);
    ctx.save();
    ctx.translate(pxScreen, pyScreen);
    ctx.rotate(Math.PI - hud.playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -9.5);
    ctx.lineTo(7, 7.5);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-7, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [center, hud, zoom]);

  useEffect(() => {
    drawRadarMap();
  }, [drawRadarMap]);

  useEffect(() => {
    const onResize = () => drawRadarMap();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawRadarMap]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: center.x + (sx - rect.width / 2) / zoom,
      z: center.z + (sy - rect.height / 2) / zoom,
    };
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full select-none overflow-hidden bg-[#c5cad1] cursor-crosshair"
    >
      <canvas
        ref={canvasRef}
        data-testid="city-radar-map-canvas"
        className="w-full h-full block touch-none"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            active: true,
            moved: false,
            startX: e.clientX,
            startY: e.clientY,
            origCx: center.x,
            origCz: center.z,
          };
        }}
        onPointerMove={(e) => {
          if (!e.isPrimary) return;
          const w = screenToWorld(e.clientX, e.clientY);
          if (w) setHoverWorld(w);
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.startX;
          const dy = e.clientY - dragRef.current.startY;
          if (Math.hypot(dx, dy) > 5) dragRef.current.moved = true;
          setCenter({
            x: Math.max(bounds.minX, Math.min(bounds.maxX, dragRef.current.origCx - dx / zoom)),
            z: Math.max(bounds.minZ, Math.min(bounds.maxZ, dragRef.current.origCz - dy / zoom)),
          });
        }}
        onPointerUp={(e) => {
          if (!e.isPrimary || !dragRef.current.active) return;
          const wasMoved = dragRef.current.moved;
          dragRef.current.active = false;
          if (!wasMoved) {
            const w = screenToWorld(e.clientX, e.clientY);
            if (w && inCity(w)) {
              const lm = CITY_GUIDE.find(
                (p) =>
                  (p.id === 'taraz_rail' ||
                    p.kazakhName === 'Interiors' ||
                    p.kazakhName === 'Landmarks' ||
                    p.kazakhName === 'Street life' ||
                    zoom >= 0.6 ||
                    hud.customWaypoint?.label === p.name) &&
                  Math.hypot(p.x - w.x, p.z - w.z) * zoom < 9
              );
              onSetWaypoint(lm?.name ?? 'Custom Pin', lm?.x ?? w.x, lm?.z ?? w.z);
            }
          }
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
        }}
        onPointerLeave={() => {
          setHoverWorld(null);
        }}
        onWheel={(e) => {
          const factor = e.deltaY < 0 ? 1.14 : 0.88;
          setZoom((prev) => Math.max(0.05, Math.min(2.6, prev * factor)));
        }}
      />

      {/* Top-Left North Compass & GPS Cursor Readout */}
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
        <div className="w-8 h-8 rounded-full bg-[#090b10] border-2 border-[#f8fafc] flex items-center justify-center font-sa text-sm font-bold text-white shadow">
          N
        </div>
        <div className="hidden sm:block px-2.5 py-1 rounded bg-[#090b10]/88 border border-slate-700 text-[11px] font-mono-num text-slate-100 shadow">
          {hoverWorld
            ? (() => {
                if (!inCity(hoverWorld)) return 'Outside playable area';
                const ll = worldToLatLng(hoverWorld.x, hoverWorld.z);
                return `${ll.lat.toFixed(4)}° N, ${ll.lng.toFixed(4)}° E · Click to Pin`;
              })()
            : `Player: ${hud.playerLat.toFixed(4)}° N, ${hud.playerLng.toFixed(4)}° E · Drag to Pan`}
        </div>
      </div>

      {/* Top-Right Zoom & Center Controls */}
      <div className="absolute top-3 right-3 flex flex-col gap-1.5">
        <button
          type="button"
          aria-label="Fit whole city"
          title="Fit whole city"
          className="p-2 rounded bg-[#090b10]/90 text-white cursor-pointer"
          onClick={() => {
            const el = containerRef.current;
            if (!el) return;
            setZoom(
              Math.min(
                Math.max(80, el.clientWidth - 64) / (bounds.maxX - bounds.minX),
                Math.max(80, el.clientHeight - 108) / (bounds.maxZ - bounds.minZ)
              )
            );
            setCenter({ x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 });
          }}
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.6, z * 1.2))}
          aria-label="Zoom In"
          className="p-2 rounded bg-[#090b10]/90 hover:bg-[#1e293b] border border-slate-600 text-white shadow cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.05, z * 0.84))}
          aria-label="Zoom Out"
          className="p-2 rounded bg-[#090b10]/90 hover:bg-[#1e293b] border border-slate-600 text-white shadow cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setCenter({ x: hud.playerX, z: hud.playerZ });
            setZoom(0.92);
          }}
          title="Center on Nurislam"
          aria-label="Center on Player"
          className="p-2 rounded bg-[#090b10]/90 hover:bg-[#1e293b] border border-amber-400/70 text-amber-300 shadow cursor-pointer"
        >
          <Crosshair className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Legend Bar */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 hidden md:flex flex-wrap items-center gap-3 px-3 py-1.5 rounded bg-[#090b10]/90 border border-slate-700/80 text-[11px] font-sa uppercase tracking-wider text-slate-200 shadow-lg">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-white border border-black inline-block" />
          Player
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border border-black inline-block" />
          Friends
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-black inline-block" />
          Missions
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-teal-600 border border-black inline-block" />
          Tulpar Garage
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-green-500 border border-black inline-block" />
          Safehouse
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-purple-400 border border-black inline-block" />
          Waypoint
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-fuchsia-300 border border-black inline-block" />
          Walk-in
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-orange-400 border border-black inline-block" />
          Landmarks
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-yellow-300 border border-black inline-block" />
          Street life
        </span>
      </div>
    </div>
  );
}

function TarazInteractiveGoogleMap({
  hud,
  mapTypeId,
  onSetWaypoint,
}: {
  hud: HudSnapshot;
  mapTypeId: 'satellite' | 'hybrid' | 'roadmap';
  onSetWaypoint: (label: string, x: number, z: number) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const [selectedLandmark, setSelectedLandmark] = useState<TarazLandmark | null>(null);
  const [routePath, setRoutePath] = useState<LatLngLiteral[] | null>(null);
  const [routeSummary, setRouteSummary] = useState<string | null>(null);

  const handleComputeRoute = useCallback(
    async (dest: LatLngLiteral, label: string) => {
      const world = latLngToWorld(dest.lat, dest.lng);
      onSetWaypoint(label, world.x, world.z);
      const gameRoute = driveRoute({ x: hud.playerX, z: hud.playerZ }, world).map((p) =>
        worldToLatLng(p.x, p.z)
      );
      setRoutePath(gameRoute);
      setRouteSummary('Game route · ' + label);
      if (!routesLib || !map) return;
      try {
        const RouteClass = (
          routesLib as unknown as {
            Route?: {
              computeRoutes?: (req: unknown) => Promise<{
                routes?: Array<{
                  distanceMeters?: number;
                  path?: Array<{ lat: () => number; lng: () => number }>;
                }>;
              }>;
            };
          }
        ).Route;

        if (RouteClass?.computeRoutes) {
          const response = await RouteClass.computeRoutes({
            origin: { lat: hud.playerLat, lng: hud.playerLng },
            destination: dest,
            travelMode: 'DRIVING',
            fields: ['path', 'distanceMeters'],
          });
          const first = response?.routes?.[0];
          if (first?.path && first.path.length > 0) {
            const pts = first.path.map((p) => ({ lat: p.lat(), lng: p.lng() }));
            setRoutePath(pts);
            const km = first.distanceMeters ? (first.distanceMeters / 1000).toFixed(2) : '?';
            setRouteSummary(`Taraz Route to ${label}: ${km} km`);
            return;
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('QUOTA')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
    },
    [hud.playerLat, hud.playerLng, hud.playerX, hud.playerZ, map, routesLib, onSetWaypoint]
  );

  return (
    <div className="relative w-full h-full">
      <GoogleMap
        defaultCenter={{ lat: hud.playerLat, lng: hud.playerLng }}
        defaultZoom={14}
        mapId="DEMO_MAP_ID"
        mapTypeId={mapTypeId}
        gestureHandling="greedy"
        disableDefaultUI
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={(ev) => {
          if (!ev.detail.latLng) return;
          const world = latLngToWorld(ev.detail.latLng.lat, ev.detail.latLng.lng);
          if (!inCity(world)) {
            setRouteSummary('Outside playable area');
            return;
          }
          onSetWaypoint('Custom Pin', world.x, world.z);
        }}
      >
        <RouteOverlayController routePath={hud.customWaypoint ? routePath : null} />
        {hud.customWaypoint && (
          <AdvancedMarker
            position={worldToLatLng(hud.customWaypoint.x, hud.customWaypoint.z)}
            title={hud.customWaypoint.label}
          >
            <Pin background="#c084fc" />
          </AdvancedMarker>
        )}

        <AdvancedMarker
          position={{ lat: hud.playerLat, lng: hud.playerLng }}
          title="Nurislam's Position in Taraz"
        >
          <div className="w-6 h-6 rounded-full bg-cyan-400 border-2 border-slate-950 shadow-lg flex items-center justify-center">
            <Navigation className="w-3.5 h-3.5 text-slate-950" />
          </div>
        </AdvancedMarker>

        {hud.activeMission && (
          <AdvancedMarker
            position={worldToLatLng(hud.activeMission.checkpointX, hud.activeMission.checkpointZ)}
            title={hud.activeMission.title}
          >
            <Pin background="#06b6d4" borderColor="#083344" glyphColor="#ecfeff" scale={1.15} />
          </AdvancedMarker>
        )}

        {CITY_GUIDE.map((lm) => (
          <LandmarkMarker
            key={lm.id}
            landmark={lm}
            isSelected={selectedLandmark?.id === lm.id}
            onSelect={setSelectedLandmark}
            onSetWaypoint={onSetWaypoint}
            onComputeRoute={handleComputeRoute}
          />
        ))}
      </GoogleMap>

      {routeSummary && (
        <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded bg-[#0d1117]/95 border border-sky-400/50 text-xs text-sky-200 flex items-center gap-2 shadow-lg">
          <RouteIcon className="w-3.5 h-3.5 text-sky-400" />
          <span>{routeSummary}</span>
        </div>
      )}
    </div>
  );
}

export function TarazSatelliteMap({ hud, onClose, onClearWaypoint, onSetWaypoint }: TarazSatelliteMapProps) {
  const [category, setCategory] = useState('All');
  const [mapTypeId, setMapTypeId] = useState<MapStyleMode>('radar');
  const [focusCenter, setFocusCenter] = useState<{ x: number; z: number; seq: number } | null>(null);

  return (
    <div
      role="dialog"
      aria-label="Taraz City GPS Radar Map"
      aria-modal="true"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#06090e]/85 p-1 md:p-6"
    >
      <div className="relative w-full max-w-6xl h-[94dvh] md:h-[88vh] rounded-lg border border-[#d4a84f]/50 bg-[#0f151d] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#151d28] border-b border-slate-700/80">
          <div className="flex items-center gap-3">
            <Compass className="w-5 h-5 text-[#e9c878]" />
            <div>
              <h2 className="font-display text-base md:text-lg font-bold tracking-wider uppercase text-[#f5efe2]">
                Taraz · {mapTypeId === 'radar' ? 'Street map' : 'Satellite GPS'}
              </h2>
              <p className="text-xs text-slate-400">Select a destination to route to its nearest street.</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(
              [
                { id: 'radar', label: 'STREETS' },
                { id: 'hybrid', label: 'HYBRID' },
                { id: 'satellite', label: 'SATELLITE' },
                { id: 'roadmap', label: 'ROADMAP' },
              ] as const
            )
              .filter((mode) => mode.id === 'radar' || MAPS_API_KEY)
              .map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setMapTypeId(mode.id)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold uppercase tracking-wide transition-colors cursor-pointer ${
                    mapTypeId === mode.id
                      ? 'bg-[#d4a84f] text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close GPS Map"
              className="ml-2 p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Map Body + Landmark Quick List */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0">
          <div className="flex-1 relative min-h-0 h-full bg-[#0c1118]">
            {mapTypeId === 'radar' ? (
              <TarazCityRadarMap hud={hud} onSetWaypoint={onSetWaypoint} focusCenter={focusCenter} />
            ) : MAPS_API_KEY ? (
              <APIProvider apiKey={MAPS_API_KEY} libraries={['marker', 'routes']} language="en" region="KZ">
                <TarazInteractiveGoogleMap hud={hud} mapTypeId={mapTypeId} onSetWaypoint={onSetWaypoint} />
              </APIProvider>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#0e141c]">
                <MapPin className="w-9 h-9 text-[#d4a84f] mb-3" />
                <h3 className="font-display text-lg font-bold text-[#f3efe6] uppercase tracking-wide">
                  Taraz Coordinate Dispatch
                </h3>
                <p className="text-sm text-slate-400 max-w-md mt-1 mb-4">
                  Google Maps Platform API key is not present in the client bundle yet. Use City RADAR view or
                  select any landmark on the right to set your 3D street GPS waypoint.
                </p>
                <div className="font-mono-num text-xs text-cyan-300 bg-slate-900/90 px-3 py-1.5 rounded border border-cyan-500/30">
                  Player GPS: {hud.playerLat.toFixed(5)}° N, {hud.playerLng.toFixed(5)}° E · {hud.streetName}
                </div>
              </div>
            )}
          </div>

          {/* Right Landmark Sidebar */}
          <aside className="w-full max-h-[24vh] md:max-h-none md:w-72 bg-[#121922] border-t md:border-t-0 md:border-l border-slate-700/80 p-3 overflow-y-auto">
            <div className="text-[11px] font-display uppercase tracking-widest text-[#e9c878] mb-2">
              Taraz city guide
            </div>
            <div className="text-xs mb-3 text-slate-400">
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                © OpenStreetMap contributors
              </a>{' '}
              · ODbL
            </div>
            {hud.customWaypoint && (
              <button
                type="button"
                className="mb-2 w-full px-2 py-2 text-xs text-purple-200 rounded bg-purple-900/40 cursor-pointer"
                onClick={onClearWaypoint}
              >
                Clear GPS · {hud.customWaypoint.label}
              </button>
            )}
            {(hud.activeMission || hud.sideJob) && (
              <p className="text-xs pb-2 text-cyan-200">
                Mission and job directions take priority over GPS pins.
              </p>
            )}
            <div className="sticky top-0 z-10 flex flex-wrap gap-1 py-2 bg-[#121922]">
              {[
                'All',
                'Street life',
                'Landmarks',
                'Interiors',
                'Café',
                'Restaurant',
                'Shop',
                'Sports club',
                'Rail',
              ].map((cat) => (
                <button
                  type="button"
                  key={cat}
                  aria-pressed={category === cat}
                  className="rounded border border-slate-700 px-2 py-1 text-[11px] text-amber-100 cursor-pointer aria-pressed:bg-amber-300 aria-pressed:text-black"
                  onClick={(e) => {
                    setCategory(cat);
                    e.currentTarget.closest('aside')?.scrollTo(0, 0);
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {CITY_GUIDE.filter(
                (p) =>
                  category === 'All' ||
                  p.kazakhName === category ||
                  (category === 'Café' && p.id === 'walk_osm_254242857')
              ).map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => {
                    if (mapTypeId === 'radar' && !hud.activeMission && !hud.sideJob) {
                      setFocusCenter((prev) => ({
                        x: lm.x,
                        z: lm.z,
                        seq: (prev?.seq ?? 0) + 1,
                      }));
                    }
                    onSetWaypoint(lm.name, lm.x, lm.z);
                    if (mapTypeId !== 'radar') onClose();
                  }}
                  aria-pressed={hud.customWaypoint?.label === lm.name && hud.customWaypoint.x === lm.x}
                  className="aria-pressed:border-purple-400 w-full text-left p-2.5 rounded bg-[#19222e] hover:bg-[#222f3f] border border-slate-700/80 hover:border-[#d4a84f]/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#f5efe2]">{lm.name}</span>
                    <span className="text-[10px] font-mono-num text-cyan-300">GPS</span>
                  </div>
                  <div className="text-[11px] text-amber-300/90 mt-0.5">{lm.kazakhName}</div>
                  <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{lm.description}</div>
                </button>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
