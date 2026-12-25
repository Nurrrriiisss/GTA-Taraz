// The Taraz FM recordings travel inside the game file. Nothing has to be attached,
// downloaded or streamed. Rebuild them with scripts/music/songs.py.
import cruise from './music/cruise.mp3?inline';
import talas from './music/talas.mp3?inline';
import steppe from './music/steppe.mp3?inline';
import winter from './music/winter.mp3?inline';
import neon from './music/neon.mp3?inline';
import drift from './music/drift.mp3?inline';

const packed: Record<string, string> = { cruise, talas, steppe, winter, neon, drift };
const urls = new Map<string, string>();
// Unpack a song on first play. A Blob seeks and loops without re-reading base64.
export function songUrl(id: string) {
  let url = urls.get(id);
  if (!url) {
    const data = packed[id];
    const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), (ch) => ch.charCodeAt(0));
    url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
    urls.set(id, url);
  }
  return url;
}
