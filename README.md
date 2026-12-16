# dot.

Minimal, Nothing-inspired local music player (React Native, Expo dev build, Android).

- Plays music from the phone; title/artist/album come from the file tags (small local native module)
- Synced lyrics from LRCLIB, NetEase and Kugou. Each provider can be switched off, and the player's
  LYRICS button picks a provider for a single song (AUTO, LRCLIB, NETEASE, KUGOU)
- Settings > Lock screen lyrics: puts the current line on the lock screen media card
- Search: Audius (no account), Jamendo (free Client ID), your own Navidrome/Subsonic or Jellyfin server, plus songs on the phone
- Albums: paste a Spotify / YT Music album link; tracks are matched to songs on the phone
- Spotify login uses your own free Client ID (redirect URI `dotmusic://callback`)
- YT Music albums are read with your own YouTube Data API key (no account login exists)

Design tokens live in `src/theme.ts` (one hue, 357deg, for every shade) so a design system can replace them in one place.

## Build
Push to GitHub, then Actions > Build APK > download `DotMusic-apk`.
This needs a dev build, not Expo Go, because of the native module.
Preview image for store listings / link cards: `docs/preview.png`.
