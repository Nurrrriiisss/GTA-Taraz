import { playable } from './music/unpack';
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
        query: '?url',
        import: 'default',
        eager: true,
      });
const path = (id: string) => './music/temporary/' + id + '.mp3';

export const temporarySongs: readonly Track[] = list.filter((t) => files[path(t.id)]);
export function temporaryUrl(id: string) {
  const url = files[path(id)];
  return url ? playable(url) : undefined;
}
