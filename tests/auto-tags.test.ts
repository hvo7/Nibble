import { describe, expect, it } from 'vitest';
import { autoTagIds, suggestTagNames } from '../src/shared/auto-tags';
import { blankRecipe, uid, type Recipe, type Tag } from '../src/shared/model';
import { parseIngredient } from '../src/shared/recipe';

const profileId = uid();
const recipe = (title: string, ingredients: string[], steps: string[] = [], extra: Partial<Recipe> = {}): Recipe => ({
  ...blankRecipe(profileId), title,
  ingredients: ingredients.map(line => parseIngredient(line)),
  steps: steps.map(text => ({ id: uid(), text, provenance: 'source' as const })), ...extra,
});
const tags = (...names: string[]): Tag[] => names.map(name => ({ id: uid(), profileId, groupId: uid(), name, color: '#A7B89A' }));

describe('automatic food tags', () => {
  it('tags a Korean stew from its title and ingredients', () => {
    const names = suggestTagNames(recipe('Kimchi jjigae', ['200 g pork belly', '1 cup kimchi', '1 tbsp gochugaru', '300 g tofu'], ['Simmer the kimchi and pork over medium heat in a pot.']));
    expect(names).toEqual(expect.arrayContaining(['Korean', 'Soup', 'Pork', 'Stovetop', 'Main Course']));
    expect(names).not.toContain('Vegetarian');
  });
  it('tags a vegan baked dessert and keeps meat words out', () => {
    const names = suggestTagNames(recipe('Banana bread muffins', ['3 ripe bananas', '200 g flour', '80 ml olive oil', '1 tsp baking soda'], ['Preheat the oven to 180C and bake for 22 minutes.']));
    expect(names).toEqual(expect.arrayContaining(['Dessert', 'Baked', 'Vegetarian', 'Vegan', 'Dairy-Free']));
    expect(names).not.toContain('Main Course');
  });
  it('treats unspecified stock as possibly meat-based and fish sauce as not vegetarian', () => {
    expect(suggestTagNames(recipe('Carrot soup', ['600 g carrots', '1 onion', '750 ml stock']))).not.toContain('Vegetarian');
    expect(suggestTagNames(recipe('Carrot soup', ['600 g carrots', '1 onion', '750 ml vegetable stock']))).toContain('Vegetarian');
    expect(suggestTagNames(recipe('Papaya salad', ['1 green papaya', '2 tbsp fish sauce', '1 lime']))).not.toContain('Vegetarian');
  });
  it('reads captions and transcripts from short videos, but not noisy website page text', () => {
    const base = recipe('Garlic noodles', ['8 oz spaghetti', '4 tbsp butter', '6 cloves garlic']);
    const caption = { ...base, evidence: [{ id: uid(), kind: 'text' as const, label: 'TikTok caption', text: 'Easy air fryer weeknight dinner #mealprep', assetId: null }] };
    expect(suggestTagNames(caption)).toEqual(expect.arrayContaining(['Air Fryer', 'Dinner', 'Meal Prep', 'Pasta', 'Main Course']));
    const page = { ...base, evidence: [{ id: uid(), kind: 'website' as const, label: 'example.com', text: 'Related: Mexican tacos, Japanese ramen, vegan dinner', assetId: null }] };
    expect(suggestTagNames(page)).not.toEqual(expect.arrayContaining(['Mexican']));
  });
  it('uses quick total times and limits cuisines to two', () => {
    expect(suggestTagNames(recipe('Toast', [], [], { totalMinutes: 10 }))).toContain('Quick & Easy');
    const fusion = suggestTagNames(recipe('Kimchi ramen tacos with pesto', []));
    expect(['Korean', 'Japanese', 'Mexican', 'Italian'].filter(name => fusion.includes(name))).toHaveLength(2);
  });
  it('maps names to the profile tags, keeps existing tags, and matches custom tags by whole word', () => {
    const profile = tags('Korean', 'Soup', 'Pork', 'Tofu', 'Rice', 'Other');
    const draft = { ...recipe('Kimchi jjigae', ['200 g pork belly', '300 g tofu']), tagIds: [profile[5].id] };
    const ids = autoTagIds(draft, profile);
    expect(profile.filter(tag => ids.includes(tag.id)).map(tag => tag.name).sort()).toEqual(['Korean', 'Other', 'Pork', 'Soup', 'Tofu']);
    expect(autoTagIds(recipe('Licorice candy', ['1 cup sugar']), profile)).toEqual([]);
  });
});
describe('video hashtags', () => {
  it('reads compound hashtags such as #koreanfood and #airfryer', () => {
    const names = suggestTagNames(recipe('Crispy wings', []), 'So good #koreanfood #airfryer #mealprep #dinner #fyp');
    expect(names).toEqual(expect.arrayContaining(['Korean', 'Air Fryer', 'Meal Prep', 'Dinner']));
  });
});
describe('website labels', () => {
  it("uses a page's own cuisine, category and keywords", async () => {
    const { schemaTagHints } = await import('../src/shared/auto-tags');
    const hints = schemaTagHints('<script type="application/ld+json">{"@type":"Recipe","recipeCuisine":["Mexican"],"recipeCategory":"Dinner","keywords":"easy, one pot, weeknight"}</script>');
    expect(hints).toBe('Mexican, Dinner, easy, one pot, weeknight');
    expect(suggestTagNames(recipe('Chicken tinga', ['500 g chicken thighs']), hints)).toEqual(expect.arrayContaining(['Mexican', 'Dinner', 'One-Pot', 'Chicken', 'Main Course']));
  });
});
