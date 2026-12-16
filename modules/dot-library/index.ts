import { requireOptionalNativeModule } from 'expo';

export type NativeSong = {
  id: string; title: string; artist: string; album: string; durationMs: number; uri: string; art?: string;
};

// Looked up lazily so a missing native module is a normal error, not a crash at launch.
export async function getSongs(): Promise<NativeSong[]> {
  const Native = requireOptionalNativeModule('DotLibrary');
  if (!Native) throw new Error('Native module DotLibrary is not linked in this build');
  return Native.getSongs();
}
