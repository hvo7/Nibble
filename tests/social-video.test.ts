import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanCaption, cleanVideoTitle, frameSamplingPlan, mergeOverlayReadings, overlayFilterGraph, parseSubtitles, recipeLinksFromCaption, socialRecipeTitle, socialVideoLink, transcriptEvidence, transcriptLines } from '../src/shared/social-video';
import { collectSocialDownload, downloadSocialVideo, socialDownloadFailure, ytDlpArgs } from '../electron/social-video';
import { defaultSettings } from '../src/shared/model';

let temporary = '';
afterEach(() => { if (temporary) rmSync(temporary, { recursive: true, force: true }); temporary = ''; });

describe('social video links', () => {
  it.each([
    ['https://www.tiktok.com/@chef.min/video/7351234567890123456?is_from_webapp=1&sender_device=pc', 'TikTok', 'https://www.tiktok.com/@chef.min/video/7351234567890123456'],
    ['https://vm.tiktok.com/ZMabc123/', 'TikTok', 'https://vm.tiktok.com/ZMabc123/'],
    ['https://www.tiktok.com/t/ZTRabc12/', 'TikTok', 'https://www.tiktok.com/t/ZTRabc12/'],
    ['https://m.tiktok.com/v/7351234567890123456.html', 'TikTok', 'https://www.tiktok.com/embed/v2/7351234567890123456'],
    ['https://www.instagram.com/reel/C9xYz_AbCdE/?igsh=MWQ1ZGUxMzBkMA==', 'Instagram', 'https://www.instagram.com/reel/C9xYz_AbCdE/'],
    ['https://instagram.com/reels/C9xYz_AbCdE', 'Instagram', 'https://www.instagram.com/reel/C9xYz_AbCdE/'],
    ['https://www.instagram.com/p/C9xYz_AbCdE/', 'Instagram', 'https://www.instagram.com/p/C9xYz_AbCdE/'],
    ['https://www.instagram.com/someone/reel/C9xYz_AbCdE/', 'Instagram', 'https://www.instagram.com/reel/C9xYz_AbCdE/'],
    ['https://youtube.com/shorts/dQw4w9WgXcQ?si=abc123', 'YouTube', 'https://www.youtube.com/shorts/dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=30s', 'YouTube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?si=xyz', 'YouTube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['http://m.youtube.com/shorts/dQw4w9WgXcQ', 'YouTube', 'https://www.youtube.com/shorts/dQw4w9WgXcQ'],
  ])('recognizes %s', (input, platform, url) => {
    expect(socialVideoLink(input)).toMatchObject({ platform, url });
  });
  it.each([
    'https://www.tiktok.com/@chef.min', 'https://www.instagram.com/chef.min/', 'https://www.youtube.com/@chef',
    'https://www.youtube.com/watch?v=short', 'https://user:pass@www.tiktok.com/@a/video/7351234567890123456',
    'https://www.tiktok.com:8443/@a/video/7351234567890123456', 'ftp://youtu.be/dQw4w9WgXcQ', 'https://example.com/recipe', 'not a link',
    'https://tiktok.com.evil.example/@a/video/7351234567890123456', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ%20--exec',
  ])('ignores %s', input => { expect(socialVideoLink(input)).toBeNull(); });
});

describe('captions and titles', () => {
  it('keeps recipe wording while removing hashtags, emoji bullets and keycap numbers', () => {
    const caption = 'Garlic butter noodles 🍜 in 10 minutes! #pasta #easyrecipes\n\n🧄 6 cloves garlic\n🧈 4 tbsp butter\n• 8 oz spaghetti\n\n1️⃣ Boil the pasta\n2️⃣ Melt butter with garlic\n\n#fyp #foodtok @someone';
    expect(cleanCaption(caption)).toBe('Garlic butter noodles in 10 minutes!\n\n6 cloves garlic\n4 tbsp butter\n8 oz spaghetti\n\n1. Boil the pasta\n2. Melt butter with garlic');
  });
  it('makes readable dish titles and ignores boilerplate titles', () => {
    expect(cleanVideoTitle('The BEST Garlic Noodles 🔥 #shorts')).toBe('The BEST Garlic Noodles');
    expect(cleanVideoTitle('Video by chef.min')).toBe('');
    expect(socialRecipeTitle('YouTube', 'Crispy Tofu in 15 Minutes #shorts', 'POV: dinner', '@chef')).toBe('Crispy Tofu in 15 Minutes');
    expect(socialRecipeTitle('Instagram', 'Video by chef.min', 'Spicy peanut noodles', 'chef.min')).toBe('Spicy peanut noodles');
    expect(socialRecipeTitle('TikTok', '', 'Untitled recipe', '@chef')).toBe('TikTok recipe from @chef');
  });
  it('finds creator recipe links but skips socials, shops and link hubs', () => {
    const description = 'Full recipe: https://www.kitchenblog.com/recipes/garlic-noodles/.\nMy pan → https://amzn.to/3xyz\nlinktr.ee/chef\nAlso on https://www.instagram.com/chef\nPrintable version at mysite.com/garlic-noodles';
    expect(recipeLinksFromCaption(description)).toEqual(['https://www.kitchenblog.com/recipes/garlic-noodles/', 'https://mysite.com/garlic-noodles']);
  });
});

describe('subtitles', () => {
  it('reads YouTube auto-captions without the rolling repeats', () => {
    const vtt = `WEBVTT
Kind: captions
Language: en

00:00:00.160 --> 00:00:02.470 align:start position:0%

so<00:00:00.480><c> first</c><00:00:00.720><c> melt</c><00:00:01.040><c> four</c><00:00:01.280><c> tablespoons</c>

00:00:02.470 --> 00:00:02.480 align:start position:0%
so first melt four tablespoons


00:00:02.480 --> 00:00:05.110 align:start position:0%
so first melt four tablespoons
of<00:00:02.800><c> butter</c><00:00:03.040><c> then</c><00:00:03.360><c> add</c><00:00:03.600><c> garlic</c>

00:00:05.110 --> 00:00:05.120 align:start position:0%
of butter then add garlic

`;
    expect(parseSubtitles(vtt)).toEqual([{ start: 0.16, text: 'so first melt four tablespoons' }, { start: 2.48, text: 'of butter then add garlic' }]);
  });
  it('reads SRT captions and keeps the evidence format reversible', () => {
    const srt = '1\n00:00:01,000 --> 00:00:03,000\nAdd two eggs [Music]\n\n2\n00:00:03,500 --> 00:00:05,000\n>> Whisk &amp; season\n';
    const lines = parseSubtitles(srt);
    expect(lines).toEqual([{ start: 1, text: 'Add two eggs' }, { start: 3.5, text: 'Whisk & season' }]);
    expect(transcriptLines(transcriptEvidence(lines))).toEqual(lines);
    expect(transcriptLines('[1.0–2.5s] Whisper format')).toEqual([{ start: 1, text: 'Whisper format' }]);
  });
});

describe('on-screen text', () => {
  it('samples short videos densely and long videos sparsely', () => {
    expect(frameSamplingPlan(30)).toEqual({ interval: 1, maxFrames: 60, seconds: 30 });
    expect(frameSamplingPlan(90)).toEqual({ interval: 1.5, maxFrames: 60, seconds: 90 });
    expect(frameSamplingPlan(3600)).toEqual({ interval: 10, maxFrames: 60, seconds: 600 });
    expect(frameSamplingPlan(null).interval).toBe(2);
    expect(overlayFilterGraph(1.5)).toContain('fps=0.6667');
  });
  it('merges repeated overlay readings into the most consistent text', () => {
    const merged = mergeOverlayReadings([
      { frame: 0, lines: [{ text: 'Crisggj@arlic Tofu', confidence: 59 }, { text: 'Crispy Garlic Tofu', confidence: 63 }] },
      { frame: 3, lines: [{ text: '1 block firm tofu', confidence: 96 }, { text: '1 blodk firm', confidence: 60 }, { text: 'TikTok', confidence: 95 }] },
      { frame: 4, lines: [{ text: '1 blgekfirm tofu', confidence: 83 }, { text: '@chef.min', confidence: 90 }] },
      { frame: 6, lines: [{ text: '2 thsp cornstarch', confidence: 88 }, { text: '|2 tfosfp cornstarch', confidence: 22 }, { text: 'Es', confidence: 30 }] },
      { frame: 9, lines: [{ text: '3 tbsp soy sauce', confidence: 94 }, { text: '— —', confidence: 75 }] },
      { frame: 12, lines: [{ text: '4 cloveggarlic, minced', confidence: 91 }] },
      { frame: 15, lines: [{ text: '4 cloves garlic, minced', confidence: 96 }, { text: '4, doves garlic, mince', confidence: 60 }] },
      { frame: 20, lines: [{ text: 'random noise', confidence: 70 }] },
    ]);
    expect(merged.text).toBe('Crispy Garlic Tofu\n1 block firm tofu\n2 tbsp cornstarch\n3 tbsp soy sauce\n4 cloves garlic, minced');
  });
});

describe('yt-dlp', () => {
  const link = socialVideoLink('https://www.instagram.com/reel/C9xYz_AbCdE/?igsh=1')!;
  it('runs with a fixed, configuration-free argument list and the URL last', () => {
    const args = ytDlpArgs(link, { directory: 'C:\\work', video: true, merge: true, cookies: 'firefox' });
    expect(args.slice(0, 2)).toEqual(['--ignore-config', '--no-plugin-dirs']);
    expect(args).toEqual(expect.arrayContaining(['--no-playlist', '--max-filesize', '250M', '--match-filters', 'duration<=?600', '--merge-output-format', 'mp4', '--cookies-from-browser', 'firefox']));
    expect(args.slice(-2)).toEqual(['--', 'https://www.instagram.com/reel/C9xYz_AbCdE/']);
    expect(args).not.toContain('--exec');
    expect(args.join(' ')).not.toMatch(/igsh/);
    const metadataOnly = ytDlpArgs(link, { directory: 'C:\\work', video: false, merge: false, ffmpegPath: 'C:\\ffmpeg\\bin\\ffmpeg.exe' });
    expect(metadataOnly).toContain('--skip-download'); expect(metadataOnly).not.toContain('-f'); expect(metadataOnly).not.toContain('--cookies-from-browser');
    expect(metadataOnly).toEqual(expect.arrayContaining(['--ffmpeg-location', 'C:\\ffmpeg\\bin\\ffmpeg.exe']));
  });
  it('collects the info, video, thumbnail and preferred English captions', () => {
    temporary = mkdtempSync(path.join(os.tmpdir(), 'nibble-ytdlp-'));
    writeFileSync(path.join(temporary, 'info.info.json'), JSON.stringify({ title: 'Tofu', description: 'Caption', uploader: 'chef', duration: 31.5, view_count: 9, formats: [{ url: 'x' }], extractor_key: 'Instagram', channel: 123 }));
    writeFileSync(path.join(temporary, 'video.mp4'), Buffer.alloc(5000));
    writeFileSync(path.join(temporary, 'video.f137.mp4.part'), Buffer.alloc(5000));
    writeFileSync(path.join(temporary, 'thumb.webp'), Buffer.alloc(100));
    writeFileSync(path.join(temporary, 'subs.en-de.vtt'), 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nauto translated');
    writeFileSync(path.join(temporary, 'subs.en-orig.vtt'), 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\noriginal');
    const collected = collectSocialDownload(temporary)!;
    expect(collected.info).toMatchObject({ title: 'Tofu', description: 'Caption', uploader: 'chef', duration: 31.5, channel: null });
    expect(path.basename(collected.videoFile!)).toBe('video.mp4'); expect(path.basename(collected.thumbnailFile!)).toBe('thumb.webp');
    expect(collected.subtitles).toMatchObject({ language: 'en-orig' });
    rmSync(path.join(temporary, 'info.info.json'));
    expect(collectSocialDownload(temporary)).toBeNull();
  });
  it('explains common failures without exposing local paths', () => {
    const error = (message: string, code?: string) => Object.assign(new Error(message), code ? { code } : {});
    expect(socialDownloadFailure(error('spawn yt-dlp ENOENT', 'ENOENT'), 'TikTok')).toMatch(/not installed/);
    expect(socialDownloadFailure(error('ERROR: [Instagram] C9: Requested content is not available, rate-limit reached or login required. Use --cookies'), 'Instagram')).toMatch(/signed-in viewers.*Firefox/);
    expect(socialDownloadFailure(error('ERROR: [youtube] x: Sign in to confirm you’re not a bot'), 'YouTube')).toMatch(/not a bot/);
    expect(socialDownloadFailure(error('WARNING: [youtube] No supported JavaScript runtime could be found'), 'YouTube')).toMatch(/Deno/);
    expect(socialDownloadFailure(error('ERROR: [TikTok] 7351: Video not available, status code 10204'), 'TikTok')).toMatch(/private, removed or unavailable/);
    expect(socialDownloadFailure(error('does not pass filter (duration)'), 'TikTok')).toMatch(/10 minutes/);
    const other = socialDownloadFailure(error('ERROR: [TikTok] 7351: Unable to write C:\\Users\\henry\\AppData\\x.json: disk full'), 'TikTok');
    expect(other).toContain('[file]'); expect(other).not.toContain('henry');
  });
  it('keeps a completed download when only a side file failed', async () => {
    temporary = mkdtempSync(path.join(os.tmpdir(), 'nibble-ytdlp-'));
    const run = async (_executable: string, args: string[]) => {
      const folder = args[args.indexOf('-P') + 1];
      writeFileSync(path.join(folder, 'info.info.json'), JSON.stringify({ title: 'Soup', description: 'Caption' }));
      writeFileSync(path.join(folder, 'video.mp4'), Buffer.alloc(5000));
      throw new Error("ERROR: Unable to download video subtitles for 'en': HTTP Error 429: Too Many Requests");
    };
    const result = await downloadSocialVideo(run, defaultSettings, link, temporary, { video: true, merge: true }, new AbortController().signal);
    expect(result.videoFile).toBeTruthy(); expect(result.problem).toMatch(/^yt-dlp reported a problem, but the video information was saved\. Unable to download video subtitles/);
    const missing = async () => { throw Object.assign(new Error('spawn yt-dlp ENOENT'), { code: 'ENOENT' }); };
    await expect(downloadSocialVideo(missing, defaultSettings, link, path.join(temporary, 'none'), { video: true, merge: true }, new AbortController().signal)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
