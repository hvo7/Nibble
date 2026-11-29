import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

/**
 * Real FFmpeg + the bundled English OCR model reading a short vertical video with
 * outlined and boxed caption text over moving footage. Skipped automatically when
 * FFmpeg is not on PATH or the OCR model has not been prepared (npm run setup:ocr).
 */
const model = ['dist-electron/ocr/eng.traineddata.gz', '.nibble-staging/ocr-assets/eng.traineddata.gz'].map(file => path.resolve(file)).find(existsSync);
const ffmpeg = spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status === 0;
const appRoot = mkdtempSync(path.join(os.tmpdir(), 'nibble-e2e-app-'));
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => appRoot }, nativeImage: {} }));
vi.mock('../electron/network', () => ({ fetchPublic: vi.fn(), fetchPublicImage: vi.fn() }));
import { Store } from '../electron/database';
import { MediaStore } from '../electron/media';
import { ImportService, runTool } from '../electron/processing';
import type { ToolRunner } from '../electron/social-video';
import { defaultSettings, uid } from '../src/shared/model';

let directory: string, store: Store, service: ImportService, profileId: string;
const fixture = path.resolve('tests/fixtures/social-short.mp4');
const run: ToolRunner = async (executable, args, signal, timeout) => {
  if (executable !== 'yt-dlp') return runTool(executable, args, signal, timeout);
  const folder = args[args.indexOf('-P') + 1];
  writeFileSync(path.join(folder, 'info.info.json'), JSON.stringify({ title: '', description: '#tofu #fyp', uploader: 'tofu.daily', duration: 16, extractor_key: 'TikTok' }));
  copyFileSync(fixture, path.join(folder, 'video.mp4'));
  return '';
};
beforeEach(async () => {
  vi.stubEnv('NIBBLE_CHANNEL', '');
  if (model) { mkdirSync(path.join(appRoot, 'dist-electron', 'ocr'), { recursive: true }); copyFileSync(model, path.join(appRoot, 'dist-electron', 'ocr', 'eng.traineddata.gz')); }
  directory = mkdtempSync(path.join(os.tmpdir(), 'nibble-e2e-')); store = new Store(directory); await store.open(); profileId = uid();
  store.saveProfile({ id: profileId, name: 'E2E', units: 'us', avatar: '', createdAt: '' });
  store.setSetting('app', JSON.stringify({ ...defaultSettings, videoEnabled: false }));
  service = new ImportService(store, new MediaStore(store), () => {}, { run });
});
afterEach(() => { service.cancelAll(); store.close(); rmSync(directory, { recursive: true, force: true }); vi.unstubAllEnvs(); });

describe.skipIf(!ffmpeg || !model)('short video on-screen text (real FFmpeg and OCR)', () => {
  it('reads ingredient overlays from a TikTok-style video into a reviewable draft with a cover', async () => {
    const id = service.start({ profileId, url: 'https://www.tiktok.com/@tofu.daily/video/7351234567890123456', text: '', assetIds: [], useAI: false, readImages: true });
    await vi.waitFor(() => expect(store.snapshot().jobs.find(job => job.id === id)?.status).toBe('review'), { timeout: 150000, interval: 250 });
    const draft = store.snapshot().jobs.find(job => job.id === id)!.drafts[0];
    expect(draft.title).toBe('Crispy Garlic Tofu');
    expect(draft.ingredients.map(item => item.original)).toEqual(['1 block firm tofu', '2 tbsp cornstarch', '3 tbsp soy sauce', '4 cloves garlic, minced']);
    expect(draft.ingredients.map(item => [item.amount, item.unit])).toEqual([[1, ''], [2, 'tbsp'], [3, 'tbsp'], [4, 'cloves']]);
    expect(draft.evidence.find(item => item.kind === 'frame')?.label).toBe('TikTok video: on-screen text (sampled every 1s)');
    expect(draft.coverId).toBeTruthy();
    expect(draft.warnings[0]).toMatch(/on-screen text/);
    expect(draft).toMatchObject({ platform: 'TikTok', creator: '@tofu.daily' });
  }, 180000);
});
