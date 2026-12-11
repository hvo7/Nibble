# Collections and automatic tags

Added in 1.2.0.

## Add Recipe

The sidebar's **Add Recipe** button opens one dialog for every way to add a recipe:

- **Write a new recipe** opens a blank recipe to type in.
- **Import from browser**, **Paste a link**, **Screenshots & videos** and **Paste recipe text** build a draft for review, as before.

When the dialog is opened to add sources to an existing recipe, it shows only the import options.

## Adding recipes to a collection

- **Empty collection:** opening a collection with no recipes shows your saved recipes in the middle of the page. Click recipes to select them (a check mark appears), use search or **Select all**, then press **Add**.
- **Collection card:** **Add recipes** opens the same picker in a dialog. **Import** opens Add Recipe for that collection.
- **Open collection:** the heading has **Add existing recipes**, **Import into collection** and **Write a recipe**.
- A recipe imported or written from a collection joins it when you save the draft. A collection deleted in the meantime is skipped.
- The All Recipes checkboxes and **Add to collection…** bulk bar still work as before.

## Automatic food tags

Every import is tagged before you review it. This covers websites, saved browser pages, pasted text, screenshots, uploaded videos, and TikTok, Instagram Reel and YouTube Short links. Tagging runs locally with fixed rules, with no AI service and no network.

**What it reads:**

- The recipe title, description, ingredients and steps.
- Captions and transcripts from videos, including hashtags such as `#koreanfood` or `#airfryer`.
- The website's own schema.org `recipeCuisine`, `recipeCategory` and `keywords`.
- Not the full website page text, because sidebars and related-recipe links would add wrong tags.

**What it picks:**

- Only from the kitchen's existing tags. It never creates new ones.
- Built-in groups: course, food type, meal, cuisine (at most two), cooking method and practical use.
- Your own tags, when their exact name appears as a word in the title or ingredients. For example, a "Tofu" tag matches a recipe with tofu.
- **Vegetarian**, **Vegan** and **Dairy-Free** are inferred from a list of at least three ingredients. Stock or broth without "vegetable" or "mushroom" counts as possibly meat-based. These tags describe what the source lists. They are not allergen or diet verification.
- **Gluten-Free** is applied only when the source says so.
- **Quick & Easy** is applied when the total time is 30 minutes or less, or when the source says it is quick.

**Reviewing tags:** tags appear under the recipe title in the draft. Remove one with its ×, or choose **Edit tags** to open Organize. Nothing is saved until you press **Save recipe**.

**Limits:** the rules match keywords, so unusual dishes, regional names and vague captions can be missed or mis-tagged. Check tags during review like any other imported detail.

## Code

- `src/shared/auto-tags.ts`: the rules, plus hashtag and schema hints.
- `electron/processing.ts`: applies the tags to every finished import.
- `src/components/CollectionPicker.tsx`: the multi-select picker, in a dialog and inline.
- `src/components/ImportDialog.tsx`: the Add Recipe dialog.
