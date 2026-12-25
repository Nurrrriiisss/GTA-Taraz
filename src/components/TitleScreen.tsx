import { useState } from 'react';
import { ChevronRight } from 'lucide-react';

export function TitleScreen({
  hasSave,
  onStart,
  onContinue,
}: {
  hasSave: boolean;
  onStart: () => void;
  onContinue: () => void;
}) {
  const [asking, ask] = useState(false);
  return (
    <div data-testid="title-screen" className="front">
      <main className="cover-menu">
        <div className="cover-top">
          <span className="crest">✦</span> Jambyl region <i /> Kazakhstan
        </div>
        <h1 aria-label="Taraz Explorer">
          <span>TARAZ</span>
          <strong>EXPLORER</strong>
        </h1>
        <div className="cover-sub">
          <b />
          Road to Taraz
          <b />
        </div>
        <div className="launch">
          {hasSave && (
            <button data-start="true" data-testid="btn-continue" onClick={onContinue}>
              <span>Continue</span>
              <ChevronRight size={27} />
            </button>
          )}
          <button
            data-start={hasSave ? undefined : 'true'}
            data-testid="btn-start"
            onClick={() => (hasSave && !asking ? ask(true) : onStart())}
          >
            <span>{asking ? 'Yes, new story' : 'Start story'}</span>
            <ChevronRight size={27} />
          </button>
          {asking && (
            <p role="status">
              A new story replaces your saved progress at the first milestone.{' '}
              <button type="button" className="plain" onClick={() => ask(false)}>
                Keep my save
              </button>
            </p>
          )}
        </div>
      </main>
      <div className="cover-legend">
        <span>In game</span>
        <span>
          <kbd>Esc</kbd> Pause
        </span>
        <span>
          <kbd>C</kbd> Camera
        </span>
        <span>
          <kbd>R</kbd> Radio
        </span>
        <span>
          <kbd>M</kbd> City guide
        </span>
      </div>
      <div className="cover-mark">
        <i />
        42°54′ N &nbsp; 71°23′ E
      </div>
    </div>
  );
}
