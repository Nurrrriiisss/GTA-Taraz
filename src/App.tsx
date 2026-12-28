import { useCallback, useEffect, useRef, useState } from 'react';
import { CardHint, CardNotice } from './components/CardNotice';
import { GameHud } from './components/GameHud';
import { fetchPosters, GameOverModal, MissionDispatchModal, PauseModal } from './components/GameModals';
import { IntroOverlay } from './components/IntroOverlay';
import { TarazSatelliteMap } from './components/TarazSatelliteMap';
import { TitleScreen } from './components/TitleScreen';
import { CheatConsole, ShopPanel } from './components/StreetLife';
import { TouchControls, useTouchScreen } from './components/TouchControls';
import type { CardState } from './game/render/card';
import { TarazWorldEngine } from './game/TarazWorldEngine';
import type { GamePhase, HudSnapshot } from './game/types';
import { buildHudSnapshot, createInitialSimState, hasSavedProgress } from './game/vehiclePhysics';

function getInitialPhase(): GamePhase {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
  }
  return 'title';
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TarazWorldEngine | null>(null);

  const [initialPhase] = useState<GamePhase>(getInitialPhase);
  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(createInitialSimState(initialPhase)));
  const [cleanView, setCleanView] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [broken, setBroken] = useState(false);
  const [card, setCard] = useState<CardState | null>(null);
  const [weakCard, setWeakCard] = useState('');
  const [consoleOpen, setConsoleOpen] = useState(false);
  const touch = useTouchScreen();

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuota);
    };
  }, []);

  // Mount Three.js WebGL World Engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const loader = document.getElementById('loader');
    let engine: TarazWorldEngine;
    try {
      engine = new TarazWorldEngine(container, initialPhase, (snap) => {
        setHud(snap);
      });
    } catch (err) {
      console.error(err);
      container.replaceChildren();
      loader?.remove();
      setBroken(true);
      return;
    }
    // The loading screen stays until the first picture is there.
    void engine.ready.then(() => {
      loader?.remove();
      setTimeout(fetchPosters, 4000);
    });
    engineRef.current = engine;
    let fading = 0;
    engine.onCard = (state) => {
      clearTimeout(fading);
      // Nothing to wait for any more, should it happen while the game is still loading.
      if (state === 'gone') loader?.remove();
      setCard(state);
      if (state === 'back') fading = window.setTimeout(() => setCard(null), 7000);
    };
    const own = engine.card();
    if (own.builtIn && own.windows) setWeakCard(own.name);
    if (import.meta.env.DEV) (window as unknown as { __taraz?: TarazWorldEngine }).__taraz = engine;

    return () => {
      clearTimeout(fading);
      engine.dispose();
      engineRef.current = null;
    };
  }, [initialPhase]);

  useEffect(() => {
    engineRef.current?.setMapOpen((mapOpen || missionsOpen) && hud.phase === 'playing');
  }, [mapOpen, missionsOpen, hud.phase]);

  const handleStart = useCallback(() => {
    engineRef.current?.startIntro();
  }, []);

  const handleContinue = useCallback(() => {
    engineRef.current?.continueGame();
  }, []);

  const handleKeepRoaming = useCallback(() => {
    engineRef.current?.keepRoaming();
  }, []);

  const handleHoldKey = useCallback((code: string, down: boolean) => {
    engineRef.current?.holdKey(code, down);
  }, []);

  const handleNextSong = useCallback(() => {
    engineRef.current?.radio.skip(1);
  }, []);

  const handleSkipIntro = useCallback(() => {
    engineRef.current?.skipIntro();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPhase('playing');
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.setPhase('paused');
  }, []);

  const handleRestart = useCallback(() => {
    setMapOpen(false);
    setMissionsOpen(false);
    engineRef.current?.restartGame(true);
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setMapOpen(false);
    setMissionsOpen(false);
    setCleanView(false);
    engineRef.current?.restartGame(false);
  }, []);

  const handleToggleMute = useCallback(() => {
    if (!engineRef.current) return;
    setMuted(engineRef.current.toggleMute());
  }, []);

  const handleStartMission = useCallback((missionId: string) => {
    engineRef.current?.triggerMission(missionId);
  }, []);

  const handleCancelMission = useCallback(() => {
    engineRef.current?.cancelMission();
  }, []);

  const handleSetWaypoint = useCallback((label: string, x: number, z: number) => {
    engineRef.current?.setCustomWaypoint(label, x, z);
  }, []);

  const handlePlayerAction = useCallback(
    (
      action:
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
        | 'weapon'
    ) => {
      engineRef.current?.triggerPlayerAction(action);
    },
    []
  );

  const handleBuy = useCallback((id: string) => engineRef.current?.buyItem(id), []);
  const handleCloseShop = useCallback(() => engineRef.current?.closeShop(), []);
  const handleCheat = useCallback((code: string) => engineRef.current?.cheat(code) ?? false, []);
  const shopOpen = hud.phase === 'playing' && !!hud.street.menu;

  const handleSaveGame = useCallback(() => {
    return engineRef.current?.saveGame() ?? false;
  }, []);

  const handleLoadGame = useCallback(() => {
    return engineRef.current?.loadGame() ?? false;
  }, []);

  // Global keyboard shortcuts for shell transitions & drawers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (
        (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) &&
        e.code !== 'Escape'
      ) {
        return;
      }

      if (hud.phase === 'title') {
        if (e.target instanceof HTMLButtonElement) return;
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          if (hasSavedProgress()) handleContinue();
          else handleStart();
        }
        return;
      }

      if (hud.phase === 'intro') {
        if (e.code === 'KeyV' && !e.repeat) handleToggleMute();
        if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') {
          e.preventDefault();
          handleSkipIntro();
        }
        return;
      }

      if (e.code === 'Escape' && !shopOpen) {
        if (mapOpen) {
          setMapOpen(false);
          return;
        }
        if (missionsOpen) {
          setMissionsOpen(false);
          return;
        }
        if (hud.phase === 'playing') {
          handlePause();
        } else if (hud.phase === 'paused') {
          handleResume();
        }
        return;
      }

      // The counter handles its own keys.
      if (shopOpen) return;
      if (hud.phase === 'playing') {
        if (e.code === 'Backquote' && !mapOpen && !missionsOpen) {
          e.preventDefault();
          engineRef.current?.dropKeys();
          setConsoleOpen(true);
        } else if (e.code === 'KeyP') {
          setMapOpen(false);
          setMissionsOpen(false);
          handlePause();
        } else if (e.code === 'KeyM') {
          setMissionsOpen(false);
          setMapOpen((prev) => !prev);
        } else if (e.code === 'KeyN') {
          setMapOpen(false);
          setMissionsOpen((prev) => !prev);
        } else if (e.code === 'KeyU' && !mapOpen && !missionsOpen) {
          setCleanView((v) => !v);
        } else if (e.code === 'KeyV') {
          handleToggleMute();
        }
      } else if (hud.phase === 'paused') {
        if (e.code === 'KeyP') handleResume();
        else if (e.code === 'KeyV') handleToggleMute();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hud.phase,
    mapOpen,
    missionsOpen,
    shopOpen,
    handlePause,
    handleResume,
    handleStart,
    handleContinue,
    handleSkipIntro,
    handleToggleMute,
  ]);

  if (broken)
    return (
      <main className="no-webgl" role="alert">
        <h1>TARAZ EXPLORER</h1>
        <p>This browser could not start 3D graphics (WebGL 2).</p>
        <p>
          Update the browser, turn on hardware acceleration in its settings, then reload. Браузер не смог
          запустить 3D. Обновите его, включите аппаратное ускорение и перезагрузите страницу.
        </p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </main>
    );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0d1117]">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Isolated 3D WebGL Canvas Container */}
      <div ref={mountRef} data-testid="taraz-canvas-container" className="w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen hasSave={hasSavedProgress()} onStart={handleStart} onContinue={handleContinue} />
      )}
      {hud.phase === 'title' && weakCard && <CardHint name={weakCard} />}
      {card && <CardNotice state={card} />}

      {hud.phase === 'intro' && (
        <IntroOverlay clock={engineRef.current!.introTime} onSkip={handleSkipIntro} />
      )}

      {hud.phase === 'playing' && (!cleanView || hud.respawnBanner) && (
        <GameHud
          hud={hud}
          onOpenMap={() => {
            setMissionsOpen(false);
            setMapOpen(true);
          }}
          onCancelMission={handleCancelMission}
          onPlayerAction={handlePlayerAction}
        />
      )}

      {shopOpen && !mapOpen && <ShopPanel hud={hud} onBuy={handleBuy} onClose={handleCloseShop} />}
      {consoleOpen && hud.phase === 'playing' && (
        <CheatConsole onCheat={handleCheat} onClose={() => setConsoleOpen(false)} />
      )}

      {touch && !shopOpen && hud.phase === 'playing' && !mapOpen && !missionsOpen && !hud.respawnBanner && (
        <TouchControls
          hud={hud}
          hold={handleHoldKey}
          onAction={handlePlayerAction}
          onPause={handlePause}
          onNextSong={handleNextSong}
        />
      )}

      {hud.phase === 'paused' && (
        <PauseModal
          hud={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenMap={() => {
            handleResume();
            setMissionsOpen(false);
            setMapOpen(true);
          }}
          onOpenMissions={() => {
            handleResume();
            setMapOpen(false);
            setMissionsOpen(true);
          }}
          radio={engineRef.current!.radio}
          graphics={() => engineRef.current!.graphics()}
          card={engineRef.current!.card()}
          onGraphics={(choice) => engineRef.current!.setGraphics(choice)}
          setting={(id) => engineRef.current!.setting(id)}
          onSetting={(id, value) => engineRef.current!.setSetting(id, value)}
          onBenchmark={() => engineRef.current!.startBenchmark()}
          onResume={handleResume}
          onRestart={handleRestart}
          onTitle={handleReturnToTitle}
          onSave={handleSaveGame}
          onLoad={handleLoadGame}
          onCheat={handleCheat}
        />
      )}

      {hud.phase === 'gameover' && (
        <GameOverModal
          hud={hud}
          onKeepRoaming={handleKeepRoaming}
          onPlayAgain={handleRestart}
          onTitle={handleReturnToTitle}
        />
      )}

      {mapOpen && hud.phase === 'playing' && (
        <TarazSatelliteMap
          onClearWaypoint={() => engineRef.current?.clearCustomWaypoint()}
          hud={hud}
          onClose={() => setMapOpen(false)}
          onSetWaypoint={handleSetWaypoint}
        />
      )}

      {missionsOpen && hud.phase === 'playing' && (
        <MissionDispatchModal
          hud={hud}
          onClose={() => setMissionsOpen(false)}
          onStartMission={handleStartMission}
        />
      )}
    </main>
  );
}
