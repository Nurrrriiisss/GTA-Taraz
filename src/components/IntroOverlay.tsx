import { useLayoutEffect, useRef } from 'react';
import { FastForward } from 'lucide-react';
import {
  INTRO_LENGTH,
  ARRIVAL_START,
  FOLLOW_SHOT,
  SUNRISE,
  STEP_OUT,
  TRAIN_STOP,
  SNAPSHOT,
  STEPPE,
} from '../game/introTiming';
import { ease } from './reelArt';
import { drawRailJourney } from './railJourney';
import './intro.css';

type Props = { clock: () => number; onSkip: () => void };

export function IntroOverlay({ clock, onSkip }: Props) {
  const reel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = reel.current!;
    const canvas = root.querySelector('canvas')!;
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
    const caps = Array.from(root.querySelectorAll<HTMLElement>('[data-cue]')).map((el) => {
      const [start, end, fade] = el.dataset.cue!.split(' ').map(Number);
      return { el, start, end, fade };
    });
    let frame = 0;
    const resize = () => {
      const scale = Math.min(1.5, window.devicePixelRatio, 1920 / root.clientWidth, 1440 / root.clientHeight);
      canvas.width = Math.max(1, Math.round(root.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(root.clientHeight * scale));
    };
    const draw = () => {
      const t = clock();
      if (t < ARRIVAL_START + 0.24) drawRailJourney(ctx, t, canvas.width, canvas.height);
      canvas.style.opacity = String(1 - ease((t - ARRIVAL_START) / 0.24));
      root.style.setProperty('--black', String(1 - ease(t / 0.7)));
      root.style.setProperty('--bar', String(1 - ease((t - FOLLOW_SHOT) / 1.32)));
      root.style.setProperty('--route', String(ease((t - 8.02) / 1.26)));
      root.style.setProperty('--destination', String(ease((t - 9.05) / 0.33)));
      root.style.setProperty('--played', String(t / INTRO_LENGTH));
      for (const { el, start, end, fade } of caps) {
        const k = ease((t - start) / fade);
        el.style.opacity = String(k * ease((end - t) / fade));
        el.style.transform = 'translateY(' + (1 - k) * 12 + 'px)';
      }
      if (t < INTRO_LENGTH) frame = requestAnimationFrame(draw);
    };
    resize();
    draw();
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [clock]);

  return (
    <div ref={reel} className="reel" data-testid="intro-overlay">
      <canvas aria-hidden="true" />
      <div className="departure-caption" data-cue=".3 2.92 .39">
        ASTANA, KAZAKHSTAN <span>— DEPARTURE</span>
      </div>
      <div className="road-line" data-cue="3.02 4.83 .16">
        <b>Nurislam</b>Ready to go home, Dimash?
      </div>
      <div className="road-line" data-cue="4.84 6.78 .16">
        <b>Dimash</b>Our train’s here. Taraz is waiting.
      </div>
      <div className="road-route" data-cue="7.94 12.82 .3">
        <span>Astana</span>
        <i />
        <span>Taraz</span>
      </div>
      <div className="road-title" data-cue={`${SUNRISE + 0.12} ${STEPPE - 0.19} .32`}>
        <strong>
          ROAD TO <em>TARAZ</em>
        </strong>
        <span>Featuring Nurislam &amp; Dimash</span>
      </div>
      <div className="road-line" data-cue="19.34 21.73 .22">
        <b>Dimash</b>What do you miss most about home?
      </div>
      <div className="road-line" data-cue="21.87 24.06 .22">
        <b>Nurislam</b>Wait till the sun comes up.
      </div>
      <div className="road-line" data-cue={`${SNAPSHOT + 0.28} ${SNAPSHOT + 2.74} .18`}>
        <b>Dimash</b>Okay, I get it now.
      </div>
      <div className="arrival-caption" data-cue={`${ARRIVAL_START + 0.14} ${TRAIN_STOP + 0.06} .24`}>
        ТАРАЗ <span>· PLATFORM 1</span>
      </div>
      <div className="road-line" data-cue={`${STEP_OUT + 0.08} ${FOLLOW_SHOT} .2`}>
        <b>Nurislam</b>We’re home, Dimash.
      </div>
      <div className="reel-progress" />
      <button type="button" data-testid="skip-intro" onClick={onSkip}>
        SKIP INTRO <FastForward size={15} />
      </button>
    </div>
  );
}
