import { listSongs, removeSong, saveSong } from './musicLibrary';

export interface Track {
  id: string;
  title: string;
  artist: string;
  genre: string;
  /** Present on songs the player added. */
  own?: { url: string; saved?: number };
}
// Original instrumentals written for this game. No outside recordings or licences.
export const STATION = 'Taraz FM 100.8';
export const playlist: readonly Track[] = [
  { id: 'cruise', title: 'Tole Bi Cruise', artist: STATION, genre: 'G-funk' },
  {
    id: 'steppe',
    title: 'Steppe Riders',
    artist: STATION,
    genre: 'Dombra beats',
  },
  { id: 'drift', title: 'Baluan Drift', artist: STATION, genre: 'Phonk' },
  { id: 'winter', title: 'Winter in Taraz', artist: STATION, genre: 'Lo-fi' },
  { id: 'talas', title: 'Talas Night', artist: STATION, genre: 'Trap' },
  {
    id: 'neon',
    title: 'Neon Zhibek Zholy',
    artist: STATION,
    genre: 'Synthwave',
  },
];

// Songs left beside the portable HTML are picked up without any setup.
const FOLDER = [1, 2, 3, 4].map((n) => 'audio/track' + n + '.mp3');
const PREFS = 'taraz_explorer_radio_v1';

type Status = 'paused' | 'loading' | 'playing' | 'missing' | 'blocked';
export class Radio {
  private readonly audio = new Audio();
  private readonly listeners = new Set<() => void>();
  private readonly station: readonly Track[];
  private own: Track[] = [];
  private index = 0;
  private enabled = true;
  private headphones = true;
  private shuffled = false;
  private preview = false;
  private inCar = false;
  private onFoot = false;
  private level = 0.45;
  private duck = 1;
  private audible = true;
  private inMenu = false;
  private loaded = '';
  private status: Status = 'paused';
  private revision = 0;
  private request = 0;
  private failures = 0;
  private disposed = false;

  constructor(
    private onChange: (label: string, changedTrack: boolean) => void,
    private source: (id: string) => string = (id) => id,
    guests: readonly Track[] = []
  ) {
    this.station = [...guests, ...playlist];
    this.restore();
    this.audio.preload = 'none';
    this.audio.volume = this.level;
    this.audio.onended = () => this.skip(1);
    this.audio.onerror = () => {
      if (this.audio.error && !this.disposed) this.failure('missing');
    };
  }
  private restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS) ?? '{}');
      if (typeof saved.level === 'number' && saved.level >= 0 && saved.level <= 1) this.level = saved.level;
      if (typeof saved.headphones === 'boolean') this.headphones = saved.headphones;
      if (typeof saved.shuffled === 'boolean') this.shuffled = saved.shuffled;
      if (typeof saved.enabled === 'boolean') this.enabled = saved.enabled;
      const at = this.station.findIndex((t) => t.id === saved.track);
      if (at >= 0) this.index = at;
    } catch {
      // Private windows can refuse storage. The defaults are fine.
    }
  }
  private remember() {
    try {
      const { level, headphones, shuffled, enabled } = this;
      localStorage.setItem(
        PREFS,
        JSON.stringify({
          level,
          headphones,
          shuffled,
          enabled,
          track: this.track.id,
        })
      );
    } catch {
      // Same as above.
    }
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  snapshot = () => this.revision;
  get tracks(): readonly Track[] {
    return this.own.length ? [...this.station, ...this.own] : this.station;
  }
  get current() {
    return this.index;
  }
  get state() {
    return this.status;
  }
  get track(): Track {
    return this.tracks[this.index] ?? this.station[0];
  }
  get volume() {
    return this.level;
  }
  get walking() {
    return this.headphones;
  }
  get shuffle() {
    return this.shuffled;
  }
  get on() {
    return this.enabled;
  }
  get label() {
    if (!this.enabled) return 'Radio off';
    if (this.status === 'blocked') return 'Press R to play';
    const { title, artist, genre } = this.track;
    return title + ' — ' + (artist || genre);
  }
  get playing() {
    return this.enabled && (this.status === 'playing' || this.status === 'loading');
  }
  private notify(changedTrack = false) {
    if (this.disposed) return;
    this.revision++;
    this.listeners.forEach((fn) => fn());
    this.onChange(this.label, changedTrack);
  }
  private failure(status: 'blocked' | 'missing') {
    this.request++;
    this.status = status;
    this.loaded = '';
    // Step over one unreadable file instead of ending the broadcast.
    if (status === 'missing' && ++this.failures < this.tracks.length) return this.skip(1);
    this.notify();
  }
  private wanted() {
    if (!this.enabled || !this.audible) return false;
    return this.inMenu ? this.preview : this.inCar || (this.onFoot && this.headphones);
  }
  private refresh(changedTrack = false) {
    const id = ++this.request;
    if (!this.wanted()) {
      this.audio.pause();
      if (this.status === 'playing' || this.status === 'loading') this.status = 'paused';
      this.notify();
      return;
    }
    const track = this.track;
    if (this.loaded !== track.id || this.audio.error) {
      this.audio.pause();
      this.audio.src = track.own?.url ?? this.source(track.id);
      this.loaded = track.id;
    }
    this.status = 'loading';
    this.notify(changedTrack);
    this.audio
      .play()
      .then(() => {
        if (this.request !== id) return;
        this.status = 'playing';
        this.failures = 0;
        this.notify();
      })
      .catch((err: DOMException) => {
        // A newer request aborts this one on purpose.
        if (this.request !== id || err.name === 'AbortError') return;
        this.failure(err.name === 'NotAllowedError' ? 'blocked' : 'missing');
      });
  }
  // Pausing the simulation stops audio unless the radio panel itself is open.
  sync(audible: boolean, inCar: boolean, inMenu: boolean, onFoot = false) {
    if (this.audible === audible && this.inCar === inCar && this.inMenu === inMenu && this.onFoot === onFoot)
      return;
    const before = this.wanted();
    this.audible = audible;
    this.inCar = inCar;
    this.inMenu = inMenu;
    this.onFoot = onFoot;
    // Stepping out of a car must not restart or stutter the song.
    if (before !== this.wanted()) this.refresh(this.wanted() && !inMenu);
  }
  /** A click or key press arrived: retry a song the browser refused to autoplay. */
  gesture() {
    if (this.status === 'blocked') this.refresh(true);
  }
  setPreview(open: boolean) {
    if (this.preview === open || this.disposed) return;
    this.preview = open;
    if (this.inMenu) this.refresh();
  }
  mix(factor: number) {
    const next = Math.min(1, Math.max(0, factor));
    if (Math.abs(next - this.duck) < 0.004) return;
    this.duck = next;
    this.audio.volume = this.level * next;
  }
  toggle() {
    this.enabled = this.status === 'blocked' ? true : !this.enabled;
    this.failures = 0;
    this.remember();
    this.refresh(true);
  }
  select(i: number) {
    const n = this.tracks.length;
    this.index = ((i % n) + n) % n;
    this.enabled = true;
    this.remember();
    this.refresh(true);
    if (!this.wanted()) this.notify(true);
  }
  skip(delta: number) {
    const n = this.tracks.length;
    if (this.shuffled && n > 2) this.select(this.index + 1 + Math.floor(Math.random() * (n - 1)));
    else this.select(this.index + delta);
  }
  setVolume(level: number) {
    this.level = Math.min(1, Math.max(0, level));
    this.audio.volume = this.level * this.duck;
    this.remember();
    this.notify();
  }
  setWalking(on: boolean) {
    this.headphones = on;
    this.remember();
    this.refresh();
  }
  setShuffle(on: boolean) {
    this.shuffled = on;
    this.remember();
    this.notify();
  }

  // ---- Songs added by the player
  /** Load songs kept in this browser and MP3s placed next to the game. */
  async loadOwn() {
    try {
      for (const song of await listSongs()) this.addTrack(song.name, URL.createObjectURL(song.file), song.id);
    } catch {
      // No storage in this browser. Songs still work for the current visit.
    }
    await Promise.all(
      FOLDER.map(
        (file, i) =>
          new Promise<void>((done) => {
            const probe = new Audio();
            probe.preload = 'metadata';
            probe.onloadedmetadata = () => {
              if (!this.disposed) this.addTrack('audio/track' + (i + 1), file);
              done();
            };
            probe.onerror = () => done();
            probe.src = file;
          })
      )
    );
    if (!this.disposed) this.notify();
  }
  private addTrack(name: string, url: string, saved?: number) {
    const clean =
      name
        .replace(/\.[a-z0-9]{2,4}$/i, '')
        .replace(/_/g, ' ')
        .trim() || 'MP3';
    const [artist, ...rest] = clean.split(/\s[-–—]\s/);
    this.own = [
      ...this.own,
      {
        id: 'own:' + url,
        title: rest.length ? rest.join(' - ') : clean,
        artist: rest.length ? artist : 'My music',
        genre: 'MP3',
        own: { url, saved },
      },
    ];
    return this.station.length + this.own.length - 1;
  }
  async attach(files: Iterable<File>) {
    let first = -1,
      kept = true;
    for (const file of files) {
      let saved: number | undefined;
      try {
        saved = await saveSong(file.name, file);
      } catch {
        kept = false;
      }
      if (this.disposed) return kept;
      const at = this.addTrack(file.name, URL.createObjectURL(file), saved);
      if (first < 0) first = at;
    }
    if (first >= 0) this.select(first);
    return kept;
  }
  remove(id: string) {
    const at = this.tracks.findIndex((t) => t.id === id);
    const track = this.tracks[at];
    if (!track?.own) return;
    const current = this.track.id;
    this.own = this.own.filter((t) => t.id !== id);
    if (track.own.saved !== undefined) void removeSong(track.own.saved).catch(() => {});
    if (current === id) {
      this.index = 0;
      this.refresh();
    } else
      this.index = Math.max(
        0,
        this.tracks.findIndex((t) => t.id === current)
      );
    if (track.own.url.startsWith('blob:')) URL.revokeObjectURL(track.own.url);
    this.notify();
  }
  dispose() {
    this.disposed = true;
    this.request++;
    this.listeners.clear();
    this.audio.onended = this.audio.onerror = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    for (const t of this.own) if (t.own?.url.startsWith('blob:')) URL.revokeObjectURL(t.own.url);
    this.own = [];
  }
}
