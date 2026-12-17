import type { Song } from './types';
import { secret } from './store';
import DotYoutube from '../modules/dot-youtube';
import { playlistTracks, watchTracks } from './account';

// ---- YouTube Music and SoundCloud (unofficial, via NewPipeExtractor) ----
const junk = /\b(cover|remix|karaoke|sped up|slowed|reverb|nightcore|8d)\b/i;
const NATIVE = { ytmusic: { prefix: 'ytm:', name: 'YOUTUBE', label: 'YouTube' }, soundcloud: { prefix: 'sc:', name: 'SOUNDCLOUD', label: 'SoundCloud' } };
const searchCache = new Map<string, { at: number; value: { songs: Song[]; notes: string[] } }>();
const withTimeout = <T,>(job: Promise<T>, ms: number, fallback: T) => Promise.race([job, new Promise<T>(resolve => setTimeout(() => resolve(fallback), ms))]);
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

async function jamendoSearch(query: string): Promise<Song[]> {
  if (!query.trim()) return [];
  const clientId = (await secret.get('jamendo_client_id')).trim();
  if (!clientId) return [];
  const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(clientId)}&format=json&limit=20&search=${encodeURIComponent(query)}&audioformat=mp31&include=musicinfo`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Jamendo returned ${response.status}`);
  const data = await response.json();
  return (data?.results ?? []).filter((t: any) => t.audio && t.name).map((t: any): Song => ({
    id: `jamendo:${t.id}`, title: String(t.name), artist: String(t.artist_name || 'Unknown artist'),
    album: String(t.album_name || ''), durationMs: Number(t.duration || 0) * 1000,
    uri: String(t.audio), source: 'JAMENDO', art: t.album_image || t.image || undefined, licenseUrl: t.license_ccurl || undefined,
  }));
}

export type SourceId = 'all' | 'ytmusic' | 'soundcloud' | 'jamendo';

export async function search(query: string, source: SourceId): Promise<{ songs: Song[]; notes: string[] }> {
  const cacheKey = `${source}|${query.trim().toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 45000) return cached.value;
  const want = (id: SourceId) => source === 'all' || source === id;
  const notes: string[] = [];
  const main: Record<NativeId, Song[]> = { ytmusic: [], soundcloud: [] };
  let jamendo: Song[] = [];
  const jobs: Promise<void>[] = [];

  for (const id of ['ytmusic', 'soundcloud'] as const) {
    if (!want(id)) continue;
    if (!query) { if (source === id) notes.push(`Type a song or artist to search ${NATIVE[id].label}.`); continue; }
    // SoundCloud is often much slower, so it gets a few seconds and no more when searching everything.
    const req = withTimeout(native(id, query), id === 'ytmusic' ? 6500 : 5000, [] as Song[]);
    jobs.push(req.then(l => {
      if (typeof l === 'string') notes.push(`${NATIVE[id].label} failed: ${l}`);
      else { main[id] = l; if (!l.length) notes.push(`${NATIVE[id].label} returned nothing.`); }
    }));
  }
  if (source === 'all' || source === 'jamendo') {
    jobs.push(withTimeout(jamendoSearch(query).catch(() => []), 5000, [] as Song[]).then(items => { jamendo = items; if (!items.length && source === 'jamendo') notes.push('Add a Jamendo Client ID in Settings to enable this licensed independent-music catalog.'); }));
  }
  await Promise.all(jobs);
  const songs = [...main.ytmusic, ...main.soundcloud, ...jamendo];
  if (!query && source === 'all' && !songs.length) notes.push('Type a song or artist to search.');
  const value = { songs, notes };
  searchCache.set(cacheKey, { at: Date.now(), value });
  if (searchCache.size > 80) searchCache.delete(searchCache.keys().next().value!);
  return value;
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
    try { return await playlistTracks(c.browseId, c.art ?? '', c.kind === 'albums' ? c.title : ''); }
    catch (e: any) { return String(e?.message ?? e).slice(0, 180); }
  }
  if (!DotYoutube?.tracks) return 'the native module is missing from this APK';
  try {
    return (await DotYoutube.tracks(c.url)).map((t): Song => ({
      id: 'ytm:' + t.url, title: t.title, artist: t.artist.replace(/ - Topic$/, '') || c.artist, album: c.kind === 'albums' ? c.title : '',
      durationMs: t.durationMs, uri: t.url, source: 'YOUTUBE', art: t.art || c.art,
    }));
  } catch (e: any) { return String(e?.message ?? e).slice(0, 180); }
}
