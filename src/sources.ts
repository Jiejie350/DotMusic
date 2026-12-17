import * as Crypto from 'expo-crypto';
import { kv, secret, prefs } from './store';
import type { Song } from './types';
import { enrichSongs } from './enrichment';
import DotYoutube from '../modules/dot-youtube';

// ---- YouTube Music (unofficial, via NewPipeExtractor) ----
const junk = /\b(cover|remix|karaoke|sped up|slowed|reverb|nightcore|8d)\b/i;
export async function ytmusic(query: string): Promise<Song[] | null> {
  if (!DotYoutube) return null;
  if (!query) return [];
  try {
    const hits = await DotYoutube.search(query);
    const wantsJunk = junk.test(query);
    const rank = (t: string) => (!wantsJunk && junk.test(t) ? 1 : 0);
    return hits
      .sort((a, b) => rank(a.title) - rank(b.title))
      .map((t): Song => ({
        id: 'ytm:' + t.url, title: t.title, artist: t.artist.replace(/ - Topic$/, ''), album: '',
        durationMs: t.durationMs, uri: t.url, source: 'YT MUSIC', art: t.art || undefined,
      }));
  } catch { return null; }
}

const APP = 'DotMusic';
const enc = encodeURIComponent;

async function j(url: string, init?: RequestInit): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    return r.ok ? await r.json() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

// ---- Audius: free, no account or key needed ----
const AUD = 'https://api.audius.co/v1';
export async function audius(query: string): Promise<Song[]> {
  const url = query
    ? `${AUD}/tracks/search?query=${enc(query)}&limit=25&app_name=${APP}`
    : `${AUD}/tracks/trending?limit=25&app_name=${APP}`;
  const r = await j(url);
  return (r?.data ?? [])
    .filter((t: any) => t.is_streamable !== false)
    .map((t: any): Song => ({
      id: 'audius:' + t.id, title: t.title, artist: t.user?.name ?? '', album: '',
      durationMs: (t.duration ?? 0) * 1000,
      uri: `${AUD}/tracks/${t.id}/stream?app_name=${APP}`, source: 'AUDIUS', art: t.artwork?.['480x480'],
    }));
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

// ---- Your own server: Subsonic API (Navidrome, Airsonic, Gonic...) or Jellyfin ----
type Server = { kind: 'subsonic' | 'jellyfin'; url: string; user: string; pass: string };

async function server(): Promise<Server | null> {
  const url = (await kv.get('srv_url')).trim().replace(/\/+$/, '');
  if (!url) return null;
  return {
    kind: (await kv.get('srv_kind')) === 'jellyfin' ? 'jellyfin' : 'subsonic',
    url, user: (await kv.get('srv_user')).trim(), pass: await secret.get('srv_pass'),
  };
}

export async function resetJf() { await secret.del('jf_token'); await secret.del('jf_uid'); }

async function subAuth(s: Server) {
  const salt = Math.random().toString(36).slice(2, 10);
  const token = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.MD5, s.pass + salt);
  return `u=${enc(s.user)}&t=${token}&s=${salt}&v=1.16.1&c=${APP}&f=json`;
}

async function subsonic(s: Server, query: string): Promise<Song[] | null> {
  const auth = await subAuth(s);
  const r = query
    ? await j(`${s.url}/rest/search3.view?${auth}&query=${enc(query)}&songCount=25&artistCount=0&albumCount=0`)
    : await j(`${s.url}/rest/getRandomSongs.view?${auth}&size=25`);
  const body = r?.['subsonic-response'];
  if (!body || body.status !== 'ok') return null;
  const list = (query ? body.searchResult3?.song : body.randomSongs?.song) ?? [];
  return list.map((t: any): Song => ({
    id: 'srv:' + t.id, title: t.title, artist: t.artist ?? '', album: t.album ?? '',
    durationMs: (t.duration ?? 0) * 1000, uri: `${s.url}/rest/stream.view?${auth}&id=${enc(t.id)}`, source: 'SERVER',
    art: `${s.url}/rest/getCoverArt.view?${auth}&id=${enc(t.coverArt ?? t.id)}&size=300`,
  }));
}

async function jfSession(s: Server): Promise<{ token: string; uid: string } | null> {
  const token = await secret.get('jf_token'), uid = await secret.get('jf_uid');
  if (token && uid) return { token, uid };
  const r = await j(`${s.url}/Users/AuthenticateByName`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Emby-Authorization': `MediaBrowser Client="${APP}", Device="Phone", DeviceId="dotmusic-1", Version="1.0"`,
    },
    body: JSON.stringify({ Username: s.user, Pw: s.pass }),
  });
  if (!r?.AccessToken) return null;
  await secret.set('jf_token', r.AccessToken);
  await secret.set('jf_uid', r.User.Id);
  return { token: r.AccessToken, uid: r.User.Id };
}

async function jellyfin(s: Server, query: string, retry = true): Promise<Song[] | null> {
  const sess = await jfSession(s);
  if (!sess) return null;
  const q = query ? `&searchTerm=${enc(query)}` : '&sortBy=Random';
  const r = await j(
    `${s.url}/Items?userId=${sess.uid}&includeItemTypes=Audio&recursive=true&limit=25${q}`,
    { headers: { 'X-Emby-Token': sess.token } },
  );
  if (!r?.Items) { if (retry) { await resetJf(); return jellyfin(s, query, false); } return null; }
  return r.Items.map((t: any): Song => ({
    id: 'jf:' + t.Id, title: t.Name, artist: t.Artists?.[0] ?? t.AlbumArtist ?? '', album: t.Album ?? '',
    durationMs: Math.round((t.RunTimeTicks ?? 0) / 10000),
    uri: `${s.url}/Audio/${t.Id}/stream?static=true&api_key=${sess.token}`, source: 'SERVER',
    art: `${s.url}/Items/${t.Id}/Images/Primary?maxWidth=300&api_key=${sess.token}`,
  }));
}

/** null means the server could not be reached or the login failed. */
async function serverSearch(s: Server, query: string) {
  return s.kind === 'jellyfin' ? jellyfin(s, query) : subsonic(s, query);
}

export async function testServer(): Promise<string> {
  const s = await server();
  if (!s || !s.user) return 'Fill in the server address, username and password first.';
  await resetJf();
  return (await serverSearch(s, '')) === null ? 'Could not sign in or reach the server.' : '';
}

// ---- Search across everything ----
export type SourceId = 'all' | 'ytmusic' | 'audius' | 'jamendo' | 'funkwhale' | 'server';

const mix = (lists: Song[][]) => {
  const out: Song[] = [];
  for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
};

export async function search(query: string, source: SourceId): Promise<{ songs: Song[]; notes: string[] }> {
  const want = (id: SourceId) => source === 'all' || source === id;
  const notes: string[] = [];
  const lists: Song[][] = [[], [], [], []];
  let yt: Song[] = [];
  const jobs: Promise<void>[] = [];

  if (want('ytmusic')) {
    if (!query) { if (source === 'ytmusic') notes.push('Type a song or artist to search YouTube Music.'); }
    else jobs.push(ytmusic(query).then(l => {
      if (l === null) notes.push('YouTube Music is unavailable right now.');
      else { yt = l; if (!l.length) notes.push('YouTube Music returned nothing.'); }
    }));
  }
  if (want('audius')) {
    if (prefs.audius) jobs.push(audius(query).then(l => { lists[0] = l; if (!l.length) notes.push('Audius returned nothing.'); }));
    else if (source === 'audius') notes.push('Audius is switched off in Settings.');
  }
  if (want('jamendo')) {
    jobs.push((async () => {
      if (!(await kv.get('jm_client')).trim()) { if (source === 'jamendo') notes.push('Add a Jamendo Client ID in Settings.'); return; }
      lists[1] = await jamendo(query);
      if (!lists[1].length) notes.push('Jamendo returned nothing.');
    })());
  }
  if (want('funkwhale')) {
    jobs.push((async () => {
      if (!(await kv.get('fw_url')).trim()) { if (source === 'funkwhale') notes.push('Add a public Funkwhale instance URL in Settings.'); return; }
      lists[2] = await funkwhale(query);
      if (!lists[2].length) notes.push('Funkwhale returned no playable tracks.');
    })());
  }
  if (want('server')) {
    jobs.push((async () => {
      const s = await server();
      if (!s) { if (source === 'server') notes.push('Add your server in Settings.'); return; }
      const l = await serverSearch(s, query);
      if (l === null) notes.push('Could not reach your server. Check Settings.'); else lists[3] = l;
    })());
  }
  await Promise.all(jobs);
  const songs = mix(lists);
  // Artist identification runs independently from the artwork preference.
  // The catalog lookup only changes display metadata; original audio URLs remain intact.
  // YouTube Music first (already has correct artists); the other sources follow as backup.
  return { songs: [...yt, ...await enrichSongs(songs, prefs.artworkLookup)], notes: yt.length ? [] : notes };
}
