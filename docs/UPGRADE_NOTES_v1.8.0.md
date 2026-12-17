# DotMusic 1.8.0 upgrade notes

## Implemented
- Home header now displays the bundled DotMusic app icon rather than a lowercase lettermark.
- Player progress control now uses the dotted bar by default; the existing Settings toggle switches it to a solid line.
- Added persistent queue transition delay choices: Off, 1s, 2s, 3s, 5s and 10s. It applies to next/previous, queue selection and automatic end-of-track transitions.
- Added a per-track completion guard to prevent duplicate `didJustFinish` events from advancing the queue multiple times.
- Added a playback-start error state and a maximum stream-resolution wait to avoid indefinite loading.
- Added short-lived search caching and provider-specific timeouts so search does not wait indefinitely for a slow source.
- Added optional Jamendo search. The app publisher must register for a Jamendo Client ID and enter it in Settings. Jamendo results are streamed from the API; offline downloading is not enabled for those tracks.
- Added MusicBrainz recording metadata lookup as a fallback for missing artist / album details and Cover Art Archive artwork when available.
- Removed Google / YouTube Music sign-in UI, cookie capture, cookie APIs in the native module and stored login-cookie usage. Legacy YouTube login cookies are cleared at startup.
- Removed the YouTube Data API key setting and its API-based playlist import. Public playlist import uses the app's existing YouTube module without asking for a YouTube API key.
- Kept the YouTube provider and SoundCloud provider, as requested.

## Not certified for Google Play
This ZIP is a development upgrade, not a legal certification or store-ready build. The retained YouTube provider uses NewPipeExtractor, an unofficial integration for search, browsing and stream extraction. No Google / YouTube login or Data API key is used, but that does not grant permission to extract or play YouTube audio. SoundCloud use also requires review against its current developer terms. Existing lyrics sources and artwork need their own rights review. See `PLAY_STORE_COMPLIANCE.md` and obtain legal review before submission.

## Verification
- `package.json` and `app.json` parse as valid JSON.
- All TypeScript / TSX files pass a TypeScript transpilation syntax check.
- A full Expo/Android build and runtime playback test were not run in this environment.
