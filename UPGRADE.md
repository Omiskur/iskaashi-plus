# Upgrade guide: Phases 1-4 (additive, no existing data is changed or removed)

## Deploy order
1. `cd functions && node scripts/migrate-phase1.js` (dry run) then `--apply`: cleans role strings, backfills `recorded_by_user_id` / `recorded_at`.
2. Cloud Functions config: if your Firestore database is NOT in `europe-west1`, create `functions/.env` with
   `FIRESTORE_REGION=<your firestore location, e.g. nam5 or us-central1>`. Firestore triggers must match the database location.
   Optional: `SITE_URL=https://your-domain` (used inside the receipt QR; defaults to `https://<project>.web.app`).
3. `firebase deploy --only functions` (new: `onTxWritten`, `onEditRequestWritten`, `verifyReceipt`, `getStatement`, `publishLedger`; changed: reminders)
4. `firebase deploy --only firestore:rules`
5. `firebase deploy --only hosting` (assets `?v=24`, service worker `iskudan-v37`)

No new composite indexes are needed (all queries filter on a single field).

## What each module does
| Module | Where |
|---|---|
| 1. Notifications | Header: envelope (receipts, reminders) + bell (alerts, announcements). Live unread badges, relative timestamps, "Calaamadi dhammaan la akhriyay". Collection `inbox` (server-written; user can only flip `read`). |
| 2. Public ledger | Admin > Dadweyne: *Daabac liiska*, *Qari magacyada*, *Qari taleefannada*. The server builds `pub/ledger` with masking applied; DB records are untouched. Unpublishing overwrites it with `{on:false}`. |
| 3. RBAC | `registrar` role (Phase 1) + `can_print_others` (admin checkbox). Member report of other members is hidden without it. |
| 4. Receipts + statement | Every new income entry (any path) triggers a receipt in the payer's envelope with QR. QR opens `/dadweyne/?r=CODE`, which asks `verifyReceipt`. Member dashboard > *Xisaabkayga*: date filter + print/PDF, served by `getStatement` (own data only). |
| 5. Reminders | Admin > Lacag > *Kanaalada xusuusinta*: envelope (default on), SMS (existing), webhook. Daily cron 09:00 Muqdisho was already deployed; the old UI text claiming "no automatic schedule" was wrong and is fixed. |
| 6. Manual EVC Plus/eDahab | Admin configures recipient numbers independently from WaafiPay. Payers submit a transaction reference; claims remain pending until an admin verifies the receipt and confirms it. Confirmation creates the income record and status notice. Public payment details include only enabled, configured wallet numbers. |

## Webhook contract
`POST <url>` JSON `{event:"payment_reminder", org, member, phone, text, owed, currency, due, day}`
Headers: `Authorization: Bearer <token>`, `X-Iskudan-Signature: sha256=<hex HMAC-SHA256 of the raw body with the token>`.
HTTPS only; IP literals, localhost and private hosts are rejected; redirects are not followed; 10 s timeout. Each call is logged in `smslog` with `channel: "webhook"`.

## Bugs fixed in the existing app (found while auditing)
1. Renaming a member orphaned their old expenses (expenses link to a member by name). Rename now updates them too.
2. A signed-in user without a profile could never finish the "Dhammaystir akoonkaaga" screen: `normPhone is not defined` crashed the save. Fixed (missing import).
3. Admin text claimed there was no automatic reminder schedule although a daily job was deployed. Text corrected.
4. Payment settings could not be saved before WaafiPay credentials were configured. The member, public and Salaam Bank switches now persist; wallet/bank transactions still fail safely until credentials are configured.
5. Manual EVC Plus/eDahab claims now use a server-only reference lock to reject duplicate references per wallet; only admin resolution creates income and updates payment reports.
(The remaining e2e failures that existed before were outdated test selectors/wording, now updated.)

## Known limits
- Firestore still lets every approved member read all payments (existing design). `getStatement` isolates the *statement feature*; to make other members' payments unreadable you would also tighten the `tx` read rule (not done: it would change existing screens).
- The bell's announcement read-state stays per device (as before); alert messages are read-tracked in Firestore.
- Ledger rebuild reads members + income on each income write: fine for a community-sized dataset, revisit at thousands of members.
- PDF export is the browser's "Save as PDF" from the print dialog (no new library).
- Webhook delivery to your actual WhatsApp bridge, Firestore triggers and the rules file could not be run against live Firebase here; see tests below.

## Tests
- `cd functions && npm test`: unit tests + in-memory Firestore tests of function behavior, including manual payment verification/reference handling, receipts, ledger masking, statements, reminders, webhook signatures and alerts, plus front-end tests.
- `node tests/e2e/run.cjs <project-root> <label>` (Playwright + mock Firebase): 50/50 pass.
- `node tests/e2e/admin-save.cjs`: for every admin section (Dhaqaaq, Xubnaha, Akkoonno, Dejin, Dadweyne, Lacag, announcements, backup) it changes something, presses Save, checks what was stored, reloads from the stored data and checks it is still there; it also checks that invalid input is refused without saving. 26/26 pass, including payment switches without WaafiPay credentials.
- `node tests/e2e/fixes-check.cjs <project-root>`: before/after proof for the 3 fixes above. Run it on your original code (4 fail) and on the upgraded code (7/7 pass).
- `tests/rules/phase1.rules.test.mjs`: needs the Firestore emulator (instructions inside). Not run here.
