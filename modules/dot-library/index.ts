import { requireOptionalNativeModule } from 'expo';

export type NativeSong = {
  id: string; title: string; artist: string; album: string; durationMs: number; uri: string; art?: string; albumId?: number; folder?: string;
};

type Prepared = { covers: Record<string, string>; artists: Record<string, string> };

// Looked up lazily so a missing native module is a normal error, not a crash at launch.
export async function getSongs(): Promise<NativeSong[]> {
  const Native = requireOptionalNativeModule('DotLibrary');
  if (!Native) throw new Error('Native module DotLibrary is not linked in this build');
  return Native.getSongs();
}

/** Builds missing cover files and reads artist tags straight from the audio files. */
export async function prepareMetadata(ids: string[], unknownIds: string[]): Promise<Prepared> {
  const Native = requireOptionalNativeModule('DotLibrary');
  if (!Native?.prepareMetadata) return { covers: {}, artists: {} };
  return Native.prepareMetadata(ids, unknownIds);
}
