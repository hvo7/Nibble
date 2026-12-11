import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => process.cwd() }, nativeImage: {} }));
vi.mock('../electron/network', () => ({ fetchPublic: vi.fn(), fetchPublicImage: vi.fn() }));
import { fetchPublic } from '../electron/network';
import { Store } from '../electron/database';
import { MediaStore } from '../electron/media';
import { ImportService } from '../electron/processing';
import type { ToolRunner } from '../electron/social-video';
import { defaultSettings, uid, type Settings } from '../src/shared/model';
import { jsonLd, sourceRecipe } from './fixtures/website';

/** Stand-ins for yt-dlp, Python/Whisper and FFmpeg. Missing tools fail like a real missing executable. */
let directory: string, store: Store, service: ImportService, profileId: string;
let calls: { executable: string; args: string[] }[];
let ytDlp: ((folder: string, args: string[]) => Promise<string>) | null, whisper: unknown[] | null;
const missing = () => Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
const run: ToolRunner = async (executable, args) => {
  calls.push({ executable, args });
  if (executable === 'yt-dlp' && ytDlp) return ytDlp(args[args.indexOf('-P') + 1], args);
  if (executable === 'python' && whisper) return JSON.stringify(whisper);
  throw missing();
};
const settings = (changes: Partial<Settings>) => store.setSetting('app', JSON.stringify({ ...defaultSettings, ...changes }));
const thumbnail = () => sharp({ create: { width: 720, height: 1280, channels: 3, background: '#d4a373' } }).jpeg().toBuffer();
const mp4 = () => { const bytes = Buffer.alloc(4096); bytes.write('ftypisom', 4); return bytes; };
const writeDownload = async (folder: string, info: object, extras: { thumb?: boolean; subs?: string; video?: boolean } = {}) => {
  writeFileSync(path.join(folder, 'info.info.json'), JSON.stringify(info));
  if (extras.thumb) writeFileSync(path.join(folder, 'thumb.jpg'), await thumbnail());
  if (extras.subs) writeFileSync(path.join(folder, 'subs.eng-US.vtt'), extras.subs);
  if (extras.video) writeFileSync(path.join(folder, 'video.mp4'), mp4());
  return '';
};
const finished = async (id: string) => {
  await vi.waitFor(() => expect(store.snapshot().jobs.find(job => job.id === id)?.status).toBe('review'), { timeout: 5000 });
  return store.snapshot().jobs.find(job => job.id === id)!;
};

beforeEach(async () => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'nibble-social-')); store = new Store(directory); await store.open(); profileId = uid();
  store.saveProfile({ id: profileId, name: 'Henry', units: 'us', avatar: '', createdAt: '' });
  service = new ImportService(store, new MediaStore(store), () => {}, { run });
  calls = []; ytDlp = null; whisper = null; vi.mocked(fetchPublic).mockReset();
});
afterEach(() => { service.cancelAll(); store.close(); rmSync(directory, { recursive: true, force: true }); });

describe('TikTok, Instagram Reel and YouTube Short links', () => {
  it('builds a TikTok draft from the caption, captions file and thumbnail, then saves it to the library', async () => {
    const caption = 'Garlic butter noodles in 10 minutes! 🍜 #pasta #fyp\n\nIngredients:\n🍝 8 oz spaghetti\n🧈 4 tbsp butter\n🧄 6 cloves garlic, minced\n🌶️ 1 tsp red pepper flakes\n🧀 1/4 cup parmesan\n\nInstructions:\n1️⃣ Boil the spaghetti.\n2️⃣ Melt the butter and cook the garlic for 1 minute.\n3️⃣ Toss with pepper flakes and parmesan.\n\n#easyrecipe #dinner';
    ytDlp = (folder, args) => { expect(args).toContain('--skip-download'); return writeDownload(folder, { title: 'Garlic butter noodles in 10 minutes! 🍜 #pasta', description: caption, uploader: 'chef.min', channel: 'Chef Min', duration: 31, extractor_key: 'TikTok' }, { thumb: true, subs: 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nboil the spaghetti\n' }); };
    settings({ videoEnabled: false });
    const url = 'https://www.tiktok.com/@chef.min/video/7351234567890123456?is_from_webapp=1';
    const job = await finished(service.start({ profileId, url, text: '', assetIds: [], useAI: false, readImages: false }));
    const draft = job.drafts[0];
    expect(draft).toMatchObject({ platform: 'TikTok', creator: '@chef.min', title: 'Garlic butter noodles in 10 minutes!', sourceUrl: url, status: 'review' });
    expect(draft.ingredients.map(item => item.original)).toEqual(['8 oz spaghetti', '4 tbsp butter', '6 cloves garlic, minced', '1 tsp red pepper flakes', '1/4 cup parmesan']);
    expect(draft.steps.map(step => step.text)).toEqual(['Boil the spaghetti.', 'Melt the butter and cook the garlic for 1 minute.', 'Toss with pepper flakes and parmesan.']);
    expect(draft.evidence.map(item => [item.kind, item.label])).toEqual([['text', 'TikTok caption · @chef.min'], ['transcript', 'TikTok captions (eng-US)'], ['image', 'Cover from the TikTok video']]);
    expect(draft.coverId).toBeTruthy(); expect(store.asset(draft.coverId!).mime).toBe('image/png');
    // Food tags come from the caption, title and ingredients, offline, and stay editable before saving.
    expect(store.snapshot().tags.filter(tag => draft.tagIds.includes(tag.id)).map(tag => tag.name)).toEqual(expect.arrayContaining(['Pasta', 'Dinner', 'Quick & Easy', 'Vegetarian', 'Main Course']));
    expect(draft.warnings.some(warning => warning.startsWith('Tags added automatically:'))).toBe(true);
    expect(fetchPublic).not.toHaveBeenCalled();
    expect(calls.find(call => call.executable === 'yt-dlp')!.args.slice(-1)[0]).toBe('https://www.tiktok.com/@chef.min/video/7351234567890123456');
    // Same save path as every other recipe: review, confirm, save, reopen.
    const saved = store.saveRecipe({ ...draft, sourceReview: { confirmed: true, parser: 'sections-v2' }, status: 'ready' });
    store.close(); store = new Store(directory); await store.open();
    expect(store.snapshot().recipes.find(recipe => recipe.id === saved.id)).toMatchObject({ title: draft.title, platform: 'TikTok', creator: '@chef.min' });
  });

  it('reads what is said when the caption has no recipe, keeping the downloaded video locally', async () => {
    ytDlp = (folder, args) => { expect(args).not.toContain('--skip-download'); expect(args).toContain('b[height<=1080]/b'); return writeDownload(folder, { title: 'dinner in 10 🔥', description: 'dinner in 10 🔥 #fyp #foodtok', uploader: 'quickeats', duration: 24 }, { video: true }); };
    whisper = [{ start: 0, end: 3, text: 'Melt two tablespoons of butter in a pan.' }, { start: 3, end: 7, text: 'Crack in three eggs and add a pinch of salt.' }, { start: 7, end: 10, text: 'Stir gently until just set, then top with chives.' }];
    settings({ videoEnabled: true });
    const job = await finished(service.start({ profileId, url: 'https://vm.tiktok.com/ZMabc123/', text: '', assetIds: [], useAI: false, readImages: true }));
    const draft = job.drafts[0];
    expect(draft.ingredients.map(item => [item.amount, item.unit, item.name, item.provenance])).toEqual([[2, 'tbsp', 'butter', 'suggested'], [3, '', 'eggs', 'suggested'], [1, 'pinch', 'salt', 'suggested'], [null, '', 'chives', 'suggested']]);
    expect(draft.steps).toHaveLength(3);
    const video = draft.evidence.find(item => item.kind === 'transcript')!;
    expect(video.label).toBe('TikTok video: speech transcript'); expect(store.asset(video.assetId!).mime).toBe('video/mp4');
    const python = calls.find(call => call.executable === 'python')!;
    expect(python.args).toEqual(expect.arrayContaining(['--file', new MediaStore(store).file(video.assetId!), '--model', 'tiny']));
    expect(draft.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/what was said/), 'Install FFmpeg (see Settings) to read on-screen text in videos.', expect.stringMatching(/video cover could not be saved/)]));
    expect(draft.title).toBe('dinner in 10');
  });

  it('follows a recipe page linked in a YouTube Short description', async () => {
    ytDlp = folder => writeDownload(folder, { title: 'Carrot ginger soup that tastes like a hug #shorts', description: 'Cozy soup season 🥕\nFull printable recipe: https://www.kitchenblog.com/recipes/carrot-ginger-soup/\nMy pot: https://amzn.to/abc', channel: 'Kitchen Blog', duration: 58 }, { thumb: true, video: true });
    vi.mocked(fetchPublic).mockResolvedValue({ body: jsonLd(sourceRecipe), url: 'https://www.kitchenblog.com/recipes/carrot-ginger-soup/' });
    const url = 'https://youtube.com/shorts/dQw4w9WgXcQ?si=abc';
    const job = await finished(service.start({ profileId, url, text: '', assetIds: [], useAI: false }));
    const draft = job.drafts[0];
    expect(fetchPublic).toHaveBeenCalledWith('https://www.kitchenblog.com/recipes/carrot-ginger-soup/', expect.anything());
    expect(draft).toMatchObject({ platform: 'YouTube', title: 'Carrot & ginger soup', creator: 'Kitchen Blog', sourceUrl: url, servings: 4 });
    expect(draft.ingredients).toHaveLength(5);
    expect(draft.warnings).toEqual(expect.arrayContaining(['Ingredients and steps came from the recipe page linked in the caption: https://www.kitchenblog.com/recipes/carrot-ginger-soup/', 'The linked recipe page had the full recipe, so the video itself was not transcribed or read.']));
    expect(calls.some(call => call.executable === 'python')).toBe(false);
  });

  it('explains Instagram sign-in requirements and passes the chosen browser sign-in to yt-dlp', async () => {
    ytDlp = async () => { throw new Error('ERROR: [Instagram] C9xYz_AbCdE: Requested content is not available, rate-limit reached or login required. Use --cookies, --cookies-from-browser'); };
    vi.mocked(fetchPublic).mockRejectedValue(new Error('Access restricted'));
    settings({ socialCookies: 'firefox' });
    const job = await finished(service.start({ profileId, url: 'https://www.instagram.com/reel/C9xYz_AbCdE/?igsh=1', text: '', assetIds: [], useAI: false }));
    expect(calls.find(call => call.executable === 'yt-dlp')!.args).toEqual(expect.arrayContaining(['--cookies-from-browser', 'firefox']));
    const draft = job.drafts[0];
    expect(draft.ingredients).toHaveLength(0); expect(draft.platform).toBe('Instagram');
    expect(draft.warnings.some(warning => /signed-in viewers.*Firefox/.test(warning))).toBe(true);
    expect(draft.warnings.some(warning => warning.startsWith("Can't import this link"))).toBe(false);
    expect(store.snapshot().recipes).toHaveLength(0);
  });

  it('keeps pasted caption text useful when yt-dlp is not installed', async () => {
    vi.mocked(fetchPublic).mockRejectedValue(new Error('403'));
    const job = await finished(service.start({ profileId, url: 'https://www.instagram.com/reel/C9xYz_AbCdE/', text: 'Spicy peanut noodles\n200 g rice noodles\n3 tbsp peanut butter\n2 tbsp soy sauce\nToss everything together.', assetIds: [], useAI: false }));
    const draft = job.drafts[0];
    expect(draft.ingredients.map(item => item.original)).toEqual(['200 g rice noodles', '3 tbsp peanut butter', '2 tbsp soy sauce']);
    expect(draft.warnings.some(warning => warning.startsWith('yt-dlp is not installed'))).toBe(true);
  });

  it('transcribes uploaded videos too, and keeps going when one tool is missing', async () => {
    whisper = [{ start: 0, end: 4, text: 'Whisk two eggs with half a cup of milk.' }, { start: 4, end: 8, text: 'Pour into a hot buttered pan and fold gently.' }];
    settings({ videoEnabled: true });
    const file = path.join(directory, 'my-clip.mp4'); writeFileSync(file, mp4());
    const asset = new MediaStore(store).addVideo(file, profileId);
    const job = await finished(service.start({ profileId, url: '', text: '', assetIds: [asset.id], useAI: false, readImages: true }));
    const draft = job.drafts[0];
    expect(draft.platform).toBe('Upload');
    expect(draft.ingredients.map(item => [item.amount, item.unit, item.name])).toEqual([[2, '', 'eggs'], [.5, 'cup', 'milk']]);
    expect(draft.warnings).toContain('Install FFmpeg (see Settings) to read on-screen text in videos.');
  });
});
