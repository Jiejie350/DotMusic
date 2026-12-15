import { useSyncExternalStore } from 'react';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { kv, prefs, PROVIDERS } from './store';
import { fetchLyrics, lineIndex, parseLrc, type LyricLine } from './lyrics';
import type { Song } from './types';

export type PState = {
  song: Song | null; playing: boolean; pos: number; dur: number;
  prev: string; cur: string; next: string; source: string;
};

let state: PState = { song: null, playing: false, pos: 0, dur: 0, prev: '', cur: '', next: '', source: 'auto' };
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
  try { player.updateLockScreenMetadata({ title: song.title, artist: want, albumTitle: song.album }); } catch { /* ignore */ }
}

function onStatus(s: any) {
  const pos = (s.currentTime ?? 0) * 1000;
  const i = lineIndex(lines, pos + 300);
  const cur = i >= 0 ? lines[i].text || '♪' : '';
  emit({
    playing: !!s.playing, pos, dur: (s.duration ?? 0) * 1000,
    prev: i > 0 ? lines[i - 1].text : '',
    cur,
    next: i + 1 < lines.length ? lines[i + 1].text : '',
  });
  syncLock(cur);
  if (s.didJustFinish) void skip(1);
}

async function loadLyrics(song: Song, source: string) {
  const raw = await fetchLyrics(song, source);
  if (state.song?.id === song.id) lines = parseLrc(raw);
}

async function load(i: number) {
  await init();
  if (!queue.length || !player) return;
  qi = ((i % queue.length) + queue.length) % queue.length;
  const song = queue[qi];
  lines = [];
  lockArtist = song.artist;
  const source = (await kv.get('src:' + song.id)) || 'auto';
  emit({ song, pos: 0, dur: song.durationMs, prev: '', cur: '', next: '', source, playing: true });
  player.replace({ uri: song.uri });
  player.setActiveForLockScreen(true, { title: song.title, artist: song.artist, albumTitle: song.album });
  player.play();
  void loadLyrics(song, source);
}

export async function playQueue(songs: Song[], index: number) {
  queue = songs;
  await load(index);
}
export const skip = (d: number) => load(qi + d);
export const toggle = () => { if (!player) return; if (state.playing) player.pause(); else player.play(); };
export const seek = (frac: number) => { void player?.seekTo((frac * state.dur) / 1000); };

/** Per-song lyrics source: auto, or one provider. Remembered for that song. */
export async function cycleSource() {
  const song = state.song;
  if (!song) return;
  const order = ['auto', ...PROVIDERS.map(p => p.id)];
  const next = order[(order.indexOf(state.source) + 1) % order.length];
  await kv.set('src:' + song.id, next);
  lines = [];
  emit({ source: next, prev: '', cur: '', next: '' });
  syncLock('');
  void loadLyrics(song, next);
}
