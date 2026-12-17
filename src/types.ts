export type Song = { id: string; title: string; artist: string; album: string; durationMs: number; uri: string; source?: string; art?: string; folder?: string; licenseUrl?: string };
export type Track = { title: string; artist: string; durationMs: number; openUrl: string };
export type Album = { id: string; name: string; artist: string; source: string; tracks: Track[] };
export type Status = { kind: 'ok' | 'error' | 'busy' | ''; text: string };
