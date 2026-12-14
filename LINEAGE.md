# Abtirsiin (lineage) - Phase 1: admin-seeded base tree

Additive only: no existing field, rule or screen was removed.

## Deploy order
1. `firebase deploy --only firestore:rules` (new `lineage` collection)
2. `firebase deploy --only hosting` (service worker `iskudan-v64`, admin.js `?v=36`, app.css `?v=8`)
No Cloud Functions change and no new index.

## What changed
- `firestore.rules`: `lineage/{id}`: every approved member may read; only admin may create/update/delete. Fields are whitelisted (name, kind, parentId, aliases, status, audit stamps); parent must exist (`existsAfter`, so a whole tree can be imported in one batch); a node cannot be its own parent.
- `public/assets/js/lineage-core.js`: pure tree logic (paths, descendants, move check, duplicate check, search by name or spelling variant, outline import).
- `public/assets/js/lineage-admin.js` + new **Abtirsiin** tab in `/admin/`: add a name under a parent, edit/move, delete (only when it has no children), search, and **import from a file** (.csv from Excel/Sheets, or an indented .txt; up to 2000 rows, 2 MB) or pasted text. A preview shows what is new before anything is written.
- **Update anytime:** download the current list (`Soo deji liiska (CSV)`), edit it in Excel, upload it again. Matching is by name or spelling variant under the same parent, so only new names and new spelling variants are written; nothing is ever deleted or duplicated.
- CSV layout: one column per generation (`Jiilka 1`, `Jiilka 2`, ...), one row per line of descent; blank cells at the start of a row repeat the row above. Spelling variants after `|` (`Cabdi | Abdi`).
- Every write is audit-logged through the existing admin log.
- `members.family` is untouched.

## Data model: `lineage/{id}`
`name`, `kind` (qabiil | qolo | qoys | aabe), `parentId` ("" = top level), `aliases[]` (spelling variants such as Cabdi / Abdi, max 10), `status` ("approved"), `createdAt/By/ByUid`, `updatedAt`.

## Known limits
- Moving a node into its own descendants is blocked in the admin UI only; Firestore rules cannot walk the tree.
- New screen text is Somali only until added to `i18n.js` (en/ar).
- `tests/rules/lineage.rules.test.mjs` needs the Firestore emulator and was not run here.

## Next (Phase 2, not built yet)
`memberLineage/{memberId}` (private by default), member picker in `/xubin/`, `lineageRequests` for names not in the list (admin approves), conflict flags, shared-ancestor view.

## Tests
`cd functions && npm test` (now includes `tests/lineage.test.mjs`).
