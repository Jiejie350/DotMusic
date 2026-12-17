import { useSyncExternalStore } from 'react';
import { kv, secret } from './store';
import DotYoutube from '../modules/dot-youtube';
import type { Collection } from './sources';
import type { Song } from './types';

const ORIGIN = 'https://music.youtube.com';
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
export const LOGIN_UA = UA;
export const LOGIN_URL = 'https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&continue=' + encodeURIComponent(ORIGIN + '/');

// ---- Account state: guest unless a Google session is saved ----
export type Account = { signedIn: boolean; name: string; avatar: string; notice: string };
let acc: Account = { signedIn: false, name: '', avatar: '', notice: '' };
let cookie = '';
const subs = new Set<() => void>();
const set = (p: Partial<Account>) => { acc = { ...acc, ...p }; subs.forEach(f => f()); };
export const useAccount = () =>
  useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => acc);

// ---- SHA-1 (YouTube wants a hash of the SAPISID cookie on every request) ----
function sha1(str: string): string {
  const rotl = (n: number, s: number) => (n << s) | (n >>> (32 - s));
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 0xff);
  const len = bytes.length;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor((len * 8) / 4294967296), lo = (len * 8) >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  let h0 = 0x67452301, h1 = 0xefcdab89 | 0, h2 = 0x98badcfe | 0, h3 = 0x10325476, h4 = 0xc3d2e1f0 | 0;
  const w: number[] = new Array(80).fill(0);
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = (bytes[i + 4 * t] << 24) | (bytes[i + 4 * t + 1] << 16) | (bytes[i + 4 * t + 2] << 8) | bytes[i + 4 * t + 3];
    for (let t = 16; t < 80; t++) w[t] = rotl(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let t = 0; t < 80; t++) {
      let f: number, k: number;
      if (t < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (t < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (t < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc | 0; }
      else { f = b ^ c ^ d; k = 0xca62c1d6 | 0; }
      const tmp = (rotl(a, 5) + f + e + k + w[t]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = tmp;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  const hex = (n: number) => ('00000000' + (n >>> 0).toString(16)).slice(-8);
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4);
}

// ---- Talking to YouTube Music as the signed-in user ----
async function call(path: string, body: Record<string, unknown>): Promise<any> {
  const authed = !!cookie;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json', 'User-Agent': UA, Origin: ORIGIN, 'X-Origin': ORIGIN,
  };
  if (authed) {
    const sapisid = cookie.match(/(?:^|[;\s])SAPISID=([^;]+)/)?.[1] ?? '';
    if (!sapisid) throw new Error('Session is missing its key');
    const ts = Math.floor(Date.now() / 1000);
    headers['X-Goog-AuthUser'] = '0';
    headers.Authorization = `SAPISIDHASH ${ts}_${sha1(`${ts} ${sapisid} ${ORIGIN}`)}`;
    headers.Cookie = cookie;
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(`${ORIGIN}/youtubei/v1/${path}?prettyPrint=false`, {
      method: 'POST', signal: ctl.signal, headers,
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250310.01.00', hl: 'en', gl: 'US' }, user: {} }, ...body }),
    });
    if (authed && (res.status === 401 || res.status === 403)) {
      await signOut('Your Google session expired. Sign in again.');
      throw new Error('Session expired');
    }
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
      id: 'ytm:' + url, title, artist: artist || 'Unknown artist', album: (al?.text as string) || album, source: 'YT MUSIC', uri: url,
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
export async function authTracks(browseId: string, fallbackArt = '', album = ''): Promise<Song[]> {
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

export type AccountShelf = { title: string; items: Collection[] };

/** Library shelves for a signed-in user: likes and own playlists. */
export async function accountShelves(): Promise<AccountShelf[]> {
  const out: AccountShelf[] = [{
    title: 'Your music',
    items: [{ id: 'VLLM', browseId: 'VLLM', title: 'Liked music', artist: 'Songs you liked', url: '', kind: 'playlists' }],
  }];
  try {
    const mine = parseCollections(await call('browse', { browseId: 'FEmusic_liked_playlists' })).filter(c => c.browseId !== 'VLLM');
    if (mine.length) out.push({ title: 'Your playlists', items: mine });
  } catch { /* shelf stays out */ }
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
        cards.push({ song: { id: 'ytm:' + url, title: t, artist: artist || 'Unknown artist', album: '', source: 'YT MUSIC', uri: url, durationMs: 0, art } });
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
      id: 'ytm:' + url, title, artist: artist || 'Unknown artist', album: '', source: 'YT MUSIC', uri: url,
      durationMs: typeof time === 'string' && /^\d+(:\d+)+$/.test(time) ? clock(time) : 0,
      art: lastUrl(r.thumbnail) || fallbackArt || undefined,
    });
  }
  return out;
}

// ---- Sign in / out ----
async function fetchProfile() {
  try {
    const h = collect(await call('account/account_menu', {}), 'activeAccountHeaderRenderer')[0];
    const name: string = h?.accountName?.runs?.[0]?.text ?? '';
    const avatar: string = h?.accountPhoto?.thumbnails?.[0]?.url ?? '';
    if (name) { set({ name, avatar }); await kv.set('yt_name', name); await kv.set('yt_avatar', avatar); }
  } catch { /* the name is only decoration */ }
}

export async function loadAccount() {
  try { cookie = await secret.get('yt_cookie'); } catch { cookie = ''; }
  if (!cookie) return;
  set({ signedIn: true, name: (await kv.get('yt_name')) || 'Google account', avatar: await kv.get('yt_avatar'), notice: '' });
  void fetchProfile();
}

export async function signIn(c: string) {
  cookie = c;
  await secret.set('yt_cookie', c);
  set({ signedIn: true, name: 'Google account', avatar: '', notice: '' });
  void fetchProfile();
}

export async function signOut(notice = '') {
  cookie = '';
  try { await secret.del('yt_cookie'); } catch { /* ignore */ }
  try { DotYoutube?.clearCookies?.(); } catch { /* ignore */ }
  await kv.set('yt_name', ''); await kv.set('yt_avatar', '');
  set({ signedIn: false, name: '', avatar: '', notice });
}
