# Automatic recipe cover photos

New direct website imports choose a dish photo and save a local, re-encoded copy as the recipe cover. The existing Home/All Recipes cards and full recipe page display that asset. The editor offers Choose/Change cover photo and Remove cover photo. Existing saved recipes are not backfilled or migrated.

## Selection

Images attached to the selected Recipe in JSON-LD, microdata/RDFa, or visible recipe cards take priority. Fallbacks use the main page featured image, dish-title matches and prominent article photos. Lazy image attributes, picture/srcset alternatives, relative links and local JSON-LD references are supported. Obvious logos, avatars, advertising, related sections, cooking steps, tiny thumbnails and extreme aspect ratios are excluded. Empty/malformed/unsafe URLs are rejected.

This is heuristic selection based on page evidence, not visual food recognition. A site can label a photo incorrectly. Manual cover correction remains available; ambiguous pages may have no automatic cover.

Only the chosen main recipe triggers photo downloads. At most six ranked candidates are tried, within one 12-second photo budget. Photo failures preserve the recipe and show a review note. Canceling retains recovered ingredients. The selected photo URL and selection reason remain in website source records, and the photo remains available as source evidence.

Saved browser capture files continue to import without network requests. New companion files can include a decoded dish photo and source details, which Nibble applies to the matching recipe. Older files still work. Protected images may need a manual cover; Change cover photo now accepts Ctrl+V or an image file, followed by preview and Use this photo. No paid service or cloud image model is used. The existing free sharp dependency is now included at runtime.

## Transport and storage

Photo requests share the existing public-HTTPS validation, DNS address pinning, mixed/private-address rejection and per-redirect validation. No browser cookies or authorization are sent. Downloads and decompressed bodies are limited to 8 MiB; PNG/JPEG/WebP MIME types and signatures are checked. MediaStore rejects unusable/tiny/extremely shaped covers and decoded images above 40 megapixels, re-encodes to PNG and records ownership in the importing profile. The renderer loads only local media IDs, not arbitrary website URLs.

