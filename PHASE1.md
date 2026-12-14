# Phase 1: Registrar role, edit requests, print permission

Additive only: no existing field, rule or screen was removed.

## Deploy order (each step is safe on its own)
1. `cd functions && node scripts/migrate-phase1.js` (dry run, read the output) then `node scripts/migrate-phase1.js --apply`
2. `firebase deploy --only firestore:rules`
3. `firebase deploy --only hosting` (service-worker cache bumped to v34, asset query to `?v=21`)
4. Admin > Akkoonno: give a user the **Diiwaangeliye lacag** role. Tick **Daabac warbixinta dadka kale** for anyone who may print other members' summaries.

## What changed
- `firestore.rules`: `registrar` added to member/adder/log checks; registrar income entries must carry `recorded_by_user_id == auth.uid` and `recorded_at == request.time`; new `editRequests` collection (registrar creates and reads own, admin resolves, nobody deletes).
- `functions/lib.js`: `canPrintOthers(user)` (used by the Phase 3 statement callable).
- Client: registrar can log income and see **Codso sixitaan** on own entries; admin sees pending requests at the top of the Dhaqaaq tab (Ogolow / Diid) and the applied edit is audit-logged.
- Every new payment now also stores `recorded_by_user_id` and `recorded_at` (legacy `by` / `at` kept; migration backfills them).

## Tests
- `cd functions && npm test` (unit tests, includes new helpers and migration planners)
- `tests/rules/phase1.rules.test.mjs` needs the Firestore emulator (see file header). Not run in CI.
