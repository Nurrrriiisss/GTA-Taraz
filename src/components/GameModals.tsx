import { CheckCircle2, ShieldAlert, Trophy, X } from 'lucide-react';
import { TARAZ_MISSIONS } from '../game/tarazMapData';
import type { HudSnapshot } from '../game/types';
export { fetchPosters, PauseModal } from './PauseMenu';

interface MissionDispatchModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onStartMission: (missionId: string) => void;
}

export function MissionDispatchModal({ hud, onClose, onStartMission }: MissionDispatchModalProps) {
  return (
    <div
      role="dialog"
      aria-label="Taraz Street Mission Dispatch"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#06090e]/80 p-4"
    >
      <div className="w-full max-w-xl rounded-lg border border-cyan-400/50 bg-[#10161f] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#16202c] border-b border-slate-700">
          <div>
            <div className="text-[10px] font-display uppercase tracking-widest text-cyan-300">
              Taraz City Dispatch
            </div>
            <h2 className="font-display text-lg font-bold uppercase text-[#f7f2e7]">
              Active Street Contracts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Mission Dispatch"
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5 max-h-[70vh] overflow-y-auto">
          {TARAZ_MISSIONS.map((m) => {
            const done = hud.radarMissions.find((rm) => rm.id === m.id)?.completed;
            const isActive = hud.activeMission?.title === m.title;
            return (
              <div
                key={m.id}
                className={`p-3.5 rounded border flex items-center justify-between gap-4 ${
                  done
                    ? 'bg-emerald-950/30 border-emerald-500/40'
                    : isActive
                      ? 'bg-cyan-950/40 border-cyan-400'
                      : 'bg-[#161f2b] border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-sm uppercase text-[#f7f2e7]">{m.title}</span>
                    {done && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Cleared
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">{m.subtitle}</p>
                  <div className="flex items-center gap-3 mt-1.5 text-[11px] font-mono-num text-slate-400">
                    <span>{m.district}</span>
                    <span className="text-[#4ade80] font-bold">+₸ {m.rewardKzt.toLocaleString()}</span>
                    <span>{m.timeLimitSec}s</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onStartMission(m.id);
                    onClose();
                  }}
                  className="shrink-0 px-3.5 py-2 rounded bg-[#d4a84f] hover:bg-[#e5bc65] text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  {isActive ? 'Restart' : done ? 'Replay' : 'Accept'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  hud: HudSnapshot;
  onKeepRoaming: () => void;
  onPlayAgain: () => void;
  onTitle: () => void;
}

export function GameOverModal({ hud, onKeepRoaming, onPlayAgain, onTitle }: GameOverModalProps) {
  const isVictory = hud.outcome === 'victory';
  const heading = isVictory
    ? 'Taraz Silk Road Legend'
    : hud.outcome === 'busted'
      ? 'Detained by Politsiya'
      : 'Vehicle Wrecked';

  return (
    <div
      role="dialog"
      aria-label={heading}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#06090e]/85 p-4"
    >
      <div className="w-full max-w-md rounded-lg border border-[#d4a84f]/65 bg-[#10161f] p-6 shadow-2xl text-center">
        <div className="mx-auto w-12 h-12 rounded-full bg-slate-800 border border-[#d4a84f]/50 flex items-center justify-center mb-3">
          {isVictory ? (
            <Trophy className="w-6 h-6 text-[#e9c878]" />
          ) : (
            <ShieldAlert className="w-6 h-6 text-rose-400" />
          )}
        </div>

        <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-[#f7f2e7]">{heading}</h2>
        <p className="text-xs text-slate-400 mt-1">
          {isVictory
            ? 'You conquered every contract across Tole Bi Avenue and the Talas River.'
            : 'Your run across the streets of Taraz came to an abrupt halt.'}
        </p>

        <div className="grid grid-cols-3 gap-2 my-5">
          <div className="p-2.5 rounded bg-[#161f2b] border border-slate-700">
            <div className="text-[10px] font-display uppercase text-slate-400">Cash</div>
            <div className="font-mono-num text-sm font-bold text-[#4ade80] mt-0.5">
              ₸ {hud.cashKzt.toLocaleString()}
            </div>
          </div>
          <div className="p-2.5 rounded bg-[#161f2b] border border-slate-700">
            <div className="text-[10px] font-display uppercase text-slate-400">Missions</div>
            <div className="font-mono-num text-sm font-bold text-cyan-300 mt-0.5">
              {hud.missionsCompleted}/{hud.totalMissions}
            </div>
          </div>
          <div className="p-2.5 rounded bg-[#161f2b] border border-slate-700">
            <div className="text-[10px] font-display uppercase text-slate-400">Score</div>
            <div className="font-mono-num text-sm font-bold text-[#e9c878] mt-0.5">
              {hud.score.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-start="true"
            data-testid="btn-roam"
            autoFocus
            onClick={onKeepRoaming}
            className="w-full py-2.5 px-4 rounded bg-[#d4a84f] hover:bg-[#e5bc65] text-slate-950 font-display font-bold uppercase tracking-wider cursor-pointer"
          >
            Keep exploring Taraz
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="w-full py-2 px-4 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-display text-sm uppercase tracking-wider cursor-pointer"
          >
            Start over
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2 px-4 rounded bg-transparent hover:bg-slate-800 text-slate-400 hover:text-slate-200 font-display text-sm uppercase tracking-wider cursor-pointer"
          >
            Main Title
          </button>
        </div>
      </div>
    </div>
  );
}
