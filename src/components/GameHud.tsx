import { Status, FightKeys } from './StreetHud';
import { Coins, MessageCircle, Radio, Users, X, Zap } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import { StreetOverlay } from './StreetLife';
import { RadarMinimap } from './RadarMinimap';

export type PlayerHudAction =
  | 'jump'
  | 'sit'
  | 'interact'
  | 'squad'
  | 'radio'
  | 'sidejob'
  | 'hydraulics'
  | 'hit'
  | 'style'
  | 'heavy'
  | 'weapon';

interface GameHudProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
  onCancelMission: () => void;
  onPlayerAction: (action: PlayerHudAction) => void;
}

export function GameHud({ hud, onOpenMap, onCancelMission, onPlayerAction }: GameHudProps) {
  const hpPct = hud.inVehicle
    ? Math.max(0, Math.min(100, (hud.vehicleHp / Math.max(1, hud.vehicleMaxHp)) * 100))
    : Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100));
  const armorPct = Math.max(0, Math.min(100, (hud.playerArmor / Math.max(1, hud.playerMaxArmor)) * 100));

  return (
    <div
      data-testid="game-hud"
      className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 md:p-5"
    >
      <StreetOverlay hud={hud} />
      {/* Top Perimeter Bar */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left: Unboxed Stats & Active Mission / Side-Job */}
        <div className="flex flex-col gap-1.5 max-w-[270px] sm:max-w-xs min-w-0">
          <>
            <div className="token-tag" data-testid="hud-tokens">
              <Coins size={16} /> {hud.collectiblesFound}/{hud.totalCollectibles} <span>Silk tokens</span>
            </div>
            {hud.activeMission ? (
              <div className="pointer-events-auto px-3 py-2 rounded bg-[#090b10]/88 border-[2.5px] border-[#090b10] border-l-4 border-l-cyan-400 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-sa uppercase tracking-wider text-cyan-300 font-bold">
                    {hud.activeMission.title}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-xs font-bold text-amber-300">
                      {Math.ceil(hud.activeMission.timeRemaining)}s
                    </span>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onCancelMission();
                      }}
                      aria-label="Cancel active mission"
                      className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-xs text-slate-100 mt-0.5">{hud.activeMission.objectiveText}</div>
                <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
                  Progress: {hud.activeMission.progressLabel}
                </div>
              </div>
            ) : hud.sideJob ? (
              <div className="px-3 py-2 rounded bg-[#090b10]/88 border-[2.5px] border-[#090b10] border-l-4 border-l-emerald-400 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-sa uppercase tracking-wider text-emerald-300 font-bold">
                    {hud.sideJob.kind.toUpperCase()} ·{' '}
                    {hud.sideJob.kind === 'race'
                      ? 'PLACE ' + (hud.sideJob.place ?? 1) + '/3'
                      : hud.sideJob.stage.toUpperCase()}
                  </span>
                  <span className="font-mono-num text-xs font-bold text-amber-300">
                    {Math.ceil(hud.sideJob.timeRemaining)}s
                  </span>
                </div>
                <div className="text-xs text-slate-100 mt-0.5">
                  Target: <strong className="text-emerald-200">{hud.sideJob.targetLabel}</strong>
                </div>
                <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
                  {hud.sideJob.totalCheckpoints
                    ? `Checkpoint ${hud.sideJob.completedCount}/${hud.sideJob.totalCheckpoints}`
                    : `Completed: ${hud.sideJob.completedCount}`}{' '}
                  · [T] End
                </div>
              </div>
            ) : (
              <div className="text-xs sm:text-[13px] font-sa tracking-wide text-slate-100 sa-stroke-sm">
                {hud.nearbyMissionPrompt ? (
                  <span className="text-amber-300 font-bold">{hud.nearbyMissionPrompt}</span>
                ) : (
                  <span>
                    MISSIONS{' '}
                    <strong className="text-[#fbbf24]">
                      {hud.missionsCompleted}/{hud.totalMissions}
                    </strong>{' '}
                    · [N] DISPATCH
                  </span>
                )}
              </div>
            )}
          </>
          {hud.squadNames.length > 0 && (
            <div
              data-testid="hud-squad"
              className="inline-flex items-center gap-1.5 text-xs font-sa tracking-wide text-emerald-300 sa-stroke-sm"
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>SQUAD: {hud.squadNames.join(', ')}</span>
            </div>
          )}
        </div>

        {/* Top-Center: Radio Banner OR Non-Blocking Street Toast */}
        {hud.radioBannerTimer > 0 ? (
          <div
            data-testid="radio-banner"
            className="hidden sm:flex items-center gap-2 px-4 py-1.5 rounded bg-[#090b10]/90 border-2 border-[#fbbf24]/80 text-xs font-sa font-bold uppercase tracking-wider text-amber-300 shadow-xl"
          >
            <Radio className="w-4 h-4 text-amber-400 animate-pulse" />
            <span className="truncate max-w-[48vw]">{hud.radioStationName}</span>
          </div>
        ) : (
          hud.toastText && (
            <div
              data-testid="toast"
              className="text-[11px] sm:text-sm font-sa tracking-wide text-[#fef08a] sa-stroke-sm max-w-[34vw] md:max-w-md text-center"
            >
              {hud.toastText}
            </div>
          )
        )}

        <Status hud={hud} hp={hpPct} armor={armorPct} />
      </div>
      {/* Dramatic Silk Road RECOVERING / DETAINED & STUNT BONUS Center Overlays */}
      {hud.respawnBanner && (
        <div
          data-testid="respawn-banner"
          className="fixed inset-x-0 top-1/2 -translate-y-1/2 z-30 pointer-events-none bg-[#05070b]/82 border-y border-slate-600/70 py-5 text-center shadow-2xl"
        >
          <div
            className={`font-sa text-5xl sm:text-7xl font-bold uppercase tracking-[0.18em] sa-stroke ${
              hud.respawnBanner.kind === 'busted' ? 'text-sky-400' : 'text-rose-500'
            }`}
          >
            {hud.respawnBanner.kind === 'busted' ? 'DETAINED' : 'RECOVERING'}
          </div>
          <div className="text-xs sm:text-sm font-semibold text-slate-200 mt-1 tracking-wide">
            {hud.respawnBanner.subtitle}
          </div>
        </div>
      )}

      {!hud.respawnBanner && hud.stuntBanner && (
        <div
          data-testid="stunt-banner"
          className="fixed left-1/2 top-20 -translate-x-1/2 z-20 pointer-events-none px-5 py-2 rounded bg-[#090b10]/90 border-2 border-cyan-400/70 text-center shadow-2xl"
        >
          <div className="font-sa text-base sm:text-lg font-bold uppercase tracking-widest text-cyan-300">
            {hud.stuntBanner.title}
          </div>
          <div className="font-sa text-sm font-bold text-[#22c55e]">
            {hud.stuntBanner.rewardKzt > 0 &&
              '+₸ ' + hud.stuntBanner.rewardKzt.toLocaleString('en-US') + ' · '}
            {hud.stuntBanner.note ?? '+6 RESPECT'}
          </div>
        </div>
      )}

      {/* Bottom Perimeter Bar */}
      <div className="hud-bottom flex items-end justify-between gap-2 sm:gap-4">
        {/* Bottom-Left: Silk Road Circular Radar & Unboxed Taraz Street Readout */}
        <div className="flex items-end gap-3">
          <RadarMinimap hud={hud} onOpenMap={onOpenMap} />
          <div className="hidden sm:block pb-1">
            <div className="font-sa text-xs uppercase tracking-widest text-[#fbbf24] sa-stroke-sm">
              Taraz · Jambyl Region
            </div>
            <div className="place ink">{hud.streetName}</div>
            {hud.street.zone && (
              <div className="zone-tag ink" data-testid="zone">
                <i style={{ background: hud.street.zone.color }} />
                {hud.street.zone.name} · {hud.street.zone.crew}
              </div>
            )}
            {hud.customWaypoint && !hud.activeMission && !hud.sideJob && (
              <div className="text-xs text-purple-200 sa-stroke-sm">GPS · {hud.customWaypoint.label}</div>
            )}
          </div>
        </div>

        {/* Bottom-Right: Contextual Actions & Unboxed Telemetry */}
        <div className="flex flex-col items-end gap-1.5">
          {hud.inVehicle && hud.canToggleSideJob && hud.sideJobTogglePrompt && (
            <div className="pointer-events-auto flex flex-wrap justify-end items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-sidejob"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPlayerAction('sidejob');
                }}
                className={`px-2.5 py-1 rounded border-2 border-[#090b10] text-[11px] font-sa font-bold uppercase tracking-wider shadow cursor-pointer ${
                  hud.sideJob
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[#090b10]/90 hover:bg-[#1a2330] text-emerald-300'
                }`}
              >
                {hud.sideJobTogglePrompt}
              </button>
            </div>
          )}

          {hud.street.prompt && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-street"
              onClick={(e) => {
                e.currentTarget.blur();
                onPlayerAction('interact');
              }}
              className="pointer-events-auto px-3 py-1 rounded bg-[#ffc64f] hover:bg-[#ffd985] border-2 border-[#090b10] text-slate-950 font-sa text-sm font-bold shadow cursor-pointer"
            >
              {hud.street.prompt}
            </button>
          )}
          {!hud.inVehicle && !hud.street.prompt && (hud.nearbyInteractPrompt || hud.nearbySquadPrompt) && (
            <div className="pointer-events-auto flex flex-wrap justify-end items-center gap-1.5">
              {hud.nearbyInteractPrompt && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-interact"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onPlayerAction('interact');
                  }}
                  className="px-3 py-1 rounded bg-emerald-500 hover:bg-emerald-400 border-2 border-[#090b10] text-slate-950 font-sa text-xs font-bold uppercase tracking-wider shadow cursor-pointer"
                >
                  {hud.nearbyInteractPrompt}
                </button>
              )}
              {hud.nearbySquadPrompt && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-squad"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onPlayerAction('squad');
                  }}
                  className="px-3 py-1 rounded bg-cyan-400 hover:bg-cyan-300 border-2 border-[#090b10] text-slate-950 font-sa text-xs font-bold uppercase tracking-wider shadow cursor-pointer"
                >
                  {hud.nearbySquadPrompt}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            tabIndex={-1}
            className="now-playing"
            data-testid="now-playing"
            title="R: radio on or off · J / K: next or previous song"
            onClick={(e) => {
              e.currentTarget.blur();
              onPlayerAction('radio');
            }}
          >
            <Radio size={14} />
            <span>{hud.radioStationName}</span>
            <kbd>R</kbd>
            <kbd>J</kbd>
          </button>

          {hud.nearbyVehiclePrompt && (
            <div className="px-3 py-1 rounded bg-amber-400 border-2 border-[#090b10] text-slate-950 font-sa text-xs font-bold uppercase tracking-wider shadow">
              {hud.nearbyVehiclePrompt}
            </div>
          )}

          {/* Unboxed Vehicle / On-Foot Speedometer & Nitro Readout */}
          {hud.inVehicle && (
            <div className="flex flex-col items-end min-w-[156px] sm:min-w-[184px] pb-0.5">
              <div className="text-[11px] font-sa uppercase tracking-wider text-amber-300 sa-stroke-sm">
                {hud.vehicleName}
              </div>
              <div className="flex items-baseline justify-end gap-3 mt-0.5">
                <div className="flex items-baseline gap-1">
                  <span
                    data-testid="hud-speed"
                    className="font-sa text-3xl sm:text-4xl font-bold text-white sa-stroke leading-none"
                  >
                    {hud.speedKmh}
                  </span>
                  <span className="font-sa text-xs uppercase text-[#fbbf24] sa-stroke-sm">KM/H</span>
                </div>
                <div className="flex items-baseline gap-1">
                  {hud.isBoosting ? (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-500 border-2 border-[#090b10] text-[10px] font-sa font-bold uppercase text-white">
                      <Zap className="w-2.5 h-2.5" />
                      NOS
                    </span>
                  ) : hud.isDrifting ? (
                    <span className="px-1.5 py-0.5 rounded bg-amber-400 border-2 border-[#090b10] text-[10px] font-sa font-bold uppercase text-slate-950">
                      DRIFT
                    </span>
                  ) : (
                    <span className="font-sa text-[11px] uppercase text-slate-100 sa-stroke-sm">
                      {hud.inVehicle ? 'G' + hud.gear : ''}
                    </span>
                  )}
                </div>
              </div>

              {hud.inVehicle && (
                <div className="w-full mt-1" data-testid="hud-nitro">
                  <div className="flex justify-between text-[10px] font-sa uppercase tracking-wider text-slate-100 sa-stroke-sm mb-0.5">
                    <span>{hud.street.twoWheels ? 'WHEELIE [SHIFT]' : 'NITRO [SHIFT]'}</span>
                    <span className="text-sky-300">{hud.nitroPct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-[#0f172a] border-2 border-[#090b10] overflow-hidden shadow">
                    <div
                      className="h-full transition-[width] duration-100 bg-gradient-to-r from-sky-400 to-amber-300"
                      style={{ width: `${hud.nitroPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          {hud.swimming ? (
            <div className="swim-panel">Талас · WASD Swim &nbsp; Shift · Fast</div>
          ) : (
            !hud.inVehicle &&
            !hud.isSitting &&
            !hud.respawnBanner && <FightKeys hud={hud} onAction={onPlayerAction} />
          )}
        </div>
      </div>

      {/* Bottom-Center Realistic Street / Friend Dialogue Banner */}
      {hud.activeDialogue && (
        <div
          data-testid="npc-dialogue"
          className={`fixed bottom-44 sm:bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md z-20 pointer-events-none rounded border-2 px-4 py-2.5 shadow-xl bg-[#090b10]/94 ${
            hud.activeDialogue.isFriend ? 'border-emerald-400/85' : 'border-[#fbbf24]/75'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-sa uppercase tracking-wider">
            <MessageCircle
              className={`w-3.5 h-3.5 shrink-0 ${
                hud.activeDialogue.isFriend ? 'text-emerald-300' : 'text-[#fbbf24]'
              }`}
            />
            <span className="font-bold text-white">{hud.activeDialogue.speakerName}</span>
            <span className="text-slate-400">·</span>
            <span className={hud.activeDialogue.isFriend ? 'text-emerald-300' : 'text-[#fbbf24]'}>
              {hud.activeDialogue.roleLabel}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-100 mt-1 leading-snug">“{hud.activeDialogue.text}”</p>
        </div>
      )}
    </div>
  );
}
