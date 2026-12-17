import { requireOptionalNativeModule } from 'expo';

export type MediaAction = { action: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek'; position: number };
export type MediaInfo = {
  title: string; artist: string; album: string; art: string;
  playing: boolean; positionMs: number; durationMs: number;
  songTitle: string; songArtist: string; prev: string; cur: string; next: string; overlay: boolean;
};

type Native = {
  update(info: MediaInfo): void;
  stop(): void;
  lockAccess(): boolean;
  palette(url: string): Promise<string[]>;
  openLockSettings(): void;
  addListener(event: 'onAction', cb: (e: MediaAction) => void): { remove(): void };
};

/** Notification and lock screen controls with previous / next. Null when this build lacks the module. */
export default requireOptionalNativeModule<Native>('DotMedia');
