// Songs are files beside the game and are only loaded when somebody listens to them. In the edition
// that is a single page there is nothing beside it, so scripts/offline.mjs packs them into the code.

const packed = (url: string) => url.startsWith('data:');
const unpack = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (ch) => ch.charCodeAt(0));

/** The contents of a song, for decoding. */
export async function bytesOf(url: string): Promise<ArrayBuffer> {
  if (packed(url)) return unpack(url).buffer;
  const answer = await fetch(url);
  if (!answer.ok) throw new Error('No such song: ' + answer.status);
  return answer.arrayBuffer();
}
const blobs = new Map<string, string>();
/** An address for a player. A packed song becomes a Blob, which winds and loops without its base64. */
export function playable(url: string): string {
  if (!packed(url)) return url;
  let blob = blobs.get(url);
  if (!blob) blobs.set(url, (blob = URL.createObjectURL(new Blob([unpack(url)], { type: 'audio/mpeg' }))));
  return blob;
}
