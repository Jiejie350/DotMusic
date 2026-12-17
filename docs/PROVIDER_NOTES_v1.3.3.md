# DotMusic v1.3.3 provider notes

## Lyrics

- Added Lyrics.ovh as an optional plain-text lyrics provider.
- Plain lyrics are displayed as a readable, non-synchronized page. They are not assigned invented timestamps and cannot seek the audio by lyric line.
- Existing LRCLIB, NetEase and KuGou providers remain available. LRCLIB can return synced or plain records; this app continues to use its synced LRC field when available.

## Music playback sources

The current app's playable music adapters remain Audius, Jamendo (requires a Jamendo Client ID), and a user's own Navidrome/Subsonic or Jellyfin server. Spotify and YouTube Music integrations in this project are metadata/import features, not full-track playback.

No extra commercial-catalog provider was added in this build. SoundCloud's official API requires a registered app and authenticated access for API use; its documentation also distinguishes fully playable, preview-only and blocked tracks. It would be misleading to label a metadata or preview integration as a full-song source. A proper SoundCloud adapter needs an approved app/auth flow and playback handling for its stream/transcoding URLs.

## v1.3.4 provider additions

- Funkwhale search/playback: configure a public Funkwhale instance URL in Settings. Search uses its public v1 tracks endpoint and only returns entries marked playable with a listen URL. Availability and catalog depend on the chosen instance; this is not a global commercial catalog.
- Musixmatch lyrics: optional API key stored in Android SecureStore. Searches for matching title, artist and (when available) duration before requesting plain-text lyrics. It is not synchronized lyrics, and API plan/permission limits apply.
- Existing Audius, Jamendo, Subsonic/Jellyfin, LRCLIB, NetEase, KuGou and Lyrics.ovh integrations are retained.

SoundCloud and Audiomack are not silently represented as integrated: their official API authentication and playback requirements need a proper app registration/OAuth implementation. No unofficial scraping or stream extraction was added.
