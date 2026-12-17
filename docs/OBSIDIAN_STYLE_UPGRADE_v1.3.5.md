# DotMusic 1.3.5 — Obsidian-style player/settings foundation

## Added
- Expanded lyrics preferences: synced-line highlighting toggle, unfocused-line blur, canvas preference, translation-language preference, and lyric style selection.
- Player appearance preferences: immersive artwork mode, live-background preference, animated-art preference, and transition style selection.
- Expanded playback/audio preferences: AutoMix beta preference, skip-silence preference, spatial-audio compatibility preference, Dolby Atmos request preference, bit-perfect request preference, stream-quality preference, and equalizer preset selection.
- Queue rows now show cover art, track artist, queue position, and current-track state.
- Immersive player mode can display large cover art.
- Audio pipeline information is shown honestly in Settings.
- Settings values are persisted locally.

## Important capability boundaries
The current player uses `expo-audio`. It supports ordinary Android playback, background playback, and lock-screen metadata. This integration does not currently expose a verified Android audio-session ID or exclusive output path. Therefore:
- Dolby Atmos remains device/OS controlled; DotMusic cannot synthesize Atmos content.
- Bit-perfect output is not guaranteed and is not active.
- Equalizer and spatial-audio selections are saved preferences only; they do not yet attach Android `AudioEffect` processors.
- Skip-silence and AutoMix are preference/UI foundations, not active DSP or crossfade implementations.
- Download quality and Wi-Fi-only preferences are saved, but a download manager is not included.
- Translation language and lyric style choices are saved; lyric translation itself is not integrated.
- Animated artwork depends on source assets and platform rendering; no video-canvas provider is integrated.

## Native compatibility path
A future Android-native audio module can query `AudioEffect.queryEffects()`, attach supported `Equalizer`, `BassBoost`, `Virtualizer`, or `LoudnessEnhancer` instances to the active Android audio session, and report actual support. It must receive the real session ID from the playback engine. Until the Expo audio layer exposes that session ID (or DotMusic moves playback to a native player that exposes it), the app must not claim these effects are active.

## Validation
Source changes were reviewed and archive integrity is checked. A full TypeScript/Android build was not completed in this environment because project dependencies could not be installed before timeout.
