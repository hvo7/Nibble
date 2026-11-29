import { describe, expect, it } from 'vitest';
import { spokenRecipe } from '../src/shared/spoken-recipe';
import { assembleImportRecipe } from '../src/shared/video-recipe';
import { parseRecipeSources } from '../src/shared/text-parser';
import { uid, type Evidence } from '../src/shared/model';

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((line, index) => ({ start: index * 3, text: line }));
const brief = (result: ReturnType<typeof spokenRecipe>) => result.ingredients.map(item => [item.amount, item.unit, item.name]);
const evidence = (kind: Evidence['kind'], text: string, label = kind): Evidence => ({ id: uid(), kind, label, text, assetId: null });
const profileId = uid();

describe('recipes spoken in videos', () => {
  it('extracts amounts, units and foods from a punctuated (Whisper) transcript', () => {
    const result = spokenRecipe(sentences("Okay so today we're making the easiest garlic butter noodles. Start by boiling eight ounces of spaghetti in salted water. While that's going, melt four tablespoons of butter in a pan, then add six cloves of minced garlic and a teaspoon of red pepper flakes. Cook it for about a minute. Toss in the pasta with a splash of pasta water and a quarter cup of parmesan. Season with salt and pepper and you're done. Follow for more easy recipes!"));
    expect(brief(result)).toEqual([[8, 'oz', 'spaghetti'], [4, 'tbsp', 'butter'], [6, 'clove', 'minced garlic'], [1, 'tsp', 'red pepper flakes'], [1, 'splash', 'pasta water'], [.25, 'cup', 'parmesan'], [null, '', 'salt'], [null, '', 'pepper']]);
    expect(result.ingredients[0]).toMatchObject({ original: 'eight ounces of spaghetti', provenance: 'suggested', notes: 'Heard in the video at 0:03: “eight ounces of spaghetti”' });
    expect(result.ingredients[0].grams).toBeCloseTo(226.8, 1);
    expect(result.steps.map(step => step.text)).toEqual([
      'Start by boiling eight ounces of spaghetti in salted water.',
      "While that's going, melt four tablespoons of butter in a pan, then add six cloves of minced garlic and a teaspoon of red pepper flakes.",
      'Cook it for about a minute.',
      'Toss in the pasta with a splash of pasta water and a quarter cup of parmesan.',
      "Season with salt and pepper and you're done.",
    ]);
    expect(result.steps.every(step => step.provenance === 'suggested')).toBe(true);
  });
  it('handles unpunctuated auto-captions that split mid-phrase', () => {
    const result = spokenRecipe([
      { start: 0, text: 'so for this one you need two chicken breasts' }, { start: 2, text: 'cut them into cubes and season with' },
      { start: 4, text: 'a teaspoon of garlic powder half a teaspoon of' }, { start: 6, text: 'smoked paprika and some salt then heat' },
      { start: 8, text: 'two tablespoons of olive oil in a pan' }, { start: 10, text: 'and cook the chicken for six minutes' },
      { start: 12, text: 'now add one and a half cups of rice' }, { start: 14, text: 'and two cups of chicken broth cover and' },
      { start: 16, text: 'let it simmer for 15 minutes squeeze' }, { start: 18, text: 'half a lemon on top and garnish with parsley' },
      { start: 20, text: 'link in bio for the full recipe' }]);
    expect(brief(result)).toEqual([[2, '', 'chicken breasts'], [1, 'tsp', 'garlic powder'], [.5, 'tsp', 'smoked paprika'], [null, '', 'salt'], [2, 'tbsp', 'olive oil'], [1.5, 'cup', 'rice'], [2, 'cup', 'chicken broth'], [.5, '', 'lemon'], [null, '', 'parsley']]);
    expect(result.steps.map(step => step.text)).toEqual(['Cut them into cubes.', 'Season with a teaspoon of garlic powder half a teaspoon of smoked paprika and some salt.', 'Heat two tablespoons of olive oil in a pan.', 'Cook the chicken for six minutes.', 'Add one and a half cups of rice and two cups of chicken broth, cover.', 'Let it simmer for 15 minutes.', 'Squeeze half a lemon on top, garnish with parsley.']);
  });
  it('reads digits, grams and bare counts but not times, equipment or chatter', () => {
    const result = spokenRecipe(sentences('You\'ll need 2 eggs, 200g of flour and 1/2 cup of milk. Whisk for a couple of minutes in a big bowl. Grab a garlic press and crush 3 cloves of garlic. Pour in 2 cups of water. There are a bunch of different ways to do this. Subscribe and add this to your list.'));
    expect(brief(result)).toEqual([[2, '', 'eggs'], [200, 'g', 'flour'], [.5, 'cup', 'milk'], [3, 'clove', 'garlic'], [2, 'cup', 'water']]);
    expect(result.ingredients[1].grams).toBe(200);
    expect(result.steps.map(step => step.text)).not.toContain('Subscribe and add this to your list.');
  });
  it('does not repeat a vague mention of an ingredient already measured', () => {
    const result = spokenRecipe(sentences('Boil 8 ounces of linguine. Add the pasta to the sauce, then add the garlic. Add two cloves of garlic first. Top with grated parmesan cheese and chopped basil.'));
    expect(brief(result)).toEqual([[8, 'oz', 'linguine'], [2, 'clove', 'garlic'], [null, '', 'parmesan cheese'], [null, '', 'basil']]);
  });
});

describe('assembling video imports', () => {
  it('without video evidence it is exactly the section parser', () => {
    const items = [evidence('text', 'Soup\nIngredients\n200 g carrots\nInstructions\nChop carrots.')];
    const assembled = assembleImportRecipe(items, profileId), parsed = parseRecipeSources(items, profileId);
    expect(assembled.ingredients.map(i => i.original)).toEqual(parsed.ingredients.map(i => i.original));
    expect(assembled.steps.map(s => s.text)).toEqual(parsed.steps.map(s => s.text)); expect(assembled.warnings).toEqual(parsed.warnings);
  });
  it('prefers the written caption, then fills missing steps from speech and flags foods only heard', () => {
    const recipe = assembleImportRecipe([
      evidence('text', 'Garlic butter noodles\nIngredients\n8 oz spaghetti\n4 tbsp butter\n6 cloves garlic'),
      evidence('transcript', '[0.0s] Boil the spaghetti until al dente.\n[3.0s] Melt the butter, then add the garlic and a pinch of chili flakes.\n[6.0s] Toss everything with fresh parsley.'),
    ], profileId);
    expect(recipe.ingredients.map(i => i.original)).toEqual(['8 oz spaghetti', '4 tbsp butter', '6 cloves garlic']);
    expect(recipe.ingredients.every(i => i.provenance === 'source')).toBe(true);
    expect(recipe.steps.map(s => s.text)).toEqual(['Boil the spaghetti until al dente.', 'Melt the butter, then add the garlic and a pinch of chili flakes.', 'Toss everything with fresh parsley.']);
    expect(recipe.title).toBe('Garlic butter noodles');
    expect(recipe.warnings).toContain('Steps were taken from the spoken audio. Tidy them into clear instructions before cooking.');
    expect(recipe.warnings).toContain('Also mentioned in the video but not in the ingredient list: chili flake, parsley. Check whether any belong in the recipe.');
  });
  it('uses on-screen text when the caption has no ingredient list', () => {
    const recipe = assembleImportRecipe([
      evidence('text', 'This tofu is unreal 😍 save for later'),
      evidence('frame', 'Crispy Garlic Tofu\n1 block firm tofu\n2 tbsp cornstarch\n3 tbsp soy sauce\n4 cloves garlic, minced'),
      evidence('transcript', '[0.0s] Press the tofu and cut it into cubes.\n[4.0s] Toss it in cornstarch and fry until golden.'),
    ], profileId);
    expect(recipe.ingredients.map(i => i.original)).toEqual(['1 block firm tofu', '2 tbsp cornstarch', '3 tbsp soy sauce', '4 cloves garlic, minced']);
    expect(recipe.steps.map(s => s.text)).toEqual(['Press the tofu and cut it into cubes.', 'Toss it in cornstarch and fry until golden.']);
    expect(recipe.warnings[0]).toMatch(/on-screen text/);
  });
  it('falls back to speech alone and keeps every source as evidence', () => {
    const items = [evidence('text', 'dinner in 10 🔥'), evidence('transcript', '[0.0s] Melt two tablespoons of butter.\n[2.0s] Add three eggs and scramble them.')];
    const recipe = assembleImportRecipe(items, profileId);
    expect(recipe.ingredients.map(i => [i.amount, i.unit, i.name, i.provenance])).toEqual([[2, 'tbsp', 'butter', 'suggested'], [3, '', 'eggs', 'suggested']]);
    expect(recipe.evidence).toHaveLength(2); expect(recipe.status).toBe('review'); expect(recipe.sourceReview?.confirmed).toBe(false);
    expect(recipe.warnings[0]).toMatch(/what was said/);
  });
});
