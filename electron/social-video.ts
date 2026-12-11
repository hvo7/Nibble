import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Settings } from '../src/shared/model';
import type { SocialVideoLink } from '../src/shared/social-video';
import { attr, documentFor, nodes, tag } from './website-dom';

export type ToolRunner = (executable: string, args: string[], signal?: AbortSignal, timeout?: number) => Promise<string>;
const text = (max: number) => z.string().max(max).nullish().catch(null);
/** Only the fields Nibble uses. Unknown or malformed values are ignored, never trusted. */
export const socialInfoSchema = z.object({
  title: text(5000), description: text(100000), uploader: text(300), uploader_id: text(300), channel: text(300), creator: text(300),
  duration: z.number().finite().nonnegative().nullish().catch(null), webpage_url: text(2000), extractor_key: text(100),
});
export type SocialInfo = z.infer<typeof socialInfoSchema>;
export type SocialDownload = { info: SocialInfo; videoFile: string | null; thumbnailFile: string | null; subtitles: { language: string; text: string } | null; problem: string };

/**
 * yt-dlp runs with a fixed argument list: no user configuration files, no shell,
 * no post-download commands, one item only, and size/duration limits. The URL is
 * the canonical link rebuilt by socialVideoLink and always follows "--".
 */
export function ytDlpArgs(link: SocialVideoLink, options: { directory: string; video: boolean; merge: boolean; ffmpegPath?: string; cookies?: Settings['socialCookies'] }): string[] {
  const args = ['--ignore-config', '--no-plugin-dirs', '--no-playlist', '--playlist-items', '1', '--no-progress', '--no-mtime', '--no-abort-on-error',
    '--socket-timeout', '30', '--retries', '2', '--max-filesize', '250M', '--match-filters', 'duration<=?600',
    '-P', options.directory, '-o', 'video.%(ext)s', '-o', 'infojson:info', '-o', 'thumbnail:thumb', '-o', 'subtitle:subs', '-o', 'pl_infojson:playlist',
    '--write-info-json', '--write-thumbnail', '--write-subs', '--write-auto-subs', '--sub-langs', 'en.*,eng.*,-live_chat', '--sub-format', 'vtt/srt/best'];
  if (!options.video) args.push('--skip-download');
  // A merged 720–1080p file reads on-screen text far better than a 360p single file.
  else if (options.merge) args.push('-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '-S', 'vcodec:h264,res,acodec:m4a', '--merge-output-format', 'mp4');
  else args.push('-f', 'b[height<=1080]/b');
  if (options.ffmpegPath && options.ffmpegPath !== 'ffmpeg') args.push('--ffmpeg-location', options.ffmpegPath);
  if (options.cookies) args.push('--cookies-from-browser', options.cookies);
  args.push('--', link.url);
  return args;
}

const subtitleRank = (language: string) => language === 'en-orig' ? 0 : language === 'en' ? 1 : /^en[-_]/.test(language) ? 2 : /^eng/.test(language) ? 3 : 4;
/** Reads what yt-dlp left in its private working folder, whatever its exit status. */
export function collectSocialDownload(directory: string): Omit<SocialDownload, 'problem'> | null {
  if (!existsSync(directory)) return null;
  const files = readdirSync(directory);
  const infoFile = files.find(name => name === 'info.info.json');
  if (!infoFile || statSync(path.join(directory, infoFile)).size > 20 * 1024 * 1024) return null;
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(path.join(directory, infoFile), 'utf8')); } catch { return null; }
  const parsed = socialInfoSchema.safeParse(raw);
  if (!parsed.success) return null;
  const video = files.filter(name => /^video\.(mp4|webm|mov|mkv)$/i.test(name)).map(name => path.join(directory, name))
    .find(file => { const size = statSync(file).size; return size > 1000 && size <= 250 * 1024 * 1024; }) ?? null;
  const thumbnail = files.filter(name => /^thumb\.(jpe?g|png|webp)$/i.test(name)).map(name => path.join(directory, name))
    .find(file => statSync(file).size <= 8 * 1024 * 1024) ?? null;
  const subtitle = files.map(name => name.match(/^subs\.(.+)\.(vtt|srt)$/i)).filter((match): match is RegExpMatchArray => !!match)
    .sort((a, b) => subtitleRank(a[1]) - subtitleRank(b[1]))[0];
  const subtitles = subtitle && statSync(path.join(directory, subtitle[0])).size <= 2 * 1024 * 1024
    ? { language: subtitle[1], text: readFileSync(path.join(directory, subtitle[0]), 'utf8') } : null;
  return { info: parsed.data, videoFile: video, thumbnailFile: thumbnail, subtitles };
}

/** Plain-language reasons for the common yt-dlp failures. Paths and raw logs stay out of the draft. */
export function socialDownloadFailure(error: unknown, platform: string): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code === 'ENOENT' || /ENOENT|not recognized|cannot find/i.test(message)) return `yt-dlp is not installed, so Nibble could not download the ${platform} video. Install it (Settings → Recipe videos from links), or paste the caption, add screenshots, or upload the video file.`;
  if (/does not pass filter|duration/i.test(message)) return 'This video is longer than 10 minutes, so it was not downloaded. Paste the caption or upload a shorter clip.';
  if (/not a bot|confirm you.?re not/i.test(message)) return `${platform} asked to confirm you are not a bot. In Settings → Recipe videos from links, choose the browser you are signed in with, then retry.`;
  if (/login required|log in|sign in|logged-in|cookies|locked behind the login|rate-?limit/i.test(message)) return `${platform} only shows this video to signed-in viewers. In Settings → Recipe videos from links, choose the browser where you are signed in to ${platform} (Firefox works best on Windows), then retry.`;
  if (/could not copy|cookie database|decrypt|app-bound|permission denied.*cookies/i.test(message)) return 'yt-dlp could not read the sign-in from the selected browser. Close that browser completely and retry, or choose Firefox in Settings.';
  if (/JavaScript runtime|n challenge|EJS|signature/i.test(message)) return 'YouTube needs a JavaScript runtime for yt-dlp. Install Deno (see Settings → Recipe videos from links), then retry.';
  if (/impersonat/i.test(message)) return 'This site needs yt-dlp\'s browser-impersonation support. Use the official yt-dlp.exe (winget or GitHub release), which includes it.';
  if (/private|unavailable|not available|removed|deleted|does not exist|no longer|HTTP Error 404|not found/i.test(message)) return `This ${platform} video is private, removed or unavailable.`;
  if (/Unsupported URL/i.test(message)) return 'yt-dlp does not support this link. Copy the link to the individual video and try again.';
  if (/timed out/i.test(message)) return 'The video download timed out. Check your connection and retry.';
  const safe = errorLine(message);
  return `yt-dlp could not download this ${platform} video.${safe ? ' ' + safe : ''} Updating yt-dlp often fixes this ("yt-dlp -U" or "winget upgrade yt-dlp").`;
}
/** The first yt-dlp ERROR line, without local paths. */
function errorLine(message: string) {
  const line = message.split('\n').map(value => value.trim()).find(value => /^ERROR:/i.test(value))?.replace(/^ERROR:\s*(?:\[[^\]]+\]\s*)?/i, '') ?? '';
  return line.replace(/[A-Za-z]:\\[^\s'"]+|\/(?:home|Users|tmp|var)\/[^\s'"]+/g, '[file]').slice(0, 240);
}

/** Downloads the caption, captions file, thumbnail and (optionally) a capped video. */
export async function downloadSocialVideo(run: ToolRunner, settings: Settings, link: SocialVideoLink, directory: string, options: { video: boolean; merge: boolean }, signal: AbortSignal): Promise<SocialDownload> {
  mkdirSync(directory, { recursive: true });
  let failure: unknown = null, output = '';
  try { output = await run(settings.ytDlpPath || 'yt-dlp', ytDlpArgs(link, { directory, ...options, ffmpegPath: settings.ffmpegPath, cookies: settings.socialCookies }), signal, 240000); }
  catch (error) { signal.throwIfAborted(); failure = error; }
  const collected = collectSocialDownload(directory);
  // yt-dlp prints filter skips as ordinary output and still exits successfully.
  if (!collected) throw failure ?? new Error(/does not pass filter/i.test(output) ? 'does not pass filter (duration)' : 'yt-dlp returned no video information.');
  // With --no-abort-on-error a side file (often a rate-limited captions file) can fail while the video succeeds.
  const complete = !options.video || !!collected.videoFile;
  const problem = failure && complete ? `yt-dlp reported a problem, but the video information was saved. ${errorLine(failure instanceof Error ? failure.message : String(failure))}`.trim()
    : failure ? socialDownloadFailure(failure, link.platform)
    : !complete ? 'The video file itself could not be downloaded, so only the caption and captions were read.' : '';
  return { ...collected, problem };
}

export type PageCaption = { caption: string; creator: string; image: string };
const COMMENT_HEADER = /^[A-Za-z0-9._]{1,30} (?:Verified )?\d{1,3}\s?[smhdwy]$/;
const PAGE_END = /^(?:Like [\d.,]+[KMB]?|Log in to like or comment\.?|View all [\d.,]+ comments|More posts from .+|Add a comment…?)$/i;
const POST_HEADER = /^([A-Za-z0-9._]{1,30}) (?:Verified )?(?:Edited • )?(?:\d{1,3}\s?[smhdwy]|[A-Z][a-z]+ \d{1,2}(?:, \d{4})?)\s+(\S.*)$/;
/**
 * The caption of a public Instagram or TikTok post, read from the page Nibble can
 * already fetch. Used when yt-dlp is missing or cannot download the video, because
 * creators usually write the recipe in the caption. Viewer comments are left out.
 */
export function socialCaptionFromPage(html: string, pageText: string): PageCaption | null {
  let description = '', image = '';
  try {
    for (const node of nodes(documentFor(html))) {
      if (tag(node) !== 'meta') continue;
      const key = (attr(node, 'property') || attr(node, 'name')).toLowerCase(), content = attr(node, 'content');
      if (!description && /^(?:og:description|description|twitter:description)$/.test(key) && content.length > description.length) description = content;
      if (!image && key === 'og:image' && /^https:\/\//i.test(content)) image = content.slice(0, 2000);
    }
  } catch { /* An unreadable page still has its visible text. */ }
  // "29K likes, 96 comments - creator on December 2, 2026: "caption"."
  const meta = description.match(/^(?:[\d.,]+[KMB]? likes?, [\d.,]+[KMB]? comments? - )?([A-Za-z0-9._]{1,30}) on [^:]{3,40}: ["“]([\s\S]+?)["”]?\.?\s*$/);
  let creator = meta?.[1] ?? '', fromMeta = meta?.[2]?.trim() ?? '';
  // The visible post: "creator 5d caption…" until the first viewer comment.
  const raw = pageText.split('\n').map(line => line.trim());
  // A verified badge puts the name on its own line: "creator" / "Verified 2w caption…".
  const lines: string[] = [];
  for (const line of raw) {
    if (/^Verified\b/.test(line) && lines.length && /^[A-Za-z0-9._]{1,30}$/.test(lines[lines.length - 1])) lines[lines.length - 1] += ' ' + line;
    else lines.push(line);
  }
  let fromText = '';
  const start = lines.findIndex(line => { const found = line.match(POST_HEADER); return Boolean(found) && (!creator || found![1] === creator); });
  if (start !== -1) {
    const [, name, first] = lines[start].match(POST_HEADER)!;
    const body = [first];
    for (const line of lines.slice(start + 1)) { if (COMMENT_HEADER.test(line) || PAGE_END.test(line)) break; body.push(line); }
    fromText = body.join('\n').trim(); creator ||= name;
  }
  // Page descriptions are often cut short; prefer whichever copy is complete.
  const truncated = /(?:…|\.\.\.)$/.test(fromMeta);
  const caption = (fromText.length > fromMeta.length || (truncated && fromText) ? fromText : fromMeta).slice(0, 20000);
  return caption.length >= 20 ? { caption, creator: creator ? '@' + creator : '', image } : null;
}
