import type { Song } from './types';
import DotYoutube from '../modules/dot-youtube';
import { authTracks, watchTracks } from './account';

// ---- YouTube Music and SoundCloud (unofficial, via NewPipeExtractor) ----
const junk = /\b(cover|remix|karaoke|sped up|slowed|reverb|nightcore|8d)\b/i;
const NATIVE = { ytmusic: { prefix: 'ytm:', name: 'YT MUSIC', label: 'YouTube Music' }, soundcloud: { prefix: 'sc:', name: 'SOUNDCLOUD', label: 'SoundCloud' } };
type NativeId = keyof typeof NATIVE;

/** Songs on success, otherwise the reason it failed. */
export async function native(id: NativeId, query: string): Promise<Song[] | string> {
  if (!DotYoutube) return 'the native module is missing from this APK';
  if (!query) return [];
  try {
    const hits = await DotYoutube.search(id, query);
    const wantsJunk = junk.test(query);
    const rank = (t: string) => (!wantsJunk && junk.test(t) ? 1 : 0);
    return hits
      .sort((a, b) => rank(a.title) - rank(b.title))
      .map((t): Song => ({
        id: NATIVE[id].prefix + t.url, title: t.title, artist: t.artist.replace(/ - Topic$/, ''), album: '',
        durationMs: t.durationMs, uri: t.url, source: NATIVE[id].name, art: t.art || undefined,
      }));
  } catch (e: any) { return String(e?.message ?? e).slice(0, 180); }
}

export type SourceId = 'all' | 'ytmusic' | 'soundcloud';

export async function search(query: string, source: SourceId): Promise<{ songs: Song[]; notes: string[] }> {
  const want = (id: SourceId) => source === 'all' || source === id;
  const notes: string[] = [];
  const main: Record<NativeId, Song[]> = { ytmusic: [], soundcloud: [] };
  const jobs: Promise<void>[] = [];

  for (const id of ['ytmusic', 'soundcloud'] as const) {
    if (!want(id)) continue;
    if (!query) { if (source === id) notes.push(`Type a song or artist to search ${NATIVE[id].label}.`); continue; }
    // SoundCloud is often much slower, so it gets a few seconds and no more when searching everything.
    const req = id === 'soundcloud' && source === 'all'
      ? Promise.race([native(id, query), new Promise<Song[]>(done => setTimeout(() => done([]), 4000))])
      : native(id, query);
    jobs.push(req.then(l => {
      if (typeof l === 'string') notes.push(`${NATIVE[id].label} failed: ${l}`);
      else { main[id] = l; if (!l.length) notes.push(`${NATIVE[id].label} returned nothing.`); }
    }));
  }
  await Promise.all(jobs);
  const songs = [...main.ytmusic, ...main.soundcloud];
  if (!query && source === 'all' && !songs.length) notes.push('Type a song or artist to search.');
  return { songs, notes: main.ytmusic.length ? [] : notes };
}

// ---- Home page shelves: famous albums and community playlists from YouTube Music ----
export type Collection = { id: string; title: string; artist: string; art?: string; url: string; kind: 'albums' | 'playlists'; browseId?: string; playlistId?: string };
const shelfCache = new Map<string, Collection[]>();

export async function browse(kind: 'albums' | 'playlists', query: string): Promise<Collection[] | string> {
  if (!DotYoutube?.browse) return 'the native module is missing from this APK';
  const key = `${kind}|${query}`;
  const hit = shelfCache.get(key);
  if (hit) return hit;
  try {
    const seen = new Set<string>();
    const out = (await DotYoutube.browse(kind, query))
      .filter(x => x.url && x.title && !seen.has(x.url) && !!seen.add(x.url))
      .map((x): Collection => ({ id: x.url, title: x.title, artist: x.artist.replace(/ - Topic$/, ''), art: x.art || undefined, url: x.url, kind }));
    if (out.length) shelfCache.set(key, out);
    return out;
  } catch (e: any) { return String(e?.message ?? e).slice(0, 180); }
}

export async function collectionTracks(c: Collection): Promise<Song[] | string> {
  // Shelves that came from a signed-in account are read through that account.
  if (c.playlistId) {
    try { return await watchTracks(c.playlistId, c.art ?? ''); }
    catch (e: any) { return String(e?.message ?? e).slice(0, 180); }
  }
  if (c.browseId) {
    try { return await authTracks(c.browseId, c.art ?? '', c.kind === 'albums' ? c.title : ''); }
    catch (e: any) { return String(e?.message ?? e).slice(0, 180); }
  }
  if (!DotYoutube?.tracks) return 'the native module is missing from this APK';
  try {
    return (await DotYoutube.tracks(c.url)).map((t): Song => ({
      id: 'ytm:' + t.url, title: t.title, artist: t.artist.replace(/ - Topic$/, '') || c.artist, album: c.kind === 'albums' ? c.title : '',
      durationMs: t.durationMs, uri: t.url, source: 'YT MUSIC', art: t.art || c.art,
    }));
  } catch (e: any) { return String(e?.message ?? e).slice(0, 180); }
}
