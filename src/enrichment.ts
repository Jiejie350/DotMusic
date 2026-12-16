import type { Song } from './types';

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

function matchTrack(song: Song, results: ITunesTrack[]): ITunesTrack | undefined {
  const wantedTitle = norm(song.title);
  if (!wantedTitle) return undefined;
  const wantedArtist = norm(song.artist);
  const candidates = results
    .filter(r => norm(r.trackName ?? '') === wantedTitle && !!r.artistName)
    .map(r => {
      const duration = Number(r.trackTimeMillis ?? 0);
      const delta = song.durationMs > 0 && duration > 0 ? Math.abs(duration - song.durationMs) : 0;
      const durationLimit = Math.max(12000, song.durationMs * 0.08);
      const durationOk = !song.durationMs || !duration || delta <= durationLimit;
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

  const term = song.source === 'AUDIUS' ? song.title : `${song.title} ${song.artist}`.trim();
  const data = await json(`https://itunes.apple.com/search?media=music&entity=song&limit=12&term=${enc(term)}`);
  const results: ITunesTrack[] = data?.results ?? [];
  const match = matchTrack(song, results);
  if (!match) return song;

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
