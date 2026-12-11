import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createWorker } from 'tesseract.js';
import { app, nativeImage } from 'electron';
import { z } from 'zod';
import { blankRecipe, type Evidence, type ImportJob, type ImportRequest } from '../src/shared/model';
import { dedupeEvidenceTexts } from '../src/shared/recipe';
import { parseRecipeSources } from '../src/shared/text-parser';
import { assembleImportRecipe } from '../src/shared/video-recipe';
import { captionDishName, cleanCaption, frameSamplingPlan, mergeOverlayReadings, parseSubtitles, recipeLinksFromCaption, socialRecipeTitle, socialVideoLink, transcriptEvidence, type FrameReading } from '../src/shared/social-video';
import { downloadSocialVideo, socialCaptionFromPage, socialDownloadFailure, type PageCaption, type SocialDownload, type ToolRunner } from './social-video';
import { extractCoverFrame, extractOverlayFrames, probeDuration } from './video';
import { singleImportDraft, importTitleHint } from '../src/shared/import-draft';
import { recognizeRecipeImage, withAbort, ocrScale, ocrCrop, readFocusedRegion, type ReadOcrRegion } from '../src/shared/ocr-result';
import { Store } from './database';
import { MediaStore } from './media';
import { fetchPublic, fetchPublicImage } from './network';
import type { WebsiteImage } from './website-images';
import { coverPhotoFailure } from './cover-photo';
import { extractWebsite, organizeLocal } from './extraction';
import { localOcrOptions } from './ocr-model';
import { extractBrowserCapture } from './browser-capture';
import { browserCoverForRecipe } from '../src/shared/browser-capture';
import { autoTagIds, schemaTagHints } from '../src/shared/auto-tags';

/** Spawn executable + argv directly; user content never becomes a shell command. */
export function runTool(executable: string, args: string[], signal?: AbortSignal, timeout = 120000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { shell: false, windowsHide: true, signal });
    let output = ''; let error = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Processing timed out. Try a shorter video.')); }, timeout);
    child.stdout.on('data', data => { output += data; if (output.length > 2000000) { child.kill(); reject(new Error('Processor output exceeded the safe limit.')); } });
    child.stderr.on('data', data => { error = (error + data).slice(-3000); });
    child.on('error', cause => { clearTimeout(timer); reject(cause); });
    child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(output) : reject(new Error(error || 'The local processing tool could not run. Check Settings.')); });
  });
}

export class ImportService {
  private running = new Map<string, AbortController>();
  /** Tools are injectable so tests can stand in for yt-dlp, Python and FFmpeg. */
  constructor(private store: Store, private media: MediaStore, private notify: () => void, private tools: { run: ToolRunner } = { run: runTool }) {}
  start(request: ImportRequest): string {
    if (request.browserCapture) request = { ...request, url: request.browserCapture.url };
    this.store.assertProfile(request.profileId);
    if (this.running.size >= 1) throw new Error('Finish or cancel the current import first.');
    if (!request.url.trim() && !request.text.trim() && !request.assetIds.length && !request.browserCapture) throw new Error('Add a link, some text, a browser recipe file, or media first.');
    request.assetIds.forEach(id => this.store.asset(id, request.profileId));
    const now = new Date().toISOString();
    const job: ImportJob = { id: randomUUID(), profileId: request.profileId, status: 'running', stage: 'Preparing import', error: '', createdAt: now, updatedAt: now, drafts: [], request };
    this.store.saveJob(job);
    const controller = new AbortController(); this.running.set(job.id, controller);
    void this.process(job, controller.signal); return job.id;
  }
  cancel(id: string) { this.running.get(id)?.abort(); }
  cancelAll() { this.running.forEach(controller => controller.abort()); }
  private async process(job: ImportJob, signal: AbortSignal) {
    const settings = this.store.settings();
    const evidence: Evidence[] = [];
    const notes: string[] = [];
    let websiteImages: Record<string, WebsiteImage[]> = {};
    let recipes = [] as ReturnType<typeof blankRecipe>[];
    let ocr: Awaited<ReturnType<typeof createWorker>> | undefined;
    let numbers: Awaited<ReturnType<typeof createWorker>> | undefined;
    const tempDir = path.join(this.store.directory, 'processing', job.id);
    mkdirSync(tempDir, { recursive: true });
    mkdirSync(path.join(this.store.directory, 'ocr-cache'), { recursive: true });
    const stage = (message: string) => { signal.throwIfAborted(); job.stage = message; this.store.saveJob(job); this.notify(); };
    const run = this.tools.run;
    const readImages = job.request.readImages ?? settings.ocrEnabled;
    // Installed releases always read their bundled models; no first-run CDN dependency.
    const languageRoot = () => app.isPackaged ? path.join(process.resourcesPath, 'ocr')
      : process.env.NIBBLE_CHANNEL === 'staging' ? path.resolve(app.getAppPath(), '..', 'ocr-assets')
      : path.join(app.getAppPath(), 'dist-electron', 'ocr');
    /** Load a bundled English model once; a worker that finishes loading after cancellation is terminated. */
    const loadWorker = async (cacheName: string, engine: 0 | 1, languagePath: string, readingSignal: AbortSignal) => {
      const cache = path.join(this.store.directory, 'ocr-cache', cacheName); mkdirSync(cache, { recursive: true });
      const loading = createWorker('eng', engine, localOcrOptions(languagePath, cache));
      void loading.then(created => { if (readingSignal.aborted) return created.terminate(); }).catch(() => {});
      return withAbort(loading, readingSignal);
    };
    const textWorker = async (readingSignal: AbortSignal) => {
      if (!ocr) {
        ocr = await loadWorker('eng-1.0.0-text', 1, languageRoot(), readingSignal);
        signal.throwIfAborted();
      }
      return ocr;
    };
    const readImage = async (file: string) => {
      const readingSignal = AbortSignal.any([signal, AbortSignal.timeout(120000)]);
      const worker = await textWorker(readingSignal);
      const image = nativeImage.createFromPath(file), size = image.getSize();
      if (image.isEmpty() || size.width * size.height > 40000000) throw new Error('Use a readable image under 40 megapixels.');
      const scale = ocrScale(size.width, size.height), enlarged = image.resize({ width: Math.round(size.width * scale), height: Math.round(size.height * scale), quality: 'best' });
      const dimensions = enlarged.getSize();
      const readRegion: ReadOcrRegion = async (box, kind) => {
        numbers ??= await loadWorker('eng-1.0.0-numbers', 0, path.join(languageRoot(), 'numbers'), readingSignal);
        const crop = enlarged.crop(ocrCrop(box, dimensions.width, dimensions.height));
        return readFocusedRegion(numbers, height => crop.resize({ height, quality: 'best' }).toPNG(), kind, readingSignal);
      };
      return recognizeRecipeImage(worker, enlarged.toPNG(), dimensions.width, dimensions.height, readingSignal, readRegion);
    };
    /** Sparse-text OCR of pre-binarized overlay frames, merged across frames. */
    const readOverlayText = async (frames: { file: string; frame: number }[]) => {
      const budget = AbortSignal.timeout(240000), readingSignal = AbortSignal.any([signal, budget]);
      const worker = await textWorker(readingSignal);
      await withAbort(worker.setParameters({ tessedit_pageseg_mode: '11' as never, preserve_interword_spaces: '1', user_defined_dpi: '300' }), readingSignal);
      const readings: FrameReading[] = [];
      try {
        for (const item of frames) {
          readingSignal.throwIfAborted();
          const { data } = await withAbort(worker.recognize(readFileSync(item.file), {}, { text: true, blocks: true }), readingSignal);
          readings.push({ frame: item.frame, lines: (data.lines ?? []).slice(0, 200).map(line => ({ text: line.text.trim().slice(0, 500), confidence: Number.isFinite(line.confidence) ? line.confidence : null })) });
        }
      } catch (error) {
        signal.throwIfAborted();
        if (!budget.aborted) throw error;
        notes.push('Reading on-screen text took longer than 4 minutes; the remaining frames were skipped.');
        await ocr?.terminate().catch(() => {}); ocr = undefined;
      }
      return mergeOverlayReadings(readings);
    };
    const short = (error: unknown) => (error instanceof Error ? error.message : '').split('\n').map(line => line.trim()).filter(Boolean).slice(-1)[0]?.replace(/[A-Za-z]:\\[^\s'"]+|\/(?:home|Users|tmp|var)\/[^\s'"]+/g, '[file]').slice(0, 200) ?? '';
    const missingTool = (error: unknown) => (error as { code?: string } | null)?.code === 'ENOENT';
    /** Speech, then on-screen text. Each part fails independently and keeps what it found. */
    const processVideo = async (file: string, label: string, assetId: string | null, known: { duration?: number | null; transcribed?: boolean }) => {
      let duration = known.duration ?? null;
      if (!known.transcribed) {
        if (!settings.videoEnabled) notes.push(`${label}: speech was not transcribed. Turn on "Transcribe videos locally" in Settings (Python with Whisper) to read what is said.`);
        else {
          stage(`Transcribing audio: ${label}`);
          try {
            const workerRoot = app.isPackaged ? process.resourcesPath : app.getAppPath();
            const output = await run(settings.pythonPath, [path.join(workerRoot, 'workers', 'transcribe.py'), '--file', file, '--model', settings.whisperModel], signal, 300000);
            const segments = z.array(z.object({ start: z.number(), end: z.number(), text: z.string().max(20000) })).max(20000).parse(JSON.parse(output));
            if (segments.length) evidence.push({ id: randomUUID(), kind: 'transcript', label: `${label}: speech transcript`, text: segments.map(s => `[${s.start.toFixed(1)}–${s.end.toFixed(1)}s] ${s.text}`).join('\n').slice(0, 250000), assetId });
            else notes.push(`${label}: no speech was detected.`);
          } catch (error) { signal.throwIfAborted(); notes.push(`${label}: speech could not be transcribed. ${short(error)} Check Python and Whisper in Settings.`); }
          persistEvidence();
        }
      }
      if (readImages) {
        stage(`Reading on-screen text: ${label}`);
        try {
          duration ??= await probeDuration(run, settings.ffmpegPath, file, signal);
          const plan = frameSamplingPlan(duration);
          const frames = await extractOverlayFrames(run, settings.ffmpegPath, file, path.join(tempDir, 'frames-' + randomUUID()), plan, signal);
          stage(`Reading on-screen text: ${label} (${new Set(frames.map(f => f.frame)).size} moments)`);
          const merged = await readOverlayText(frames);
          if (merged.text) evidence.push({ id: randomUUID(), kind: 'frame', label: `${label}: on-screen text (sampled every ${plan.interval}s${duration !== null && duration > 600 ? ', first 10 minutes' : ''})`, text: merged.text.slice(0, 250000), assetId });
          else notes.push(`${label}: no readable on-screen text was found.`);
        } catch (error) {
          signal.throwIfAborted();
          notes.push(missingTool(error) ? 'Install FFmpeg (see Settings) to read on-screen text in videos.' : `${label}: on-screen text could not be read. ${short(error)}`);
        }
        persistEvidence();
      }
      return duration;
    };
    const cancelOcr = () => { void ocr?.terminate().catch(() => {}); void numbers?.terminate().catch(() => {}); };
    signal.addEventListener('abort', cancelOcr, { once: true });
    const persistEvidence = () => {
      if (recipes.length) { job.drafts = singleImportDraft(recipes.map(recipe => ({ ...recipe, evidence: [...evidence] })), importTitleHint(job)); this.store.saveJob(job); this.notify(); return; }
      const partial = assembleImportRecipe([...evidence], job.profileId);
      partial.sourceUrl = job.request.url; job.drafts = [partial]; this.store.saveJob(job); this.notify();
    };
    const social = job.request.browserCapture ? null : socialVideoLink(job.request.url);
    let tagHints = '', downloadProblem = '', pageCaption: PageCaption | null = null, download: SocialDownload | null = null, creator = '', linkedPage = '', videoFile: string | null = null, videoDuration: number | null = null;
    const importWebsite = async (url: string, explain: boolean) => {
      stage('Reading recipe webpage');
      try {
        const page = await fetchPublic(url, signal);
        const extracted = extractWebsite(page.body, page.url, job.profileId);
        tagHints += `\n${schemaTagHints(page.body)}`;
        recipes = extracted.recipes; websiteImages = extracted.images; evidence.push(extracted.evidence);
        persistEvidence();
        return { body: page.body, text: extracted.evidence.text };
      } catch (error) { signal.throwIfAborted(); if (explain) notes.push(`Can't import this link? Use Import from browser to read a page you opened, add screenshots of the ingredients and instructions, or upload the video. ${error instanceof Error ? error.message : ''}`); }
      return null;
    };
    try {
      const request = job.request;
      if (request.text.trim()) { evidence.push({ id: randomUUID(), kind: 'text', label: 'Pasted recipe text', text: request.text, assetId: null }); persistEvidence(); }
      if (request.browserCapture) {
        stage('Reading your saved browser recipe');
        const extracted = extractBrowserCapture(request.browserCapture, request.profileId);
        tagHints += `\n${schemaTagHints(request.browserCapture.html)}`;
        recipes = extracted.recipes; evidence.push(extracted.evidence);
        job.drafts = singleImportDraft(recipes, importTitleHint(job)); this.store.saveJob(job); this.notify();
      } else if (social) {
        const wantVideo = readImages || settings.videoEnabled;
        // With FFmpeg, yt-dlp can merge a sharper video stream for on-screen text.
        let merge = false;
        if (wantVideo) { try { await run(settings.ffmpegPath, ['-version'], signal, 10000); merge = true; } catch { signal.throwIfAborted(); } }
        stage(`Downloading the ${social.platform} video`);
        try { download = await downloadSocialVideo(run, settings, social, path.join(tempDir, 'social'), { video: wantVideo, merge }, signal); }
        catch (error) { signal.throwIfAborted(); downloadProblem = socialDownloadFailure(error, social.platform); }
        if (download) {
          const { info } = download;
          if (download.problem) notes.push(download.problem);
          creator = social.platform === 'TikTok' && info.uploader ? '@' + info.uploader.replace(/^@/, '') : info.channel || info.uploader || info.creator || '';
          tagHints = `${info.title ?? ''}\n${info.description ?? ''}`;
          const caption = cleanCaption(info.description ?? '');
          const captionEvidence: Evidence | null = caption ? { id: randomUUID(), kind: 'text', label: `${social.platform} caption${creator ? ' · ' + creator : ''}`, text: caption, assetId: null } : null;
          if (captionEvidence) evidence.push(captionEvidence);
          const spoken = download.subtitles ? parseSubtitles(download.subtitles.text) : [];
          if (spoken.length) evidence.push({ id: randomUUID(), kind: 'transcript', label: `${social.platform} captions (${download.subtitles!.language})`, text: transcriptEvidence(spoken).slice(0, 250000), assetId: null });
          persistEvidence();
          // Many creators keep the written recipe on a linked page rather than in the caption.
          if (captionEvidence && parseRecipeSources([captionEvidence], request.profileId).ingredients.length < 2) {
            for (const link of recipeLinksFromCaption(info.description ?? '')) {
              stage('Reading the recipe linked in the caption');
              try {
                const page = await fetchPublic(link, signal);
                const extracted = extractWebsite(page.body, page.url, request.profileId);
                if (!extracted.recipes.some(recipe => recipe.ingredients.length)) continue;
                recipes = extracted.recipes; websiteImages = extracted.images; evidence.push(extracted.evidence); linkedPage = page.url;
                persistEvidence(); break;
              } catch { signal.throwIfAborted(); }
            }
          }
          if (download.videoFile && recipes.some(recipe => recipe.ingredients.length && recipe.steps.length)) notes.push('The linked recipe page had the full recipe, so the video itself was not transcribed or read.');
          else if (download.videoFile) {
            let assetId: string | null = null;
            // Keep the original locally (like uploads) unless the user turned that off.
            if (settings.keepMedia) { try { assetId = this.media.addVideo(download.videoFile, request.profileId).id; } catch { /* Read the temporary copy instead. */ } }
            videoFile = assetId ? this.media.file(assetId) : download.videoFile;
            videoDuration = await processVideo(videoFile, `${social.platform} video`, assetId, { duration: info.duration ?? null, transcribed: spoken.length > 0 });
          }
        } else {
          // Without the video, the post's public page usually still shows the written recipe.
          const page = await importWebsite(request.url, false);
          if (page && !recipes.some(recipe => recipe.ingredients.length)) pageCaption = socialCaptionFromPage(page.body, page.text);
          const caption = pageCaption ? cleanCaption(pageCaption.caption) : '';
          if (pageCaption && caption) {
            creator = pageCaption.creator; tagHints = pageCaption.caption;
            evidence.push({ id: randomUUID(), kind: 'text', label: `${social.platform} caption${creator ? ' · ' + creator : ''} (from the public post)`, text: caption, assetId: null });
            persistEvidence();
          } else { pageCaption = null; if (downloadProblem) notes.push(downloadProblem); }
        }
      } else if (request.url.trim()) await importWebsite(request.url, true);
      for (const id of request.assetIds) {
        signal.throwIfAborted();
        const asset = this.store.asset(id, request.profileId);
        if (asset.mime.startsWith('image/')) {
          const source: Evidence = { id: randomUUID(), kind: 'image', label: asset.name, text: '', assetId: id };
          evidence.push(source);
          persistEvidence();
          if (!(request.readImages ?? settings.ocrEnabled)) notes.push('Screenshot reading was turned off for this import. Images were attached as evidence only.');
          else {
            stage(`Reading screenshot ${request.assetIds.indexOf(id) + 1} of ${request.assetIds.length}: ${asset.name}`);
            try { Object.assign(source, await readImage(this.media.file(id))); }
            catch (error) {
              signal.throwIfAborted();
              source.ocr = { confidence: null, width: null, height: null, lines: [], error: `Could not read this image. ${error instanceof Error ? error.message : ''}`.slice(0, 2000) };
              notes.push(`${asset.name}: OCR failed. The original is retained; other screenshots will still be processed.`);
              await ocr?.terminate().catch(() => {}); ocr = undefined;
              await numbers?.terminate().catch(() => {}); numbers = undefined;
            }
          }
        } else await processVideo(this.media.file(id), asset.name, id, {});
        // Persist partial evidence so a canceled or failed import can still be reviewed.
        persistEvidence();
      }
      const combined = dedupeEvidenceTexts(evidence.map(e => e.text));
      if (!recipes.length) {
        const manualEvidence = evidence.filter(e => e.kind !== 'website').map(e => e.text).join('\n');
        const eligibleText = request.url ? manualEvidence : combined;
        const sourceDraft = assembleImportRecipe(evidence, request.profileId);
        if (sourceDraft.ingredients.length) recipes = [sourceDraft];
        if (!recipes.length && request.useAI && settings.useAI && eligibleText.trim()) {
          stage('Organizing recipe with your local model');
          try { recipes = await organizeLocal(eligibleText, request.profileId, settings.model, signal); }
          catch (error) { signal.throwIfAborted(); notes.push(`${error instanceof Error ? error.message : 'AI could not run.'} The original text is available for review.`); }
        }
        if (!recipes.length) {
          // Website prose and error pages must not become invented recipe ingredients.
          recipes = [assembleImportRecipe(evidence, request.profileId)];
          if (request.url && !social && !manualEvidence.trim()) notes.push('No recipe card or ingredient section was found. The page may require JavaScript or block imports. Paste the recipe text or add screenshots.');
        }
      } else if (request.assetIds.length || request.text.trim()) notes.push('Website fields were preserved. Review the additional evidence for corrections.');
      const platform = social?.platform ?? (/(?:instagram\.com)/i.test(request.url) ? 'Instagram' : /(?:tiktok\.com)/i.test(request.url) ? 'TikTok' : request.url ? 'Website' : request.assetIds.length ? 'Upload' : 'Text');
      if (pageCaption) {
        const missing = downloadProblem.startsWith('yt-dlp is not installed');
        const next = missing ? 'install yt-dlp (Settings → Recipe videos from links)' : '';
        if (recipes.some(recipe => recipe.ingredients.length)) notes.push(missing
          ? `This recipe was read from the post's caption. To also read what is said and shown in the video, ${next}.`
          : `This recipe was read from the post's caption; the video itself was not read. ${downloadProblem}`);
        else notes.push(missing
          ? `The post's caption has no ingredient list, and the video itself was not read. To read what is said and shown in the video, ${next}, or paste the recipe text.`
          : `The post's caption has no ingredient list, and the video itself was not read. ${downloadProblem}`);
      }
      if (linkedPage) notes.push(`Ingredients and steps came from the recipe page linked in the caption: ${linkedPage}`);
      for (const recipe of recipes) {
        if (social) {
          // The video stays the source; a linked page is recorded as evidence.
          recipe.sourceUrl = request.url.trim();
          recipe.creator ||= creator;
          if (!linkedPage && download) recipe.title = socialRecipeTitle(social.platform, download.info.title, recipe.title, creator);
          else if (pageCaption) recipe.title = captionDishName(pageCaption.caption) || socialRecipeTitle(social.platform, '', recipe.title, creator);
        }
        recipe.sourceUrl ||= request.url; recipe.platform = platform; recipe.evidence = evidence;
        recipe.coverId ??= request.assetIds.find(id => this.store.asset(id, request.profileId).mime.startsWith('image/')) ?? null;
        recipe.warnings = [...new Set([...recipe.warnings, ...notes])];
      }
      // Select the one main dish before downloading; related recipe images never
      // consume network/storage or become this dish's cover.
      job.drafts = singleImportDraft(recipes, importTitleHint(job));
      const draft = job.drafts[0];
      if (draft && request.browserCapture?.version === 2) {
        const capture = request.browserCapture, photo = browserCoverForRecipe(capture, draft);
        if (capture.photoNote) draft.warnings.push(capture.photoNote);
        if (photo) {
          stage('Preparing saved dish photo');
          try {
            const asset = await this.media.addCoverPhoto(Buffer.from(photo.data, 'base64'), draft.title.slice(0, 250) + ' - browser dish photo.jpg', request.profileId, signal);
            draft.coverId = asset.id;
            draft.evidence.push({ id: randomUUID(), kind: 'image', label: 'Dish photo saved by browser companion', text: '', assetId: asset.id });
            if (draft.websiteImport) draft.websiteImport.sources = [...draft.websiteImport.sources.slice(0, 99), { field: 'Cover photo', method: photo.reason, raw: photo.sourceUrl }];
          } catch (error) {
            signal.throwIfAborted();
            draft.warnings.push('The saved dish photo could not be read. ' + coverPhotoFailure(error) + ' Paste or choose another cover photo.');
          }
        } else if (capture.coverPhoto) draft.warnings.push('The saved photo belongs to a different recipe record. Choose a cover photo for this dish.');
      }
      const photos = draft ? websiteImages[draft.id] ?? [] : [];
      if (photos.length) {
        stage('Choosing the dish photo');
        const photoSignal = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
        let selected = false;
        const failures: string[] = [];
        for (const photo of photos.slice(0, 6)) {
          if (photoSignal.aborted) break;
          try {
            const downloaded = await fetchPublicImage(photo.url, photoSignal);
            photoSignal.throwIfAborted();
            const asset = await this.media.addCoverPhoto(downloaded.bytes, `${draft.title.slice(0,250)} - dish photo.png`, request.profileId, photoSignal);
            draft.coverId = asset.id;
            draft.evidence.push({ id: randomUUID(), kind: 'image', label: 'Dish photo from website', assetId: asset.id, text: '' });
            if (draft.websiteImport) draft.websiteImport.sources = [...draft.websiteImport.sources.slice(0,99), { field: 'Cover photo', method: photo.reason, raw: downloaded.url }];
            selected = true; this.store.saveJob(job); this.notify(); break;
          } catch (error) {
            signal.throwIfAborted();
            const reason = coverPhotoFailure(error); failures.push(reason);
            if (draft.websiteImport) draft.websiteImport.sources = [...draft.websiteImport.sources.slice(0,99), { field: 'Cover photo attempt', method: photo.reason, raw: JSON.stringify({ url: photo.url, result: reason }) }];
          }
        }
        if (!selected) draft.warnings.push('The website photo could not be saved. ' + [...new Set(failures.length ? failures : ['The image server timed out.'])].join(' ') + ' Retry the import or choose a cover photo in Edit recipe.');
      }
      if (draft && pageCaption?.image && !draft.coverId) {
        stage('Saving the post photo');
        try {
          const photoSignal = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
          const downloaded = await fetchPublicImage(pageCaption.image, photoSignal);
          const asset = await this.media.addCoverPhoto(downloaded.bytes, `${draft.title.slice(0, 250)} - post photo.png`, request.profileId, photoSignal);
          draft.coverId = asset.id;
          draft.evidence.push({ id: randomUUID(), kind: 'image', label: `Cover from the ${social!.platform} post`, text: '', assetId: asset.id });
        } catch { signal.throwIfAborted(); /* The cover is optional; choose one in Edit recipe. */ }
      }
      if (draft && download && !draft.coverId) {
        stage('Saving the video cover');
        const candidates: (() => Promise<string>)[] = [];
        if (download.thumbnailFile) candidates.push(async () => download!.thumbnailFile!);
        if (videoFile) candidates.push(() => extractCoverFrame(run, settings.ffmpegPath, videoFile!, path.join(tempDir, 'cover.png'), videoDuration, signal));
        const failures: string[] = [];
        for (const candidate of candidates) {
          try {
            const asset = await this.media.addCoverPhoto(readFileSync(await candidate()), `${draft.title.slice(0, 250)} - video cover.png`, request.profileId, signal);
            draft.coverId = asset.id;
            draft.evidence.push({ id: randomUUID(), kind: 'image', label: `Cover from the ${social!.platform} video`, text: '', assetId: asset.id });
            break;
          } catch (error) { signal.throwIfAborted(); failures.push(coverPhotoFailure(error)); }
        }
        if (!draft.coverId && candidates.length) draft.warnings.push('The video cover could not be saved. ' + [...new Set(failures)].join(' ') + ' Choose a cover photo in Edit recipe.');
      }
      signal.throwIfAborted();
      stage('Adding food tags');
      const profileTags = this.store.snapshot().tags.filter(tag => tag.profileId === job.profileId);
      job.drafts = job.drafts.map(draft => {
        const tagIds = autoTagIds(draft, profileTags, tagHints);
        return { ...draft, tagIds };
      });
      job.status = 'review';
      job.stage = job.drafts.some(recipe => recipe.ingredients.length) ? `${job.drafts[0].ingredients.length} ingredients extracted · review recipe` : 'No ingredients extracted · source needs attention';
    } catch (error) {
      job.status = signal.aborted ? 'canceled' : 'failed';
      job.stage = signal.aborted ? 'Import canceled' : 'Import needs attention';
      job.error = signal.aborted ? 'Any recovered evidence is available below. Saved recipes were not changed.' : error instanceof Error ? error.message : 'Import failed.';
    } finally {
      signal.removeEventListener('abort', cancelOcr);
      try { await ocr?.terminate(); } catch { /* Already canceled. */ }
      try { await numbers?.terminate(); } catch { /* Already canceled. */ }
      // This is a generated UUID directory under app-owned processing, never a user-supplied path.
      rmSync(tempDir, { recursive: true, force: true });
      this.running.delete(job.id); this.store.saveJob(job); this.notify();
    }
  }
}
