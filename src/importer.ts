import DotYoutube from '../modules/dot-youtube';
import type { Album, Song, Track } from './types';

async function youtubeAlbum(url: string): Promise<Album | null> {
  if (!DotYoutube?.tracks) return null;
  try {
    const items = await DotYoutube.tracks(url);
    if (!items.length) return null;
    const tracks: Track[] = items.map(t => ({
      title: t.title,
      artist: String(t.artist || '').replace(/ - Topic$/, ''),
      durationMs: t.durationMs || 0,
      openUrl: t.url,
    }));
    const name = url.match(/[?&]list=([A-Za-z0-9_-]+)/)?.[1] || 'Imported collection';
    return { id: 'yt-import:' + name, name: 'YouTube collection', artist: '', source: 'YOUTUBE', tracks };
  } catch { return null; }
}

export async function importFromText(text: string): Promise<{ album?: Album; error?: string }> {
  if (/youtube\.com|youtu\.be/.test(text)) {
    const a = await youtubeAlbum(text.trim());
    return a?.tracks.length ? { album: a } : { error: 'Could not read that public YouTube playlist. Try a public playlist link.' };
  }
  return { error: 'Paste a public YouTube album or playlist link.' };
}

const norm = (s: string) => s.toLowerCase().replace(/[(\[].*?[)\]]/g, '').replace(/[^\p{L}\p{N}]/gu, '');

/** Match an imported track to a song already on the phone. */
export function matchSong(t: Track, songs: Song[]): Song | undefined {
  const nt = norm(t.title), na = norm(t.artist);
  return songs.find(s => {
    if (norm(s.title) !== nt) return false;
    const a = norm(s.artist);
    return !na || a.includes(na) || na.includes(a);
  });
}
