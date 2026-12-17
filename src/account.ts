import { secret } from './store';
import DotYoutube from '../modules/dot-youtube';
import type { Collection } from './sources';
import type { Song } from './types';

const ORIGIN = 'https://music.youtube.com';
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

// Anonymous YouTube Music browse requests only. No Google account cookies or login tokens.
async function call(path: string, body: Record<string, unknown>): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetch(`${ORIGIN}/youtubei/v1/${path}?prettyPrint=false`, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA, Origin: ORIGIN, 'X-Origin': ORIGIN },
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250310.01.00', hl: 'en', gl: 'US' }, user: {} }, ...body }),
    });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

const collect = (o: any, key: string, out: any[] = []): any[] => {
  if (o && typeof o === 'object') {
    if (Array.isArray(o)) o.forEach(x => collect(x, key, out));
    else for (const k of Object.keys(o)) { if (k === key) out.push(o[k]); else collect(o[k], key, out); }
  }
  return out;
};
const lastUrl = (t: any): string => { const a = t?.thumbnails ?? t; const u = Array.isArray(a) ? a[a.length - 1]?.url : ''; return typeof u === 'string' ? u.replace(/=w\d+-h\d+[^&]*$/, '=w544-h544-l90-rj') : ''; };
const runsOf = (col: any): any[] => col?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
const ARTIST = 'MUSIC_PAGE_TYPE_ARTIST';
const pageType = (r: any) => r?.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;
const clock = (s: string) => s.split(':').reduce((t, n) => t * 60 + Number(n), 0) * 1000;

function parseSongs(resp: any, fallbackArt = '', album = ''): Song[] {
  const out: Song[] = [];
  for (const r of collect(resp, 'musicResponsiveListItemRenderer')) {
    if (r.musicItemRendererDisplayPolicy === 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT') continue;
    const vid: string = r.playlistItemData?.videoId ?? collect(r, 'videoId')[0] ?? '';
    const title: string = runsOf(r.flexColumns?.[0])[0]?.text ?? '';
    if (!vid || !title) continue;
    const ar = runsOf(r.flexColumns?.[1]);
    const named = ar.filter(x => pageType(x) === ARTIST).map(x => String(x.text));
    const artist = named.length ? named.join(', ') : String(ar.map(x => String(x.text)).find(t => t.trim() && t.trim() !== '•') ?? '');
    const al = runsOf(r.flexColumns?.[2])[0];
    const time = r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs?.[0]?.text;
    const url = `https://www.youtube.com/watch?v=${vid}`;
    out.push({
      id: 'ytm:' + url, title, artist: artist || 'Unknown artist', album: (al?.text as string) || album, source: 'YOUTUBE', uri: url,
      durationMs: typeof time === 'string' && /^\d+(:\d+)+$/.test(time) ? clock(time) : 0,
      art: lastUrl(r.thumbnail?.musicThumbnailRenderer?.thumbnail) || fallbackArt || undefined,
    });
  }
  return out;
}

function parseCollections(resp: any): Collection[] {
  const out: Collection[] = [];
  for (const it of collect(resp, 'musicTwoRowItemRenderer')) {
    const id: string = it.navigationEndpoint?.browseEndpoint?.browseId ?? '';
    const title: string = it.title?.runs?.[0]?.text ?? '';
    if (!id || !title || pageType(it) === ARTIST || id.startsWith('UC')) continue;
    const sub = (it.subtitle?.runs ?? []).map((x: any) => String(x.text)).join('').replace(/^(Playlist|Album|Single|EP|Mix)\s*•\s*/, '');
    out.push({ id, browseId: id, title, artist: sub, art: lastUrl(it.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail) || undefined, url: '', kind: id.startsWith('MPRE') ? 'albums' : 'playlists' });
  }
  return out;
}

/** Everything inside a playlist, album or "Liked music", following the page continuations. */
export async function playlistTracks(browseId: string, fallbackArt = '', album = ''): Promise<Song[]> {
  let resp = await call('browse', { browseId });
  const out: Song[] = [];
  const seen = new Set<string>();
  for (let page = 0; page < 8; page++) {
    for (const s of parseSongs(resp, fallbackArt, album)) if (!seen.has(s.id)) { seen.add(s.id); out.push(s); }
    const token: string | undefined = collect(resp, 'nextContinuationData')[0]?.continuation ?? collect(resp, 'continuationCommand')[0]?.token;
    if (!token) break;
    resp = await call('browse', { continuation: token });
  }
  return out;
}

// ---- The YouTube Music style home feed: mood chips plus shelves (works signed out, personal when signed in) ----
export type FeedChip = { title: string; browseId: string; params: string };
export type FeedCard = { song?: Song; coll?: Collection };
export type FeedSection = { title: string; strap: string; rows: Song[]; cards: FeedCard[]; big: boolean };
export type Feed = { chips: FeedChip[]; sections: FeedSection[]; next: string };

const KINDS = /^(song|video|single|album|ep|playlist|mix|artist)$/i;
const cleanSub = (t: string) => t.replace(/^(Playlist|Album|Single|EP|Mix)\s*•\s*/, '');

function parseChips(resp: any): FeedChip[] {
  return collect(resp, 'chipCloudChipRenderer').map((c: any) => ({
    title: String(c.text?.runs?.[0]?.text ?? c.text?.simpleText ?? ''),
    browseId: String(c.navigationEndpoint?.browseEndpoint?.browseId ?? 'FEmusic_home'),
    params: String(c.navigationEndpoint?.browseEndpoint?.params ?? ''),
  })).filter((c: FeedChip) => c.title && c.params);
}

function parseSections(resp: any): FeedSection[] {
  const out: FeedSection[] = [];
  for (const sh of collect(resp, 'musicCarouselShelfRenderer')) {
    const head = sh.header?.musicCarouselShelfBasicHeaderRenderer;
    const title: string = head?.title?.runs?.[0]?.text ?? '';
    if (!title) continue;
    const contents: any[] = sh.contents ?? [];
    const rows = parseSongs(contents.filter(c => c.musicResponsiveListItemRenderer));
    const cards: FeedCard[] = [];
    for (const c of contents) {
      const it = c.musicTwoRowItemRenderer;
      const t: string = it?.title?.runs?.[0]?.text ?? '';
      if (!it || !t) continue;
      const runs: any[] = it.subtitle?.runs ?? [];
      const sub = runs.map(x => String(x.text)).join('');
      const art = lastUrl(it.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail) || undefined;
      const nav = it.navigationEndpoint ?? {};
      const bid: string = nav.browseEndpoint?.browseId ?? '';
      const vid: string = nav.watchEndpoint?.videoId ?? '';
      const pid: string = nav.watchPlaylistEndpoint?.playlistId ?? '';
      if (bid && pageType(it) !== ARTIST && !bid.startsWith('UC')) {
        cards.push({ coll: { id: bid, browseId: bid, title: t, artist: cleanSub(sub), art, url: '', kind: bid.startsWith('MPRE') ? 'albums' : 'playlists' } });
      } else if (vid) {
        const artist = runs.map(x => String(x.text).trim()).find(x => x && x !== '•' && !KINDS.test(x) && !/\b(views?|plays?)\b/i.test(x)) ?? '';
        const url = `https://www.youtube.com/watch?v=${vid}`;
        cards.push({ song: { id: 'ytm:' + url, title: t, artist: artist || 'Unknown artist', album: '', source: 'YOUTUBE', uri: url, durationMs: 0, art } });
      } else if (pid) {
        cards.push({ coll: { id: pid, playlistId: pid, title: t, artist: cleanSub(sub), art, url: '', kind: 'playlists' } });
      }
    }
    if (rows.length || cards.length) out.push({ title, strap: String(head?.strapline?.runs?.[0]?.text ?? ''), rows, cards, big: /mix/i.test(title) });
  }
  return out;
}

const nextToken = (resp: any): string => String(collect(resp, 'nextContinuationData')[0]?.continuation ?? '');

export async function homeFeed(chip?: FeedChip): Promise<Feed> {
  const resp = await call('browse', chip ? { browseId: chip.browseId, params: chip.params } : { browseId: 'FEmusic_home' });
  return { chips: parseChips(resp), sections: parseSections(resp), next: nextToken(resp) };
}

export async function homeMore(token: string): Promise<{ sections: FeedSection[]; next: string }> {
  const resp = await call('browse', { continuation: token });
  return { sections: parseSections(resp), next: nextToken(resp) };
}

/** Tracks of a mix or radio (these are played, not browsed). */
export async function watchTracks(playlistId: string, fallbackArt = '', videoId = ''): Promise<Song[]> {
  const resp = await call('next', { playlistId, ...(videoId ? { videoId } : {}), isAudioOnly: true, enablePersistentPlaylistPanel: true, tunerSettingValue: 'AUTOMIX_SETTING_NORMAL' });
  const out: Song[] = [];
  const seen = new Set<string>();
  for (const r of collect(resp, 'playlistPanelVideoRenderer')) {
    const vid: string = r.videoId ?? '';
    const title: string = r.title?.runs?.[0]?.text ?? '';
    if (!vid || !title || seen.has(vid)) continue;
    seen.add(vid);
    const by: any[] = r.longBylineText?.runs ?? r.shortBylineText?.runs ?? [];
    const artist = String(by.find(x => pageType(x) === ARTIST)?.text ?? by[0]?.text ?? '');
    const time = r.lengthText?.runs?.[0]?.text;
    const url = `https://www.youtube.com/watch?v=${vid}`;
    out.push({
      id: 'ytm:' + url, title, artist: artist || 'Unknown artist', album: '', source: 'YOUTUBE', uri: url,
      durationMs: typeof time === 'string' && /^\d+(:\d+)+$/.test(time) ? clock(time) : 0,
      art: lastUrl(r.thumbnail) || fallbackArt || undefined,
    });
  }
  return out;
}

// Legacy credentials from older builds are cleared on startup. The app never signs in.
export async function loadAccount() {
  try { await secret.del('yt_cookie'); } catch {}
}
