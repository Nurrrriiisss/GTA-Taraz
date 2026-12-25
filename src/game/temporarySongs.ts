import type { Track } from './radio';

// PLACEHOLDER MUSIC, for private play-testing only. These are commercial recordings.
// `npm run release` builds the game without them. To put your own songs here, drop
// MP3 files into src/game/music/temporary and edit this list. Entries without a file
// are skipped, so deleting the folder is also enough to remove them all.
const list =
  import.meta.env.MODE === 'release'
    ? []
    : [
        {
          id: 'los_santos',
          title: 'Welcome To Los Santos',
          artist: 'Oh No',
          genre: 'Hip-hop',
        },
        {
          id: 'true_love',
          title: 'True Love',
          artist: 'Kanye West & XXXTENTACION',
          genre: 'Hip-hop',
        },
        { id: 'my_eyes', title: 'MY EYES', artist: 'Travis Scott', genre: 'Hip-hop' },
        {
          id: 'no_church',
          title: 'No Church In The Wild',
          artist: 'JAY-Z & Kanye West',
          genre: 'Hip-hop',
        },
        {
          id: 'fuck_love',
          title: 'Fuck Love',
          artist: 'XXXTENTACION ft. Trippie Redd',
          genre: 'Hip-hop',
        },
      ];
const files: Record<string, string> =
  import.meta.env.MODE === 'release'
    ? {}
    : import.meta.glob<string>('./music/temporary/*.mp3', {
        query: '?inline',
        import: 'default',
        eager: true,
      });
const path = (id: string) => './music/temporary/' + id + '.mp3';

export const temporarySongs: readonly Track[] = list.filter((t) => files[path(t.id)]);
const urls = new Map<string, string>();
export function temporaryUrl(id: string) {
  const data = files[path(id)];
  if (!data) return undefined;
  let url = urls.get(id);
  if (!url) {
    const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), (ch) => ch.charCodeAt(0));
    url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
    urls.set(id, url);
  }
  return url;
}
