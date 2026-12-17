import { kv, secret, prefs, PROVIDERS } from './store';
import type { Song } from './types';

export type LyricLine = { t: number; text: string };

const STAMP = /\[(\d+):(\d+)(?:[.:](\d+))?\]/g;

export function parseLrc(raw: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const hits = [...line.matchAll(STAMP)];
    if (!hits.length) continue;
    const text = line.replace(STAMP, '').trim();
    for (const h of hits) {
      const frac = h[3] ? Number(h[3].padEnd(3, '0').slice(0, 3)) : 0;
      out.push({ t: Number(h[1]) * 60000 + Number(h[2]) * 1000 + frac, text });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Index of the line playing at posMs, or -1 before the first one. */
export function lineIndex(lines: LyricLine[], posMs: number) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= posMs) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

async function get(url: string, headers?: Record<string, string>): Promise<string | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { headers, signal: ctl.signal });
    return r.ok ? await r.text() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}
const json = (s: string | null): any => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const e = encodeURIComponent;

function utf8(bin: string) {
  let out = '';
  for (let i = 0; i < bin.length; ) {
    const c = bin.charCodeAt(i++);
    if (c < 128) out += String.fromCharCode(c);
    else if (c < 224) out += String.fromCharCode(((c & 31) << 6) | (bin.charCodeAt(i++) & 63));
    else if (c < 240) out += String.fromCharCode(((c & 15) << 12) | ((bin.charCodeAt(i++) & 63) << 6) | (bin.charCodeAt(i++) & 63));
    else out += String.fromCodePoint(((c & 7) << 18) | ((bin.charCodeAt(i++) & 63) << 12) | ((bin.charCodeAt(i++) & 63) << 6) | (bin.charCodeAt(i++) & 63));
  }
  return out;
}

type Q = { title: string; artist: string; album: string; sec: number; vid: string };
type Cand = { title: string; artist: string; sec: number };

// ---- Matching: a provider's first hit is often a different song, so every hit is checked ----
const norm = (v: string) => v.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const toks = (v: string) => new Set(norm(v).split(' ').filter(Boolean));
const dice = (a: string, b: string) => {
  const A = toks(a), B = toks(b);
  if (!A.size || !B.size) return 0;
  let hit = 0; A.forEach(x => { if (B.has(x)) hit++; });
  return (2 * hit) / (A.size + B.size);
};

/** Drops "(Official Video)", "[Lyrics]", "feat. …" and similar noise from a title. */
export const cleanTitle = (t: string) => {
  const out = t
    .replace(/[\(\[\{][^\)\]\}]*(official|lyric|lyrics|video|audio|visuali[sz]er|hd|hq|4k|remaster(ed)?|mv|m\/v|explicit|clean)[^\)\]\}]*[\)\]\}]/gi, ' ')
    .replace(/\s[-–|]\s*(official|lyrics?|audio|video|visuali[sz]er).*$/i, '')
    .replace(/[\(\[]\s*(feat\.?|ft\.?|featuring|with)\s[^\)\]]*[\)\]]/gi, ' ')
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, '')
    .replace(/\s+/g, ' ').trim();
  return out || t.trim();
};

const unknownArtist = (a: string) => !a || /^(<unknown>|unknown|unknown artist)$/i.test(a.trim());

/** Candidates that really look like this song, best first. */
function rank<T>(q: Q, items: T[], get: (x: T) => Cand): T[] {
  const wantArtist = unknownArtist(q.artist) ? '' : norm(q.artist);
  const wantTitle = cleanTitle(q.title);
  const need = toks(wantTitle).size <= 2 ? 0.85 : 0.6;
  const scored: { x: T; score: number }[] = [];
  for (const x of items) {
    const c = get(x);
    if (!c.title) continue;
    const t = dice(wantTitle, cleanTitle(c.title));
    if (t < need) continue;
    const hasDur = q.sec > 0 && c.sec > 0;
    const delta = hasDur ? Math.abs(q.sec - c.sec) : 0;
    if (hasDur && delta > 8) continue;                       // a different version or recording
    const have = norm(c.artist);
    const artistOk = !wantArtist || !have || have.includes(wantArtist) || wantArtist.includes(have) || dice(wantArtist, have) >= 0.34;
    if (!artistOk && !(t >= 0.9 && hasDur && delta <= 3)) continue;
    scored.push({ x, score: t * 0.5 + (artistOk ? 0.2 : 0) + (hasDur ? 0.3 * (1 - delta / 8) : 0.15) });
  }
  return scored.sort((a, b) => b.score - a.score).map(s => s.x);
}

/** Synced lyrics that run far past the end of the song belong to another version. */
function plausible(raw: string, sec: number) {
  if (raw.startsWith('DOTPLAIN\n')) return raw.slice(9).trim().length > 0;
  const lines = parseLrc(raw);
  if (lines.length < 4) return false;
  return !(sec > 0 && lines[lines.length - 1].t / 1000 > sec + 10);
}

const jsonp = (s: string | null) => (s && !/^\s*[\[{]/.test(s) ? s.replace(/^[^({]*\(/, '').replace(/\)\s*;?\s*$/, '') : s);
const entities = (t: string) => t.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const qs = (o: Record<string, string | number>) => Object.entries(o).filter(([, v]) => v !== '' && v !== 0).map(([k, v]) => `${k}=${e(String(v))}`).join('&');

// Each provider returns raw LRC text, or '' when it has nothing.
const providers: Record<string, (q: Q) => Promise<string>> = {
  // Looks the song up by its YouTube video id, so there is no guessing. YouTube Music songs only.
  async simpmusic(q) {
    if (!q.vid) return '';
    const r = json(await get(`https://api-lyrics.simpmusic.org/v1/${q.vid}`));
    const items: any[] = Array.isArray(r?.data) ? r.data : r?.data ? [r.data] : [];
    const ok = items.filter(x => typeof x?.syncedLyrics === 'string' && x.syncedLyrics.trim());
    const near = ok.find(x => !q.sec || !x.durationSeconds || Math.abs(x.durationSeconds - q.sec) <= 8) ?? ok[0];
    return near?.syncedLyrics ?? '';
  },

  async lrclib(q) {
    const a = unknownArtist(q.artist) ? '' : q.artist;
    if (a) {
      const exact = json(await get(`https://lrclib.net/api/get?${qs({ track_name: q.title, artist_name: a, album_name: q.album, duration: q.sec })}`));
      if (exact?.syncedLyrics) return exact.syncedLyrics;
    }
    const seen = new Set<number>();
    for (const params of [qs({ track_name: q.title, artist_name: a }), qs({ q: `${q.title} ${a}`.trim() })]) {
      const list = json(await get(`https://lrclib.net/api/search?${params}`));
      if (!Array.isArray(list)) continue;
      const fresh = list.filter((x: any) => x.syncedLyrics && !seen.has(x.id) && !!seen.add(x.id));
      const best = rank(q, fresh, (x: any) => ({ title: x.trackName, artist: x.artistName, sec: x.duration }))[0] as any;
      if (best) return best.syncedLyrics;
    }
    return '';
  },

  async lrcmux(q) {
    const a = unknownArtist(q.artist) ? '' : q.artist;
    const list = json(await get(`https://api.lrcmux.dev/compat/lrclib/api/search?${qs({ track_name: q.title, artist_name: a })}`));
    if (!Array.isArray(list)) return '';
    const best = rank(q, list.filter((x: any) => x.syncedLyrics), (x: any) => ({ title: x.trackName, artist: x.artistName, sec: x.duration }))[0] as any;
    return best?.syncedLyrics ?? '';
  },

  async netease(q) {
    const h = { Referer: 'https://music.163.com' };
    const a = unknownArtist(q.artist) ? '' : q.artist;
    const s = json(await get(`https://music.163.com/api/search/get/web?s=${e(`${q.title} ${a}`.trim())}&type=1&offset=0&total=true&limit=10`, h));
    const best = rank(q, s?.result?.songs ?? [], (x: any) => ({
      title: x.name, artist: (x.artists ?? x.ar ?? []).map((y: any) => y.name).join(' '), sec: (x.duration ?? x.dt ?? 0) / 1000,
    }));
    for (const song of best.slice(0, 3) as any[]) {
      const l = json(await get(`https://music.163.com/api/song/lyric?id=${song.id}&lv=1`, h));
      if (l?.lrc?.lyric && parseLrc(l.lrc.lyric).length) return l.lrc.lyric;
    }
    return '';
  },

  async qq(q) {
    const h = { Referer: 'https://y.qq.com/', Origin: 'https://y.qq.com' };
    const a = unknownArtist(q.artist) ? '' : q.artist;
    const s = json(jsonp(await get(`https://c.y.qq.com/soso/fcgi-bin/client_search_cp?${qs({ w: `${q.title} ${a}`.trim(), format: 'json', n: 10, p: 1, cr: 1, g_tk: 5381 })}`, h)));
    const best = rank(q, s?.data?.song?.list ?? [], (x: any) => ({
      title: x.songname, artist: (x.singer ?? []).map((y: any) => y.name).join(' '), sec: x.interval ?? 0,
    }));
    for (const song of best.slice(0, 3) as any[]) {
      const l = json(jsonp(await get(`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${song.songmid}&format=json&g_tk=5381`, h)));
      if (!l?.lyric) continue;
      let txt = '';
      try { txt = entities(utf8(atob(l.lyric))); } catch { continue; }
      if (parseLrc(txt).length) return txt;
    }
    return '';
  },

  async kugou(q) {
    const a = unknownArtist(q.artist) ? '' : q.artist;
    const kw = e(a ? `${a} - ${q.title}` : q.title);
    const s = json(await get(`https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=${kw}&duration=${q.sec * 1000}&hash=`));
    const best = rank(q, s?.candidates ?? [], (x: any) => ({
      title: x.song, artist: x.singer, sec: x.duration > 1000 ? x.duration / 1000 : x.duration ?? 0,
    }));
    for (const c of best.slice(0, 2) as any[]) {
      const d = json(await get(`https://lyrics.kugou.com/download?ver=1&client=pc&id=${c.id}&accesskey=${c.accesskey}&fmt=lrc&charset=utf8`));
      if (d?.content) return utf8(atob(d.content));
    }
    return '';
  },

  // Plain text lyrics (not line-synchronized), needs your own key.
  async musixmatch(q) {
    const key = (await secret.get('mxm_key')).trim();
    if (!key || !q.title) return '';
    const a = unknownArtist(q.artist) ? '' : q.artist;
    const search = json(await get(`https://api.musixmatch.com/ws/1.1/track.search?format=json&f_track_name=${e(q.title)}&f_artist_name=${e(a)}&page_size=5&apikey=${e(key)}`));
    const tracks = (search?.message?.body?.track_list ?? []).map((x: any) => x.track ?? {});
    const hit = rank(q, tracks, (t: any) => ({ title: t.track_name, artist: t.artist_name, sec: Number(t.track_length ?? 0) }))[0] as any;
    const id = hit?.track_id;
    if (!id) return '';
    const result = json(await get(`https://api.musixmatch.com/ws/1.1/track.lyrics.get?format=json&track_id=${id}&apikey=${e(key)}`));
    const body = result?.message?.body?.lyrics?.lyrics_body;
    return typeof body === 'string' && body.trim() ? `DOTPLAIN\n${body.trim()}` : '';
  },

  // Plain text lyrics, looked up by artist and title, so the artist has to be known.
  async lyricsovh(q) {
    if (unknownArtist(q.artist)) return '';
    const r = json(await get(`https://api.lyrics.ovh/v1/${e(q.artist)}/${e(q.title)}`));
    const text = typeof r?.lyrics === 'string' ? r.lyrics.trim() : '';
    return text ? `DOTPLAIN\n${text}` : '';
  },
};

const videoId = (id: string) => id.match(/[?&]v=([\w-]{11})/)?.[1] ?? '';
const qOf = (song: Song): Q => ({
  title: cleanTitle(song.title), artist: song.artist.replace(/ - Topic$/, ''), album: song.album,
  sec: Math.round(song.durationMs / 1000), vid: song.id.startsWith('ytm:') ? videoId(song.id) : '',
});

// "lrc2" replaces the older saved copies, some of which were the wrong song.
const cacheKey = (song: Song, id: string) => `lrc2:${song.id}:${id}`;

/** Ask one provider. Results are kept on the phone; force skips the saved copy (used by retry). */
export async function fetchFrom(song: Song, id: string, force = false): Promise<string> {
  const key = cacheKey(song, id);
  if (!force) { const saved = await kv.get(key); if (saved) return saved; }
  try {
    const q = qOf(song);
    const raw = await providers[id](q);
    if (raw && plausible(raw, q.sec)) { await kv.set(key, raw); return raw; }
  } catch { /* nothing from this provider */ }
  return '';
}

/** Providers that already have lyrics saved for this song. */
export async function cachedIds(song: Song): Promise<string[]> {
  const out: string[] = [];
  for (const p of PROVIDERS) if (await kv.get(cacheKey(song, p.id))) out.push(p.id);
  return out;
}
