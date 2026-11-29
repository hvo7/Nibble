import { uid, type Ingredient, type Recipe } from './model';
import { normalize, parseIngredient } from './recipe';
import type { TimedText } from './social-video';

/**
 * Spoken recipes ("melt four tablespoons of butter, then add six cloves of garlic")
 * have no ingredient section. This pulls likely ingredients and cooking steps out of
 * a transcript. Everything it returns is a suggestion for review, never a fact.
 */

// Grouped so a vague later mention ("toss in the pasta") does not duplicate a
// specific earlier one ("eight ounces of spaghetti").
const FOODS: Record<string, string[]> = {
  pasta: ['pasta', 'spaghetti', 'penne', 'linguine', 'fettuccine', 'rigatoni', 'macaroni', 'orzo', 'noodle', 'ramen', 'ramen noodle', 'udon', 'udon noodle', 'rice noodle', 'egg noodle', 'gnocchi', 'lasagna sheet'],
  rice: ['rice', 'jasmine rice', 'basmati rice', 'sushi rice', 'brown rice', 'white rice', 'quinoa', 'couscous'],
  bread: ['bread', 'sourdough', 'baguette', 'tortilla', 'pita', 'bun', 'breadcrumb', 'panko', 'naan'],
  oil: ['oil', 'olive oil', 'extra virgin olive oil', 'vegetable oil', 'canola oil', 'avocado oil', 'sesame oil', 'toasted sesame oil', 'chili oil', 'coconut oil', 'neutral oil'],
  butter: ['butter', 'unsalted butter', 'salted butter', 'ghee'],
  dairy: ['milk', 'whole milk', 'heavy cream', 'cream', 'whipping cream', 'sour cream', 'cream cheese', 'yogurt', 'greek yogurt', 'buttermilk', 'condensed milk', 'evaporated milk', 'coconut cream'],
  cheese: ['cheese', 'parmesan', 'parmesan cheese', 'parmigiano', 'pecorino', 'mozzarella', 'cheddar', 'cheddar cheese', 'feta', 'ricotta', 'goat cheese', 'gruyere', 'burrata', 'cottage cheese', 'provolone', 'mascarpone'],
  egg: ['egg', 'egg yolk', 'yolk', 'egg white'],
  chicken: ['chicken', 'chicken breast', 'chicken thigh', 'chicken wing', 'chicken drumstick', 'rotisserie chicken', 'ground chicken'],
  beef: ['beef', 'ground beef', 'steak', 'flank steak', 'ribeye', 'brisket', 'short rib', 'beef chuck'],
  pork: ['pork', 'ground pork', 'pork belly', 'pork chop', 'pork shoulder', 'bacon', 'ham', 'sausage', 'italian sausage', 'chorizo', 'prosciutto', 'pancetta'],
  seafood: ['shrimp', 'prawn', 'salmon', 'tuna', 'cod', 'tilapia', 'scallop', 'crab', 'lobster', 'mussel', 'clam', 'anchovy', 'white fish'],
  protein: ['tofu', 'firm tofu', 'silken tofu', 'tempeh', 'lamb', 'turkey', 'ground turkey', 'chickpea', 'black bean', 'kidney bean', 'cannellini bean', 'lentil', 'edamame'],
  garlic: ['garlic', 'garlic clove', 'minced garlic'],
  onion: ['onion', 'red onion', 'yellow onion', 'white onion', 'sweet onion', 'shallot', 'leek'],
  'green onion': ['green onion', 'scallion', 'spring onion', 'chive'],
  ginger: ['ginger', 'fresh ginger', 'lemongrass'],
  vegetable: ['tomato', 'cherry tomato', 'canned tomato', 'crushed tomato', 'diced tomato', 'potato', 'sweet potato', 'baby potato', 'carrot', 'celery', 'bell pepper', 'red bell pepper', 'green bell pepper', 'jalapeno', 'jalapeño', 'serrano', 'chili pepper', 'thai chili', 'spinach', 'baby spinach', 'kale', 'lettuce', 'romaine', 'cabbage', 'napa cabbage', 'broccoli', 'cauliflower', 'mushroom', 'shiitake', 'zucchini', 'eggplant', 'corn', 'pea', 'green bean', 'cucumber', 'avocado', 'asparagus', 'bok choy', 'arugula', 'radish', 'beet', 'pumpkin', 'squash', 'butternut squash', 'olive', 'caper', 'pickle', 'kimchi', 'bean sprout'],
  fruit: ['lemon', 'lime', 'apple', 'banana', 'strawberry', 'blueberry', 'raspberry', 'mango', 'pineapple', 'peach', 'grape', 'raisin'],
  citrus: ['lemon juice', 'lime juice', 'orange juice', 'lemon zest', 'lime zest', 'orange zest'],
  herb: ['cilantro', 'coriander', 'parsley', 'basil', 'thai basil', 'thyme', 'rosemary', 'oregano', 'dill', 'mint', 'sage', 'bay leaf', 'tarragon'],
  salt: ['salt', 'kosher salt', 'sea salt', 'flaky salt', 'flaky sea salt'],
  pepper: ['pepper', 'black pepper', 'cracked black pepper', 'white pepper'],
  chili: ['red pepper flake', 'chili flake', 'chilli flake', 'crushed red pepper', 'cayenne', 'cayenne pepper', 'chili powder', 'gochugaru', 'chili crisp', 'chili garlic sauce'],
  spice: ['paprika', 'smoked paprika', 'cumin', 'ground cumin', 'turmeric', 'cinnamon', 'nutmeg', 'curry powder', 'garam masala', 'garlic powder', 'onion powder', 'italian seasoning', 'five spice', 'msg', 'bouillon', 'cajun seasoning', 'taco seasoning', 'everything bagel seasoning', 'sesame seed', 'vanilla', 'vanilla extract', 'cocoa powder', 'oregano flake'],
  sauce: ['soy sauce', 'light soy sauce', 'dark soy sauce', 'tamari', 'fish sauce', 'oyster sauce', 'hoisin', 'hoisin sauce', 'sriracha', 'hot sauce', 'gochujang', 'miso', 'miso paste', 'tomato paste', 'tomato sauce', 'marinara', 'pesto', 'ketchup', 'mustard', 'dijon', 'dijon mustard', 'mayo', 'mayonnaise', 'kewpie mayo', 'worcestershire', 'worcestershire sauce', 'bbq sauce', 'teriyaki sauce', 'tahini', 'peanut butter', 'coconut milk', 'pasta water'],
  vinegar: ['vinegar', 'rice vinegar', 'apple cider vinegar', 'balsamic', 'balsamic vinegar', 'red wine vinegar', 'white vinegar', 'black vinegar'],
  liquid: ['stock', 'broth', 'chicken stock', 'chicken broth', 'beef stock', 'beef broth', 'vegetable stock', 'vegetable broth', 'wine', 'white wine', 'red wine', 'mirin', 'sake', 'shaoxing wine'],
  sweetener: ['sugar', 'brown sugar', 'white sugar', 'granulated sugar', 'powdered sugar', 'honey', 'maple syrup', 'agave'],
  baking: ['flour', 'all purpose flour', 'all-purpose flour', 'bread flour', 'cornstarch', 'corn starch', 'potato starch', 'baking soda', 'baking powder', 'yeast', 'chocolate', 'chocolate chip', 'dark chocolate', 'oat', 'rolled oat'],
  nut: ['almond', 'walnut', 'pecan', 'peanut', 'cashew', 'pine nut', 'pistachio'],
  water: ['water', 'ice', 'ice water', 'cold water', 'warm water', 'hot water', 'boiling water'],
};
// Named only with an amount ("two cups of water"); "boil some water" is not an ingredient line.
const NO_PLAIN = new Set(['water', 'ice', 'ice water', 'cold water', 'warm water', 'hot water', 'boiling water']);
// Units that need a recognizable food to count: "a bunch of different ways" is not food.
const VAGUE_UNITS = new Set(['bunch', 'handful', 'piece', 'splash', 'dash', 'pinch', 'drizzle', 'squeeze', 'knob', 'thumb', 'inch', 'sheet', 'block', 'cube', 'drop', 'slice', 'bag', 'jar', 'bottle', 'scoop']);
const GENERIC = new Set(['pasta', 'noodle', 'rice', 'bread', 'oil', 'cheese', 'chicken', 'beef', 'pork', 'stock', 'broth', 'wine', 'vinegar', 'sugar', 'flour', 'cream', 'butter', 'onion', 'tomato', 'potato', 'pepper', 'chili pepper', 'mushroom', 'egg']);
const forms = new Map<string, { key: string; group: string }>();
for (const [group, entries] of Object.entries(FOODS)) for (const key of entries) {
  const variants = [key, key + 's', key + 'es', key.replace(/y$/, 'ies'), key.replace(/f$/, 'ves'), key.replace(/af$/, 'aves')];
  for (const variant of variants) if (!forms.has(variant)) forms.set(variant, { key, group });
}
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ -]/g, '[\\s-]');
const foodPattern = new RegExp(`\\b(?:${[...forms.keys()].sort((a, b) => b.length - a.length).map(escape).join('|')})\\b`, 'gi');
const food = (text: string) => forms.get(normalize(text).replace(/-/g, ' '));

const WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const W = Object.keys(WORDS).join('|');
const NUMBER = `(?:\\d+(?:\\.\\d+)?(?:\\s+\\d+\\/\\d+|\\/\\d+)?|\\d*[¼½¾⅓⅔⅛]|(?:${W})(?:[\\s-](?:${W}))*(?:\\s+hundred(?:\\s+(?:and\\s+)?(?:${W})(?:[\\s-](?:${W}))?)?)?)`;
const QTY = `(?:half\\s+(?:an?|of\\s+an?)|an?\\s+half|one\\s+half|(?:an?|one)\\s+quarter(?:\\s+of\\s+an?)?|(?:two|three)\\s+quarters?(?:\\s+of\\s+an?)?|(?:an?|one)\\s+third(?:\\s+of\\s+an?)?|two\\s+thirds(?:\\s+of\\s+an?)?|an?\\s+couple(?:\\s+of)?|couple(?:\\s+of)?|an?\\s+dozen|an?\\s+few|${NUMBER}(?:\\s+and\\s+an?\\s+(?:half|quarter|third))?|an?)`;
const UNITS: [RegExp, string][] = [
  [/^(?:tablespoons?|tbsps?|tbs)$/, 'tbsp'], [/^(?:teaspoons?|tsps?)$/, 'tsp'], [/^cups?$/, 'cup'], [/^(?:grams?|g)$/, 'g'],
  [/^(?:kilograms?|kilos?|kgs?)$/, 'kg'], [/^(?:ounces?|oz)$/, 'oz'], [/^(?:pounds?|lbs?)$/, 'lb'], [/^(?:milliliters?|millilitres?|ml)$/, 'ml'],
  [/^(?:liters?|litres?)$/, 'l'], [/^cloves?$/, 'clove'], [/^(?:cans?|tins?)$/, 'can'], [/^sticks?$/, 'stick'], [/^slices?$/, 'slice'],
  [/^pieces?$/, 'piece'], [/^heads?$/, 'head'], [/^bunch(?:es)?$/, 'bunch'], [/^sprigs?$/, 'sprig'], [/^stalks?$/, 'stalk'],
  [/^(?:packs?|packets?|packages?)$/, 'package'], [/^jars?$/, 'jar'], [/^bottles?$/, 'bottle'], [/^bags?$/, 'bag'], [/^scoops?$/, 'scoop'],
  [/^pinch(?:es)?$/, 'pinch'], [/^dash(?:es)?$/, 'dash'], [/^splash(?:es)?$/, 'splash'], [/^handfuls?$/, 'handful'], [/^drizzles?$/, 'drizzle'],
  [/^squeezes?$/, 'squeeze'], [/^knobs?$/, 'knob'], [/^thumbs?$/, 'thumb'], [/^inch(?:es)?$/, 'inch'], [/^sheets?$/, 'sheet'], [/^blocks?$/, 'block'],
  [/^fillets?$/, 'fillet'], [/^cubes?$/, 'cube'], [/^drops?$/, 'drop'],
];
const UNIT = 'tablespoons?|tbsps?|tbs|teaspoons?|tsps?|cups?|grams?|g|kilograms?|kilos?|kgs?|ounces?|oz|pounds?|lbs?|milliliters?|millilitres?|ml|liters?|litres?|cloves?|cans?|tins?|sticks?|slices?|pieces?|heads?|bunch(?:es)?|sprigs?|stalks?|packs?|packets?|packages?|jars?|bottles?|bags?|scoops?|pinch(?:es)?|dash(?:es)?|splash(?:es)?|handfuls?|drizzles?|squeezes?|knobs?|thumbs?|inch(?:es)?|sheets?|blocks?|fillets?|cubes?|drops?';
const ADJECTIVE = '(?:heaping|heaped|level|rounded|large|big|small|medium|generous|good|little|full|whole|nice|healthy)';
const NAME = "[a-zà-ÿ][a-zà-ÿ'-]*(?:\\s+[a-zà-ÿ][a-zà-ÿ'-]*){0,5}";
const measured = new RegExp(`\\b(${QTY})(?:(?<=\\d)\\s*|\\s+)(?:${ADJECTIVE}[\\s-]+)?(${UNIT})\\b(?:\\s+of)?\\s+(${NAME})`, 'gi');
const vague = new RegExp(`\\b(?:an?\\s+)?(?:little(?:\\s+bit)?|bit|touch|good\\s+amount|generous\\s+amount|healthy\\s+amount|lot|ton|some\\s+more|bunch)\\s+of\\s+(${NAME})`, 'gi');
const countBefore = new RegExp(`(?:^|\\s)(${QTY})\\s+(?:(?:large|big|small|medium|whole|ripe|fresh|boneless|skinless|raw|cooked|frozen|peeled|hard[\\s-]boiled|ground|minced|chopped|diced|sliced|grated)\\s+)*$`, 'i');
const STOP = new Set(['and', 'then', 'into', 'in', 'to', 'with', 'for', 'until', 'on', 'over', 'at', 'from', 'so', 'because', 'but', 'which', 'that', 'we', 'you', 'i', 'it', 'this', 'or', 'if', 'when', 'while', 'just', 'about', 'as', 'is', 'are', 'was', 'will', 'gonna', 'going', 'let', 'and', 'right', 'okay', 'ok', 'now', 'here', 'there', 'they', 'he', 'she', 'my', 'your', 'our', 'onto', 'inside', 'along', 'per', 'each', 'all', 'by', 'after', 'before', 'once', 'like', 'also', 'too', 'plus', 'first', 'again', 'instead', 'later', 'last', 'already', 'today', 'tonight', 'though', 'please', 'either']);
const LEADING = new Set(['the', 'some', 'your', 'our', 'my', 'a', 'an', 'of']);
const NOT_FOOD = /^(?:minutes?|mins?|seconds?|secs?|hours?|hrs?|degrees?|times?|people|servings?|portions?|days?|weeks?|sides?|pans?|pots?|bowls?|skillets?|woks?|trays?|plates?|knife|knives|spoons?|forks?|lids?|ovens?|it|them|that|this|those|these|more|half|bit|way|lot|batch|layer)$/i;

function quantity(text: string): number | null {
  let value = normalize(text).replace(/-/g, ' ').replace(/\s+of\s+an?$|\s+of$/, '').trim();
  value = value.replace(/(\d)\s*([¼½¾⅓⅔⅛])/g, '$1 $2').replace(/[¼½¾⅓⅔⅛]/g, c => ({ '¼': '1/4', '½': '1/2', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8' })[c]!);
  const special: Record<string, number> = { 'half a': .5, 'half an': .5, 'a half': .5, 'one half': .5, 'a quarter': .25, 'one quarter': .25, 'three quarters': .75, 'three quarter': .75, 'two quarters': .5, 'a third': 1 / 3, 'one third': 1 / 3, 'two thirds': 2 / 3, 'a couple': 2, 'couple': 2, 'a dozen': 12, 'an dozen': 12, half: .5, a: 1, an: 1 };
  if (value in special) return special[value];
  if (/^an?\s+few$/.test(value)) return null;
  const extra = value.match(/\s+and\s+an?\s+(half|quarter|third)$/);
  const fraction = extra ? { half: .5, quarter: .25, third: 1 / 3 }[extra[1] as 'half' | 'quarter' | 'third'] : 0;
  if (extra) value = value.slice(0, extra.index).trim();
  if (/^\d/.test(value)) {
    const parts = value.split(/\s+/).map(part => { const [n, d] = part.split('/').map(Number); return d === undefined ? n : n / d; });
    const total = parts.reduce((a, b) => a + b, 0);
    return Number.isFinite(total) ? total + fraction : null;
  }
  let total = 0, current = 0;
  for (const word of value.split(/\s+/)) {
    if (word === 'and') continue;
    if (word === 'hundred') { current = (current || 1) * 100; continue; }
    if (!(word in WORDS)) return null;
    current += WORDS[word];
  }
  total += current;
  return total + fraction;
}
// Imperatives that start the next clause in unpunctuated captions ("...chicken broth cover and let it simmer").
const NEXT_CLAUSE = new Set(['add', 'cover', 'stir', 'mix', 'cook', 'heat', 'serve', 'bake', 'toss', 'pour', 'season', 'garnish', 'simmer', 'boil', 'fry', 'place', 'put', 'squeeze', 'whisk', 'melt', 'drain', 'transfer', 'remove', 'sprinkle', 'drizzle', 'blend', 'combine', 'chop', 'dice', 'slice', 'cut', 'bring', 'reduce', 'saute', 'sauté', 'sear', 'roast', 'grill', 'flip', 'fold', 'spread', 'layer', 'rest', 'chill', 'grab', 'take', 'throw', 'drop', 'crack', 'beat', 'marinate', 'coat', 'wait', 'keep', 'give', 'make', 'set', 'leave', 'start', 'use', 'top', 'finish', 'plate', 'mince', 'grate', 'zest', 'peel', 'rinse', 'preheat']);
const AMOUNT_WORD = new RegExp(`^(?:\\d.*|[¼½¾⅓⅔⅛]|half|quarter|quarters|third|thirds|couple|dozen|${W})$`);
function cleanName(raw: string): string {
  const words = raw.toLowerCase().split(/\s+/);
  const kept: string[] = [];
  for (const word of words) {
    if (STOP.has(word) || /^(?:it's|that's|we're|you're|i'm|let's)$/.test(word)) break;
    // The next amount or instruction starts here.
    if (kept.length && (AMOUNT_WORD.test(word) || /^an?$/.test(word) || NEXT_CLAUSE.has(word))) break;
    kept.push(word);
  }
  while (kept.length && LEADING.has(kept[0])) kept.shift();
  while (kept.length && /^(?:really|nice|real|quick|too|as|well|here|now|in|of|and|the|a)$/.test(kept[kept.length - 1])) kept.pop();
  return kept.join(' ').replace(/[^a-zà-ÿ' -]/g, '').trim();
}
const unitName = (unit: string) => UNITS.find(([pattern]) => pattern.test(unit.toLowerCase()))?.[1] ?? unit.toLowerCase();
const format = (value: number) => Number(value.toFixed(3)).toString();
const clock = (seconds: number | null) => seconds === null ? '' : `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const VERB = /\b(?:add(?:ed|ing|s)?|put|place[ds]?|pour(?:ed|ing|s)?|stir(?:red|ring|s)?|mix(?:ed|ing|es)?|whisk(?:ed|ing|s)?|combine[ds]?|combining|toss(?:ed|ing|es)?|throw(?:ing|s)?|drop(?:ped|ping|s)?|heat(?:ed|ing|s)?|warm(?:ed|ing|s)?|melt(?:ed|ing|s)?|boil(?:ed|ing|s)?|simmer(?:ed|ing|s)?|cook(?:ed|ing|s)?|fr(?:y|ied|ying|ies)|air[\s-]?fr(?:y|ied|yer)|sear(?:ed|ing|s)?|brown(?:ed|ing|s)?|saut[eé](?:ed|ing|s)?|bake[ds]?|baking|roast(?:ed|ing|s)?|broil(?:ed|ing|s)?|grill(?:ed|ing|s)?|steam(?:ed|ing|s)?|blanch(?:ed|ing|es)?|chop(?:ped|ping|s)?|dice[ds]?|dicing|mince[ds]?|mincing|slice[ds]?|slicing|cut(?:ting|s)?|grate[ds]?|grating|zest(?:ed|ing)?|peel(?:ed|ing|s)?|crush(?:ed|ing|es)?|smash(?:ed|ing|es)?|mash(?:ed|ing|es)?|blend(?:ed|ing|s)?|puree[ds]?|season(?:ed|ing|s)?|sprinkle[ds]?|sprinkling|drizzle[ds]?|drizzling|top(?:ped|ping|s)?|garnish(?:ed|ing|es)?|serve[ds]?|serving|plate[ds]?|marinate[ds]?|marinating|coat(?:ed|ing|s)?|dredge[ds]?|dip(?:ped|ping|s)?|flip(?:ped|ping|s)?|transfer(?:red|ring|s)?|remove[ds]?|removing|drain(?:ed|ing|s)?|rinse[ds]?|rinsing|strain(?:ed|ing|s)?|reduce[ds]?|reducing|fold(?:ed|ing|s)?|knead(?:ed|ing|s)?|roll(?:ed|ing|s)?|shape[ds]?|spread(?:ing|s)?|layer(?:ed|ing|s)?|cover(?:ed|ing|s)?|chill(?:ed|ing|s)?|refrigerate[ds]?|freeze|freezing|preheat(?:ed|ing|s)?|grease[ds]?|crack(?:ed|ing|s)?|beat(?:ing|s)?|squeeze[ds]?|squeezing|scoop(?:ed|ing|s)?|pop(?:ped|ping)?\s+(?:it|them|that)\s+in|let\s+(?:it|them|that|this|everything)\s+(?:\w+\s+)?(?:cook|rest|sit|simmer|cool|bake|marinate|reduce|chill|boil|thicken))\b/i;
const CHATTER = /\b(?:follow(?:ing)?\s+(?:me|for)|subscribe|like\s+and|comment(?:\s+below)?|link\s+in\s+(?:my\s+)?bio|full\s+recipe|check\s+out|hey\s+guys|welcome\s+back|let\s+me\s+know|notifications|save\s+this|share\s+this|my\s+(?:cookbook|channel|website)|sponsor|discount\s+code)\b/i;

export type FoodMention = { key: string; group: string };
export type SpokenRecipe = { ingredients: Ingredient[]; steps: Recipe['steps']; mentioned: FoodMention[] };
/** The most specific known food named in a phrase, if any. */
export const foodOf = (text: string): FoodMention | undefined => [...text.toLowerCase().matchAll(foodPattern)].map(m => food(m[0])).find(Boolean);
// In these groups members are different ingredients (tomato vs spinach); elsewhere
// any member covers a vague mention (garlic vs minced garlic, pasta vs spaghetti).
const BROAD = new Set(['vegetable', 'fruit', 'citrus', 'herb', 'spice', 'sauce', 'protein', 'seafood', 'nut', 'baking', 'liquid', 'sweetener', 'dairy', 'cheese']);
/** Whether a food heard in the video is already represented in an ingredient list. */
export function listedFood(names: string[], mention: FoodMention): boolean {
  if (mention.group === 'water') return true;
  return names.some(name => {
    const listed = foodOf(name), plain = normalize(name);
    if (plain.includes(mention.key)) return true;
    if (!listed) return false;
    return listed.key === mention.key || (!BROAD.has(mention.group) && listed.group === mention.group) || (GENERIC.has(mention.key) && listed.group === mention.group);
  });
}

/** Joined transcript text with a character-offset to timestamp lookup. */
function joined(lines: TimedText[]) {
  let text = ''; const marks: { offset: number; start: number | null }[] = [];
  for (const line of lines) { marks.push({ offset: text.length, start: line.start }); text += (text ? ' ' : '') + line.text.replace(/\s+/g, ' ').trim(); }
  const at = (offset: number) => { let found: number | null = null; for (const mark of marks) { if (mark.offset > offset) break; found = mark.start; } return found; };
  return { text, at };
}

export function spokenRecipe(lines: TimedText[]): SpokenRecipe {
  const { text, at } = joined(lines.filter(line => line.text.trim()));
  type Found = { offset: number; key: string; group: string; amount: number | null; unit: string; name: string; heard: string; time: number | null };
  const found: Found[] = [];
  const taken: [number, number][] = [];
  const free = (start: number, end: number) => !taken.some(([a, b]) => start < b && end > a);
  const add = (item: Found, end: number) => {
    if (!item.name || NOT_FOOD.test(item.name) || NOT_FOOD.test(item.name.split(' ')[0])) return;
    taken.push([item.offset, end]);
    const same = found.find(other => other.key === item.key);
    if (!same) { found.push(item); return; }
    if (item.amount === null || (same.amount === item.amount && same.unit === item.unit)) return;
    if (same.amount === null) Object.assign(same, { ...item, offset: same.offset });
    else found.push(item); // A second, different amount ("another tablespoon") stays visible for review.
  };
  const lower = text.toLowerCase();
  // 1. "two tablespoons of soy sauce", "8 oz spaghetti", "a pinch of salt".
  // The name pattern is greedy; resume right after the cleaned name so the next
  // amount ("...garlic and a teaspoon of chili flakes") is not swallowed.
  const scan = (pattern: RegExp, handle: (match: RegExpExecArray) => number | null) => {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(lower); match; match = pattern.exec(lower)) {
      const resume = handle(match);
      pattern.lastIndex = resume !== null && resume > match.index ? resume : match.index + 1;
    }
  };
  const namedFood = (name: string) => [...name.matchAll(foodPattern)].map(m => food(m[0])).find(Boolean);
  scan(measured, match => {
    const name = cleanName(match[3]), unit = unitName(match[2]);
    const offset = match.index, end = offset + match[0].length - match[3].length + match[3].toLowerCase().indexOf(name) + name.length;
    const named = name ? namedFood(name) : undefined;
    if (!name || NOT_FOOD.test(name.split(' ')[0]) || (VAGUE_UNITS.has(unit) && !named)) return null;
    add({ offset, key: named?.key ?? name, group: named?.group ?? name, amount: quantity(match[1]), unit, name, heard: text.slice(offset, end), time: at(offset) }, end);
    return end;
  });
  // 2. "a little bit of the pasta water": a known food, no amount.
  scan(vague, match => {
    const name = cleanName(match[1]), named = name ? namedFood(name) : undefined;
    const offset = match.index, end = offset + match[0].length - match[1].length + match[1].toLowerCase().indexOf(name) + name.length;
    if (!named || !free(offset, end)) return null;
    add({ offset, key: named.key, group: named.group, amount: null, unit: '', name, heard: text.slice(offset, end), time: at(offset) }, end);
    return end;
  });
  // 3. Known foods: "two eggs", "half a lemon", or a plain mention in a cooking sentence.
  const sentences = splitSentences(text);
  for (const match of lower.matchAll(foodPattern)) {
    const offset = match.index!, end = offset + match[0].length, entry = food(match[0]);
    if (!entry || !free(offset, end)) continue;
    if (/^\s*(?:press|crusher|peeler|grater|board|bowl|pan|pot|skillet|jar|container|maker|mill|shaker|powder\s+jar)\b/.test(lower.slice(end))) continue;
    const before = lower.slice(Math.max(0, offset - 60), offset);
    const count = before.match(countBefore);
    if (count && !/^(?:an?\s+few)$/.test(count[1]) && !NO_PLAIN.has(entry.key)) {
      const start = offset - before.length + count.index! + count[0].indexOf(count[1]);
      add({ offset: start, key: entry.key, group: entry.group, amount: quantity(count[1]), unit: '', name: match[0], heard: text.slice(start, end), time: at(start) }, end);
      continue;
    }
    const context = sentences.find(s => s.start <= offset && s.end >= end);
    const chatter = context?.text.match(CHATTER);
    // A sign-off later in the clause does not cancel the food named before it.
    const sentence = !context ? '' : chatter ? (context.start + chatter.index! > offset ? context.text.slice(0, chatter.index) : '') : context.text;
    if (!VERB.test(sentence) && !/\bto taste\b|\byou(?:'ll)? need\b|\bingredients?\b/i.test(sentence)) continue;
    const related = NO_PLAIN.has(entry.key) || found.some(item => item.key === entry.key || (GENERIC.has(entry.key) && item.group === entry.group));
    if (!related) add({ offset, key: entry.key, group: entry.group, amount: null, unit: '', name: match[0], heard: match[0], time: at(offset) }, end);
  }
  const ingredients = found.sort((a, b) => a.offset - b.offset).map(item => {
    const parsed = parseIngredient(item.amount === null ? item.name : `${format(item.amount)} ${item.unit} ${item.name}`.replace(/\s+/g, ' '));
    const ingredient: Ingredient = { ...parsed, original: item.heard, name: item.name, unit: item.unit, amount: item.amount, amountMax: null,
      grams: item.amount !== null && item.unit === parsed.unit ? parsed.grams : null, weightBasis: item.amount !== null && item.unit === parsed.unit && parsed.grams !== null ? 'Spoken mass measurement' : '',
      notes: `Heard in the video${item.time === null ? '' : ' at ' + clock(item.time)}: “${item.heard}”`, provenance: 'suggested' };
    return ingredient;
  });
  const steps = sentences.map(s => {
    // Drop a trailing sign-off ("...garnish with parsley link in bio for the full recipe").
    const chatter = s.text.match(CHATTER);
    return chatter && chatter.index! > 12 ? s.text.slice(0, chatter.index) : chatter ? '' : s.text;
  }).filter(sentence => VERB.test(sentence)).map(cleanStep).filter(Boolean)
    .reduce<string[]>((merged, step) => {
      if (merged.length && step.split(/\s+/).length < 5) merged[merged.length - 1] = merged[merged.length - 1].replace(/[.!?]$/, '') + ', ' + step.charAt(0).toLowerCase() + step.slice(1);
      else if (!merged.some(other => normalize(other) === normalize(step))) merged.push(step);
      return merged;
    }, []).slice(0, 30).map(text => ({ id: uid(), text, provenance: 'suggested' as const }));
  const mentioned = [...new Map([...lower.matchAll(foodPattern)].map(m => food(m[0])).filter((entry): entry is FoodMention => !!entry).map(entry => [entry.key, entry])).values()];
  return { ingredients, steps, mentioned };
}

/** Whisper adds punctuation; platform auto-captions often do not. */
function splitSentences(text: string): { text: string; start: number; end: number }[] {
  const words = text.split(/\s+/).length, marks = (text.match(/[.!?]/g) ?? []).length;
  const clause = [...NEXT_CLAUSE].filter(word => !['top', 'set', 'use', 'make', 'give', 'keep', 'take', 'start', 'rest', 'drop', 'finish', 'plate', 'layer'].includes(word)).join('|');
  const boundary = marks * 30 >= words ? /(?<=[.!?])\s+/g
    : new RegExp(`(?<!\\b(?:let\\s+(?:it|them|that|this)|to))\\s+(?=(?:and then|then|next|now|after that|once (?:that|it)|finally|first|so now|okay so|alright|let (?:it|them)|${clause})\\b)|(?<=[.!?])\\s+`, 'gi');
  const parts: { text: string; start: number; end: number }[] = [];
  let start = 0;
  for (const match of text.matchAll(boundary)) { parts.push({ text: text.slice(start, match.index), start, end: match.index! }); start = match.index! + match[0].length; }
  parts.push({ text: text.slice(start), start, end: text.length });
  // Very long run-ons still split on ", then".
  return parts.flatMap(part => part.text.split(/\s+/).length <= 40 ? [part] : (() => {
    const pieces: typeof parts = []; let offset = part.start;
    for (const piece of part.text.split(/(?<=,)\s+(?=then\b)/i)) { pieces.push({ text: piece, start: offset, end: offset + piece.length }); offset += piece.length + 1; }
    return pieces;
  })()).filter(part => part.text.trim());
}
function cleanStep(sentence: string): string {
  let text = sentence.trim();
  for (let i = 0; i < 4; i++) text = text.replace(/^(?:okay|ok|alright|all right|so|and|now|then|next|first|um+|uh+|guys|right|well|after that|and then)[\s,]+/i, '');
  text = text.replace(/\s{2,}/g, ' ').replace(/(?:[,;\s]+|\s+(?:and|then|so|or|but))+$/i, '').trim();
  if (!text) return '';
  text = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(text) ? text : text + '.';
}
