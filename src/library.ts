import { PermissionsAndroid, Platform } from 'react-native';
import { getSongs, prepareMetadata, type NativeSong } from '../modules/dot-library';
import type { Song } from './types';

export async function requestAccess(): Promise<boolean> {
  const api = Number(Platform.Version);
  const media = api >= 33 ? 'android.permission.READ_MEDIA_AUDIO' : 'android.permission.READ_EXTERNAL_STORAGE';
  const wanted: any[] = [media];
  if (api >= 33) wanted.push('android.permission.POST_NOTIFICATIONS');
  const res = await PermissionsAndroid.requestMultiple(wanted);
  return res[media as keyof typeof res] === 'granted';
}

const toSong = (s: NativeSong): Song => ({ id: s.id, title: s.title, artist: s.artist, album: s.album, durationMs: s.durationMs, uri: s.uri, art: s.art, folder: s.folder });

export async function loadSongs(): Promise<Song[]> {
  return (await getSongs()).map(toSong);
}

/**
 * Second pass after the list is on screen: builds missing cover images and reads artist tags
 * from the files. Returns the updated list, or null when nothing changed.
 */
export async function fillMetadata(): Promise<Song[] | null> {
  const native = await getSongs();
  const missingArt = native.filter(s => !s.art).map(s => s.id);
  const unknown = native.filter(s => s.artist === 'Unknown artist').map(s => s.id);
  if (!missingArt.length && !unknown.length) return null;
  const { artists } = await prepareMetadata(missingArt, unknown);
  const fresh = await getSongs();            // covers are picked up from the cache folder
  let changed = fresh.some((s, i) => s.art !== native[i]?.art);
  const out = fresh.map(s => {
    const a = artists[s.id];
    if (a && s.artist === 'Unknown artist') { changed = true; return toSong({ ...s, artist: a }); }
    return toSong(s);
  });
  return changed ? out : null;
}
