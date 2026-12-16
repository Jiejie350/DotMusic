import type { Song } from './types';

// Public catalog/artwork metadata only. This does not resolve or proxy audio streams.
const enc = encodeURIComponent;
const cache = new Map<string, string>();
const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function json(url: string, headers?: Record<string, string>): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    return response.ok ? await response.json() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/** iTunes Search API: public catalog lookup used only to improve artwork/metadata. */
export async function itunesArtwork(song: Song): Promise<string> {
  const key = `${norm(song.title)}|${norm(song.artist)}`;
  if (cache.has(key)) return cache.get(key)!;
  const term = `${song.title} ${song.artist}`.trim();
  const data = await json(`https://itunes.apple.com/search?media=music&entity=song&limit=8&term=${enc(term)}`);
  const results: any[] = data?.results ?? [];
  const title = norm(song.title), artist = norm(song.artist);
  const best = results.find(r => norm(r.trackName ?? '') === title && (!artist || norm(r.artistName ?? '').includes(artist)))
    ?? results.find(r => norm(r.trackName ?? '').includes(title));
  const art = String(best?.artworkUrl100 ?? '').replace(/\/100x100bb\./, '/600x600bb/');
  if (art) cache.set(key, art);
  return art;
}

/** MusicBrainz release lookup + Cover Art Archive fallback. Rate-limited to one request at a time. */
let mbQueue: Promise<void> = Promise.resolve();
async function musicBrainzCover(song: Song): Promise<string> {
  const task = mbQueue.then(() => lookupMusicBrainz(song));
  mbQueue = task.then(
    () => new Promise<void>(resolve => setTimeout(resolve, 1100)),
    () => new Promise<void>(resolve => setTimeout(resolve, 1100)),
  );
  return task;
}

async function lookupMusicBrainz(song: Song): Promise<string> {
  const query = `recording:"${song.title.replace(/["\\]/g, '')}" AND artist:"${song.artist.replace(/["\\]/g, '')}"`;
  const data = await json(`https://musicbrainz.org/ws/2/recording/?query=${enc(query)}&fmt=json&limit=3`, {
    'User-Agent': 'DotMusic/1.1 (https://github.com/)'
  });
  const release = data?.recordings?.find((r: any) => r.releases?.length)?.releases?.[0];
  const id = release?.id;
  if (!id) return '';
  const cover = await json(`https://coverartarchive.org/release/${id}`);
  const image = cover?.images?.find((i: any) => i.front)?.thumbnails?.large
    ?? cover?.images?.find((i: any) => i.front)?.image;
  return typeof image === 'string' ? image : '';
}

export async function enrichSong(song: Song): Promise<Song> {
  if (song.art) return song;
  const itunes = await itunesArtwork(song);
  if (itunes) return { ...song, art: itunes };
  const cover = await musicBrainzCover(song);
  return cover ? { ...song, art: cover } : song;
}

export async function enrichSongs(songs: Song[]): Promise<Song[]> {
  // Keep external lookups modest; preserve original order and never fail the search.
  const out = [...songs];
  for (let start = 0; start < Math.min(songs.length, 12); start += 3) {
    const batch = songs.slice(start, start + 3);
    const resolved = await Promise.all(batch.map(async song => {
      if (song.art) return song;
      try { return await enrichSong(song); } catch { return song; }
    }));
    resolved.forEach((song, offset) => { out[start + offset] = song; });
  }
  return out;
}
