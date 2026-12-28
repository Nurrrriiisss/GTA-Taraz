// The recordings of Taraz FM. Rebuild them with scripts/music/songs.py.
import cruise from './music/cruise.mp3?url';
import drift from './music/drift.mp3?url';
import neon from './music/neon.mp3?url';
import steppe from './music/steppe.mp3?url';
import talas from './music/talas.mp3?url';
import { playable } from './music/unpack';
import winter from './music/winter.mp3?url';

const songs: Record<string, string> = { cruise, talas, steppe, winter, neon, drift };
export const songUrl = (id: string) => playable(songs[id]);
