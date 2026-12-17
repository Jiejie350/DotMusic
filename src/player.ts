import { useSyncExternalStore } from 'react';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { kv, prefs, PROVIDERS } from './store';
import { cachedIds, fetchFrom, lineIndex, parseLrc, type LyricLine } from './lyrics';
import { addHistory } from './userdata';
import type { Song } from './types';
import DotYoutube from '../modules/dot-youtube';
import { native } from './sources';
import { localUri } from './downloads';

let loadId = 0;

/** Stream links expire, so they are resolved at play time. YouTube falls back to SoundCloud. */
async function playableUri(song: Song): Promise<string> {
  const yt = song.id.startsWith('ytm:');
  if (!yt && !song.id.startsWith('sc:')) return song.uri;
  const offline = await localUri(song).catch(() => '');
  if (offline) return offline;
  if (!DotYoutube) return '';
  try { return await DotYoutube.resolve(song.uri); } catch { /* try backup */ }
  if (!yt) return '';
  const norm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const hits = await native('soundcloud', `${song.title} ${song.artist}`);
  if (typeof hits === 'string') return '';
  const hit = hits.find(t => norm(t.title).includes(norm(song.title)) && !!song.durationMs && Math.abs(t.durationMs - song.durationMs) < 5000);
  if (!hit) return '';
  try { return await DotYoutube.resolve(hit.uri); } catch { return ''; }
}

export type PState = {
  song: Song | null; loading: boolean; error: string; playing: boolean; pos: number; dur: number;
  prev: string; cur: string; next: string;
  lines: LyricLine[]; idx: number; plainLyrics: boolean;
  source: string;                                   // 'auto' or the provider chosen for this song
  active: string;                                   // provider that supplied the lyrics on screen
  lyr: Record<string, 'busy' | 'found' | 'none'>;   // status of each provider for this song
  queue: Song[]; qi: number; sleepAt: number;
};

let state: PState = {
  song: null, loading: false, error: '', playing: false, pos: 0, dur: 0, prev: '', cur: '', next: '', lines: [], idx: -1, plainLyrics: false,
  source: 'auto', active: '', lyr: {}, queue: [], qi: 0, sleepAt: 0,
};
const subs = new Set<() => void>();
const emit = (p: Partial<PState>) => { state = { ...state, ...p }; subs.forEach(f => f()); };
export const usePlayer = () =>
  useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

let player: AudioPlayer | null = null;
let ready: Promise<void> | null = null;
let queue: Song[] = [];
let qi = 0;
let lines: LyricLine[] = [];
let lockArtist = '';
let sleepStep = 0;
let sleepTimer: ReturnType<typeof setTimeout> | null = null;

function init() {
  if (!ready) {
    ready = (async () => {
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
      player = createAudioPlayer(null, { updateInterval: 250 });
      player.addListener('playbackStatusUpdate', onStatus);
    })();
  }
  return ready;
}

const meta = (song: Song, artist: string) => ({
  title: song.title, artist, albumTitle: song.album,
  ...(song.art && song.art.startsWith('http') ? { artworkUrl: song.art } : {}),
});

/**
 * The lock screen card shows title + artist. With "Lock screen lyrics" on, the artist field
 * carries the current lyric line; with it off (or no lyrics) it shows the real artist.
 */
export function syncLock(cur = state.cur) {
  const song = state.song;
  if (!song || !player) return;
  const want = prefs.lockLyrics && cur ? cur : song.artist;
  if (want === lockArtist) return;
  lockArtist = want;
  try { player.updateLockScreenMetadata(meta(song, want)); } catch { /* ignore */ }
}

function onStatus(s: any) {
  const pos = (s.currentTime ?? 0) * 1000;
  const i = state.plainLyrics || !prefs.syncedLyrics ? -1 : lineIndex(lines, pos + 300);
  const cur = i >= 0 ? lines[i].text || '♪' : '';
  emit({
    playing: !!s.playing, pos, dur: (s.duration ?? 0) * 1000 || state.dur, idx: i,
    prev: !state.plainLyrics && i > 0 ? lines[i - 1].text : '',
    cur,
    next: !state.plainLyrics && i + 1 < lines.length ? lines[i + 1].text : '',
  });
  syncLock(cur);
  if (s.didJustFinish) void skip(1);
}

/** Walk the providers (or just the chosen one), updating each provider's status as it goes. */
async function startLyrics(song: Song, source: string, retry: boolean) {
  const lyr: PState['lyr'] = { ...state.lyr };
  (await cachedIds(song)).forEach(id => { lyr[id] = 'found'; });
  emit({ lyr });
  const ids = source === 'auto' ? PROVIDERS.map(p => p.id).filter(id => prefs.providers[id]) : [source];
  for (const id of ids) {
    if (state.song?.id !== song.id) return;
    emit({ lyr: { ...state.lyr, [id]: 'busy' } });
    const raw = await fetchFrom(song, id, retry);
    if (state.song?.id !== song.id) return;
    emit({ lyr: { ...state.lyr, [id]: raw ? 'found' : 'none' } });
    if (raw) {
      const plainLyrics = raw.startsWith('DOTPLAIN\n');
      lines = plainLyrics
        ? raw.slice(9).split(/\r?\n/).map(text => text.trim()).filter(Boolean).map(text => ({ t: 0, text }))
        : parseLrc(raw);
      emit({ active: id, lines, plainLyrics });
      return;
    }
  }
}

async function load(i: number) {
  const mine = ++loadId;
  await init();
  if (mine !== loadId || !queue.length || !player) return;
  qi = ((i % queue.length) + queue.length) % queue.length;
  const song = queue[qi];
  lines = [];
  lockArtist = song.artist;
  const source = (await kv.get('src:' + song.id)) || 'auto';
  emit({
    song, queue, qi, pos: 0, dur: song.durationMs, prev: '', cur: '', next: '', lines: [], idx: -1,
    source, active: '', lyr: {}, loading: true, error: '', playing: false, plainLyrics: false,
  });
  addHistory(song);
  if (/^(ytm|sc):/.test(song.id)) player.pause();
  const uri = await playableUri(song);
  if (mine !== loadId) return;
  if (!uri) { emit({ loading: false, playing: false, error: "Couldn't play this song. Try another result." }); return; }
  emit({ loading: false });
  player.replace({ uri });
  player.setActiveForLockScreen(true, meta(song, song.artist));
  player.play();
  void startLyrics(song, source, false);
}

export async function playQueue(songs: Song[], index: number) {
  queue = songs;
  await load(index);
}
export const skip = (d: number) => load(qi + d);
export const jumpTo = (i: number) => load(i);
export const toggle = () => { if (!player) return; if (state.playing) player.pause(); else player.play(); };
export const seek = (frac: number) => { void player?.seekTo((frac * state.dur) / 1000); };
export const seekMs = (ms: number) => { void player?.seekTo(ms / 1000); };

/** Pick where this song's lyrics come from. Remembered per song. retry skips the saved copy. */
export async function chooseSource(id: string, retry: boolean) {
  const song = state.song;
  if (!song) return;
  await kv.set('src:' + song.id, id);
  lines = [];
  emit({ source: id, active: '', lines: [], idx: -1, prev: '', cur: '', next: '', plainLyrics: false });
  syncLock('');
  void startLyrics(song, id, retry);
}

export function cycleSleep() {
  const steps = [0, 15, 30, 60];
  sleepStep = (sleepStep + 1) % steps.length;
  if (sleepTimer) clearTimeout(sleepTimer);
  const mins = steps[sleepStep];
  if (!mins) { emit({ sleepAt: 0 }); return; }
  emit({ sleepAt: Date.now() + mins * 60000 });
  sleepTimer = setTimeout(() => { player?.pause(); sleepStep = 0; emit({ sleepAt: 0 }); }, mins * 60000);
}
