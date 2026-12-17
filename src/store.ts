import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { Album } from './types';

export const kv = {
  get: async (k: string) => (await AsyncStorage.getItem(k)) ?? '',
  set: (k: string, v: string) => AsyncStorage.setItem(k, v),
};

export const secret = {
  get: async (k: string) => (await SecureStore.getItemAsync(k)) ?? '',
  set: (k: string, v: string) => SecureStore.setItemAsync(k, v),
  del: (k: string) => SecureStore.deleteItemAsync(k),
};

export const PROVIDERS = [
  { id: 'simpmusic', name: 'SIMPMUSIC (YT)' },
  { id: 'lrclib', name: 'LRCLIB' },
  { id: 'lrcmux', name: 'LRCMUX' },
  { id: 'netease', name: 'NETEASE' },
  { id: 'qq', name: 'QQ MUSIC' },
  { id: 'kugou', name: 'KUGOU' },
  { id: 'lyricsovh', name: 'LYRICS.OVH (PLAIN)' },
  { id: 'musixmatch', name: 'MUSIXMATCH (PLAIN)' },
];

/** In-memory copy so the player can read toggles on every tick without awaiting. */
export const prefs = {
  lockLyrics: true,
  notifLyric: false,
  lineBar: false,
  queueDelaySeconds: 0,
  artworkLookup: true,
  syncedLyrics: true, blurLyrics: true,
  providers: { simpmusic: true, lrclib: true, lrcmux: true, netease: true, qq: true, kugou: true, lyricsovh: true, musixmatch: true } as Record<string, boolean>,
};

export async function loadPrefs() {
  prefs.lockLyrics = (await kv.get('lock_lyrics')) !== '0';
  prefs.notifLyric = (await kv.get('notif_lyric')) === '1';
  prefs.lineBar = (await kv.get('line_bar')) === '1';
  prefs.queueDelaySeconds = Math.max(0, Math.min(10, Number((await kv.get('queue_delay')) || '0') || 0));
  prefs.artworkLookup = (await kv.get('artwork_lookup')) !== '0';
  prefs.syncedLyrics = (await kv.get('pref_synced')) !== '0';
  prefs.blurLyrics = (await kv.get('pref_blurLyrics')) !== '0';
  for (const p of PROVIDERS) prefs.providers[p.id] = (await kv.get('prov_' + p.id)) !== '0';
}
export async function setNotifLyric(v: boolean) {
  prefs.notifLyric = v;
  await kv.set('notif_lyric', v ? '1' : '0');
}
export async function setLockLyrics(v: boolean) {
  prefs.lockLyrics = v;
  await kv.set('lock_lyrics', v ? '1' : '0');
}
export async function setLineBar(v: boolean) {
  prefs.lineBar = v;
  await kv.set('line_bar', v ? '1' : '0');
}
export async function setQueueDelay(seconds: number) {
  prefs.queueDelaySeconds = Math.max(0, Math.min(10, Math.round(seconds)));
  await kv.set('queue_delay', String(prefs.queueDelaySeconds));
}
export async function setProvider(id: string, v: boolean) {
  prefs.providers[id] = v;
  await kv.set('prov_' + id, v ? '1' : '0');
}

export async function loadAlbums(): Promise<Album[]> {
  try { return JSON.parse((await kv.get('albums')) || '[]'); } catch { return []; }
}
export const saveAlbums = (a: Album[]) => kv.set('albums', JSON.stringify(a));

export async function setArtworkLookup(v: boolean) {
  prefs.artworkLookup = v;
  await kv.set('artwork_lookup', v ? '1' : '0');
}
