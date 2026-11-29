import { mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { overlayFilterGraph, type FrameReading } from '../src/shared/social-video';
import type { ToolRunner } from './social-video';

/** Duration from FFmpeg's header summary; null when unknown. */
export async function probeDuration(run: ToolRunner, ffmpeg: string, file: string, signal: AbortSignal): Promise<number | null> {
  let report = '';
  // "ffmpeg -i" without an output exits with an error after printing the summary.
  try { report = await run(ffmpeg, ['-nostdin', '-hide_banner', '-protocol_whitelist', 'file,pipe', '-i', file], signal, 20000); }
  catch (error) { signal.throwIfAborted(); report = error instanceof Error ? error.message : ''; if ((error as { code?: string })?.code === 'ENOENT') throw error; }
  const match = report.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

/**
 * Samples frames as two clean black-on-white views of overlay text (outlined
 * captions and boxed captions); near-duplicate frames are dropped by FFmpeg.
 */
export async function extractOverlayFrames(run: ToolRunner, ffmpeg: string, file: string, directory: string, plan: { interval: number; maxFrames: number; seconds: number }, signal: AbortSignal) {
  const outlined = path.join(directory, 'outlined'), boxed = path.join(directory, 'boxed');
  mkdirSync(outlined, { recursive: true }); mkdirSync(boxed, { recursive: true });
  await run(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', '-i', file, '-t', String(Math.ceil(plan.seconds)), '-filter_complex', overlayFilterGraph(plan.interval),
    '-map', '[outlined]', '-fps_mode', 'vfr', '-frame_pts', '1', '-frames:v', String(plan.maxFrames), path.join(outlined, 'f-%04d.png'),
    '-map', '[boxed]', '-fps_mode', 'vfr', '-frame_pts', '1', '-frames:v', String(plan.maxFrames), path.join(boxed, 'f-%04d.png')], signal, 300000);
  // File numbers are sample timestamps, so both views of one moment share a number.
  const list = (folder: string) => readdirSync(folder).filter(name => /^f-\d+\.png$/.test(name)).map(name => ({ file: path.join(folder, name), frame: Number(name.slice(2, -4)) })).sort((a, b) => a.frame - b.frame);
  return [...list(outlined), ...list(boxed)];
}

/** A representative still for the cover when the platform thumbnail is unavailable. */
export async function extractCoverFrame(run: ToolRunner, ffmpeg: string, file: string, output: string, duration: number | null, signal: AbortSignal) {
  const at = duration ? Math.min(duration * .3, Math.max(0, duration - .5)) : 1;
  await run(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', '-ss', at.toFixed(2), '-i', file, '-frames:v', '1', '-vf', "scale='min(1280,iw)':-2", '-y', output], signal, 60000);
  return output;
}

export type { FrameReading };
