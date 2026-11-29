# Changelog

## Staging — recipe videos from TikTok, Instagram Reels and YouTube Shorts

- Paste an individual TikTok, Instagram Reel or YouTube Short link to build one review draft from its caption, a recipe page linked in the caption, on-screen text and spoken audio. Uses the optional, free yt-dlp tool (plus Deno for YouTube and FFmpeg for on-screen text).
- On-screen text reading now samples short videos about every second and isolates outlined and boxed caption styles before OCR; repeated readings are merged. Uploaded videos use the same reader.
- What is said is turned into suggested ingredients (with the heard phrase and timestamp) and steps. Platform caption files are used before local Whisper. Each tool can be missing without failing the import.
- Settings adds a **Recipe videos from links** panel (yt-dlp path, optional browser sign-in for Instagram, tool checks). Library filter adds YouTube.
- Production and version numbers remain unchanged.

## Staging — pantry, receipt photos and cooking

- Added profile-isolated pantry batches, receipt-photo OCR with review, optional camera capture, source-linked storage reminders, shopping shortages and confirmed cooking deductions.
- Added shared motion, reduced-motion handling, search/list performance improvements and pantry backup/recovery checks.
- Production and version numbers remain unchanged. See [staging behavior and validation](docs/PANTRY_STAGING.md).

## Production update - October 26, 2026 (version unchanged)

- Promoted embedded browser-companion dish photos and Ctrl+V cover selection from staging.
- Browser JSON carries photo bytes and source details; imports apply the photo offline. Older files still work.
- Production builds now bundle the companion from shared source and verify its runtime matches staging.
- App and production companion remain at 1.0.1; no new release version or tag. See [deployment details](docs/PRODUCTION_BROWSER_COVERS_2026-10-26.md).

## 1.0.1 - October 25, 2026

- Fixed the website-photo decoder mismatch: PNG, JPEG and WebP downloads now use one tested local decoder in staging and production.
- Packaged the decoder and native dependencies, retained safe photo failure details and expanded bounded candidate fallback.
- Added staging/production source and bundle parity checks and a visible version in Settings.
- Preserved existing recipes and production data. See [verification and live-check limitations](docs/RELEASE_1.0.1.md).

## 1.0.0 - October 25, 2026

Initial GitHub release, promoting the approved staging application to production.

### Added

- Local recipe library with profiles, favorites, collections, tags, search and bulk organization.
- One review draft for website links, saved browser recipe files, text and screenshots, with source evidence and conflict review.
- Automatic dish-photo selection for direct website imports, secure download and local cover storage.
- Choose, change and remove cover-photo controls.
- Full saved-recipe page with ingredients, instructions, notes, nutrition, source details and cooking controls.
- Local English OCR, optional local AI/video processors, optional free USDA integration, printing, JSON export and backup/restore.
- Isolated staging, actual-app browser preview, automated behavioral/security checks, and documented Windows packaging.

### Fixed

- Save recipe persists the draft and switches the workspace to the full saved-recipe page. Saved cards and Open saved recipe use that same page.
- Drafts replaces Import History in the sidebar; saved and trashed recipes no longer clutter pending work.
- Save failures retain edits and allow retries. Duplicate and supplemental-source flows preserve recipe identity and source evidence.
- Photo failures, malformed URLs, placeholders and unrelated page imagery do not discard extracted recipes.

### Data and compatibility

- Versioned application/package/companion metadata is 1.0.0. Existing user recipes are not replaced by staging data.
- Published nutrition remains distinct from estimates, and missing values are never treated as zero.
- Automatic photos apply to new direct website imports; existing recipes are not backfilled. Saved browser files remain offline.
- Windows packages are unsigned. No automatic updater, hosted account or paid AI platform is introduced.

See [release verification and remaining checks](docs/RELEASE_1.0.0.md). Historical local 0.2.x reports remain in docs.
