import { requireOptionalNativeModule } from 'expo';

type Hit = { url: string; title: string; artist: string; durationMs: number; art: string };
export default requireOptionalNativeModule<{
  search(provider: 'ytmusic' | 'soundcloud', query: string): Promise<Hit[]>;
  resolve(url: string): Promise<string>;
}>('DotYoutube');
