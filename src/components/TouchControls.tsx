import { useEffect, useRef, useState, type PointerEvent as TouchPointer } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CarFront,
  Crosshair,
  Gauge,
  Hand,
  Pause,
  Rabbit,
  SkipForward,
  Swords,
} from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import type { PlayerHudAction } from './GameHud';

type Hold = (code: string, down: boolean) => void;
const MOVES = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];

export function useTouchScreen() {
  const [touch, setTouch] = useState(() => window.matchMedia?.('(pointer: coarse)').matches ?? false);
  useEffect(() => {
    const seen = (e: PointerEvent) => {
      if (e.pointerType === 'touch') setTouch(true);
    };
    window.addEventListener('pointerdown', seen);
    return () => window.removeEventListener('pointerdown', seen);
  }, []);
  return touch;
}

function Key({
  code,
  label,
  hold,
  children,
}: {
  code: string;
  label: string;
  hold: Hold;
  children: React.ReactNode;
}) {
  const release = () => hold(code, false);
  return (
    <button
      type="button"
      aria-label={label}
      tabIndex={-1}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        hold(code, true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

// A stick and four thumb buttons. They press the same keys as the keyboard.
export function TouchControls({
  hud,
  hold,
  onAction,
  onPause,
  onNextSong,
}: {
  hud: HudSnapshot;
  hold: Hold;
  onAction: (action: PlayerHudAction) => void;
  onPause: () => void;
  onNextSong: () => void;
}) {
  const [knob, setKnob] = useState<[number, number] | null>(null);
  const finger = useRef(-1);
  useEffect(
    () => () => {
      for (const code of [...MOVES, 'AltLeft', 'Space', 'ShiftLeft', 'KeyF', 'KeyQ', 'ControlLeft'])
        hold(code, false);
    },
    [hold]
  );
  const steer = (e: TouchPointer<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect(),
      reach = box.width / 2;
    let x = (e.clientX - box.left - reach) / reach,
      y = (e.clientY - box.top - reach) / reach;
    const push = Math.hypot(x, y),
      size = Math.max(1, push);
    x /= size;
    y /= size;
    setKnob([x, y]);
    // A light push walks, a full one jogs.
    hold('AltLeft', !hud.inVehicle && push < 0.66);
    hold('KeyW', y < -0.3);
    hold('KeyS', y > 0.45);
    hold('KeyA', x < -0.32);
    hold('KeyD', x > 0.32);
  };
  const drop = (e: TouchPointer<HTMLDivElement>) => {
    if (e.pointerId !== finger.current) return;
    finger.current = -1;
    setKnob(null);
    [...MOVES, 'AltLeft'].forEach((code) => hold(code, false));
  };
  const car = hud.inVehicle;
  return (
    <div className="touch" data-testid="touch-controls">
      <div
        className="stick"
        role="application"
        aria-label={car ? 'Steering' : 'Walk'}
        onPointerDown={(e) => {
          finger.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          steer(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerId === finger.current) steer(e);
        }}
        onPointerUp={drop}
        onPointerCancel={drop}
      >
        <i style={{ transform: `translate(${(knob?.[0] ?? 0) * 70}%, ${(knob?.[1] ?? 0) * 70}%)` }} />
      </div>
      <div className="touch-top">
        <button type="button" tabIndex={-1} aria-label="Next song" onClick={onNextSong}>
          <SkipForward />
        </button>
        <button type="button" tabIndex={-1} aria-label="Pause" onClick={onPause}>
          <Pause />
        </button>
      </div>
      <div className="touch-keys">
        <Key code="KeyF" label={car ? 'Leave car' : 'Enter car'} hold={hold}>
          <CarFront />
        </Key>
        <Key code="ShiftLeft" label={car ? 'Nitro' : 'Sprint'} hold={hold}>
          {car ? <Gauge /> : <Rabbit />}
        </Key>
        <Key code="Space" label={car ? 'Handbrake' : 'Jump'} hold={hold}>
          {car ? <span>(P)</span> : <ArrowUpFromLine />}
        </Key>
        {hud.street.jetpack && (
          <Key code="ControlLeft" label="Fly down" hold={hold}>
            <ArrowDownToLine />
          </Key>
        )}
        {car && (hud.street.weapon === 'pistol' || hud.street.weapon === 'smg') && (
          <Key code="KeyQ" label="Fire" hold={hold}>
            <Crosshair />
          </Key>
        )}
        {!car && !hud.street.jetpack && (
          <>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Next weapon"
              onPointerDown={() => onAction('weapon')}
            >
              <Swords />
            </button>
            {hud.street.weapon === 'fists' ? (
              <button type="button" tabIndex={-1} aria-label="Punch" onPointerDown={() => onAction('hit')}>
                <Hand />
              </button>
            ) : (
              <Key code="KeyQ" label="Fire" hold={hold}>
                <Crosshair />
              </Key>
            )}
          </>
        )}
      </div>
    </div>
  );
}
