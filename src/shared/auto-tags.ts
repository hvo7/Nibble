import type { Recipe, Tag } from './model';
import { normalize } from './recipe';

/**
 * Offline food tagging for new imports. Rules read the recipe's title, description,
 * ingredients, steps and captions/transcripts, then pick from the profile's existing
 * tags by name. No AI or network is used, and every tag stays editable in review.
 */
type Rule = { tag: string; title?: RegExp; ingredients?: RegExp; text?: RegExp };
const w = (words: string) => new RegExp(`\\b(?:${words})\\b`, 'i');

const MEAT = 'chicken|beef|steak|pork|bacon|ham|prosciutto|pancetta|sausages?|chorizo|lamb|turkey|duck|veal|brisket|ribs?|meatballs?|pepperoni|salami|gelatin';
const SEAFOOD = 'fish|salmon|tuna|cod|tilapia|halibut|shrimps?|prawns?|crab|lobster|scallops?|mussels?|clams?|oysters?|squid|octopus|anchov(?:y|ies)|sardines?|fish sauce|oyster sauce';
const DAIRY = 'milk|butter|cheese|cream|yogh?urt|ghee|parmesan|mozzarella|cheddar|feta|ricotta|mascarpone|buttermilk|custard|whey';
const ANIMAL = `${MEAT}|${SEAFOOD}|${DAIRY}|eggs?|egg yolks?|honey|mayonnaise|mayo`;

const rules: Rule[] = [
  // Food type
  { tag: 'Chicken', title: w('chicken'), ingredients: w('chicken(?! (?:stock|broth|bouillon))') },
  { tag: 'Beef', title: w('beef|steak|brisket|bulgogi|galbi'), ingredients: w('beef|steak|brisket|ground chuck|sirloin|ribeye') },
  { tag: 'Pork', title: w('pork|bacon|ham|carnitas|char siu'), ingredients: w('pork|bacon|ham|prosciutto|pancetta|chorizo|pork belly') },
  { tag: 'Seafood', title: w(SEAFOOD), ingredients: w('fish(?! sauce)|salmon|tuna|cod|tilapia|halibut|shrimps?|prawns?|crab|lobster|scallops?|mussels?|clams?|oysters?|squid|octopus|sardines?') },
  { tag: 'Pasta', title: w('pasta|spaghetti|penne|linguine|fettuccine|rigatoni|macaroni|mac and cheese|lasagna|lasagne|gnocchi|orzo|tortellini|ravioli|carbonara|bolognese'), ingredients: w('pasta|spaghetti|penne|linguine|fettuccine|rigatoni|macaroni|lasagna sheets|orzo|tortellini|ravioli|bucatini|farfalle|fusilli') },
  { tag: 'Rice', title: w('rice|risotto|bibimbap|biryani|paella|congee|jambalaya|onigiri') },
  { tag: 'Soup', title: w('soup|stew|chowder|bisque|broth|pho|ramen|jjigae|chili|gumbo|pozole|minestrone|congee') },
  { tag: 'Salad', title: w('salad|slaw') },
  { tag: 'Bread', title: w('bread|loaf|focaccia|baguette|buns?|rolls|brioche|naan|bagels?|sourdough|flatbread|biscuits') },
  { tag: 'Vegetables', title: w('vegetables?|veggies?|broccoli|cauliflower|spinach|kale|zucchini|eggplant|aubergine|mushrooms?|carrots?|cabbage|brussels sprouts|asparagus|green beans|sweet potato(?:es)?|squash') },
  // Course
  { tag: 'Dessert', title: w('cakes?|cookies?|brownies?|blondies?|pies?|tarts?|pudding|ice cream|cheesecake|muffins?|cupcakes?|desserts?|tiramisu|mousse|fudge|cobbler|crumble|macarons?|donuts?|doughnuts?|cinnamon rolls?|panna cotta|sorbet|truffles') },
  { tag: 'Drink', title: w('smoothie|latte|cocktail|mocktail|lemonade|iced tea|milk ?shake|shake|juice|matcha|hot chocolate|spritz|margarita|sangria|boba') },
  { tag: 'Appetizer', title: w('appetizers?|dips?|bruschetta|crostini|sliders|spring rolls?|egg rolls?|wings|nachos|deviled eggs|hummus|guacamole|salsa') },
  { tag: 'Side Dish', title: w('side dish|sides?|mashed potatoes|roasted potatoes|fries|coleslaw|cornbread|pilaf|garlic bread') },
  { tag: 'Snack', title: w('snacks?|bites|energy balls|granola bars?|trail mix|popcorn|chips') },
  // Meal
  { tag: 'Breakfast', title: w('breakfast|pancakes?|waffles?|omelett?e|oatmeal|overnight oats|granola|french toast|frittata|scrambled eggs|breakfast burrito|shakshuka|crepes?') },
  { tag: 'Brunch', title: w('brunch|eggs benedict|quiche') },
  { tag: 'Lunch', text: w('lunch|lunchbox|packed lunch') },
  { tag: 'Dinner', text: w('dinner|weeknight dinner|supper') },
  // Cuisine
  { tag: 'Italian', title: w('italian|risotto|lasagna|lasagne|carbonara|pesto|bolognese|marinara|focaccia|tiramisu|gnocchi|cacio e pepe|parmigiana|osso buco|panna cotta|bruschetta|minestrone|arancini'), text: w('italian') },
  { tag: 'Mexican', title: w('mexican|tacos?|burritos?|enchiladas?|quesadillas?|guacamole|salsa|tamales?|pozole|carnitas|birria|fajitas?|elote|churros?|tostadas?|mole'), text: w('mexican') },
  { tag: 'Korean', title: w('korean|kimchi|bulgogi|bibimbap|jjigae|japchae|galbi|tteokbokki|kimbap|gochujang|doenjang|bossam|dakgalbi|sundubu'), ingredients: w('gochujang|gochugaru|doenjang|kimchi'), text: w('korean') },
  { tag: 'Japanese', title: w('japanese|ramen|sushi|teriyaki|udon|soba|katsu|tempura|miso|onigiri|okonomiyaki|yakitori|donburi|gyudon|karaage|matcha|mochi'), ingredients: w('mirin|dashi|bonito|nori|miso'), text: w('japanese') },
  { tag: 'Chinese', title: w('chinese|kung pao|lo mein|chow mein|mapo|char siu|dan dan|wontons?|dumplings?|bao|fried rice|general tso|sichuan|szechuan|cantonese|congee|xiao long bao|chow fun'), ingredients: w('shaoxing|doubanjiang|sichuan pepper(?:corns)?|five[- ]spice|hoisin'), text: w('chinese') },
  { tag: 'Indian', title: w('indian|curry|tikka|masala|dal|daal|dhal|paneer|biryani|naan|tandoori|chana|korma|vindaloo|samosas?|pakoras?|raita|chutney|saag|aloo'), ingredients: w('garam masala|paneer|ghee|curry leaves|asafoetida|hing|amchur|kasuri methi'), text: w('indian') },
  { tag: 'Vietnamese', title: w('vietnamese|pho|banh mi|bun cha|bun bo|goi cuon|nuoc cham|com tam|banh xeo'), text: w('vietnamese') },
  // Cooking method (strong signals first; Baked/Roasted/Stovetop are fallbacks below)
  { tag: 'Air Fryer', title: w('air[- ]fr(?:yer|ied|y)'), text: w('air[- ]fr(?:yer|ied|y)') },
  { tag: 'Slow Cooker', title: w('slow[- ]cooker|crock[- ]?pot'), text: w('slow[- ]cooker|crock[- ]?pot') },
  { tag: 'Grilled', title: w('grill(?:ed)?|bbq|barbecue'), text: w('grill|grilled|grill pan') },
  { tag: 'No-Cook', title: w('no[- ]cook|no[- ]bake'), text: w('no[- ]cook|no[- ]bake') },
  // Preferences stated by the source
  { tag: 'Vegetarian', title: w('vegetarian|veggie'), text: w('vegetarian') },
  { tag: 'Vegan', title: w('vegan|plant[- ]based'), text: w('vegan|plant[- ]based') },
  { tag: 'Dairy-Free', title: w('dairy[- ]free'), text: w('dairy[- ]free') },
  { tag: 'Gluten-Free', title: w('gluten[- ]free'), text: w('gluten[- ]free') },
  // Practical use
  { tag: 'Meal Prep', title: w('meal[- ]?prep'), text: w('meal[- ]?prep') },
  { tag: 'One-Pot', title: w('one[- ](?:pot|pan)|sheet[- ]pan'), text: w('one[- ](?:pot|pan)|sheet[- ]pan') },
  { tag: 'Budget-Friendly', title: w('budget|cheap'), text: w('budget[- ]friendly|on a budget|cheap') },
  { tag: 'Quick & Easy', title: w('quick|easy|\\d{1,2}[- ]minutes?'), text: w('quick and easy|(?:5|10|15|20|25|30)[- ]minutes? (?:meal|recipe|dinner)') },
];

const MAX_TEXT = 40000;
/** A recipe page's own labels: schema.org recipeCuisine, recipeCategory and keywords. */
export function schemaTagHints(html: string) {
  const found: string[] = [];
  for (const match of html.matchAll(/"(?:recipeCuisine|recipeCategory|keywords)"\s*:\s*("(?:[^"\\]|\\.){0,2000}"|\[[^\]]{0,4000}\])/g)) {
    try { const value: unknown = JSON.parse(match[1]); found.push(...(Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string')); } catch { /* Malformed metadata adds no hints. */ }
    if (found.length > 100) break;
  }
  return found.join(', ').slice(0, 5000);
}
/** Hashtags from a video caption (#koreanfood, #mealprep) as plain words the rules can read. */
export function hashtagWords(text: string) {
  return (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).slice(0, 60).map(tag => tag.slice(1).toLowerCase()
    .replace(/^(korean|japanese|mexican|italian|chinese|indian|vietnamese|vegan|vegetarian|glutenfree|dairyfree|healthy|easy|quick)(food|recipes?|cooking|eats|dinner|lunch|breakfast|meals?)$/, '$1 $2')
    .replace(/^(glutenfree|dairyfree)/, m => m.replace('free', '-free'))
    .replace(/^(airfryer|slowcooker|onepot|mealprep)/, m => ({ airfryer: 'air fryer', slowcooker: 'slow cooker', onepot: 'one-pot', mealprep: 'meal prep' } as Record<string, string>)[m])).join(' ');
}
/** The searchable parts of a draft. Website page text is excluded because sidebars and ads add noise. */
export function tagSources(recipe: Recipe) {
  const title = `${recipe.title} ${recipe.description}`;
  const ingredients = recipe.ingredients.map(i => `${i.name} ${i.original}`).join('\n');
  const steps = recipe.steps.map(s => s.text).join('\n');
  const captions = recipe.evidence.filter(e => e.kind !== 'website' && e.kind !== 'image').map(e => e.text).join('\n').slice(0, MAX_TEXT);
  return { title, ingredients, steps, all: [title, ingredients, steps, recipe.notes, captions].join('\n') };
}

/** Tag names the rules pick for a draft, before matching them to a profile's tags. */
export function suggestTagNames(recipe: Recipe, hints = ''): string[] {
  const { title, ingredients, steps } = tagSources(recipe), all = `${tagSources(recipe).all}\n${hints.slice(0, MAX_TEXT)}\n${hashtagWords(hints)}`;
  const names = new Set<string>();
  for (const rule of rules) {
    if (rule.title?.test(title) || rule.ingredients?.test(ingredients) || rule.text?.test(all)) names.add(rule.tag);
  }
  // Cooking method from the instructions when nothing stronger matched.
  if (!['Air Fryer', 'Slow Cooker', 'Grilled', 'No-Cook'].some(name => names.has(name))) {
    if (w('roast(?:ed|ing)?').test(`${title}\n${steps}`)) names.add('Roasted');
    else if (w('bake[ds]?|baking|oven|preheat').test(`${title}\n${steps}`)) names.add('Baked');
    else if (w('skillet|saucepan|frying pan|wok|stovetop|stove|simmer|saut[eé](?:ed)?|stir[- ]fr(?:y|ied)|over (?:low|medium|high) heat').test(steps)) names.add('Stovetop');
  }
  // Diet from a complete ingredient list. Unspecified stock is treated as possibly meat-based.
  if (recipe.ingredients.length >= 3) {
    const list = recipe.ingredients.map(i => normalize(`${i.name} ${i.original}`));
    const has = (pattern: string) => list.some(line => w(pattern).test(line));
    const meatStock = list.some(line => /\b(?:stock|broth|bouillon)\b/.test(line) && !/\b(?:vegetable|veggie|mushroom|kombu|vegan)\b/.test(line));
    const meatOrFish = has(MEAT) || has(SEAFOOD) || meatStock;
    if (!meatOrFish) names.add('Vegetarian');
    if (!meatOrFish && !has(ANIMAL)) names.add('Vegan');
    if (!has(DAIRY)) names.add('Dairy-Free');
  }
  if (recipe.totalMinutes !== null && recipe.totalMinutes > 0 && recipe.totalMinutes <= 30) names.add('Quick & Easy');
  // A savory dish with a main protein is a main course unless another course already fits.
  if (['Chicken', 'Beef', 'Pork', 'Seafood', 'Pasta'].some(name => names.has(name)) && !['Dessert', 'Drink', 'Appetizer', 'Side Dish', 'Snack', 'Breakfast'].some(name => names.has(name))) names.add('Main Course');
  // Keep cuisine to the two strongest-looking matches: title evidence first, in rule order.
  const cuisines = ['Italian', 'Mexican', 'Korean', 'Japanese', 'Chinese', 'Indian', 'Vietnamese'].filter(name => names.has(name));
  if (cuisines.length > 2) {
    const byTitle = cuisines.filter(name => rules.find(r => r.tag === name)?.title?.test(title));
    for (const name of cuisines) if (!(byTitle.length ? byTitle.slice(0, 2) : cuisines.slice(0, 2)).includes(name)) names.delete(name);
  }
  return [...names];
}

/** Profile tags for a draft: rule matches plus any of the user's own tags named in the title or ingredients. */
export function autoTagIds(recipe: Recipe, profileTags: Tag[], hints = ''): string[] {
  const wanted = new Set(suggestTagNames(recipe, hints).map(normalize));
  const { title, ingredients } = tagSources(recipe);
  const haystack = normalize(`${title}\n${ingredients}`);
  const ids = profileTags.filter(tag => {
    const name = normalize(tag.name);
    if (wanted.has(name)) return true;
    // A user's custom tag such as "Kimchi" or "Tofu" matches as a whole word.
    return name.length >= 3 && !genericTag(name) && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i').test(haystack);
  }).map(tag => tag.id);
  return [...new Set([...recipe.tagIds, ...ids])];
}
// Built-in tag names that only the rules above may apply, never a bare word match.
const generic = new Set(['Other', 'Snack', 'Lunch', 'Dinner', 'Brunch', 'Baked', 'Roasted', 'Grilled', 'Stovetop', 'Drink', 'Vegetables', 'Bread', 'Rice', 'Soup', 'Salad', 'Pasta', 'Dessert', 'Breakfast', 'Appetizer', 'Side Dish', 'Main Course', 'Chicken', 'Beef', 'Pork', 'Seafood', 'Vegetarian', 'Vegan', 'Dairy-Free', 'Gluten-Free', 'Meal Prep', 'Quick & Easy', 'One-Pot', 'Budget-Friendly', 'Air Fryer', 'Slow Cooker', 'No-Cook', 'Italian', 'Mexican', 'Korean', 'Japanese', 'Chinese', 'Indian', 'Vietnamese'].map(normalize));
const genericTag = (name: string) => generic.has(name);
