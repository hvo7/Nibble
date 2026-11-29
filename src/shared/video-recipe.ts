import type { Evidence, Recipe } from './model';
import { reviewWarnings } from './recipe';
import { parseRecipeSources } from './text-parser';
import { listedFood, spokenRecipe } from './spoken-recipe';
import { transcriptLines } from './social-video';

/**
 * Builds one draft from every kind of evidence an import collected.
 *
 * Written sources (pasted text, captions, screenshots) are the most reliable, then
 * on-screen video text, then what was said aloud. Ingredients come from the best
 * single source rather than being spliced together; steps fall back to the next
 * source only when the ingredient source has none. Without video evidence this is
 * exactly the established section parser.
 */
export function assembleImportRecipe(evidence: Evidence[], profileId: string): Recipe {
  const written = evidence.filter(item => item.kind === 'text' || item.kind === 'image');
  const frames = evidence.filter(item => item.kind === 'frame' && item.text.trim());
  const speech = evidence.filter(item => item.kind === 'transcript' && item.text.trim());
  const usable = evidence.filter(item => item.kind !== 'website');
  if (!frames.length && !speech.length) return parseRecipeSources(usable, profileId);

  const base = parseRecipeSources(written, profileId);
  const screen = frames.length ? parseRecipeSources(frames, profileId) : null;
  const heard = speech.length ? spokenRecipe(speech.flatMap(item => transcriptLines(item.text))) : null;
  type Source = { label: 'written' | 'screen' | 'speech'; ingredients: Recipe['ingredients']; steps: Recipe['steps'] };
  const sources: Source[] = [{ label: 'written', ingredients: base.ingredients, steps: base.steps }];
  if (screen) sources.push({ label: 'screen', ingredients: screen.ingredients, steps: screen.steps });
  if (heard) sources.push({ label: 'speech', ingredients: heard.ingredients, steps: heard.steps });
  const ingredientSource = sources.find(source => source.ingredients.length >= 2) ?? sources.find(source => source.ingredients.length);
  const stepSource = ingredientSource?.steps.length ? ingredientSource : sources.find(source => source.steps.length);

  const recipe = structuredClone(base);
  recipe.evidence = evidence;
  recipe.ingredients = ingredientSource?.ingredients ?? [];
  recipe.steps = stepSource?.steps ?? [];
  if (recipe.title === 'Untitled recipe' && screen && screen.title !== 'Untitled recipe') recipe.title = screen.title;
  if (recipe.servings === null && screen?.servings) recipe.servings = screen.servings;

  const notes: string[] = [];
  if (ingredientSource?.label === 'screen') notes.push('Ingredients were read from on-screen text in the video. Check amounts against the video; OCR can misread fractions and units.');
  if (ingredientSource?.label === 'speech') notes.push('Ingredients were picked out of what was said in the video. Spoken amounts can be approximate and some items may be missing; check them against the video.');
  if (stepSource?.label === 'speech') notes.push('Steps were taken from the spoken audio. Tidy them into clear instructions before cooking.');
  if (stepSource?.label === 'screen' && ingredientSource?.label !== 'screen') notes.push('Steps were read from on-screen text in the video.');
  // Cross-check: foods mentioned elsewhere in the video but missing from the list.
  if (ingredientSource && heard) {
    const listed = recipe.ingredients.map(item => item.name || item.original);
    const missing = heard.mentioned.filter(mention => !listedFood(listed, mention)).map(mention => mention.key);
    if (missing.length && ingredientSource.label !== 'speech') notes.push(`Also mentioned in the video but not in the ingredient list: ${missing.slice(0, 12).join(', ')}. Check whether any belong in the recipe.`);
  }
  const sourceWarnings = [base, screen].flatMap(draft => draft?.warnings ?? []).filter(warning => !/^(?:Confirm servings before|No ingredients found\.|No instructions found\.|Some ingredient amounts are unknown|Repeated ingredients have differing amounts)/.test(warning));
  recipe.warnings = [...new Set([...notes, ...sourceWarnings, ...reviewWarnings(recipe)])];
  recipe.sourceReview = { parser: 'sections-v2', confirmed: false };
  recipe.status = 'review';
  return recipe;
}
