import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Flame, Swords, X } from 'lucide-react';
import { CHEATS } from '../game/street';
import type { WeaponId } from '../game/arsenal';
import { EXPORTS, SPOTS, ZONES, CREWS } from '../game/streetPlaces';
import { VEHICLE_SPECS } from '../game/tarazMapData';
import type { HudSnapshot } from '../game/types';
import './street.css';

const money = (n: number) => '₸ ' + n.toLocaleString('en-US');

/** Side views drawn as plain shapes, so the HUD needs no image files. */
export function WeaponIcon({ id }: { id: WeaponId }) {
  const art: Partial<Record<WeaponId, React.ReactNode>> = {
    pistol: (
      <>
        <path d="M10 22H60V34H34L31 41H25L20 58H8L14 34H10Z" />
        <path d="M35 34Q36 42 29 42" fill="none" />
      </>
    ),
    smg: (
      <>
        <path d="M6 24H50V28H66V32H50V38H38L36 60H28V38H22L18 54H9L13 38H6Z" />
      </>
    ),
    shotgun: (
      <>
        <path d="M2 34L20 27H68V31H46V36H28L22 40L6 46Z" />
        <path d="M44 36H62" fill="none" />
      </>
    ),
    rifle: (
      <>
        <path d="M2 32L18 28H44V25H60V22H63V28H70V31H50V36H42Q46 48 38 58L31 55Q36 46 33 37H28L24 47H17L20 37L4 42Z" />
      </>
    ),
    rocket: (
      <>
        <path d="M3 27H48V24L60 24L70 31L60 38H48V35H3Z" />
        <path d="M24 35V47H32V35" />
      </>
    ),
    spray: (
      <>
        <path d="M25 26H45V62H25Z" />
        <path d="M29 26V18H41V26M33 18V12H40" />
        <path d="M46 12L58 6M47 15H60M46 18L58 24" fill="none" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 72 72" aria-hidden="true" className="gun-icon">
      <g fill="#f6ead0" stroke="#121620" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        {art[id]}
      </g>
    </svg>
  );
}

export function AmmoLine({ hud }: { hud: HudSnapshot }) {
  const s = hud.street;
  if (s.weapon === 'fists' || s.weapon === 'spray') return null;
  return (
    <div className="ammo ink" data-testid="hud-ammo" aria-label={s.weaponName + ' ammo'}>
      {s.reloading > 0 ? <em>Reload</em> : <b>{s.clip}</b>}
      <span>{s.endless ? '∞' : s.ammo}</span>
    </div>
  );
}

/** Crosshair, territory, war and flight read-outs. */
export function StreetOverlay({ hud }: { hud: HudSnapshot }) {
  const s = hud.street;
  return (
    <>
      {(s.precise || (s.aiming && hud.inVehicle)) && (
        <div className={'crosshair' + (hud.inVehicle ? ' wide' : '')} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
      )}
      {s.burning > 0 && (
        <div className="fire-alert" role="alert">
          <Flame size={20} /> Engine fire · {s.burning.toFixed(1)}
        </div>
      )}
      {s.war && (
        <div className="war-banner" data-testid="war">
          <Swords size={18} />
          <strong>
            {s.war.defend ? 'Defend' : 'Take'} {s.war.name}
          </strong>
          <span>
            {s.war.wave ? 'Wave ' + s.war.wave + '/' + s.war.waves : 'Get ready'} · {s.war.left} left
          </span>
        </div>
      )}
      {!s.war && s.raid && (
        <div className="war-banner raid">
          <Swords size={18} />
          <strong>{s.raid.name} is under attack</strong>
          <span>{s.raid.left}s</span>
        </div>
      )}
      {s.spraying > 0 && (
        <div className="spray-bar" aria-label="Spraying">
          <i style={{ width: s.spraying * 100 + '%' }} />
        </div>
      )}
      {(s.jetpack || s.canopy || s.altitude > 4) && (
        <div className="altitude ink">
          <b>{s.altitude}</b> m
          <small>{s.canopy ? 'Parachute' : s.jetpack ? 'Space up · Z down · F drop' : ''}</small>
        </div>
      )}
      {s.contest && <Contest contest={s.contest} />}
    </>
  );
}

const arrows = { up: ArrowUp, down: ArrowDown, left: ArrowLeft, right: ArrowRight };
function Contest({ contest: c }: { contest: NonNullable<HudSnapshot['street']['contest']> }) {
  // The HUD refreshes ten times a second. Glide between snapshots so the arrows run smoothly.
  const lane = useRef<HTMLDivElement>(null),
    clock = useRef({ time: c.time, at: 0 });
  useEffect(() => {
    clock.current = { time: c.time, at: performance.now() };
  }, [c.time]);
  useEffect(() => {
    let id = 0;
    const draw = () => {
      const t = clock.current.time + Math.min(0.25, (performance.now() - clock.current.at) / 1000);
      for (const el of lane.current?.querySelectorAll<HTMLElement>('[data-at]') ?? [])
        el.style.transform = `translateX(${(+el.dataset.at! - t) * 210}px)`;
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className="contest" data-testid="contest">
      <div className="contest-score">
        <span>
          Nurislam <b>{c.score}</b>
        </span>
        <em className={'call' + c.call}>{['', 'Miss', 'Good', 'Perfect'][c.call]}</em>
        <span>
          Rival <b>{c.rival}</b>
        </span>
      </div>
      <div className="lane" ref={lane}>
        <div className="target" />
        {c.notes.map((n) => {
          const Icon = arrows[n.dir];
          return (
            <div key={n.at} data-at={n.at} className={'note done' + n.done}>
              <Icon strokeWidth={3.4} />
            </div>
          );
        })}
      </div>
      <small>WASD or arrows when the arrow is in the ring · F leaves</small>
    </div>
  );
}

export function ShopPanel({
  hud,
  onBuy,
  onClose,
}: {
  hud: HudSnapshot;
  onBuy: (id: string) => void;
  onClose: () => void;
}) {
  const menu = hud.street.menu!;
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const items = menu.items;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const step = { ArrowDown: 1, KeyS: 1, ArrowUp: -1, KeyW: -1 }[e.code];
      if (step) setAt((i) => (i + step + items.length) % items.length);
      else if (e.code === 'Enter' || e.code === 'Space') {
        if (!e.repeat) onBuy(items[at].id);
      } else if (e.code === 'Escape' || (e.code === 'KeyE' && !e.repeat) || e.code === 'KeyF') onClose();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  return (
    <div className="shop" role="dialog" aria-label={menu.title} data-testid="shop">
      <header>
        <h2>{menu.title}</h2>
        <b>{money(hud.cashKzt)}</b>
        <button type="button" aria-label="Close" onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      <div className="shop-list" ref={list}>
        {items.map((it, i) => (
          <button
            key={it.id}
            type="button"
            data-item={it.id}
            className={i === at ? 'on' : ''}
            aria-disabled={it.disabled}
            onMouseEnter={() => setAt(i)}
            onClick={() => onBuy(it.id)}
          >
            {it.color !== undefined && (
              <i className="swatch" style={{ background: '#' + it.color.toString(16).padStart(6, '0') }} />
            )}
            <span>
              <strong>{it.label}</strong>
              <small>{it.detail}</small>
            </span>
            <em>{it.state ?? (it.price ? money(it.price) : 'Free')}</em>
          </button>
        ))}
      </div>
      <footer>W / S choose · Enter buy · E or Esc leave</footer>
    </div>
  );
}

export function CheatConsole({
  onCheat,
  onClose,
}: {
  onCheat: (code: string) => boolean;
  onClose: () => void;
}) {
  const [text, setText] = useState(''),
    [wrong, setWrong] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <form
      className="console"
      data-testid="cheat-console"
      onSubmit={(e) => {
        e.preventDefault();
        if (onCheat(text)) onClose();
        else setWrong(true);
      }}
    >
      <label htmlFor="cheat">Cheat code</label>
      <input
        id="cheat"
        ref={box}
        value={text}
        autoComplete="off"
        spellCheck={false}
        maxLength={16}
        onChange={(e) => {
          setWrong(false);
          // A layout change can type the console key itself.
          setText(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''));
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.code === 'Escape' || e.code === 'Backquote') {
            e.preventDefault();
            onClose();
          }
        }}
      />
      <button type="submit">Enter</button>
      <small role="status">{wrong ? 'No such code' : 'The full list is in Esc → Крю'}</small>
    </form>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat-row">
      <span>{label}</span>
      <div>
        <i style={{ width: Math.round(value) + '%' }} />
      </div>
      <b>{Math.round(value)}</b>
    </div>
  );
}
// The pause menu is in Russian, the HUD in English.
const RU: Record<string, string> = {
  NAURYZ: 'Здоровье, броня и ₸ 250 000',
  BATYR: 'Всё оружие',
  OQSHEKSIZ: 'Бесконечные патроны, вкл / выкл',
  TYNYSH: 'Полиция не замечает, вкл / выкл',
  BAIQONYR: 'Реактивный ранец',
  PARASHUT: 'Парашют',
  TULPAR: 'Гоночная машина',
  TEMIRAT: 'Мотоцикл',
  QAR: 'Снег',
  JANBYR: 'Дождь',
  TUMAN: 'Туман',
  BORAN: 'Пыльная буря',
  KUN: 'Ясно',
  TUN: 'Ночь',
  TANGERTEN: 'Утро',
  Clear: 'Ясно',
  Rain: 'Дождь',
  Snow: 'Снег',
  Fog: 'Туман',
  'Dust storm': 'Пыльная буря',
};
/** Pause menu page with everything San Andreas keeps under Stats. */
export function CrewPage({ hud, onCheat }: { hud: HudSnapshot; onCheat: (code: string) => boolean }) {
  const s = hud.street;
  const [msg, setMsg] = useState('');
  return (
    <div className="deck crew-page">
      <div>
        <h3>Нурислам</h3>
        <Bar label="Уважение" value={hud.stats.respect} />
        <Bar label="Выносливость" value={hud.stats.stamina} />
        <Bar label="Мускулы" value={hud.stats.muscle} />
        <Bar label="Жир" value={s.fat} />
        <Bar label="Стрельба" value={s.skill} />
        <h3>
          Районы {s.held}/{s.zones}
        </h3>
        <ul className="turf-list">
          {ZONES.map((z) => {
            const crew = CREWS[s.turf[z.id]];
            return (
              <li key={z.id}>
                <i style={{ background: crew.color }} />
                {z.name}
                <span>{crew.name}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div>
        <h3>Город</h3>
        <p>
          Граффити　 {s.tags} / {s.totalTags}
          <br />
          Недвижимость　 {s.owned.length} / {s.totalProperty}
          <br />
          Погода　 {RU[s.weather] ?? s.weather}
        </p>
        <h3>
          Экспорт машин {s.exported.length}/{EXPORTS.length}
        </h3>
        <p className="export-list">
          {EXPORTS.map((id) => (
            <span key={id} className={s.exported.includes(id) ? 'done' : ''}>
              {VEHICLE_SPECS[id].name}
            </span>
          ))}
        </p>
        <h3>Чит-коды</h3>
        <div className="cheat-list">
          {CHEATS.map((c) => (
            <button
              key={c.codes[0]}
              type="button"
              onClick={() => setMsg(onCheat(c.codes[0]) ? c.codes[0] + ' ✓' : 'Не сработало')}
            >
              <b>{c.codes[0]}</b>
              <span>{RU[c.codes[0]] ?? c.about}</span>
            </button>
          ))}
        </div>
        <p role="status">{msg || 'В игре: клавиша ` (над Tab) открывает ввод кода'}</p>
      </div>
    </div>
  );
}
export const spotColor: Record<(typeof SPOTS)[number]['kind'], string> = {
  guns: '#d3453a',
  clothes: '#3f8fe0',
  tuning: '#eb9527',
  export: '#8f70e0',
  contest: '#dd4fab',
  jetpack: '#22b3b3',
  property: '#62ad3d',
};
