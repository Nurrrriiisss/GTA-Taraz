import type { CardState } from '../game/render/card';

/** What the player sees while the browser has no graphics card for the game. */
export function CardNotice({ state }: { state: CardState }) {
  if (state === 'back')
    return (
      <p role="status" data-testid="card-back" className="card-back">
        The picture is back, one quality level lower. Картинка вернулась, качество на ступень ниже.
      </p>
    );
  const gone = state === 'gone';
  return (
    <div role="alertdialog" aria-label="Graphics card" data-testid={'card-' + state} className="no-webgl card-away">
      <h1>{gone ? 'THE PICTURE DID NOT COME BACK' : 'ONE MOMENT'}</h1>
      <p>
        {gone
          ? 'The browser has lost the graphics card. Your progress is saved. Restart the game: it will use a lower quality level.'
          : 'The graphics card has restarted. The game is paused and brings the picture back.'}
      </p>
      <p>
        {gone
          ? 'Браузер потерял видеокарту. Прогресс сохранён. Перезапустите игру: она начнёт с качеством на ступень ниже.'
          : 'Видеокарта перезапустилась. Игра на паузе и возвращает картинку.'}
      </p>
      {gone && (
        <button type="button" autoFocus data-testid="btn-card-restart" onClick={() => window.location.reload()}>
          Restart · Перезапустить
        </button>
      )}
    </div>
  );
}

/** For the title screen on Windows, when the game was given the weak card inside the processor. */
export function CardHint({ name }: { name: string }) {
  return (
    <details className="card-hint" data-testid="card-hint">
      <summary>
        Drawing with <b>{name}</b>, the weaker kind of card. Does your laptop have a second one?
      </summary>
      <ol>
        <li>Open Windows Settings → System → Display → Graphics.</li>
        <li>Choose your browser. If it is missing, add it as a desktop app.</li>
        <li>Options → High performance → Save.</li>
        <li>Close every window of the browser and open the game again.</li>
      </ol>
    </details>
  );
}
