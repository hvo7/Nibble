# Pantry, receipts and cooking

Added in 1.1.0.

## Try it

Choose **Pantry** in the sidebar. Each kitchen profile has its own stock, receipts, shopping list and cooking history.

- **Add ingredient** records a separate purchase batch with ingredient, quantity/unit, store, purchase date, storage location, opened/prepared/frozen dates, package date, personal check reminder and notes. Unknown quantities remain unknown. Used-up and discarded batches remain available in their history views and can be edited or restored.
- **Scan receipt** accepts JPG, PNG or WebP up to 12 MB. Drag a photo into Pantry or paste it with Ctrl+V. **Take receipt photo** starts a camera only after **Start camera**; review or retake the image before using it. Audio is never requested. A phone photo uploaded as JPG works without a computer camera.
- Receipt OCR runs locally using bundled English models. Review the store, purchase date, selected grocery lines, quantities, categories and storage, then confirm and add the items together. Prices never become ingredient quantities. Ambiguous or missing dates need review. Save an unfinished review for later. Failed or canceled OCR can retry the same retained image. The same file cannot add stock twice; a second photo from the same store/date gets a duplicate-purchase warning.
- Stock cards show purchase/store details and the earliest check date. Filter for fridge/freezer/cupboard, dates due, the next seven days or unknown dates. Search is deferred and lists render in batches of 48 to keep larger inventories responsive.
- **Cook recipe** on a card or recipe page checks compatible quantities, optional ingredients and recipe batches. Missing/uncertain items can go to **Pantry > Shopping list**. Checked shopping items do not fabricate stock.
- **Start cooking** does not deduct anything. After the steps, **Finish & update pantry** deducts only the displayed measured allocations. Cancel or finish without updating leaves inventory untouched. Repeated submissions are idempotent; a changed stock/recipe plan requires another review. Earliest-dated usable batches are allocated first, with no double use across repeated ingredient lines.
- Shared motion covers navigation, dialogs, feedback, cards and controls, with keyboard focus and a reduced-motion override. Recipe and pantry search avoid unnecessary recomputation. Recipe import/save/drafts/trash workflows remain in the regression suite.

## Storage dates and their limits

These dates are reminders to check food, not laboratory measurements or a promise of safety. Package instructions, temperature and handling take precedence. A receipt establishes a purchase date, not a manufacture or expiry date. No nutrition value is inferred from pantry stock.

Rules are bundled offline, with a source link shown in the editor. The shorter end of a published range is used. Original package dates and their meanings remain separate from estimates and personal reminders. Opening/cutting cannot push an earlier purchase-based reminder later. Calendar months clamp to the last day of the month instead of rolling forward. Dates update while the app is open and when it becomes visible again.

- [FoodSafety.gov Cold Food Storage Chart](https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts): raw poultry, ground/fresh meat, fish, shell eggs, cracked eggs, hard-cooked eggs, leftovers, deli meat, hot dogs, bacon and raw sausage. Supported frozen-food dates are quality reminders, based on a recorded freezing date. The raw-poultry freezer rule conservatively uses nine months (pieces), rather than assuming a whole bird.
- [USDA FSIS dairy guidance](https://ask.fsis.usda.gov/article/How-long-can-you-keep-dairy-products-like-yogurt-milk-and-cheese-in-the-refrigerator): named milk, yogurt, soft and hard cheeses, buttermilk and sour cream. Plant milks and unspecified cheeses do not inherit a generic dairy lifetime.
- [University of Maine Cooperative Extension](https://extension.umaine.edu/food-health/2025/05/29/storing-and-washing-fresh-fruits-and-vegetables/): named refrigerated produce and cut/peeled produce.
- [Kansas State University Extension cupboard storage chart, hosted by Utah State](https://extension.usu.edu/tooele/files/Cupboard_Storage-KSU_Ext.pdf): selected dry grains, flour, pasta, dried legumes, onions and potatoes. This older reference supplies approximate quality guidance only; earlier package instructions prevail.

Sources were checked October 26, 2026. This is a curated subset, not the complete USDA FoodKeeper database. Unknown foods, unsupported storage combinations and missing starting dates stay unknown. Food with a due check date is excluded from automatic recipe allocations. No mass/volume or unknown package-size conversions are invented; names do not silently substitute different foods.

## Data and privacy

SQLite adds a profile-owned pantry table on first start. The migration and backup restoration are transactional. Older recipe-only backups still restore as additional profiles. Pantry backups include batches, receipt photos/text and relationships, shopping and cooking history. The original upload-removal action preserves linked receipt evidence.

Receipt photos are normalized locally for OCR, with image format, byte-size and pixel limits. The retained image and detected text stay linked to the receipt. Only the trusted main app frame can request a short-lived, video-only camera session. It stops on capture, cancellation or unmount; late permission grants are stopped too. Other permissions remain denied. No external OCR service, API key, paid service, telemetry or new platform is introduced.

## Checks

`npm test` and `npm run test:pantry:ocr` cover migrations, ownership, receipts, storage dates, matching, shopping and cooking. Receipt OCR is checked on an authored receipt; real-world receipts still need review.
