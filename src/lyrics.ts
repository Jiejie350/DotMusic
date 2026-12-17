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

type Q = { title: string; artist: string; album: string; sec: number };

// Each provider returns raw LRC text, or '' when it has nothing.
const providers: Record<string, (q: Q) => Promise<string>> = {
  async lrclib(q) {
    const a = q.artist === 'Unknown artist' ? '' : q.artist;
    const exact = json(await get(`https://lrclib.net/api/get?track_name=${e(q.title)}&artist_name=${e(a)}&album_name=${e(q.album)}&duration=${q.sec}`));
    if (exact?.syncedLyrics) return exact.syncedLyrics;
    const list = json(await get(`https://lrclib.net/api/search?track_name=${e(q.title)}&artist_name=${e(a)}`));
    return (Array.isArray(list) && list.find((x: any) => x.syncedLyrics)?.syncedLyrics) || '';
  },

  async lrcmux(q) {
    const a = q.artist === 'Unknown artist' ? '' : q.artist;
    const list = json(await get(`https://api.lrcmux.dev/compat/lrclib/api/search?track_name=${e(q.title)}&artist_name=${e(a)}`));
    if (!Array.isArray(list)) return '';
    return list.find((x: any) => x.syncedLyrics && (!q.sec || !x.duration || Math.abs(x.duration - q.sec) <= 5))?.syncedLyrics || '';
  },

  async netease(q) {
    const h = { Referer: 'https://music.163.com' };
    const a = q.artist === 'Unknown artist' ? '' : q.artist;
    const s = json(await get(`https://music.163.com/api/search/get/web?s=${e(`${q.title} ${a}`.trim())}&type=1&offset=0&total=true&limit=6`, h));
    for (const song of s?.result?.songs ?? []) {
      const d = (song.duration ?? 0) / 1000;
      if (q.sec > 0 && d > 0 && Math.abs(d - q.sec) > 4) continue;   // wrong version
      const l = json(await get(`https://music.163.com/api/song/lyric?id=${song.id}&lv=1`, h));
      if (l?.lrc?.lyric && parseLrc(l.lrc.lyric).length) return l.lrc.lyric;
    }
    return '';
  },

  async kugou(q) {
    const a = q.artist === 'Unknown artist' ? '' : q.artist;
    const kw = e(a ? `${a} - ${q.title}` : q.title);
    const s = json(await get(`https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=${kw}&duration=${q.sec * 1000}&hash=`));
    const c = s?.candidates?.[0];
    if (!c) return '';
    const d = json(await get(`https://lyrics.kugou.com/download?ver=1&client=pc&id=${c.id}&accesskey=${c.accesskey}&fmt=lrc&charset=utf8`));
    return d?.content ? utf8(atob(d.content)) : '';
  },

  // Lyrics.ovh provides plain text lyrics (not line-synchronized).
  async musixmatch(q) {
    const key = (await secret.get('mxm_key')).trim();
    if (!key || !q.title) return '';
    const a = q.artist === 'Unknown artist' ? '' : q.artist;
    const search = json(await get(`https://api.musixmatch.com/ws/1.1/track.search?format=json&f_track_name=${e(q.title)}&f_artist_name=${e(a)}&page_size=5&apikey=${e(key)}`));
    const tracks = search?.message?.body?.track_list ?? [];
    const wanted = q.title.toLowerCase().trim();
    const hit = tracks.find((x: any) => {
      const t = x.track ?? {};
      const titleOk = String(t.track_name ?? '').toLowerCase().trim() === wanted;
      const artistOk = !a || String(t.artist_name ?? '').toLowerCase().trim() === a.toLowerCase().trim();
      const duration = Number(t.track_length ?? 0);
      const durationOk = !q.sec || !duration || Math.abs(duration - q.sec) <= 5;
      return titleOk && artistOk && durationOk;
    });
    const id = hit?.track?.track_id;
    if (!id) return '';
    const result = json(await get(`https://api.musixmatch.com/ws/1.1/track.lyrics.get?format=json&track_id=${id}&apikey=${e(key)}`));
    const body = result?.message?.body?.lyrics?.lyrics_body;
    return typeof body === 'string' && body.trim() ? `DOTPLAIN\n${body.trim()}` : '';
  },

  async lyricsovh(q) {
    if (!q.artist || q.artist === 'Unknown artist') return '';
    const r = json(await get(`https://api.lyrics.ovh/v1/${e(q.artist)}/${e(q.title)}`));
    const text = typeof r?.lyrics === 'string' ? r.lyrics.trim() : '';
    return text ? `DOTPLAIN\n${text}` : '';
  },
};

const qOf = (song: Song): Q => ({ title: song.title, artist: song.artist, album: song.album, sec: Math.round(song.durationMs / 1000) });

/** Ask one provider. Results are kept on the phone; force skips the saved copy (used by retry). */
export async function fetchFrom(song: Song, id: string, force = false): Promise<string> {
  const key = `lrc:${song.id}:${id}`;
  if (!force) { const saved = await kv.get(key); if (saved) return saved; }
  try {
    const raw = await providers[id](qOf(song));
    if (raw && (raw.startsWith('DOTPLAIN\n') ? raw.slice(9).trim().length > 0 : parseLrc(raw).length > 0)) { await kv.set(key, raw); return raw; }
  } catch { /* nothing from this provider */ }
  return '';
}

/** Providers that already have lyrics saved for this song. */
export async function cachedIds(song: Song): Promise<string[]> {
  const out: string[] = [];
  for (const p of PROVIDERS) if (await kv.get(`lrc:${song.id}:${p.id}`)) out.push(p.id);
  return out;
}
