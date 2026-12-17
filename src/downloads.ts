import { useSyncExternalStore } from 'react';
import * as FS from 'expo-file-system/legacy';
import { kv } from './store';
import DotYoutube from '../modules/dot-youtube';
import type { Song } from './types';

type Saved = { song: Song; file: string };
type State = { saved: Record<string, Saved>; busy: Record<string, number>; errors: Record<string, string> };

let state: State = { saved: {}, busy: {}, errors: {} };
const subs = new Set<() => void>();
const emit = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach(f => f()); };
export const useDownloads = () =>
  useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

const dir = () => `${FS.documentDirectory}downloads/`;
const without = <T,>(o: Record<string, T>, k: string) => { const n = { ...o }; delete n[k]; return n; };
const persist = () => kv.set('downloads', JSON.stringify(state.saved));

let ready: Promise<void> | null = null;
export function loadDownloads() {
  ready ??= (async () => {
    try { emit({ saved: JSON.parse((await kv.get('downloads')) || '{}') }); } catch { /* start empty */ }
  })();
  return ready;
}

export const canDownload = (song: Song) => /^(ytm|sc):/.test(song.id);

/** Path of the offline copy, or '' if there isn't one. */
export async function localUri(song: Song): Promise<string> {
  await loadDownloads();
  const hit = state.saved[song.id];
  if (!hit) return '';
  const uri = dir() + hit.file;
  if ((await FS.getInfoAsync(uri)).exists) return uri;
  emit({ saved: without(state.saved, song.id) });
  void persist();
  return '';
}

export async function download(song: Song) {
  await loadDownloads();
  const id = song.id;
  if (state.saved[id] || id in state.busy || !canDownload(song)) return;
  emit({ busy: { ...state.busy, [id]: 0 }, errors: without(state.errors, id) });
  const file = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.m4a`;
  const part = dir() + file + '.part';
  try {
    if (!DotYoutube) throw new Error('This build is missing the YouTube module.');
    const url = await DotYoutube.resolve(song.uri);
    if (/\.m3u8|\/playlist\//i.test(url)) throw new Error('This song is stream-only. Try another result.');
    await FS.makeDirectoryAsync(dir(), { intermediates: true });
    let last = 0;
    const task = FS.createDownloadResumable(url, part, { headers: { Range: 'bytes=0-' } }, p => {
      const pct = p.totalBytesExpectedToWrite > 0 ? Math.floor(p.totalBytesWritten / p.totalBytesExpectedToWrite * 100) : 0;
      if (pct !== last) { last = pct; emit({ busy: { ...state.busy, [id]: pct } }); }
    });
    const res = await task.downloadAsync();
    if (!res || (res.status !== 200 && res.status !== 206)) throw new Error(`Download failed (${res?.status ?? 'no response'}).`);
    await FS.moveAsync({ from: part, to: dir() + file });
    emit({ saved: { ...state.saved, [id]: { song, file } } });
    await persist();
  } catch (e: any) {
    await FS.deleteAsync(part, { idempotent: true }).catch(() => {});
    emit({ errors: { ...state.errors, [id]: String(e?.message ?? e).slice(0, 180) } });
  } finally {
    emit({ busy: without(state.busy, id) });
  }
}

export async function removeDownload(id: string) {
  const hit = state.saved[id];
  if (!hit) return;
  await FS.deleteAsync(dir() + hit.file, { idempotent: true });
  emit({ saved: without(state.saved, id) });
  await persist();
}
