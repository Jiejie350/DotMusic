import { requireOptionalNativeModule } from 'expo';

type Hit = { url: string; title: string; artist: string; durationMs: number; art: string };
export type Shelf = { url: string; title: string; artist: string; art: string };
export default requireOptionalNativeModule<{
  search(provider: 'ytmusic' | 'soundcloud', query: string): Promise<Hit[]>;
  browse(kind: 'albums' | 'playlists', query: string): Promise<Shelf[]>;
  tracks(url: string): Promise<Hit[]>;
  resolve(url: string): Promise<string>;
  cookies(url: string): string;
  clearCookies(): void;
}>('DotYoutube');
