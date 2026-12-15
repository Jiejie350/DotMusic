import { PermissionsAndroid, Platform } from 'react-native';
import { getSongs } from '../modules/dot-library';
import type { Song } from './types';

export async function requestAccess(): Promise<boolean> {
  const api = Number(Platform.Version);
  const media = api >= 33 ? 'android.permission.READ_MEDIA_AUDIO' : 'android.permission.READ_EXTERNAL_STORAGE';
  const wanted: any[] = [media];
  if (api >= 33) wanted.push('android.permission.POST_NOTIFICATIONS');
  const res = await PermissionsAndroid.requestMultiple(wanted);
  return res[media as keyof typeof res] === 'granted';
}

export async function loadSongs(): Promise<Song[]> {
  return getSongs();
}
