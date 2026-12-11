# Nibble 1.2.1

**Save the inspiration. Cook the recipe.**

Nibble is a Windows desktop cookbook that runs entirely on your PC. It turns recipes from websites, videos, pasted text and screenshots into editable recipes, and tracks your pantry. No account, subscription or paid AI is required.

## What you can do

- **Add a recipe** by writing it yourself, or import a recipe website, a page saved with the browser companion, pasted text, screenshots (offline OCR), or a TikTok, Instagram Reel or YouTube Short link. Every import becomes a draft you review before saving.
- **Organize** with favorites, collections, tags, search, filters and separate profiles. Imports are tagged automatically (cuisine, course, main ingredient, diet and more), and you can add several recipes to a collection at once. Unfinished imports wait in **Drafts**.
- **Cook** with ingredient checklists, timers and scaling. Print, export JSON, and back up or restore everything.
- **Cover photos** are picked from the website automatically. Change them, remove them, or paste your own with Ctrl+V.
- **Pantry:** track groceries by purchase, scan receipts, get storage reminders, build a shopping list from a recipe, and deduct what you cooked.
- **Nutrition:** published values stay separate from estimates, and unknown values never become zero. Add your own free USDA key in Settings for ingredient estimates.

## Run it

Requires Windows 10/11 and Node.js 24 LTS.

```powershell
git clone https://github.com/hvo7/Nibble.git
cd Nibble
npm ci
npm run build
npm start
```

After the first build, double-click `Start-Nibble.cmd`. Optional free tools (yt-dlp, Deno, FFmpeg, Python with Whisper, Ollama) are covered in [Setup](docs/SETUP.md).

## Develop

| Command | What it does |
| --- | --- |
| `npm run staging` | Build and open a separate staging copy with its own data (`Start-Nibble-Staging.cmd` does the same) |
| `npm run preview:staging` | Browser preview of the real interface with test data |
| `npm test` | Unit and integration tests |
| `npm run verify:staging` | Full check: tests, launchers, imports, UI workflows and a staging build |
| `npm run build` | Production build used by `Start-Nibble.cmd` |
| `npm run verify:parity` | Confirm staging and production contain the same code |
| `npm run package:win` | Unsigned Windows installer under `release/<version>/` |

| Folder | Purpose |
| --- | --- |
| `src/` | React interface and shared recipe, pantry and parsing logic |
| `electron/` | Desktop back end: SQLite, imports, media, network and OCR |
| `src/browser-companion/` | Browser companion source; the build writes it to `browser-companion/` |
| `workers/` | Optional local speech transcription |
| `tests/`, `scripts/` | Tests, build, launch and packaging tools |
| `docs/` | Setup, architecture and feature guides |

## Privacy

Recipes, photos and pantry data are stored locally. Website imports contact only the recipe site and its image host. The browser companion reads only the page you choose. Profiles organize content but are not password-protected. Backups can contain personal recipes and photos, so keep them private.

## More

[Changelog](CHANGELOG.md) · [Setup](docs/SETUP.md) · [Pantry](docs/PANTRY.md) · [Collections and tags](docs/COLLECTIONS_AND_TAGS.md) · [Browser imports](docs/BROWSER_IMPORT.md) · [Website imports](docs/WEBSITE_IMPORT.md) · [Cover photos](docs/RECIPE_COVER_PHOTOS.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md) · [Architecture](docs/ARCHITECTURE.md) · [Packaging](docs/PACKAGING.md) · [Licenses](docs/LICENSES.md)

## License

[Apache License 2.0](LICENSE). Third-party components keep their own notices.
