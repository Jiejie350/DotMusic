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
  { id: 'lrclib', name: 'LRCLIB' },
  { id: 'netease', name: 'NETEASE' },
  { id: 'kugou', name: 'KUGOU' },
];

/** In-memory copy so the player can read toggles on every tick without awaiting. */
export const prefs = {
  lockLyrics: true,
  providers: { lrclib: true, netease: true, kugou: true } as Record<string, boolean>,
};

export async function loadPrefs() {
  prefs.lockLyrics = (await kv.get('lock_lyrics')) !== '0';
  for (const p of PROVIDERS) prefs.providers[p.id] = (await kv.get('prov_' + p.id)) !== '0';
}
export async function setLockLyrics(v: boolean) {
  prefs.lockLyrics = v;
  await kv.set('lock_lyrics', v ? '1' : '0');
}
export async function setProvider(id: string, v: boolean) {
  prefs.providers[id] = v;
  await kv.set('prov_' + id, v ? '1' : '0');
}

export async function loadAlbums(): Promise<Album[]> {
  try { return JSON.parse((await kv.get('albums')) || '[]'); } catch { return []; }
}
export const saveAlbums = (a: Album[]) => kv.set('albums', JSON.stringify(a));
