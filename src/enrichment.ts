import type { Song } from './types';
import { kv, prefs } from './store';

// Public catalog lookup only: this enriches display metadata and never changes audio URLs.
const enc = encodeURIComponent;
const cache = new Map<string, Song>();
const norm = (v: string) => v.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function json(url: string, headers?: Record<string, string>): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    return response.ok ? await response.json() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

type ITunesTrack = {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  trackTimeMillis?: number;
  artworkUrl100?: string;
};

function artwork600(value?: string): string {
  return String(value ?? '').replace(/\d+x\d+bb\./, '600x600bb.');
}


async function musicBrainzMatch(song: Song): Promise<{ artist: string; album: string; releaseId?: string } | null> {
  const q = `recording:"${song.title.replace(/["\\]/g, ' ')}"${isUnknownArtist(song.artist) ? '' : ` AND artist:"${song.artist.replace(/["\\]/g, ' ')}"`}`;
  const data = await json(`https://musicbrainz.org/ws/2/recording/?query=${enc(q)}&fmt=json&limit=5`, { 'User-Agent': 'DotMusic/1.8 (metadata lookup)' });
  const rows = (data?.recordings ?? []).filter((r: any) => String(r.title ?? '').toLowerCase() === song.title.toLowerCase());
  const row = rows.find((r: any) => isUnknownArtist(song.artist) || (r['artist-credit'] ?? []).some((a: any) => String(a.name ?? '').toLowerCase() === song.artist.toLowerCase())) || rows[0];
  if (!row) return null;
  const artist = (row['artist-credit'] ?? []).map((a: any) => a.name ?? a.artist?.name).filter(Boolean).join(', ');
  const release = row.releases?.[0];
  return { artist: artist || song.artist, album: release?.title || song.album, releaseId: release?.id };
}

export const isUnknownArtist = (a?: string) => !a || /^(<unknown>|unknown|unknown artist)$/i.test(a.trim());

function matchTrack(song: Song, results: ITunesTrack[]): ITunesTrack | undefined {
  const wantedTitle = norm(song.title);
  if (!wantedTitle) return undefined;
  const unknown = isUnknownArtist(song.artist);
  const wantedArtist = unknown ? '' : norm(song.artist);
  const candidates = results
    .filter(r => norm(r.trackName ?? '') === wantedTitle && !!r.artistName)
    .map(r => {
      const duration = Number(r.trackTimeMillis ?? 0);
      const delta = song.durationMs > 0 && duration > 0 ? Math.abs(duration - song.durationMs) : 0;
      // With no artist to go on, the length has to agree closely or the match is a guess.
      const durationLimit = unknown ? 4000 : Math.max(12000, song.durationMs * 0.08);
      const durationOk = unknown ? (song.durationMs > 0 && duration > 0 && delta <= durationLimit)
        : (!song.durationMs || !duration || delta <= durationLimit);
      const artistOk = !wantedArtist || norm(r.artistName ?? '') === wantedArtist;
      const score = (artistOk ? 5 : 0) + (durationOk ? 4 : -10) + (duration > 0 ? 1 : 0);
      return { track: r, score, durationOk, artistOk };
    })
    .filter(x => x.durationOk)
    .sort((a, b) => b.score - a.score);

  const best = candidates[0];
  if (!best) return undefined;
  // If duration is unavailable, don't guess between same-title recordings.
  if (!song.durationMs && song.source === 'AUDIUS' && !best.artistOk &&
      new Set(candidates.map(x => norm(x.track.artistName ?? ''))).size > 1) return undefined;
  // Never replace a known non-Audius artist with a merely similar catalog result.
  if (wantedArtist && song.source !== 'AUDIUS' && !best.artistOk) return undefined;
  return best.track;
}

/** Identify the recording artist from an exact iTunes catalog match. */
export async function enrichSong(song: Song, artwork = true): Promise<Song> {
  const key = `${song.id}|${artwork ? 'art' : 'meta'}`;
  const cached = cache.get(key);
  if (cached) return { ...song, ...cached, uri: song.uri, source: song.source };

  const term = song.source === 'AUDIUS' || isUnknownArtist(song.artist) ? song.title : `${song.title} ${song.artist}`.trim();
  const data = await json(`https://itunes.apple.com/search?media=music&entity=song&limit=12&term=${enc(term)}`);
  const results: ITunesTrack[] = data?.results ?? [];
  const match = matchTrack(song, results);
  if (!match) {
    const mb = await musicBrainzMatch(song);
    if (!mb) return song;
    const next: Song = { ...song, artist: mb.artist || song.artist, album: mb.album || song.album, art: artwork && mb.releaseId && !song.art ? `https://coverartarchive.org/release/${mb.releaseId}/front-500` : song.art, uri: song.uri, source: song.source };
    cache.set(key, next);
    return next;
  }

  const next: Song = {
    ...song,
    // Audius' profile name is often the uploader, not the recording artist.
    artist: match.artistName || song.artist,
    album: match.collectionName || song.album,
    art: artwork ? (song.art || artwork600(match.artworkUrl100)) : song.art,
    // Preserve the original provider's playback URL and identity.
    uri: song.uri,
    source: song.source,
  };
  cache.set(key, next);
  return next;
}

export async function enrichSongs(songs: Song[], artwork = true): Promise<Song[]> {
  // Limit catalog requests to the first 12 results and keep batches small.
  const out = [...songs];
  for (let start = 0; start < Math.min(songs.length, 12); start += 3) {
    const batch = songs.slice(start, start + 3);
    const resolved = await Promise.all(batch.map(async song => {
      try { return await enrichSong(song, artwork); } catch { return song; }
    }));
    resolved.forEach((song, offset) => { out[start + offset] = song; });
  }
  return out;
}

// ---- Songs on the phone: fill in a missing artist or cover, and remember the answer ----
type LocalMeta = { artist?: string; album?: string; art?: string; tried?: number };
let localMeta: Record<string, LocalMeta> | null = null;
const WEEK = 7 * 24 * 3600 * 1000;

async function loadLocalMeta() {
  if (!localMeta) { try { localMeta = JSON.parse((await kv.get('local_meta')) || '{}'); } catch { localMeta = {}; } }
  return localMeta!;
}

const merge = (song: Song, m?: LocalMeta): Song => !m ? song : {
  ...song,
  artist: isUnknownArtist(song.artist) && m.artist ? m.artist : song.artist,
  album: song.album || m.album || '',
  art: song.art || m.art,
};

/** Applies what was found on earlier launches. No network. */
export async function applyLocalMeta(songs: Song[]): Promise<Song[]> {
  const m = await loadLocalMeta();
  return songs.map(s => merge(s, m[s.id]));
}

/** Looks up songs that still have no artist or cover. Slow on purpose to stay inside the catalog's rate limit. */
export async function enrichLocal(songs: Song[], onUpdate: (songs: Song[]) => void, budget = 60): Promise<void> {
  const m = await loadLocalMeta();
  const needs = (s: Song) => isUnknownArtist(s.artist) || (!s.art && prefs.artworkLookup);
  const todo = songs
    .filter(s => needs(s) && !(m[s.id]?.tried && Date.now() - m[s.id].tried! < WEEK))
    .sort((a, b) => Number(isUnknownArtist(b.artist)) - Number(isUnknownArtist(a.artist)))
    .slice(0, budget);
  let current = songs;
  let dirty = 0;
  for (const song of todo) {
    let found: Song = song;
    try { found = await enrichSong(song, prefs.artworkLookup); } catch { /* retried next week */ }
    const gotArtist = isUnknownArtist(song.artist) && !isUnknownArtist(found.artist);
    const gotArt = !song.art && !!found.art;
    m[song.id] = { ...(gotArtist ? { artist: found.artist } : {}), ...(found.album ? { album: found.album } : {}), ...(gotArt ? { art: found.art } : {}), tried: Date.now() };
    if (gotArtist || gotArt) current = current.map(x => x.id === song.id ? merge(x, m[song.id]) : x);
    if (++dirty % 3 === 0) { onUpdate(current); void kv.set('local_meta', JSON.stringify(m)); }
    await new Promise(r => setTimeout(r, 900));
  }
  if (dirty) { onUpdate(current); await kv.set('local_meta', JSON.stringify(m)); }
}
