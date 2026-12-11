# Changelog

## 1.2.1 - December 11, 2026

- **Instagram and TikTok without yt-dlp:** when yt-dlp is not installed or cannot download the video, Nibble now reads the recipe from the post's public caption. Viewer comments are left out, the creator is filled in, and the post's picture becomes the cover. If the caption has no ingredient list, the draft says so. See [Setup](docs/SETUP.md#when-yt-dlp-is-missing-or-the-download-fails).
- **Fix:** bulleted ingredient lines such as "- Diced cooked shrimp" are no longer merged into the line above.

## 1.2.0 - December 11, 2026

- **Add Recipe:** the sidebar button (was Import Recipe) now offers writing a new recipe alongside every import option.
- **Collections:** click recipes to select several at once and add them in one step, or import or write a new recipe straight into a collection.
- **Automatic food tags:** every import is tagged offline from its title, ingredients, steps, video caption and hashtags, and the website's own cuisine and category labels. Tags are picked from your existing tags, appear in the review draft, and can be changed before saving. See [Collections and automatic tags](docs/COLLECTIONS_AND_TAGS.md).
- Recipe drafts show their tags under the title, with a remove button on each.
- An empty collection shows your saved recipes in the middle of the page to pick from.

## 1.1.0 - December 11, 2026

- **Pantry:** track groceries as purchase batches with store, date and storage place. Scan receipts from a photo or webcam, review the lines, then add them to stock. Storage reminders come from curated USDA and FoodSafety.gov rules. See [Pantry](docs/PANTRY.md).
- **Cook recipe:** compare a recipe with the pantry, send shortages to a shopping list, and deduct what you used, oldest batches first.
- **Recipe videos:** paste a TikTok, Instagram Reel or YouTube Short link. Nibble combines the caption, any linked recipe page, on-screen text and speech into one draft. Needs the free yt-dlp tool (plus Deno, FFmpeg and Whisper for more). See [Setup](docs/SETUP.md#tiktok-instagram-reels-and-youtube-shorts-links).
- Smoother motion with a reduced-motion setting, and faster search on large libraries and pantries.
- Removed old release reports, design drafts and the one-time 1.0.0 publish script.

## 1.0.1 - October 25, 2026

- Website photos (PNG, JPEG, WebP) use one bundled decoder in every build.
- The browser companion embeds the dish photo, and Ctrl+V pastes a cover photo (Oct 26 update).
- Settings shows the running version.

## 1.0.0 - October 25, 2026

First release: local recipe library with profiles, favorites, collections and tags; imports from websites, saved browser pages, text and screenshots into a reviewable draft; automatic cover photos; cooking mode; offline English OCR; optional USDA nutrition; print, JSON export and backup/restore.
