# Browser recipe imports

## Import a website that rejects a direct download

1. In Nibble, open **Import Recipe → Set up browser companion → Get browser companion**. The desktop button opens the bundled companion folder. The browser preview downloads a ZIP to extract.
2. In Chrome, open `chrome://extensions`; in Edge, open `edge://extensions`. Enable Developer mode, choose **Load unpacked**, and select the folder containing `manifest.json`. Keep that folder after installation.
3. Open the recipe website normally. Click the Nibble companion, then **Read this recipe**. Review the capture and selected food photo, then select **Save recipe file**.
4. In Nibble, choose **Import Recipe → Choose saved recipe**, select the `.nibble-recipe.json` file, and select **Create recipe draft**.
5. Review ingredient quantities, directions, recipe yield, and any published nutrition. Confirm the source review before marking a card ready.

This uses the page already loaded in your browser. Nibble does not request that website again when importing the saved file. It needs no paid service, API key, cloud account, or local bridge server. It cannot capture content your browser cannot access. Screenshots and pasted text remain available for image-only recipes, videos, unsupported layouts, or access challenges.

The companion is distributed as a local extension, not a published store listing. It requests only `activeTab` and `scripting`; it has no background process, persistent host permissions, cookie/history permissions, or cloud uploads. After Read is clicked, it can read accessible loaded photo pixels or fetch a same-site image without cookies or redirects. The source link, timestamp, recipe metadata, sanitized recipe area and selected photo (when readable) are saved. Unknown nutrition remains unknown; conflicting sources remain reviewable. Its privacy and use policy is available in the import dialog, Settings, and `browser-companion/privacy.html`.

If the companion is already installed, reload it from Chrome/Edge Extensions after updating. Version 2 files carry photo bytes and provenance; version 1 files remain supported. For an unavailable photo, choose Change cover photo in Nibble, press Ctrl+V with a copied image, preview it, choose Use this photo, then Save recipe.

## Profile control

The entire bottom-left profile row now opens **Your kitchens**, even with one profile. It provides switching, profile settings, and kitchen creation. Switching checks unsaved recipe edits and clears prior-profile search/filter selections and pending supplemental imports.

