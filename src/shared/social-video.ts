import { normalize } from './recipe';

/** Short-form video links Nibble can download with the optional local yt-dlp tool. */
export type SocialPlatform = 'TikTok' | 'Instagram' | 'YouTube';
export type SocialVideoLink = { platform: SocialPlatform; id: string; url: string };
export type TimedText = { start: number | null; text: string };

const host = (url: URL) => url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, '');

/**
 * Recognizes a single public video post and rebuilds a canonical HTTPS link from
 * its parts. Tracking parameters, credentials and ports never reach yt-dlp.
 */
export function socialVideoLink(input: string): SocialVideoLink | null {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return null;
  const name = host(url), pathname = url.pathname.replace(/\/+$/, '');
  if (name === 'tiktok.com') {
    const video = pathname.match(/^\/@([\w.-]{1,64})\/video\/(\d{5,25})$/);
    if (video) return { platform: 'TikTok', id: video[2], url: `https://www.tiktok.com/@${video[1]}/video/${video[2]}` };
    const short = pathname.match(/^\/t\/([\w-]{4,40})$/);
    if (short) return { platform: 'TikTok', id: short[1], url: `https://www.tiktok.com/t/${short[1]}/` };
    const embed = pathname.match(/^\/(?:embed(?:\/v2)?|v)\/(\d{5,25})(?:\.html)?$/);
    if (embed) return { platform: 'TikTok', id: embed[1], url: `https://www.tiktok.com/embed/v2/${embed[1]}` };
    return null;
  }
  if (name === 'vm.tiktok.com' || name === 'vt.tiktok.com') {
    const code = pathname.match(/^\/([\w-]{4,40})$/);
    return code ? { platform: 'TikTok', id: code[1], url: `https://${name}/${code[1]}/` } : null;
  }
  if (name === 'instagram.com') {
    const post = pathname.match(/^\/(?:[\w.]{1,30}\/)?(reels?|p|tv)\/([\w-]{5,40})$/);
    if (!post) return null;
    const kind = post[1] === 'reels' ? 'reel' : post[1];
    return { platform: 'Instagram', id: post[2], url: `https://www.instagram.com/${kind}/${post[2]}/` };
  }
  const youtube = (id: string | null | undefined, shorts = false): SocialVideoLink | null =>
    id && /^[\w-]{11}$/.test(id) ? { platform: 'YouTube', id, url: shorts ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}` } : null;
  if (name === 'youtube.com' || name === 'music.youtube.com') {
    const shorts = pathname.match(/^\/shorts\/([\w-]{11})$/);
    if (shorts) return youtube(shorts[1], true);
    if (pathname === '/watch') return youtube(url.searchParams.get('v'));
    const other = pathname.match(/^\/(?:live|embed|v)\/([\w-]{11})$/);
    return other ? youtube(other[1]) : null;
  }
  if (name === 'youtu.be') return youtube(pathname.slice(1));
  return null;
}

const pictograph = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu;
const hashtagOnly = /^(?:\s*[#@][\p{L}\p{N}_.]+[\s,.]*)+$/u;
/** Captions keep their wording; hashtags, emoji bullets and invisible characters are removed. */
export function cleanCaption(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[​‌⁠﻿]/g, '').split('\n').map(line => line
    // Keycap numbers (1️⃣ 2️⃣) number steps; keep them as "1." rather than a quantity.
    .replace(/^\s*(\d{1,2})️?⃣\s*/u, '$1. ').replace(/(\d)️?⃣/gu, '$1')
    .replace(/(?:\s+#[\p{L}\p{N}_]+)+\s*$/u, '')
    .replace(/^[\s\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}•·▪◦*]+(?=\S)/u, '')
    .replace(pictograph, ' ').replace(/[ \t]{2,}/g, ' ').trim())
    .filter(line => !hashtagOnly.test(line))
    .join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);
}

/** A readable dish name from a platform title, or empty when the title is boilerplate. */
export function cleanVideoTitle(title: string | null | undefined): string {
  const first = cleanCaption(title ?? '').split('\n')[0] ?? '';
  const cleaned = first.replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(/\s*[|•–-]\s*(?:shorts?|tiktok|reels?)\s*$/i, '')
    .replace(/\s{2,}/g, ' ').replace(/^[\s,.:;!-]+|[\s,:;-]+$/g, '').trim();
  if (!cleaned || /^(?:video|reel|post|tiktok|instagram)\s+(?:by|from)\b/i.test(cleaned) || /^\d+$/.test(cleaned)) return '';
  return cleaned.length > 120 ? cleaned.slice(0, 117).replace(/\s+\S*$/, '') + '…' : cleaned;
}

/** The dish named in a caption's opening line, such as "Day 2 of 24: crispy shrimp fritters" → "Crispy shrimp fritters". */
export function captionDishName(caption: string): string {
  const first = cleanCaption(caption).split('\n')[0] ?? '';
  const afterColon = first.includes(':') ? first.slice(first.lastIndexOf(':') + 1).trim() : '';
  const name = cleanVideoTitle(afterColon.split(/\s+/).length >= 2 ? afterColon : first).replace(/\s+with (?:barely|only|just) .*$/i, '').replace(/[\s,.:;!-]+$/, '');
  return name && name.length <= 90 ? name[0].toLocaleUpperCase('en') + name.slice(1) : '';
}

/**
 * YouTube titles usually name the dish. TikTok and Instagram titles repeat or
 * replace the caption, so the caption's own first line is preferred there.
 */
export function socialRecipeTitle(platform: SocialPlatform, videoTitle: string | null | undefined, parsedTitle: string, creator: string): string {
  const video = cleanVideoTitle(videoTitle), parsed = parsedTitle === 'Untitled recipe' ? '' : cleanVideoTitle(parsedTitle);
  if (platform === 'YouTube' && video) return video;
  if (parsed && parsed.length <= 80) return parsed;
  return (video || parsed || `${platform} recipe${creator ? ' from ' + creator : ''}`).slice(0, 300);
}

const seconds = (h: string | undefined, m: string, s: string, ms: string) => Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000;
/** WebVTT/SRT captions to clean, de-duplicated lines. Auto-captions repeat rolling lines. */
export function parseSubtitles(raw: string): TimedText[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const result: TimedText[] = [];
  let start: number | null = null, last = '';
  for (const line of lines) {
    const timing = line.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{3})\s*-->/);
    if (timing) { start = seconds(timing[1], timing[2], timing[3], timing[4]); continue; }
    // Headers, blank separators and SRT cue numbers carry no spoken text.
    if (!line.trim() || /^(?:WEBVTT|Kind:|Language:|NOTE\b|STYLE\b|REGION\b)/.test(line) || /^\d+$/.test(line.trim())) continue;
    const text = line.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
      .replace(/\[(?:music|applause|laughter|laughs|sound|noise|inaudible)[^\]]*\]/gi, ' ').replace(/^\s*(?:>>|-)\s*/, '').replace(/\s{2,}/g, ' ').trim();
    if (!text || normalize(text) === normalize(last)) continue;
    result.push({ start, text }); last = text;
  }
  return result;
}
/** Matches the existing Whisper evidence format so all transcripts read the same way. */
export const transcriptEvidence = (segments: TimedText[]) => segments.map(s => `${s.start === null ? '' : `[${s.start.toFixed(1)}s] `}${s.text}`).join('\n');
export const transcriptLines = (text: string): TimedText[] => text.split(/\r?\n/).map(line => {
  const stamp = line.match(/^\s*\[(\d+(?:\.\d+)?)(?:[–-]\d+(?:\.\d+)?)?s\]\s*/);
  return { start: stamp ? Number(stamp[1]) : null, text: line.slice(stamp?.[0].length ?? 0).trim() };
}).filter(line => line.text);

/** Short videos change on-screen text every second or two; long videos are sampled sparsely. */
export function frameSamplingPlan(duration: number | null | undefined) {
  const known = typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? Math.min(duration, 600) : null;
  const interval = known === null ? 2 : Math.min(15, Math.max(1, known / 60));
  return { interval: Number(interval.toFixed(2)), maxFrames: 60, seconds: known ?? 600 };
}
/**
 * Two binarized views of each sampled frame: bright text with a dark outline or
 * shadow (the usual TikTok/Reels caption style) and dark text on a light box.
 * Isolating overlay text this way is what makes OCR usable over busy footage.
 */
export function overlayFilterGraph(interval: number) {
  const fps = (1 / interval).toFixed(4);
  const bright = "lut=y='if(gt(val,200),255,0)'", dark = "lut=y='if(lt(val,70),255,0)'", grow = 'dilation,dilation,dilation,dilation';
  const dedupe = 'mpdecimate=hi=64*40:lo=64*20:frac=0.5';
  // Short side 720 px: small phone videos are enlarged so caption letters stay separable.
  return `fps=${fps},scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)',format=gray,split=4[a][b][c][d];` +
    `[a]${bright}[bright];[b]${dark},${grow}[edge];[bright][edge]blend=all_mode=multiply,negate,${dedupe}[outlined];` +
    `[c]${dark}[dark];[d]${bright},${grow}[box];[dark][box]blend=all_mode=multiply,negate,${dedupe}[boxed]`;
}

export type OcrLine = { text: string; confidence: number | null };
export type FrameReading = { frame: number; lines: OcrLine[] };
const comparable = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function similarity(a: string, b: string) {
  const left = comparable(a), right = comparable(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  let previous = Array.from({ length: right.length + 1 }, (_, i) => i);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    previous = current;
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length);
}
const overlayClutter = /^(?:tik\s*tok|instagram|youtube|shorts?|reels?|follow(?: for more)?|subscribe|like|comment|share|save(?: this)?(?: for later)?|link in bio|original sound|@\S+)$/i;
/** Common, unambiguous OCR confusions in recipe overlays. Anything else is left for review. */
export function fixOverlayText(text: string) {
  return text.replace(/^[\s|\[\](){}_~=]+|[\s|\[\](){}_~=]+$/g, '')
    .replace(/(\d)\s*[0O]z\b/g, '$1 oz').replace(/\bt[bh]s[pb]\b|\btbps\b|\btblsp\b/gi, 'tbsp').replace(/\s{2,}/g, ' ').trim();
}
/**
 * Overlay text persists across frames and is read with small variations. Readings
 * of the same overlay are grouped and the most consistent, confident one is kept.
 */
export function mergeOverlayReadings(frames: FrameReading[]): { text: string; lines: { text: string; confidence: number; frames: number }[] } {
  type Cluster = { first: number; order: number; last: number; readings: { text: string; confidence: number }[] };
  const clusters: Cluster[] = [];
  let order = 0;
  for (const frame of [...frames].sort((a, b) => a.frame - b.frame)) {
    for (const raw of frame.lines) {
      const text = fixOverlayText(raw.text), confidence = raw.confidence ?? 0;
      const letters = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
      if (confidence < 50 || text.length < 3 || letters / text.length < .6 || !/\p{L}{2}/u.test(text) || overlayClutter.test(text)) continue;
      const match = clusters.filter(c => c.last >= frame.frame - 3).map(c => ({ c, score: Math.max(...c.readings.map(r => similarity(r.text, text))) }))
        .filter(m => m.score >= .6).sort((a, b) => b.score - a.score)[0]?.c;
      if (match) { match.readings.push({ text, confidence }); match.last = frame.frame; }
      else clusters.push({ first: frame.frame, order: order++, last: frame.frame, readings: [{ text, confidence }] });
    }
  }
  const lines = clusters.map(cluster => {
    const totals = new Map<string, { text: string; score: number; best: number }>();
    for (const reading of cluster.readings) {
      const key = normalize(reading.text), entry = totals.get(key) ?? { text: reading.text, score: 0, best: 0 };
      entry.score += reading.confidence; entry.best = Math.max(entry.best, reading.confidence); totals.set(key, entry);
    }
    const chosen = [...totals.values()].sort((a, b) => b.score - a.score || b.best - a.best)[0];
    return { cluster, text: chosen.text, confidence: Math.round(chosen.best), frames: cluster.readings.length };
  }).filter(line => (line.frames >= 2 && line.confidence >= 55) || line.confidence >= 80)
    .sort((a, b) => a.cluster.first - b.cluster.first || a.cluster.order - b.cluster.order);
  // Different overlays can share wording (a title repeated at the end); keep the first.
  const unique = lines.filter((line, index) => lines.findIndex(other => normalize(other.text) === normalize(line.text)) === index);
  return { text: unique.map(line => line.text).join('\n'), lines: unique.map(({ text, confidence, frames }) => ({ text, confidence, frames })) };
}

const notRecipeHosts = /(?:^|\.)(?:tiktok\.com|instagram\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch|twitter\.com|x\.com|threads\.net|pinterest\.com|pin\.it|linktr\.ee|beacons\.ai|stan\.store|amazon\.[a-z.]+|amzn\.to|a\.co|liketoknow\.it|shopltk\.com|ltk\.app|patreon\.com|spotify\.com|apple\.com|snapchat\.com|discord\.gg|twitch\.tv|bit\.ly|tinyurl\.com|geni\.us|walmart\.com|target\.com)$/i;
/** Creator links that may hold the written recipe. Shops, socials and link hubs are skipped. */
export function recipeLinksFromCaption(text: string): string[] {
  const found: { url: string; score: number }[] = [];
  for (const line of text.split('\n')) {
    const candidates = [...line.matchAll(/\bhttps?:\/\/[^\s<>"'()\[\]]+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|co|co\.uk|ca|com\.au|blog|kitchen|recipes|food|cooking)\/[^\s<>"'()\[\]]+/gi)].map(m => m[0].replace(/[.,!?;:]+$/, ''));
    for (const candidate of candidates) {
      try {
        const url = new URL(/^https?:\/\//i.test(candidate) ? candidate : 'https://' + candidate);
        if (url.username || url.password || url.port || notRecipeHosts.test(url.hostname) || url.pathname.length < 2) continue;
        url.protocol = 'https:'; url.hash = '';
        const score = (/recipe/i.test(url.pathname) ? 2 : 0) + (/recipe/i.test(line) ? 1 : 0);
        if (!found.some(item => item.url === url.href)) found.push({ url: url.href, score });
      } catch { /* Not a link. */ }
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 2).map(item => item.url);
}
