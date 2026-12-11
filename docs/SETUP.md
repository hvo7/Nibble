# Setup and optional free tools

## Desktop app

1. Install Node.js 24 LTS from https://nodejs.org/.
2. In this project folder run `npm ci`, then `npm run dev`.
3. Create a local profile. This is a device-local organizer, not an authenticated online account.
4. Use **Write a recipe**, pasted text, or a public HTTPS website recipe immediately.
5. Open Settings to choose the processing tools you want.

The renderer intentionally does not simulate persistence in a regular web browser. Start Electron to use the app.

## Screenshot OCR

Enable **Read screenshots with local OCR** in Settings. Tesseract.js and its WASM runtime are app dependencies. On the first OCR run, the worker fetches the English trained-data file and caches it locally. The approximate 10–20 MB download depends on the upstream model. No screenshot is sent to an AI service.

Use Choose files, drag/drop images, or Ctrl+V. Multiple images are processed in the displayed order. Crop unrelated comments and navigation first. Exact repeated lines across screenshots are deduplicated; different amounts remain for review.

## Local recipe organization with Ollama

1. Install/start the free local Ollama app: https://ollama.com/download.
2. Install a local, appropriately licensed model. Start with a small instruction model (roughly 1.5B–3B parameters) for typical laptops.
3. Review that exact model's model card/license before distribution. Nibble does not bundle or silently download a model.
4. In Settings click **Check tools**, select the installed local model, and enable local AI.

Nibble talks only to `127.0.0.1:11434`; there is no hosted AI provider selection. Remote/cloud-tagged models are excluded. A local model typically takes roughly 1–3 GB for this size class, with substantial RAM overhead. Larger models need more memory. CPU processing can be slow. Model output remains a reviewable suggestion; no model output executes code.

## Local video transcription

Use a Python version supported by the installed faster-whisper/CTranslate2 wheels. Python 3.11 or 3.12 is a conservative setup choice. A newer Python install alone does not guarantee wheel availability.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r workers/requirements.txt
.\.venv\Scripts\python.exe workers/setup_transcription.py --model tiny
```

The last command explicitly downloads a model. Tiny is roughly 75 MB, base roughly 145 MB, and small roughly 500 MB; actual converted-model files and caches vary. The runtime worker uses `local_files_only=True` and does not silently download missing models.

Install an appropriate FFmpeg build from https://ffmpeg.org/download.html and review its license/configuration. In Settings enter the absolute paths of your Python executable and `ffmpeg.exe`. Save, check tools, and enable video processing. Shell commands are not accepted in these fields; supply one executable path only.

Transcription is optional. Without it, Nibble still uses a video's own captions file (TikTok and YouTube often provide one) and its on-screen text.

Videos are limited to 250 MB and 10 minutes. With FFmpeg on PATH (or its path in Settings), on-screen text is read from frames sampled about every second in short videos (every 1–2 s up to 2 minutes, sparser for longer videos, at most 60 moments). Each frame is read twice: once tuned for outlined white captions and once for dark text on a light box. Repeated readings of the same caption are merged. Overlays shown for well under a second can still be missed.

## TikTok, Instagram Reels and YouTube Shorts links

Paste the link to an individual video in **New recipe**. Nibble uses the free, open-source [yt-dlp](https://github.com/yt-dlp/yt-dlp) to save the public video on this device, then builds one review draft from:

1. **The caption** (description), parsed like pasted text. Emoji bullets, hashtags and keycap step numbers are cleaned first.
2. **A recipe page linked in the caption**, when the caption itself has no ingredient list. Shops, link hubs and social profiles are skipped. If that page has the full recipe, the video is not processed further.
3. **On-screen text** read from video frames (needs FFmpeg).
4. **What is said**: the platform's own captions file when available, otherwise local Whisper transcription when enabled.

Ingredients come from the most reliable single source (caption, then on-screen text, then speech) rather than being mixed. Missing steps are filled from the next source. Foods mentioned in the video but missing from the list are flagged in the review notes. Anything taken from speech is marked as a suggestion and shows what was heard and when. The platform thumbnail (or a frame) becomes the cover. The downloaded video is kept with your other original media unless you remove originals in Settings.

### When yt-dlp is missing or the download fails

Added in 1.2.1. Nibble still opens the post's public page and reads the **caption** from it, so recipes written in the caption of an Instagram post or Reel (or a TikTok) import without any extra tools:

- The caption is parsed like pasted text. Ingredients, steps, the dish name and automatic food tags come from it.
- Viewer comments, like counts and "More posts" sections are never used.
- The creator is filled in, and the post's picture becomes the cover when the page provides one.
- The review notes say the recipe came from the caption and that the video itself was not read.
- If the caption has no ingredient list (for example "recipe in my cookbook"), the draft is left empty and the note says so. Install yt-dlp to read what is said and shown in the video, or paste the recipe text.
- Private posts and posts that Instagram only shows after signing in cannot be read this way.

Install the tools once in PowerShell, then restart Nibble and choose **Check tools** in Settings:

```powershell
winget install yt-dlp.yt-dlp      # downloader (official build includes browser impersonation)
winget install DenoLand.Deno      # JavaScript runtime yt-dlp needs for YouTube
winget install Gyan.FFmpeg        # on-screen text and sharper video downloads
```

If a site stops working, update yt-dlp first: `winget upgrade yt-dlp.yt-dlp` (or `yt-dlp -U`).

**Instagram sign-in.** Instagram usually shows reels only to signed-in viewers. In Settings → Recipe videos from links, choose the browser where you are signed in. yt-dlp then reads that browser's sign-in on this computer for each download and sends it only to the video's own site; Nibble never stores it. Firefox is the most reliable on Windows because Chrome and Edge encrypt and lock their sign-in data. Leave it on "No browser" for public TikTok and YouTube videos.

yt-dlp runs with a fixed argument list: user configuration files and plugins are ignored, there is no shell and no post-download command, only one item is fetched, and size and duration limits apply. Only individual-video links are accepted (for example `tiktok.com/@user/video/…`, `vm.tiktok.com/…`, `instagram.com/reel/…`, `youtube.com/shorts/…`, `youtu.be/…`); tracking parameters are removed. Private videos you cannot view are not unlocked. Import videos for your own cooking notes and keep the creator credit.

## Nutrition: USDA FoodData Central

1. Obtain your own free API key at https://fdc.nal.usda.gov/api-key-signup.
2. Save it in Settings. Nibble encrypts the key using Electron safeStorage, backed by the operating system.
3. Open a recipe's Nutrition tab, search for an ingredient, and confirm the appropriate food record and edible gram weight.

The default documented limit is 1,000 requests/hour/IP. Nibble handles rate limits without purchasing an upgrade. Confirmed food details are cached. Search and uncached records need connectivity.

Use raw vs cooked records deliberately. A source volume is not silently converted to grams. Select a USDA portion or enter a measured weight. Unknown nutrients and unmatched ingredients produce a partial estimate. Manual/source nutrition remains separate, with an explicit basis.

## Development isolation

For automated smoke tests set `NIBBLE_DATA_DIR` to a temporary directory before launching Electron. This override is ignored in packaged builds. User data normally lives under Electron's platform-specific userData directory, usually `%APPDATA%/nibble` for this development package.

Keep API keys, personal backups, original media, model caches, and SQLite databases out of source control. No developer API key belongs in the installer.
