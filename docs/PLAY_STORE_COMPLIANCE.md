# DotMusic Play Store readiness notes (v1.8.0)

This document records implementation boundaries; it is not a legal opinion or a Play approval guarantee.

## Changes in v1.8.0
- Removed Google / YouTube Music account sign-in and cookie handling from the app UI and native module.
- Removed the YouTube Data API key setting and the YouTube Data API playlist importer. Public playlist import now uses the existing NewPipe module and does not request an API key.
- Kept the YouTube search/provider functionality at the user's request.
- Added MusicBrainz recording metadata lookup as a fallback for artist and album identification. MusicBrainz supplies metadata, not audio rights or audio streams.
- Added optional Jamendo catalog search using the developer Client ID supplied by the app publisher. Jamendo is an online music provider; follow its current API terms and the license on each track.
- Kept local-library playback and the existing SoundCloud provider.

## Important Play Store limitation
The current YouTube provider uses NewPipeExtractor for search, stream resolution, browsing and playlist extraction. It is an unofficial integration, not an official YouTube API integration. Removing account login and API keys does **not** establish permission to extract or play YouTube audio in the app, and does not guarantee compliance with YouTube's Terms or Google Play's intellectual-property / impersonation / user-generated-content policies.

Before submitting to Google Play, obtain legal review and written authorization for every online audio source and each use (search, streaming, caching, downloads, background playback, artwork and lyrics). If YouTube authorization is not available, the Play Store build should disable in-app extraction and use a permitted hand-off to the official YouTube app/site, or remove that audio integration from the Play Store variant. Do not market the app as affiliated with YouTube, Google, SoundCloud, Nothing or Obsidian.

## MusicBrainz
MusicBrainz is used only to enrich artist / album metadata. Its public API has rate limits and attribution / data licensing requirements. Check current MusicBrainz API and data license requirements before release. Cover Art Archive images may have separate rights; only display artwork where permitted.

## Other release checklist
- Publish an accurate privacy policy and complete Play Console Data safety declarations.
- Request only necessary Android permissions and explain local audio access.
- Verify licenses/permissions for fonts, icons, artwork, lyrics and all bundled assets.
- Provide a copyright contact / takedown process and respond to valid claims.
- Test playback, queue transitions, offline behavior, background audio, accessibility, crashes and account/data deletion.
- Meet the target API level and Play Console testing / account requirements current at submission time.
