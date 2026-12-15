import { kv } from './store';
import * as Spotify from './spotify';
import type { Album, Song, Track } from './types';

async function youtubeAlbum(listId: string): Promise<Album | null> {
  const key = (await kv.get('yt_key')).trim();
  const base = 'https://www.googleapis.com/youtube/v3';
  try {
    const meta = await (await fetch(`${base}/playlists?part=snippet&id=${listId}&key=${key}`)).json();
    const sn = meta?.items?.[0]?.snippet;
    if (!sn) return null;
    const artist = String(sn.channelTitle ?? '').replace(/ - Topic$/, '');
    const tracks: Track[] = [];
    let page = '';
    for (let n = 0; n < 10; n++) {
      const j = await (await fetch(`${base}/playlistItems?part=snippet&maxResults=50&playlistId=${listId}&key=${key}${page}`)).json();
      for (const it of j?.items ?? []) {
        const s = it.snippet;
        const vid = s?.resourceId?.videoId;
        if (!vid || s.title === 'Deleted video' || s.title === 'Private video') continue;
        tracks.push({
          title: s.title, artist: String(s.videoOwnerChannelTitle ?? '').replace(/ - Topic$/, '') || artist,
          durationMs: 0, openUrl: `https://music.youtube.com/watch?v=${vid}`,
        });
      }
      if (!j?.nextPageToken) break;
      page = `&pageToken=${j.nextPageToken}`;
    }
    return { id: 'yt:' + listId, name: sn.title, artist, source: 'YT MUSIC', tracks };
  } catch { return null; }
}

export async function importFromText(text: string): Promise<{ album?: Album; error?: string }> {
  const sp = text.match(/(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?|spotify:)(album|playlist)[\/:]([A-Za-z0-9]+)/);
  if (sp) {
    if (!(await Spotify.connected())) return { error: 'Connect Spotify in Settings first' };
    const a = sp[1] === 'album' ? await Spotify.album(sp[2]) : await Spotify.playlist(sp[2]);
    return a?.tracks.length ? { album: a } : { error: `Could not load that ${sp[1]} (playlists must be yours)` };
  }
  if (/youtube\.com|youtu\.be/.test(text)) {
    const id = text.match(/[?&]list=([A-Za-z0-9_-]+)/)?.[1];
    if (!id) return { error: 'No playlist id in that link. In YT Music use Share > Copy link' };
    if (!(await kv.get('yt_key')).trim()) return { error: 'Add a YouTube API key in Settings first' };
    const a = await youtubeAlbum(id);
    return a?.tracks.length ? { album: a } : { error: 'Could not load that album' };
  }
  return { error: 'Paste a Spotify or YT Music album link' };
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
