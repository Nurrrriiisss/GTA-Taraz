import { CarFront, ShieldCheck, Siren } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import { AmmoLine, WeaponIcon } from './StreetLife';

function Glove() {
  return (
    <svg viewBox="0 0 72 72" aria-hidden="true">
      <g stroke="#121620" strokeWidth="3.6" strokeLinejoin="round" strokeLinecap="round">
        <path d="M19 46L18 31Q13 22 22 15L36 8Q43 5 49 10L59 21Q65 27 60 36L48 53Z" fill="#fff2cc" />
        <path
          d="M21 32Q28 21 34 28L35 35L46 29Q53 26 56 30L59 38L46 53L23 49L12 38Q8 32 14 29Z"
          fill="#f6b457"
        />
        <path d="M31 15L37 21M40 11L46 17M49 17L54 23M20 36L25 40L33 39" fill="none" />
        <path d="M19 46L50 52L46 66L15 59Z" fill="#57d0bf" />
        <path d="M25 54L39 57" fill="none" />
      </g>
    </svg>
  );
}
export function Status({ hud, hp, armor }: { hud: HudSnapshot; hp: number; armor: number }) {
  const f = hud.combat;
  const p = hud.police;
  const cooling = p.probation > 0;
  const urgent = p.arrest > 0 || p.aim > 0;
  const progress = cooling
    ? 1 - p.probation / 6
    : p.arrest || (p.aim ? 1 - p.aim : p.searching ? p.escape : 0);
  const label = cooling
    ? 'Stay clear · ' + Math.ceil(p.probation) + 's'
    : p.arrest
      ? hud.inVehicle
        ? 'Door arrest'
        : 'Arresting'
      : p.aim
        ? 'Taking aim'
        : p.searching
          ? 'Searching'
          : p.status;
  return (
    <div className="vitals">
      <div className="instrument">
        <div
          className={'action-stamp ' + (hud.isPunching ? 'strike' : '')}
          data-testid="hud-weapon"
          aria-label={
            hud.street.weapon !== 'fists' && (!hud.inVehicle || hud.street.aiming)
              ? hud.street.weaponName
              : hud.inVehicle
                ? 'Driving'
                : f.guard
                  ? 'Guard'
                  : 'Unarmed'
          }
        >
          {hud.street.weapon !== 'fists' && (!hud.inVehicle || hud.street.aiming) ? (
            <WeaponIcon id={hud.street.weapon} />
          ) : hud.inVehicle ? (
            <CarFront strokeWidth={2.3} />
          ) : f.guard ? (
            <ShieldCheck strokeWidth={2.3} />
          ) : (
            <Glove />
          )}
        </div>
        <div className="readouts">
          <div className="time ink">{hud.timeOfDayLabel}</div>
          <div
            data-testid="hud-armor"
            className="meter armor"
            aria-label={'Armor ' + Math.round(armor) + '%'}
          >
            <i style={{ width: armor + '%' }} />
          </div>
          <div
            className="meter health"
            aria-label={(hud.inVehicle ? 'Chassis ' : 'Health ') + Math.round(hp) + '%'}
          >
            <i style={{ width: hp + '%' }} />
          </div>
        </div>
      </div>
      <AmmoLine hud={hud} />
      <div data-testid="hud-cash" className="ink balance">
        ₸ {hud.cashKzt.toLocaleString('en-US')}
      </div>
      <div
        className={'pursuit ink' + (cooling || p.searching ? ' fading' : '')}
        aria-label={cooling ? 'Wanted level suspended' : 'Wanted level ' + hud.wantedLevel}
      >
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className={Math.max(hud.wantedLevel, p.suspended) >= i ? 'on' : ''}>
            ★
          </span>
        ))}
      </div>
      {(hud.wantedLevel > 0 || cooling) && (
        <div
          data-testid="police-status"
          className={'patrol-hud ' + (urgent ? 'warning' : p.searching || cooling ? 'searching' : '')}
        >
          <div>
            <Siren size={15} />
            {label}
          </div>
          {(urgent || p.searching || cooling) && (
            <div className="patrol-progress">
              <i style={{ width: progress * 100 + '%' }} />
            </div>
          )}
        </div>
      )}
      {p.checkpoint > 0 && (
        <div data-testid="roadblock" className="block-alert">
          <i aria-hidden="true" />
          Roadblock · {p.checkpoint} m
        </div>
      )}
      {f.hurt > 0 && <div className="hurt" style={{ opacity: f.hurt * 2.45 }} />}
    </div>
  );
}

export function FightKeys({
  hud,
  onAction,
}: {
  hud: HudSnapshot;
  onAction: (action: 'hit' | 'heavy' | 'style' | 'weapon') => void;
}) {
  const s = hud.street;
  if (s.jetpack || s.canopy) return null;
  if (s.weapon !== 'fists')
    return (
      <div className="fight-keys">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onAction('hit');
          }}
        >
          <kbd>Q</kbd> {s.weapon === 'spray' ? 'Spray' : 'Fire'}
        </button>
        {s.weapon !== 'spray' && (
          <span className={s.aiming ? 'lit' : ''}>
            <kbd>L</kbd> Lock on
          </span>
        )}
        <button
          type="button"
          data-testid="btn-weapon"
          onClick={(e) => {
            e.currentTarget.blur();
            onAction('weapon');
          }}
        >
          <kbd>Tab</kbd> {s.weaponName}
        </button>
      </div>
    );
  return (
    <div className="fight-keys">
      <button
        type="button"
        data-testid="btn-weapon"
        onClick={(e) => {
          e.currentTarget.blur();
          onAction('weapon');
        }}
      >
        <kbd>Tab</kbd> Weapon
      </button>
      <button
        type="button"
        aria-label="Punch"
        data-testid="btn-punch"
        onClick={(event) => {
          event.currentTarget.blur();
          onAction('hit');
        }}
      >
        <kbd>{hud.nearbyVehiclePrompt ? 'Q' : 'F'}</kbd> Punch
      </button>
      <button
        type="button"
        data-testid="btn-heavy"
        onClick={(e) => {
          e.currentTarget.blur();
          onAction('heavy');
        }}
      >
        <kbd>H</kbd> {hud.combat.heavy}
      </button>
      <button
        type="button"
        title="Change fighting style"
        data-testid="btn-style"
        onClick={(e) => {
          e.currentTarget.blur();
          onAction('style');
        }}
      >
        <kbd>Y</kbd> {hud.combat.style}
      </button>
      <span className={hud.combat.assisted ? 'lit' : ''}>
        <kbd>L</kbd> Focus
      </span>
      <span className={hud.combat.guard ? 'lit' : ''}>
        <kbd>{hud.combat.guard ? 'Space' : 'B'}</kbd> {hud.combat.guard ? 'Dodge' : 'Guard'}
      </span>
    </div>
  );
}
