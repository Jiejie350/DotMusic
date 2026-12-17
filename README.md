# dot.

Minimal, Nothing-inspired local music player (React Native, Expo dev build, Android).

- Plays music from the phone; title/artist/album come from the file tags (small local native module)
- Synced lyrics from LRCLIB, NetEase and Kugou. Each provider can be switched off, and the player's
  LYRICS button picks a provider for a single song (AUTO, LRCLIB, NETEASE, KUGOU)
- Settings > Lock screen lyrics: puts the current line on the lock screen media card
- Search: Audius (no account), Jamendo (free Client ID), your own Navidrome/Subsonic or Jellyfin server, plus songs on the phone
- Albums: paste a YT Music album link; tracks are matched to songs on the phone
- YT Music albums are read with your own YouTube Data API key (no account login exists)

Design tokens live in `src/theme.ts` (one hue, 357deg, for every shade) so a design system can replace them in one place.

## Build
Push to GitHub, then Actions > Build APK > download `DotMusic-apk`.
This needs a dev build, not Expo Go, because of the native module.
Preview image for store listings / link cards: `docs/preview.png`.

## Provider integrations

### Music and playback sources
- **Audius** — public catalog search/trending and Audius stream URLs.
- **Jamendo** — licensed catalog/audio; requires your own Jamendo Client ID.
- **Subsonic-compatible servers** — Navidrome, Airsonic and Gonic using your server credentials.
- **Jellyfin** — authenticated personal-library search and streaming.
- **On-device library** — local files read through the Android native module.
- **YouTube Data API** — playlist/album metadata import using your own API key; it is not an audio-stream resolver.

### Synchronized lyrics
- **LRCLIB** — exact lookup and search; synced LRC preferred.
- **NetEase Cloud Music** — public web lyric endpoint; LRC.
- **KuGou** — lyric search/download endpoint; LRC.

These three are the implemented synced-lyrics adapters. Other community projects/providers should not be presented as integrated until their current API, licensing, and response format have been verified and an adapter has been tested. The current player parses timestamped LRC; it does not yet render per-word TTML/Karaoke timing.

### Artwork enrichment
- **iTunes Search API** — fills missing artwork from a track match.
- **MusicBrainz** — recording/release identification fallback.
- **Cover Art Archive** — release cover image fallback.

Artwork enrichment is enabled by default and can be disabled in Settings. Requests are limited to the first 12 missing-art search results, and original song results remain available if enrichment fails. MusicBrainz requests include an application User-Agent and are rate-limited.

### Not implemented as audio providers
Deezer, Apple Music, Last.fm, Spotify, YouTube Music, BetterLyrics, SimpMusic, Unison, lrc.red and Binimum are not claimed as working DotMusic adapters in this build. Some are catalog/services or community projects rather than unrestricted streaming APIs; add them only through documented, permitted interfaces. Do not scrape protected streams or embed third-party credentials in the app.


## Interface refresh (1.2.0)

- Added a persistent bottom navigation bar for Home, Search, Your Library, and Settings.
- Refreshed the home library with clearer hierarchy, cleaner track rows, and a compact mini-player.
- Updated the palette to a restrained Nothing-inspired black, white, and signal-red theme.
- The interface borrows familiar music-player patterns without copying Spotify or Obsidian branding.

## Search metadata upgrade (1.3.2)

- Search results now try to identify the actual recording artist using an exact-title iTunes catalog match, rather than always treating an Audius uploader profile as the artist.
- Matching considers track duration and avoids replacing known artists from other sources when the catalog match disagrees.
- Search rows show artist, album (when available), and the original provider.
- Metadata lookup is independent of the artwork toggle; disabling artwork lookup still allows artist identification.
- The original provider ID, audio URL, and playback source are preserved. Catalog matching changes display metadata only, and unmatched tracks remain playable with their original metadata.


### v1.3.4 provider additions

- **Funkwhale**: add a public instance URL under Settings → Music Sources. DotMusic searches that instance's public track catalog and plays tracks that expose a playable listen URL. Catalog size and access depend on the selected instance.
- **Musixmatch lyrics**: optionally add a developer API key under Settings → Musixmatch Lyrics. The key is stored in Android SecureStore. This integration returns plain-text lyrics, not synchronized lines; API access depends on the key's plan and permissions.
- Existing Audius, Jamendo, Navidrome/Subsonic, Jellyfin, LRCLIB, NetEase, KuGou and Lyrics.ovh integrations remain.

SoundCloud and Audiomack are not included in this build because their official authentication and playback requirements need a proper app registration and secure OAuth flow.


## v1.3.5 — Obsidian-style experience foundation

This update expands lyrics presentation, immersive artwork, queue rows, and playback/audio preferences. See `docs/OBSIDIAN_STYLE_UPGRADE_v1.3.5.md` for the exact feature list and important capability limits. Advanced Android DSP (EQ/spatial effects), Dolby Atmos control, bit-perfect output, downloads, translation, and AutoMix are not falsely advertised as active; they need additional native playback work or provider support.

## v1.4.0
- YouTube Music search and playback through NewPipeExtractor (unofficial, may break when YouTube changes things), with Audius as backup. This supersedes the earlier "Not implemented as audio providers" note for YouTube Music.
- LRCMux added as a synced lyrics fallback.
- NewPipeExtractor is GPL-3.0, so builds that include it must be distributed under GPL-3.0.
- Signed builds: add the repo secrets KEYSTORE_BASE64, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD. Without them the APK is signed with the public debug key. Push a tag like v1.4.0 to publish a GitHub Release.
- Spotify login and Spotify album/playlist import have been removed.

## v1.6.0
- Music sources are now YouTube Music (first), SoundCloud (second, and the playback fallback), plus optional Jamendo and Funkwhale. Audius, Navidrome/Subsonic and Jellyfin were removed; older README sections that mention them are historical.
- `.gitignore` now ignores only the root `android/` and `ios/`, so native module sources get committed.

## v1.7.0
- Offline downloads for YouTube Music and SoundCloud songs (player > Download, listed under Your library > Downloads). Files stay in app storage and are removed on uninstall. HLS-only tracks cannot be downloaded.

## v1.7.2
- Covers: local songs now get real cover images (embedded art or album art, cached in app storage) because Android 10+ no longer serves the old album-art URLs. Missing ones fall back to an online lookup.
- Artist: read from the file tags, then the "Artist - Title" file name, then an online lookup by title and length. Results are remembered between launches.
- Lock screen: the current lyric now sits on the title line (song and artist move to the second line), which always-on displays tend to show.
- Lyrics: the artist is resolved before lyrics are searched, LRCLIB also searches without an artist, and cover art now reaches the lock screen for local songs.
- Notification: new native module `dot-media` draws the playback notification and lock screen card with Previous / Play-Pause / Next buttons (and a seek bar). It replaces expo-audio's lock screen card; if a build lacks the module, the old card is used.
- Search: the source buttons are gone. Every search runs across YouTube Music, SoundCloud and any other enabled source automatically.
- Home: "Search across sources" is replaced by YouTube Music shelves (Famous albums, New albums, Community playlists, Throwbacks). Tap one to see its tracks and play.
- Song menu: the "···" on song rows (home, search, album/playlist pages) now opens a menu: Play next, Add to queue, Save, Add to playlist, Download.
- Player: the Save / + List / Lyrics / Source / Download buttons are one strip that scrolls sideways.
- Lyrics source picker moved from the player to the lyrics page (SOURCE button, top right).
- Lyrics: two new sources, SIMPMUSIC (looks up YouTube Music songs by video id, so no guessing) and QQ MUSIC. Every result from every source is now checked against the song's title, artist and length, and synced lyrics that run past the end of the song are rejected. Earlier saved lyrics (some were the wrong song) are ignored and fetched again.
- Historical v1.7.2 note: Google sign-in existed in that build. It was removed in v1.8.0; current builds are guest-only and do not retain YouTube login cookies.
- Home: 13 shelves (albums by genre, community playlists, throwbacks, chill, workout, K-pop...) that load one after another. The 'Jump back in' section only shows when signed in with Google, with a card for your YT Music likes.
- Search: empty page shows your last 5 searches, suggestions from the artists you play most, and a category grid. Typing shows matches from past searches and songs.
- Home now follows YouTube Music's own layout: mood chips (All, Energize, Relax...), song-mix lists in pages of four, big mix cards and cover shelves, loaded straight from YouTube Music (personal when signed in, generic as guest). If YouTube does not answer, the fixed shelves are shown instead.
- Library page redesigned: Library / Downloads switch with a history button, collections (Liked Songs, your playlists, your YouTube Music playlists when signed in), Local folders on the device, Import cards, and a + button to create a playlist.
- Lock screen lyrics are now an overlay: with music playing, turning the screen on shows the current line (and the lines around it) full screen over the lock screen. Tap to close. It needs Display over other apps (the toggle opens that setting). The notification no longer carries the lyric unless 'Lyric in notification' is on.
- Now Playing redesigned: background gradient taken from the cover, big rounded cover, title/artist with a ⋮ menu (save, playlist, download, sleep timer...), slim seek bar with a knob, big play button, and a bottom row for lyrics, add to playlist, queue, shuffle and repeat. Shuffle and repeat (off / all / one) are new.

## v1.8.0 update
- Removed Google / YouTube Music sign-in and all app-side cookie login handling. The YouTube search/provider remains available as requested.
- Removed the YouTube Data API key setting. Public YouTube playlist import no longer asks for a YouTube API key.
- Added MusicBrainz metadata fallback for artist / album identification (metadata only, not streaming), plus optional Jamendo track search using the publisher's Jamendo Client ID.
- Added search-result caching and provider timeouts to prevent searches from waiting indefinitely.
- Added a configurable queue transition delay (off, 1, 2, 3, 5 or 10 seconds).
- Fixed duplicate end-of-track handling and added a playback-start error boundary.
- Replaced the home-page lettermark with the app icon and wired the player progress control to the dotted / solid setting.
- See `docs/PLAY_STORE_COMPLIANCE.md` before any store submission. The retained NewPipe-based YouTube provider is unofficial and is not guaranteed to meet YouTube or Google Play policies.
