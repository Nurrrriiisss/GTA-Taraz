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
  CAMPUS,
  PLATFORM,
  TRAIN_REVEAL,
  TABLE,
  NIGHT,
  TUNNEL,
} from '../game/introTiming';
import './intro.css';

type Props = { clock: () => number; onSkip: () => void };
const ease = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};
/** Seconds between which a line is on screen, and how long it takes to fade. */
const cue = (from: number, to: number, fade: number) => `${from} ${to} ${fade}`;

export function IntroOverlay({ clock, onSkip }: Props) {
  const reel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = reel.current!;
    const caps = Array.from(root.querySelectorAll<HTMLElement>('[data-cue]')).map((el) => {
      const [start, end, fade] = el.dataset.cue!.split(' ').map(Number);
      return { el, start, end, fade };
    });
    let frame = 0;
    const draw = () => {
      const t = clock();
      root.style.setProperty('--black', String(1 - ease(t / 0.7)));
      root.style.setProperty('--bar', String(1 - ease((t - FOLLOW_SHOT) / 1.32)));
      root.style.setProperty('--route', String(ease((t - TRAIN_REVEAL - 1.4) / 1.3)));
      root.style.setProperty('--destination', String(ease((t - TRAIN_REVEAL - 2.5) / 0.35)));
      root.style.setProperty('--played', String(t / INTRO_LENGTH));
      for (const { el, start, end, fade } of caps) {
        const k = ease((t - start) / fade);
        el.style.opacity = String(k * ease((end - t) / fade));
        el.style.transform = 'translateY(' + (1 - k) * 12 + 'px)';
      }
      if (t < INTRO_LENGTH) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [clock]);

  return (
    <div ref={reel} className="reel" data-testid="intro-overlay">
      <div className="departure-caption" data-cue={cue(0.4, CAMPUS, 0.35)}>
        ASTANA, KAZAKHSTAN <span>— DEPARTURE</span>
      </div>
      <div className="road-line" data-cue={cue(CAMPUS + 0.3, PLATFORM - 0.05, 0.16)}>
        <b>Nurislam</b>Ready to go home, Dimash?
      </div>
      <div className="road-line" data-cue={cue(PLATFORM + 0.12, TRAIN_REVEAL - 0.1, 0.16)}>
        <b>Dimash</b>Our train’s here. Taraz is waiting.
      </div>
      <div className="road-route" data-cue={cue(TRAIN_REVEAL + 1.3, TABLE - 0.3, 0.3)}>
        <span>Astana</span>
        <i />
        <span>Taraz</span>
      </div>
      <div className="road-title" data-cue={cue(SUNRISE + 0.45, STEPPE - 0.19, 0.4)}>
        <strong>
          ROAD TO <em>TARAZ</em>
        </strong>
        <span>Featuring Nurislam &amp; Dimash</span>
      </div>
      <div className="road-line" data-cue={cue(NIGHT + 0.6, NIGHT + 3, 0.22)}>
        <b>Dimash</b>What do you miss most about home?
      </div>
      <div className="road-line" data-cue={cue(NIGHT + 3.15, TUNNEL - 0.05, 0.22)}>
        <b>Nurislam</b>Wait till the sun comes up.
      </div>
      <div className="road-line" data-cue={cue(SNAPSHOT + 0.5, SNAPSHOT + 3.2, 0.18)}>
        <b>Dimash</b>Okay, I get it now.
      </div>
      <div className="arrival-caption" data-cue={cue(ARRIVAL_START + 0.14, TRAIN_STOP + 0.06, 0.24)}>
        ТАРАЗ <span>· PLATFORM 1</span>
      </div>
      <div className="road-line" data-cue={cue(STEP_OUT + 0.08, FOLLOW_SHOT, 0.2)}>
        <b>Nurislam</b>We’re home, Dimash.
      </div>
      <div className="reel-progress" />
      <button type="button" data-testid="skip-intro" onClick={onSkip}>
        SKIP INTRO <FastForward size={15} />
      </button>
    </div>
  );
}
