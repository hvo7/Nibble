# Pantry, receipts and cooking — staging

Implemented October 26, 2026. Application version remains 1.0.1. This is a staging feature; production has not been promoted.

## Try it

Run `Start-Nibble-Staging.cmd` or `npm run staging`. Choose **Pantry** in the sidebar. Each kitchen profile has its own stock, receipts, shopping list and cooking history.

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

SQLite adds a profile-owned pantry table on the next staging start. The migration and backup restoration are transactional. Older recipe-only backups still restore as additional profiles. Pantry backups include batches, receipt photos/text and relationships, shopping and cooking history. The original upload-removal action preserves linked receipt evidence. No production data is read, copied or migrated by staging.

Receipt photos are normalized locally for OCR, with image format, byte-size and pixel limits. The retained image and detected text stay linked to the receipt. Only the trusted main app frame can request a short-lived, video-only camera session. It stops on capture, cancellation or unmount; late permission grants are stopped too. Other permissions remain denied. No external OCR service, API key, paid service, telemetry or new platform is introduced.

## Verification

Run:

```powershell
npm run verify:staging
npm run test:pantry:ocr
npm run test:desktop
node scripts/review-preview.mjs --build-only
```

The automated suite covers actual SQLite migrations/restart, ownership, stale writes, atomic receipt confirmation, duplicate detection, source retention, interrupted jobs, failure/retry/cancel, backup remapping, storage/date arithmetic, safe name and unit matching, optional/scaled ingredients, shopping and cooking completion. Camera tests use substituted media streams; receipt service tests substitute only the OCR worker. React/SQLite workflow tests exercise the actual components and stores.

Real-pixel OCR uses an authored grocery receipt rendered to JPEG, not a user's real-world receipt. It checks the store, date, quantities and non-food classification. OCR accuracy for arbitrary crumpled receipts, unusual abbreviations, handwriting, other languages and other stores is not guaranteed; review remains required.

Live verification limits: the conversation browser timed out connecting to `http://127.0.0.1:4175/`. The native staging smoke process exited `2147483651` before a renderer report. Camera hardware, native clipboard interactions and visual acceptance at narrow widths are therefore not certified. A compiled preview or fixture pass is not a live desktop pass.

Final result: **312 automated checks passed** (230 unit/integration, 19 launch/parity/security, 8 source-representation, 46 React/SQLite workflow and 9 single-import checks), plus **one real-pixel receipt OCR check**. TypeScript, desktop staging build and browser-preview build passed. All 47 staged application sources match the current source files. All 814 production build/package/companion files retain their original hashes, with no additions or removals. App and companion version numbers were not changed.
