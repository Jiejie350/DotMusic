import { useSyncExternalStore } from 'react';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { kv, prefs, PROVIDERS } from './store';
import { cachedIds, fetchFrom, lineIndex, parseLrc, type LyricLine } from './lyrics';
import { addHistory } from './userdata';
import type { Song } from './types';
import DotYoutube from '../modules/dot-youtube';
import DotMedia from '../modules/dot-media';
import { native } from './sources';
import { watchTracks } from './account';
import { localUri } from './downloads';
import { enrichSong, isUnknownArtist } from './enrichment';

let loadId = 0;
let finishedForLoad = -1;
let transitionRequest = 0;
let playbackWatchdog: ReturnType<typeof setTimeout> | null = null;

/** Resolved stream links, kept for a while so replays and preloaded songs start right away. */
const links = new Map<string, { at: number; job: Promise<string> }>();
function resolveLink(song: Song): Promise<string> {
  const hit = links.get(song.id);
  if (hit && Date.now() - hit.at < 30 * 60000) return hit.job;
  const job = Promise.race([findLink(song), new Promise<string>(resolve => setTimeout(() => resolve(''), 12000))]).catch(() => '');
  links.set(song.id, { at: Date.now(), job });
  void job.then(u => { if (!u && links.get(song.id)?.job === job) links.delete(song.id); });
  return job;
}
function preloadNext() {
  const next = queue[qi + 1];
  if (next && !state.shuffle && /^(ytm|sc):/.test(next.id)) void resolveLink(next);
}

/** Stream links expire, so they are resolved at play time. YouTube falls back to SoundCloud. */
async function playableUri(song: Song): Promise<string> {
  const yt = song.id.startsWith('ytm:');
  if (!yt && !song.id.startsWith('sc:')) return song.uri;
  const offline = await localUri(song).catch(() => '');
  if (offline) return offline;
  return resolveLink(song);
}

async function findLink(song: Song): Promise<string> {
  const yt = song.id.startsWith('ytm:');
  if (!DotYoutube) return '';
  try {
    return await Promise.race([DotYoutube.resolve(song.uri), new Promise<string>((_, reject) => setTimeout(() => reject(new Error('stream resolution timed out')), 12000))]);
  } catch { /* try backup */ }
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
  shuffle: boolean; repeat: 'off' | 'all' | 'one';
};

let state: PState = {
  song: null, loading: false, error: '', playing: false, pos: 0, dur: 0, prev: '', cur: '', next: '', lines: [], idx: -1, plainLyrics: false,
  source: 'auto', active: '', lyr: {}, queue: [], qi: 0, sleepAt: 0, shuffle: false, repeat: 'off',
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
      // Buttons on the notification and lock screen.
      DotMedia?.addListener('onAction', e => {
        if (e.action === 'next') void skip(1);
        else if (e.action === 'prev') void skip(-1);
        else if (e.action === 'play') player?.play();
        else if (e.action === 'pause') player?.pause();
        else if (e.action === 'toggle') toggle();
        else if (e.action === 'seek') seekMs(e.position);
      });
    })();
  }
  return ready;
}

const meta = (song: Song, artist: string, title = song.title) => ({
  title, artist, albumTitle: song.album,
  ...(song.art && /^(https?|file):/.test(song.art) ? { artworkUrl: song.art } : {}),
});

/**
 * The lock screen card shows title + artist. With "Lock screen lyrics" on, the artist field
 * carries the current lyric line; with it off (or no lyrics) it shows the real artist.
 */
export function syncLock(cur = state.cur, force = false) {
  const song = state.song;
  if (!song || !player) return;
  // The lyric goes over the lock screen (the overlay). It only appears in the notification
  // too if "lyric in notification" is on, using the title line that always-on displays show.
  const inNotif = prefs.lockLyrics && prefs.notifLyric && cur ? cur : '';
  const title = inNotif || song.title;
  const artist = inNotif ? `${song.title} · ${song.artist}` : song.artist;
  const overlay = prefs.lockLyrics && state.playing;
  const key = `${title}\n${artist}\n${state.playing}\n${song.art ?? ''}\n${Math.round(state.dur / 1000)}\n${overlay}\n${state.prev}\n${cur}\n${state.next}`;
  if (!force && key === lockArtist) return;
  lockArtist = key;
  const art = song.art && /^(https?|file):/.test(song.art) ? song.art : '';
  if (DotMedia) {
    try {
      DotMedia.update({
        title: song.title, artist: song.artist, album: song.album, art, playing: state.playing, positionMs: state.pos, durationMs: state.dur,
        songTitle: song.title, songArtist: song.artist, prev: state.prev, cur, next: state.next, overlay,
        ...(inNotif ? { title, artist } : {}),
      });
    } catch { /* ignore */ }
    return;
  }
  try { player.updateLockScreenMetadata(meta(song, artist, title)); } catch { /* ignore */ }
}

function onStatus(s: any) {
  // Expo Audio reports decoder/network failures through the status event.
  // Clear the stuck state so queue controls remain usable after a bad stream.
  if (s.error) {
    if (playbackWatchdog) clearTimeout(playbackWatchdog);
    playbackWatchdog = null;
    try { player?.pause(); } catch { /* player may already be released */ }
    emit({ loading: false, playing: false, error: String(s.error).slice(0, 180) || 'This audio stream failed.' });
    return;
  }
  if (s.playing && playbackWatchdog) {
    clearTimeout(playbackWatchdog);
    playbackWatchdog = null;
  }
  const pos = (s.currentTime ?? 0) * 1000;
  if (s.playing && pos < 1000 && finishedForLoad === loadId) finishedForLoad = -1;
  const i = state.plainLyrics || !prefs.syncedLyrics ? -1 : lineIndex(lines, pos + 300);
  const cur = i >= 0 ? lines[i].text || '...' : '';
  emit({
    playing: !!s.playing, pos, dur: (s.duration ?? 0) * 1000 || state.dur, idx: i,
    prev: !state.plainLyrics && i > 0 ? lines[i - 1].text : '',
    cur,
    next: !state.plainLyrics && i + 1 < lines.length ? lines[i + 1].text : '',
  });
  syncLock(cur);
  if (s.didJustFinish && finishedForLoad !== loadId) {
    finishedForLoad = loadId;
    if (state.repeat === 'one') { void player?.seekTo(0); player?.play(); }
    else if (state.repeat === 'off' && !state.shuffle && qi >= queue.length - 1) { player?.pause(); void player?.seekTo(0); }
    else void skip(1);
  }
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
  if (playbackWatchdog) clearTimeout(playbackWatchdog);
  playbackWatchdog = null;
  finishedForLoad = -1;
  transitionRequest++;
  await init();
  if (mine !== loadId || !queue.length || !player) return;
  qi = ((i % queue.length) + queue.length) % queue.length;
  const song = queue[qi];
  lines = [];
  lockArtist = '';
  const source = (await kv.get('src:' + song.id)) || 'auto';
  emit({
    song, queue, qi, pos: 0, dur: song.durationMs, prev: '', cur: '', next: '', lines: [], idx: -1,
    source, active: '', lyr: {}, loading: true, error: '', playing: false, plainLyrics: false,
  });
  addHistory(song);
  // Autoplay: top the queue up with related songs before it runs out.
  if (/^(ytm|sc):/.test(song.id) && queue.length > 1 && qi >= queue.length - 2 && state.repeat === 'off') void extend(song);
  // Stop the previous item for every provider before replacing its source.
  // This avoids a failed/unsupported stream leaving the old decoder in a stuck state.
  try { player.pause(); } catch { /* ignore */ }
  const uri = await playableUri(song);
  if (mine !== loadId) return;
  if (!uri) {
    links.delete(song.id);
    emit({ loading: false, playing: false, error: "Couldn't resolve this audio stream. Try another result." });
    return;
  }
  try {
    player.replace({ uri });
    if (!DotMedia) player.setActiveForLockScreen(true, meta(song, song.artist));
    player.play();
    emit({ loading: false, error: '' });
    // Some providers return a URL that resolves but never produces audio.
    // Release the UI from that state; the user can skip or select another song.
    playbackWatchdog = setTimeout(() => {
      if (mine === loadId && !state.playing && !state.error) {
        try { player?.pause(); } catch { /* ignore */ }
        emit({ loading: false, playing: false, error: 'This stream did not start. Try another version or song.' });
      }
      playbackWatchdog = null;
    }, 18000);
  } catch (e: any) {
    emit({ loading: false, playing: false, error: String(e?.message ?? 'Playback could not start').slice(0, 160) });
    return;
  }
  syncLock('', true);
  preloadNext();
  void (async () => {
    // Lyrics are looked up by artist, so work the artist out first when the file has none.
    let found = song;
    if (isUnknownArtist(song.artist)) {
      try { found = await enrichSong(song, false); } catch { /* keep what we have */ }
      if (mine !== loadId) return;
      if (found.artist !== song.artist) {
        queue[qi] = found; lockArtist = '';
        emit({ song: found, queue: [...queue] });
        syncLock(state.cur, true);
      }
    }
    await startLyrics(found, source, false);
  })();
}

let session = 0;       // changes whenever a new queue is started, so late radio results are dropped
let filling = -1;
const offVersion = /\b(cover|remix|karaoke|sped up|slowed|reverb|nightcore|8d)\b/i;

/** Songs YouTube Music would play after this one. */
async function related(seed: Song): Promise<Song[]> {
  let url = seed.id.startsWith('ytm:') ? seed.uri : '';
  if (!url) {
    const hits = await native('ytmusic', `${seed.title} ${seed.artist}`);
    if (typeof hits !== 'string' && hits.length) url = hits[0].uri;
  }
  const vid = url.match(/[?&]v=([\w-]{11})/)?.[1];
  if (!vid) return [];
  const list = await watchTracks('RDAMVM' + vid, '', vid);
  const key = (s: Song) => s.title.toLowerCase().replace(/\s*[([].*$/, '').trim();
  const seen = new Set([...queue, seed].map(key));
  return list.filter(s => {
    if (s.uri === url || seen.has(key(s))) return false;
    if (offVersion.test(s.title) && !offVersion.test(seed.title)) return false;
    seen.add(key(s));
    return true;
  });
}

async function extend(seed: Song, fallback: Song[] = []) {
  const mine = session;
  if (filling === mine) return;
  filling = mine;
  try {
    let more: Song[] = [];
    try { more = await related(seed); } catch { /* offline or YouTube said no */ }
    if (mine !== session) return;
    if (!more.length && queue.length === 1) more = fallback.filter(s => s.id !== seed.id);
    if (more.length) { queue = [...queue, ...more]; emit({ queue }); preloadNext(); }
  } finally { if (filling === mine) filling = -1; }
}

export async function playQueue(songs: Song[], index: number) {
  session++;
  queue = songs;
  await load(index);
}

/** Play one song and build the queue from songs that go with it. */
export async function playRadio(songs: Song[], index: number) {
  const seed = songs[index];
  if (!seed) return;
  session++;
  queue = [seed];
  void extend(seed, songs);
  await load(0);
}
export const skip = async (d: number) => {
  const request = ++transitionRequest;
  const delay = Math.max(0, Math.min(10, prefs.queueDelaySeconds || 0)) * 1000;
  if (delay) await new Promise<void>(resolve => setTimeout(resolve, delay));
  if (request !== transitionRequest) return;
  if (state.shuffle && d > 0 && queue.length > 1) {
    let n = qi;
    while (n === qi) n = Math.floor(Math.random() * queue.length);
    return load(n);
  }
  return load(qi + d);
};
export const toggleShuffle = () => emit({ shuffle: !state.shuffle });
export const cycleRepeat = () => emit({ repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off' });
/** Adds a song right after the current one, or to the end of the queue. */
export function enqueue(song: Song, next: boolean) {
  if (!queue.length) { queue = [song]; void load(0); return; }
  const at = next ? qi + 1 : queue.length;
  queue = [...queue.slice(0, at), song, ...queue.slice(at)];
  emit({ queue });
}
export const jumpTo = async (i: number) => {
  const request = ++transitionRequest;
  const delay = Math.max(0, Math.min(10, prefs.queueDelaySeconds || 0)) * 1000;
  if (delay) await new Promise<void>(resolve => setTimeout(resolve, delay));
  if (request === transitionRequest) await load(i);
};
export const toggle = () => { if (!player) return; if (state.playing) player.pause(); else player.play(); };
export const seek = (frac: number) => { void player?.seekTo((frac * state.dur) / 1000)?.then?.(() => syncLock(state.cur, true)); };
export const seekMs = (ms: number) => { void player?.seekTo(ms / 1000)?.then?.(() => syncLock(state.cur, true)); };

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
