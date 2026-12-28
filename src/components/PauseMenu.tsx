import { memo, useSyncExternalStore, useEffect, useRef, useState } from 'react';
import {
  Play,
  Settings,
  Map,
  Headphones,
  ListChecks,
  ChevronLeft,
  ChevronRight,
  Upload,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  HardDrive,
  Download,
  RotateCcw,
  House,
  Shuffle,
  X,
  Users,
} from 'lucide-react';
import { CrewPage } from './StreetLife';
import type { HudSnapshot } from '../game/types';
import type { Radio } from '../game/radio';
import type { Choice, Level } from '../game/render/quality';
import { ITEMS, type Item } from '../game/render/settings';
import portrait from './cover.webp?url';
import lights from './lights.webp?url';
import station from './station.webp?url';
import winter from './winter.webp?url';
import './pause.css';

type Props = {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onOpenMap: () => void;
  onOpenMissions: () => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onSave: () => boolean;
  onLoad: () => boolean;
  radio: Radio;
  onCheat: (code: string) => boolean;
  graphics: () => { choice: Choice; level: Level };
  /** The graphics card that draws the game. */
  card: { name: string; builtIn: boolean; windows: boolean };
  onGraphics: (choice: Choice) => void;
  setting: (id: Item) => string;
  onSetting: (id: Item, value: string) => void;
  onBenchmark: () => void;
};
const LEVELS: Record<Choice, string> = {
  auto: 'Авто',
  low: 'Низкая',
  medium: 'Средняя',
  high: 'Высокая',
  ultra: 'Ультра',
};
const items = [
  ['missions', 'Задания', ListChecks],
  ['map', 'Карта города', Map],
  ['resume', 'Продолжить', Play],
  ['radio', 'Радио', Headphones],
  ['crew', 'Крю', Users],
  ['settings', 'Параметры', Settings],
] as const;

function Player({ radio, muted, onToggleMute }: Props) {
  useSyncExternalStore(radio.subscribe, radio.snapshot);
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    radio.setPreview(true);
    return () => radio.setPreview(false);
  }, [radio]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.children[radio.current]?.scrollIntoView({ block: 'nearest' });
  }, [radio, radio.current, radio.tracks.length]);
  const number = String(radio.current + 1).padStart(2, '0');
  return (
    <div className="deck" data-testid="local-radio">
      <div>
        <h3>
          В эфире · {number} / {String(radio.tracks.length).padStart(2, '0')}
        </h3>
        <div className="on-air">
          <span className={'equaliser' + (radio.state === 'playing' ? ' live' : '')} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <div>
            <strong data-testid="radio-title">{radio.track.title}</strong>
            <small>
              {radio.track.artist} · {radio.track.genre}
            </small>
          </div>
        </div>
        <div className="transport">
          <button aria-label="Previous track" onClick={() => radio.skip(-1)}>
            <SkipBack />
          </button>
          <button
            className="accent-btn"
            aria-label={radio.playing ? 'Pause' : 'Play'}
            onClick={() => radio.toggle()}
          >
            {radio.playing ? <Pause /> : <Play />}
          </button>
          <button aria-label="Next track" onClick={() => radio.skip(1)}>
            <SkipForward />
          </button>
        </div>
        <label>
          <Volume2 />
          <input
            aria-label="Radio volume"
            type="range"
            min="0"
            max="1"
            step=".01"
            value={radio.volume}
            onChange={(e) => radio.setVolume(+e.target.value)}
          />
          {Math.round(radio.volume * 100)}%
        </label>
        <button
          className="switch"
          role="switch"
          aria-checked={radio.walking}
          onClick={() => radio.setWalking(!radio.walking)}
        >
          <Headphones />
          Играть и пешком, в наушниках <b />
        </button>
        <button
          className="switch"
          role="switch"
          aria-checked={radio.shuffle}
          onClick={() => radio.setShuffle(!radio.shuffle)}
        >
          <Shuffle />
          Вперемешку <b />
        </button>
        {muted && <button onClick={onToggleMute}>Включить звук</button>}
        <p role="status">
          {note ||
            (radio.state === 'blocked'
              ? 'Нажми Play для запуска.'
              : 'В игре: R — вкл / выкл, J — вперёд, K — назад.')}
        </p>
      </div>
      <div>
        <h3>Плейлист</h3>
        <div className="songs" ref={list}>
          {radio.tracks.map((track, i) => (
            <div key={track.id} className="song">
              <button aria-pressed={radio.current === i} onClick={() => radio.select(i)}>
                <span>
                  {track.title}
                  <small>{track.own ? track.artist : track.genre}</small>
                </span>
              </button>
              {track.own?.saved !== undefined && (
                <button
                  className="drop"
                  aria-label={'Удалить ' + track.title}
                  onClick={() => radio.remove(track.id)}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
        <button onClick={() => input.current?.click()}>
          <Upload size={16} />
          Добавить свои MP3
        </button>
        <input
          ref={input}
          hidden
          multiple
          type="file"
          data-testid="own-mp3"
          accept="audio/*,.mp3,.m4a,.ogg,.wav"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (!files.length) return;
            void radio
              .attach(files)
              .then((kept) =>
                setNote(
                  kept
                    ? 'Добавлено. Песни сохранятся в этом браузере.'
                    : 'Добавлено до закрытия вкладки: браузер не даёт сохранить файл.'
                )
              );
          }}
        />
      </div>
    </div>
  );
}

function Options(p: Props) {
  const { hud } = p;
  const [msg, report] = useState('');
  const [confirm, ask] = useState<null | 'restart' | 'title'>(null);
  const [picture, setPicture] = useState(p.graphics);
  return (
    <div className="deck">
      <div>
        <h3>Игра</h3>
        <button onClick={p.onToggleMute}>
          {p.muted ? <VolumeX /> : <Volume2 />}Звук {p.muted ? 'выключен' : 'включён'}
        </button>
        <button onClick={() => report(p.onSave() ? 'Прогресс сохранён' : 'Не удалось сохранить')}>
          <HardDrive />
          Сохранить прогресс
        </button>
        <button onClick={() => report(p.onLoad() ? 'Прогресс загружен' : 'Сохранение недоступно')}>
          <Download />
          Загрузить прогресс
        </button>
        {confirm ? (
          <>
            <p>Выйти из текущей игры? Несохранённый прогресс будет потерян.</p>
            <button onClick={confirm === 'title' ? p.onTitle : p.onRestart}>Да, выйти</button>
            <button onClick={() => ask(null)}>Отмена</button>
          </>
        ) : (
          <>
            <button onClick={() => ask('restart')}>
              <RotateCcw />
              Начать заново
            </button>
            <button onClick={() => ask('title')}>
              <House />
              Главное меню
            </button>
          </>
        )}
        <p role="status">{msg}</p>
        <h3>Графика</h3>
        <div className="levels" role="group" aria-label="Качество графики">
          {(Object.keys(LEVELS) as Choice[]).map((choice) => (
            <button
              key={choice}
              data-testid={'gfx-' + choice}
              aria-pressed={picture.choice === choice}
              onClick={() => {
                p.onGraphics(choice);
                setPicture(p.graphics());
              }}
            >
              {LEVELS[choice]}
            </button>
          ))}
        </div>
        <p>
          Сейчас: {LEVELS[picture.level].toLowerCase()}. «Авто» подбирает качество под видеокарту и снижает его, если
          игра тормозит.
        </p>
        {p.card.name && (
          <p data-testid="gfx-card">
            Видеокарта: {p.card.name}.
            {p.card.builtIn && p.card.windows && (
              <>
                {' '}
                Это слабая встроенная карта. Если в ноутбуке есть вторая, включите её для браузера: Параметры Windows →
                Система → Дисплей → Графика → ваш браузер → Параметры → Высокая производительность. Потом закройте все
                окна браузера и откройте игру снова.
              </>
            )}
          </p>
        )}
        <details className="fine-print" data-testid="gfx-details">
          <summary>Подробные настройки</summary>
          {ITEMS.map(({ id, label, choices }) => (
            <label key={id}>
              <span>{label}</span>
              <select
                data-testid={'gfx-item-' + id}
                value={p.setting(id)}
                onChange={(e) => {
                  p.onSetting(id, e.target.value);
                  setPicture({ ...p.graphics() });
                }}
              >
                <option value="">Как в наборе</option>
                {choices.map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button
            onClick={() => {
              for (const { id } of ITEMS) if (p.setting(id)) p.onSetting(id, '');
              setPicture({ ...p.graphics() });
            }}
          >
            Сбросить
          </button>
          <p>F3 в игре показывает кадры в секунду, время процессора и видеокарты и память.</p>
          <button data-testid="btn-bench" onClick={p.onBenchmark}>
            Замер скорости
          </button>
          <p>Девять сцен за полторы минуты: поток, погоня, аварии, взрывы. Потом таблица с кадрами в секунду. Прогресс сохранится.</p>
        </details>
      </div>
      <div>
        <h3>Статистика</h3>
        <p>
          Задания　 {hud.missionsCompleted} / {hud.totalMissions}
          <br />
          Коллекция　 {hud.collectiblesFound} / {hud.totalCollectibles}
          <br />
          Трюки　 {hud.stuntsLanded}
          <br />
          Подработки　 {hud.sideJobsCompleted}
          <br />
          Победы в бою　 {hud.combat.kills}
        </p>
        <h3>Управление</h3>
        <p>
          WASD　 Движение
          <br />
          F　 Войти или выйти
          <br />
          M　 Карта　 N　 Задания
          <br />
          E　 Взаимодействие　 Y　 Стиль боя
          <br />
          Q　 Удар　 H　 Сильный удар
          <br />
          L　 Прицелиться　 B　 Блок
          <br />
          C　 Камера　 U　 Скрыть HUD
          <br />
          V　 Звук　 Esc　 Пауза
          <br />
          Z　 Сесть　 G　 Позвать друга
          <br />
          R　 Радио　 J / K　 Трек вперёд / назад
          <br />
          T　 Подработка　 X　 Гидравлика
          <br />
          1–7, Tab　 Оружие　 ПКМ　 Прицел　 ЛКМ　 Огонь
          <br />
          `　 Чит-код
        </p>
      </div>
    </div>
  );
}

// Use a single clip for all posters. Only image opacity changes while the
// simulation sleeps. Keyboard navigation leaves the animation clock intact.
const posters = [portrait, lights, station, winter];
/** Fetches the posters in a quiet moment, so the first pause does not wait for them. */
export const fetchPosters = () => posters.forEach((src) => (new Image().src = src));
const PauseGallery = memo(function PauseGallery() {
  return (
    <div className="panorama">
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        <defs>
          <clipPath id="taraz-panels" clipPathUnits="objectBoundingBox">
            <polygon points="0,.09 .234,.04 .283,.95 .06,.88" />
            <polygon points=".241,.04 .5,0 .489,.98 .29,.96" />
            <polygon points=".507,.018 .645,.03 .606,.96 .496,1" />
            <polygon points=".652,.035 1,.075 .963,.90 .613,.95" />
          </clipPath>
        </defs>
      </svg>
      <div className="pause-gallery" aria-hidden="true">
        {posters.map((src, index) => (
          <img
            key={index}
            src={src}
            alt=""
            draggable={false}
            decoding="sync"
            onLoad={(event) => {
              void event.currentTarget.decode().catch(() => {});
            }}
            className="poster"
          />
        ))}
      </div>
      <div className="pause-logo">
        TARAZ<strong>EXPLORER</strong>
        <small>ROAD TO TARAZ</small>
      </div>
    </div>
  );
});

export function PauseModal(p: Props) {
  const [selected, select] = useState(2);
  const [page, setPage] = useState<'radio' | 'settings' | 'crew' | null>(null);
  const { hud } = p;
  const move = (n: number) => select((i) => (i + n + items.length) % items.length);
  const open = (i: number) => {
    const action = items[i][0];
    if (action === 'resume') p.onResume();
    else if (action === 'missions') p.onOpenMissions();
    else if (action === 'map') p.onOpenMap();
    else setPage(action);
  };
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (page) {
        if (e.code === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          setPage(null);
        }
        return;
      }
      if (['ArrowLeft', 'KeyA'].includes(e.code)) move(-1);
      else if (['ArrowRight', 'KeyD'].includes(e.code)) move(1);
      else if (['Enter', 'Space'].includes(e.code)) {
        if (e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return;
        if (!e.repeat) open(selected);
      } else return;
      e.preventDefault();
      if (e.target instanceof HTMLButtonElement) e.target.blur();
    };
    window.addEventListener('keydown', handle, true);
    return () => window.removeEventListener('keydown', handle, true);
  });
  return (
    <div className="interlude" role="dialog" aria-modal="true" aria-label="Пауза" data-testid="pause-modal">
      <header>
        <span>
          <i />
          Пауза
        </span>
        <span>
          {hud.timeOfDayLabel}　<b>{hud.cashKzt.toLocaleString('ru-RU')} ₸</b>
        </span>
      </header>
      {!page ? (
        <>
          <PauseGallery />
          <nav aria-label="Действия">
            <button aria-label="Влево" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            {items.map(([id, label, Icon], i) => (
              <button
                key={id}
                data-testid={'pause-btn-' + id}
                className="tab-tile"
                aria-label={label}
                aria-current={selected === i}
                onClick={() => open(i)}
                onMouseMove={(e) => {
                  if (e.movementX || e.movementY) select(i);
                }}
                onFocus={() => select(i)}
              >
                <Icon fill={id === 'resume' ? 'currentColor' : 'none'} />
              </button>
            ))}
            <button aria-label="Вправо" onClick={() => move(1)}>
              <ChevronRight />
            </button>
          </nav>
          <h2 aria-live="polite">{items[selected][1]}</h2>
          <footer>
            <span>←　→　Выбрать</span>
            <span>Enter　Открыть</span>
            <span>Esc　В игру</span>
          </footer>
        </>
      ) : (
        <section>
          <div className="panel-head">
            <h2>{page === 'radio' ? 'Радио' : page === 'crew' ? 'Крю' : 'Параметры'}</h2>
            <button onClick={() => setPage(null)}>
              Назад <X size={18} />
            </button>
          </div>
          {page === 'radio' ? (
            <Player {...p} />
          ) : page === 'crew' ? (
            <CrewPage hud={hud} onCheat={p.onCheat} />
          ) : (
            <Options {...p} />
          )}
        </section>
      )}
    </div>
  );
}
