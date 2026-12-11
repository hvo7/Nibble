# Nibble development workflow

- Build new work in staging first: `npm run staging` or `npm run build:staging`. Staging uses `.nibble-staging/app` and its own `.nibble-staging/data`. Never substitute a mockup for a requested app change.
- Do not overwrite the production build (`dist`, `dist-electron`, `release`), package a release, or migrate production data without the user's explicit production approval.
- Verify the whole affected workflow: navigation, save success/failure/retry, persistence, drafts, trash/restore, profile isolation, source evidence, unknown nutrition and narrow layouts. Say honestly which checks were automated, live, or unavailable.
- A successful Save recipe opens the full saved-recipe page; saved cards open the same page. Editing is a separate mode. Failed saves keep the form and edits.
- Keep published nutrition and estimates separate. Unknown values are never zero. Preserve source evidence and surface conflicts for review.
- Use free tools and services only. Ask before adding an external platform. USDA is approved with the user's own free key from Settings; never embed a key or turn on a paid service.
