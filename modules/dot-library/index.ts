import { requireNativeModule } from 'expo';

export type NativeSong = {
  id: string; title: string; artist: string; album: string; durationMs: number; uri: string;
};

const Native = requireNativeModule('DotLibrary');

export function getSongs(): Promise<NativeSong[]> {
  return Native.getSongs();
}
