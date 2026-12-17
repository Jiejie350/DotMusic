import { kv, prefs } from './store';
import type { Song } from './types';
import { enrichSongs } from './enrichment';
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

const enc = encodeURIComponent;

async function j(url: string): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    return r.ok ? await r.json() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

// ---- Jamendo: free licensed music, needs your own free Client ID ----
export async function jamendo(query: string): Promise<Song[]> {
  const id = (await kv.get('jm_client')).trim();
  if (!id) return [];
  const q = query ? `&search=${enc(query)}` : '&order=popularity_week';
  const r = await j(`https://api.jamendo.com/v3.0/tracks/?client_id=${id}&format=json&limit=25&audioformat=mp32${q}`);
  return (r?.results ?? [])
    .filter((t: any) => t.audio)
    .map((t: any): Song => ({
      id: 'jamendo:' + t.id, title: t.name, artist: t.artist_name ?? '', album: t.album_name ?? '',
      durationMs: (t.duration ?? 0) * 1000, uri: t.audio, source: 'JAMENDO', art: t.image,
    }));
}

// ---- Funkwhale: public federated music servers (instance URL required) ----
export async function funkwhale(query: string): Promise<Song[]> {
  const base = (await kv.get('fw_url')).trim().replace(/\/+$/, '');
  if (!base) return [];
  const url = `${base}/api/v1/tracks/?page_size=25${query ? `&q=${enc(query)}` : '&ordering=-creation_date'}`;
  const r = await j(url);
  const tracks = Array.isArray(r?.results) ? r.results : [];
  return tracks.filter((t: any) => t.is_playable !== false && (t.listen_url || t.uploads?.some((u: any) => u.listen_url)))
    .map((t: any): Song => {
      const listen = t.listen_url || t.uploads?.find((u: any) => u.listen_url)?.listen_url;
      const artist = typeof t.artist === 'string' ? t.artist : t.artist?.name ?? t.album?.artist?.name ?? '';
      const album = typeof t.album === 'string' ? t.album : t.album?.title ?? '';
      const cover = t.cover?.urls?.medium_square_crop || t.cover?.urls?.original || t.album?.cover?.urls?.medium_square_crop || '';
      return {
        id: 'funkwhale:' + (t.id ?? t.uuid ?? listen), title: t.title ?? t.name ?? 'Unknown title', artist,
        album, durationMs: Math.round((t.duration ?? 0) * 1000),
        uri: /^https?:\/\//i.test(listen) ? listen : `${base}${listen.startsWith('/') ? '' : '/'}${listen}`,
        source: 'FUNKWHALE', art: cover ? (/^https?:\/\//i.test(cover) ? cover : `${base}${cover.startsWith('/') ? '' : '/'}${cover}`) : undefined,
      };
    });
}

// ---- Search across everything ----
export type SourceId = 'all' | 'ytmusic' | 'soundcloud' | 'jamendo' | 'funkwhale';

const mix = (lists: Song[][]) => {
  const out: Song[] = [];
  for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
};

export async function search(query: string, source: SourceId): Promise<{ songs: Song[]; notes: string[] }> {
  const want = (id: SourceId) => source === 'all' || source === id;
  const notes: string[] = [];
  const lists: Song[][] = [[], []];
  const main: Record<NativeId, Song[]> = { ytmusic: [], soundcloud: [] };
  const jobs: Promise<void>[] = [];

  for (const id of ['ytmusic', 'soundcloud'] as const) {
    if (!want(id)) continue;
    if (!query) { if (source === id) notes.push(`Type a song or artist to search ${NATIVE[id].label}.`); continue; }
    jobs.push(native(id, query).then(l => {
      if (typeof l === 'string') notes.push(`${NATIVE[id].label} failed: ${l}`);
      else { main[id] = l; if (!l.length) notes.push(`${NATIVE[id].label} returned nothing.`); }
    }));
  }
  if (want('jamendo')) {
    jobs.push((async () => {
      if (!(await kv.get('jm_client')).trim()) { if (source === 'jamendo') notes.push('Add a Jamendo Client ID in Settings.'); return; }
      lists[0] = await jamendo(query);
      if (!lists[0].length) notes.push('Jamendo returned nothing.');
    })());
  }
  if (want('funkwhale')) {
    jobs.push((async () => {
      if (!(await kv.get('fw_url')).trim()) { if (source === 'funkwhale') notes.push('Add a public Funkwhale instance URL in Settings.'); return; }
      lists[1] = await funkwhale(query);
      if (!lists[1].length) notes.push('Funkwhale returned no playable tracks.');
    })());
  }
  await Promise.all(jobs);
  const songs = mix(lists);
  // Artist identification runs independently from the artwork preference.
  // The catalog lookup only changes display metadata; original audio URLs remain intact.
  // YouTube Music first, then SoundCloud, then the smaller catalogs.
  const found = main.ytmusic.length + main.soundcloud.length + songs.length;
  if (!query && source === 'all' && !found) notes.push('Type a song or artist to search.');
  return { songs: [...main.ytmusic, ...main.soundcloud, ...await enrichSongs(songs, prefs.artworkLookup)], notes: main.ytmusic.length ? [] : notes };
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
