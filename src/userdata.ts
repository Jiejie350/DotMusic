import { useSyncExternalStore } from 'react';
import { kv } from './store';
import type { Song } from './types';

export type Playlist = { id: string; name: string; songs: Song[] };
export type Data = { favs: Song[]; lists: Playlist[]; history: Song[] };

let data: Data = { favs: [], lists: [], history: [] };
const subs = new Set<() => void>();
const commit = (d: Data) => { data = d; subs.forEach(f => f()); void kv.set('userdata', JSON.stringify(d)); };

export const useUserData = () =>
  useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => data);
export const snapshot = () => data;

export async function loadUserData() {
  try {
    const d = JSON.parse((await kv.get('userdata')) || '{}');
    data = { favs: d.favs ?? [], lists: d.lists ?? [], history: d.history ?? [] };
    subs.forEach(f => f());
  } catch { /* start empty */ }
}

export function restore(d: Partial<Data>) {
  commit({ favs: d.favs ?? [], lists: d.lists ?? [], history: d.history ?? [] });
}

export const isFav = (d: Data, id: string) => d.favs.some(s => s.id === id);
export function toggleFav(song: Song) {
  commit({ ...data, favs: isFav(data, song.id) ? data.favs.filter(s => s.id !== song.id) : [song, ...data.favs] });
}

export function addHistory(song: Song) {
  commit({ ...data, history: [song, ...data.history.filter(s => s.id !== song.id)].slice(0, 200) });
}

export function newList(name: string): string {
  const id = 'pl' + Date.now();
  commit({ ...data, lists: [...data.lists, { id, name, songs: [] }] });
  return id;
}
export function addToList(listId: string, song: Song) {
  commit({
    ...data,
    lists: data.lists.map(l => (l.id === listId && !l.songs.some(s => s.id === song.id) ? { ...l, songs: [...l.songs, song] } : l)),
  });
}
export function removeFromList(listId: string, songId: string) {
  commit({ ...data, lists: data.lists.map(l => (l.id === listId ? { ...l, songs: l.songs.filter(s => s.id !== songId) } : l)) });
}
export function deleteList(listId: string) {
  commit({ ...data, lists: data.lists.filter(l => l.id !== listId) });
}
