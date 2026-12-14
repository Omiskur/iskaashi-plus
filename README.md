# Iskaashato

Mobile-first accounting PWA for a cooperative (iskaashato): income and expenses, members grouped by family, Qaaraan/event tracking, dues reminders, role-based access, financial statements, backup and sharing. UI language: Somali. Static site (no build step) + Firebase Auth and Firestore, hosted on Firebase Hosting.

## Pages

| Page | URL | Login | Purpose |
|---|---|---|---|
| Landing | `/` | no | Links to the pages below |
| Public | `/dadweyne/` | **no** | Browse a compact overview, announcements and appointments, member/finance summaries, campaigns, and donations through separate sections; use the public notification bell; see active members' admin-approved work roles; and **donate** to the treasury with a public payment category or enabled campaign. No payer names, payment statuses, contact details, or individual transaction feed are published. The public can never withdraw. `noindex`. |
| Members | `/xubin/` | yes | Work page with a private, shared member group chat and separate finance, activity, contribution, member and report sections. What each person can do depends on their role (table below). |
| Admin | `/admin/` | yes, admin only | Dashboard totals, create/search/filter/export/correct/delete entries, manage/search members and accounts, assign/revoke roles and permissions, reset passwords, configure payments/SMS/public page, publish public appointments, backup/restore, searchable audit log. |

## Roles on the members page

| Role | Main capabilities |
|---|---|
| Xubin caadi ah (`member`) | Read cooperative reports and notices; cannot record transactions or use wallet payment/collection permissions. |
| Daawade (`viewer`) | Read cooperative reports; optionally collect or pay by wallet if the admin grants that permission. |
| Ku-darra lacagta (`adder`) | Record income; optional wallet collection/payment permissions. |
| Qabaha lacagta (`collector`) | Record member/public payments, including collection location; see member contact numbers; request member wallet payments when enabled. |
| Xoghaye (`secretary`) | Add/update members and contacts. |
| Isku-duwaha xubnaha (`membership_coordinator`) | Add/update member records and contacts, without access to finance settings or transaction editing. |
| Diiwaangeliye kharash (`expense_recorder`) | Add expense entries only; cannot create income or edit/delete entries. |
| Xiriiriye ogeysiis (`communications_officer`) | Send member-only and all-member notices; cannot publish notices to anonymous visitors. |
| Hanti-dhowre (`auditor`) | Read financial activity, audit log and payment records; no write access. |
| Lacag-qabte (`treasurer`) | Manage routine financial activity, expenses, members and contacts; no role/settings administration. |
| Maamule sare (`admin`) | Full administration, including editing/deleting entries, managing roles/settings and credentials. |
| All approved roles | Read member reports, contribution status and notices; see their own admin-confirmed role badges. |

"Optional" means the admin ticks the **Qabo lacagta / Bixi lacag wallet-kaaga** boxes for that person (Admin > Akkoonno). Wallet features also need the admin to switch payments on (Admin > Lacag). An account may have multiple roles; permissions are combined across its assigned roles, and the admin saves roles, linked member, and optional permissions together. Admins can add roles to active accounts with no assigned role and revoke all roles without suspending/deleting the account. A roleless account stays active but cannot access member/admin features protected by a role until one is assigned again. Assigned roles are marked **La xaqiijiyay** in the account and member pages. The public page shows active member and public-facing role counts by default; account names and those roles appear only when an admin records that the member explicitly consented. Internal roles, phone numbers, emails, UIDs, and payment activity are never included in the public role list.

Collectors can record a cash contribution from a cooperative member or a public payer such as a relative; public payer name, payment category, and collection location are recorded. The public payment form offers admin-selected categories such as **Qaaraan**, **Lacag iskaashato**, **Maalgelin**, and **Tabaruc**, plus a separate purpose picker for those categories and published campaigns.

Members can start registration from the landing page or `/xubin/?register=1`. Admin chooses phone, email, or either as the signup method in **Admin > Dejin**. New accounts are saved as `pending`; under **Admin > Akkoonno**, the admin can filter waiting and approved accounts, inspect registration details, assign multiple roles, link an existing member record, and save to approve. The admin can also explicitly reject a pending application; this closes app access and removes work roles while preserving the membership record and its history. Admins can create a phone-login account for an existing member with a temporary password, suspend/reactivate account access, or soft-close an account; closure disables sign-in and preserves records, and reopening restores only the baseline member role. Under **Admin > Xubnaha**, admins can suspend, restore, or remove membership while preserving the member record and financial history. Suspended or removed members cannot be selected for new transactions or make member payments; they are excluded from public member counts/ledgers and payment reminders. Pending users cannot read cooperative records. Data and payment permissions are enforced server-side by `firestore.rules` and Cloud Functions; the UI only mirrors them. Phone numbers are stored separately and only relevant roles can read them. Approved members can read the member-by-member contribution report and member notices; the separate `publicNotices` channel is visible to anyone on the anonymous public page and must not contain private information. Member payment status remains private.

The app offers Somali, English, and Arabic language preferences. New members choose a preferred language during registration; the selection is stored on their private user profile, applied on subsequent visits, and can be changed from the signed-in header. Existing profiles without a saved preference continue in Somali by default. Arabic uses right-to-left page direction. The translation catalog covers sign-in, navigation, and many common member, admin, and public-page labels; specialized operational copy and some dynamic text still need translation.

Income entries require the member who paid (or an explicit public payer) and support an optional collection location. The location is stored with manual and wallet collection records, shown in transaction activity, member statements and admin CSV exports, and limited to 120 characters.

Recurring wallet deductions should not be enabled as a default signup side effect. WaafiPay's current integration requests a one-time payment and the payer confirms it with their wallet PIN; it does not store a reusable debit mandate. Automatic collection is only viable if the wallet operator offers a documented recurring-payment mandate and the member explicitly opts in to a fixed amount/frequency, can cancel it, and can see failure/receipt records. Until then, use due-date reminders plus member-initiated PIN-confirmed payments.

The admin can send member-only notices or public notices under **Admin > Dejin**. Member-only messages remain private to approved accounts; public notices appear on `/dadweyne/` without sign-in and should not contain private information. The member bell retains account-specific unread state; the public bell opens public announcements only and never exposes the private inbox. The members page also has one shared group chat for active approved accounts: messages can include text, images, PDFs, uploaded audio, or audio recorded in the browser. Admins can select a built-in chat wallpaper or upload a JPEG, PNG, or WebP image (up to 2 MB) under **Admin > Dejin**; the image appears behind the conversation and is served only to approved accounts through authenticated Cloud Functions. Signed-in members see their name in the page header. Each chat attachment is limited to 10 MB and audio to three minutes; sending is server-rate-limited to one message per 1.5 seconds and 120 per hour per account. Media is private in Firebase Storage and uploaded/downloaded through authenticated Cloud Functions; only the sender or admin can remove a message. Private direct messages are not supported. Admins publish and remove upcoming appointments in **Admin > Dejin**; the public page displays future appointments.

## Sign-in

- **Members** (`/xubin/`): existing accounts can sign in with the phone number or email they originally registered, plus their password. New account registrations use the method selected by the admin (phone, email, or either); changing that setting does not lock existing users out. Phone-based accounts use a private pseudo-email (`2526…@phone.iskaashato.app`), so no SMS code is sent and it costs nothing. New accounts are `pending` until the admin approves them and links them to a member; the admin sees the phone number on the Akkoonno tab and should confirm it belongs to that person. Members can change their password under *Akoonkayga*. The login form sends a password-reset link to real email accounts; phone-login accounts must ask an admin to reset the password under **Admin > Akkoonno > Dib u deji erayga sirta** (Cloud Functions required).
- **Admin** (`/admin/`): sign in with the account's original email or phone and password. Email accounts can request a password-reset link from the login form. For a phone-login admin, another admin can reset it; if there is no other admin, contact the Firebase project owner.
- **Install on mobile:** Android users can install from Chrome's menu with **Install app**. On iPhone/iPad, open the app in Safari and choose **Share > Add to Home Screen**. Both use the existing Iskudan app icon; the admin page now also links to the PWA manifest.
- Multi-tab safe: Firestore uses a multi-tab cache. The service worker keeps a complete app shell and the version-pinned Firebase SDK available offline, serves cached page routes when navigation loses its connection, refreshes same-origin app files from the network when online, and checks for app updates when the page opens, regains focus, or returns to the foreground.

## Payments (WaafiPay) and SMS

Payment secrets can't live in a static site, so a small Cloud Functions backend (`functions/`) talks to the gateways.

- **WaafiPay API** (`API_PURCHASE`): one integration for EVC Plus, eDahab, ZAAD, Sahal and other wallets (`MWALLET_ACCOUNT`), plus bank accounts such as Salaam (`MWALLET_BANKACCOUNT`). The payer gets a PIN prompt on their phone; only an approved payment is recorded as income (once, idempotent).
- The admin selects which WaafiPay wallets (EVC Plus, eDahab, ZAAD, Sahal) are enabled; the payer chooses their wallet and confirms the matching phone. Availability depends on the cooperative's WaafiPay merchant contract.
- **Manual EVC Plus and eDahab** can run alongside automatic payments and do not require WaafiPay credentials. Under Admin > Lacag, enable each method and save its recipient number. Members see enabled methods; public donors see them when public payments are enabled. The payer sends the money, enters the reference, and submits a claim. It remains pending until an admin checks the actual account activity and confirms it; only then is it added to income/member reports. Duplicate references are blocked per wallet, and the payer receives an in-app status notice.
- **Premier Wallet** and **eBesa** are manual wallets: enable them in Admin > Lacag > *Wallet-yada gacanta* with the account the payer should send to. Payers submit the amount plus the Transaction ID (`manualClaim` function); the request is stored as `awaiting_verification` and becomes income only when an admin verifies it with the wallet statement and records it (Lacag-bixinnadii u dambeeyay). Their logos are uploaded like the others.
- Other providers without a configured API can be listed under *Habab gacanta lagu bixiyo*. Those instructions are shown publicly/member-side but are not auto-verified; the admin must confirm receipt and record it manually. Do not list a provider as an automatic method unless its API/merchant account is configured.
- **Collection only.** No function moves money out of the treasury; expenses stay manual entries. The public `donate` function is rate-limited (per phone and per IP), amount-capped, and only accepts published Qaaraan.
- **Credentials** are entered by the admin (Admin > Lacag), stored in the server-only `secrets` collection via the `saveSecrets` function, and are never returned to any browser.
- **Payment settings** can be saved before WaafiPay credentials are configured. Automatic wallet and Salaam Bank transactions remain unavailable until credentials are saved and verified; manual EVC Plus/eDahab transfers stay available when their recipient numbers are configured.
- **Reminders:** the `dailyReminders` function is scheduled for 09:00 Africa/Mogadishu. In-app envelope reminders are enabled by default; SMS and webhook delivery only run when those channels and credentials are configured. SMS/webhook providers may charge per message. Eligible reminders follow the chosen days (default 3 days before, on the due date, 3 and 7 days after), are not sent twice a day, and each attempt is logged. Providers: Twilio or a generic HTTPS JSON gateway (Hormuud portal API, SMS.to, ...).
- **Reports:** *Bixiyay & aan bixin* lists payers and non-payers separately, with amount owed and SMS count.

Requirements and costs: Firebase **Blaze** plan (functions need it), WaafiPay merchant account (UID, API user, API key; start in sandbox), and an SMS account if reminders are needed. SMS pricing varies by provider and route; confirm the Somalia rate with the provider before enabling manual sends.

The admin dashboard includes paid/unpaid membership summaries, overdue counts, and a member-by-member report (amount paid, remaining balance, last payment date, CSV export). SMS reminders use the same unpaid calculation.

Test backend updates with `cd functions && npm test`. The scheduled `dailyReminders` function is included in the full function deployment described in `UPGRADE.md`; confirm the reminder channels and provider charges before deploying it. For a callable/HTTP-only deployment that does not update the scheduled function, use `firebase deploy --only functions:donate,functions:payRequest,functions:manualClaim,functions:resolvePayment,functions:saveSecrets,functions:resetPassword,functions:secretsStatus,functions:sendReminders,functions:sendMemberChat,functions:uploadMemberChatAttachment,functions:downloadMemberChatAttachment,functions:discardMemberChatAttachment,functions:uploadChatWallpaper,functions:downloadChatWallpaper,functions:deleteChatWallpaper --project iskaashi-app`. Functions require the Blaze plan. Enable App Check on the functions before opening public donations.

Verify before going live: the WaafiPay sandbox URL (override via *Endpoint*), that your merchant account has the bank-account method enabled, and a real USD 1 payment in production.

## Setup

This app is connected to its dedicated Firebase project, `iskaashi-app`. Its Web app is registered and the client config is in `public/assets/js/config.js`. The new project is intended to start with empty data.

1. In Firebase Console, enable **Authentication > Email/Password**, create the default **Firestore** database and **Storage** bucket in `europe-west1` (keep Cloud Functions and Firestore in the same region).
2. Publish the rules with `firebase deploy --only firestore:rules,storage --project iskaashi-app` (or paste `firestore.rules` and `storage.rules` into their Firebase consoles).
3. Sign up once on `/xubin/` (phone + password). In the Firestore console open `users/<your uid>` and set `role` to `admin`. Then open `/admin/` and sign in with the same phone number (or create a real-email user in Authentication and a matching `users/<uid>` document with `role: "admin"`).
4. In Authentication > Settings > Authorized domains, allow the domain that will serve the app (and `localhost` for local development). Consider enabling App Check and restricting the API key to your domain.
5. Cloud Functions require the Firebase Blaze plan. Do not deploy them until billing is enabled and their required provider credentials are configured.

## Firebase Hosting

Firebase Hosting is enabled for project `iskaashi-app` at https://iskaashi-app.web.app. Deploy the site with `firebase deploy --only hosting --project iskaashi-app`. Public notices and appointments also require Firestore rules; chat media requires Storage rules and the updated Cloud Functions on the Blaze plan.

## Local development

Run the Firebase Emulator Suite for local end-to-end testing. It uses the isolated `demo-iskaashi` project ID and does not read or write production Firebase data.

1. Install the Cloud Functions dependencies: `npm --prefix functions ci`
2. Start the emulators and leave this terminal running: `npx firebase-tools emulators:start --only auth,firestore,functions,storage,hosting --project demo-iskaashi`
3. In a second terminal, create local-only test accounts and starter records: `npm --prefix functions run seed:emulator`
4. Open `http://127.0.0.1:5000/xubin/` or `http://127.0.0.1:5000/admin/`. Emulator Suite UI: `http://127.0.0.1:4001`.

Test accounts (emulator only):

| Page | Email | Password |
|---|---|---|
| Admin | `admin@example.test` | `AdminLocal123!` |
| Member | `member@example.test` | `MemberLocal123!` |

The app connects to emulators only on `localhost:5000` or `127.0.0.1:5000`; other local servers (including Python's `http.server`) use the configured Firebase project and must not be used for emulator tests. Emulator accounts and data are separate from production; the seed command is safe to rerun.

## Layout

```
public/              static site: landing, xubin/, dadweyne/, admin/, assets, manifest, service worker
firestore.rules      security rules
firebase.json        Firebase CLI config
.github/workflows    GitHub Pages deployment
```

## Backups

Admin > Kaydin: download JSON (includes phone numbers; keep it private) or CSV, and restore from the same page.

License: MIT

## Changelog (review fixes)

**Security / privacy**
- Public page never shows who received aid (expenses show their category only); ghost campaigns are removed; donors are counted per person.
- Sign-up message no longer reveals which phone numbers are registered. CSV export neutralises spreadsheet formulas.
- Optional App Check (`appCheckSiteKey` in `config.js`, then `ENFORCE_APP_CHECK=true` for functions) plus a global hourly cap on public donations.
- Sign-out now clears all in-memory data (no stale numbers or SMS log for the next person on a shared phone).

**Money**
- A WaafiPay timeout is stored as `unknown` (not `failed`); if the income entry cannot be written the payment is `paid_unrecorded`. Admin > Lacag shows these with **Diiwaangeli / Ma helin** buttons (`resolvePayment`), so no collected money can vanish silently.
- The public summary (balance, campaign totals) is updated automatically when a payment is approved.

**Data**
- Backup restore now works for entries created by other people (rules allow admin to re-create), asks for confirmation, and validates the file.
- Renaming a member also renames them on past expense entries, so reports keep their link.
- Dates use the Somalia calendar day (UTC+3) instead of UTC.
- Anonymous summaries contain only aggregate data; member payment reports and notices are restricted to approved accounts.

**Reliability / UX**
- Clear red banner if `config.js` still has placeholders. Accounts missing a profile can finish sign-up. Offline service-worker fallback.
- After the service worker has installed online, the app shell and version-pinned Firebase SDK load from cache without a connection. Firestore can show previously synced records and queues supported writes for later sync; sign-in, Cloud Functions, payments, and uncached files still need internet. Reconnecting restores live listeners automatically.
- SMS: empty reminder days fall back to the default; a missing due date is reported instead of silently skipping; WhatsApp reminders show the remaining amount.
- Pending users show "Weli lama ogolaan" instead of "Ogolaansho buuxa"; CSV shows public donor names.

Run all tests: `cd functions && npm install && npm test` (backend + front-end logic).

**Found by the browser tests**
- Confirmation messages ("Waa la kaydiyay ✓") vanished instantly because the snapshot re-render erased them; they now stay ~4 seconds.
- Bottom tab labels overlapped on phones and the 7th admin tab was cut off; all tabs now fit.

**Browser tests (no Firebase needed):** `tests/e2e` runs the three real pages in headless Chromium against an in-memory fake of the Firebase SDK (79 checks: sign-up delivery state, language preference, password recovery, existing-account email/phone access, roles, mobile safe-area layout, PWA icons, public announcements and appointments, member chat text/images/PDF/audio, voice-recording waveform, pause/resume, cancel, direct send and iOS-style MP4 upload, wallpaper selection/upload, adding income, reports, publishing, payments and backup/restore). Run: `npm i -D playwright && npx playwright install chromium && node tests/e2e/run.cjs . LOCAL`. It does not evaluate `firestore.rules` or `storage.rules`; test those with the Firebase emulators.

## Design themes

The admin picks the look of the whole app (members, public page and admin) in **Admin > Dejin > Dising-ka app-ka**. The choice is stored as `theme` in `settings/main` and published to the public summary (`pub/summary.theme`), so everyone sees it. Themes: `teal` (default), `ocean`, `forest`, `royal`, `graphite`, `rose`. Each has a light and a dark variant (CSS variables in `public/assets/css/app.css`, `:root[data-theme="..."]`). To add a theme, add it to `THEMES` in `assets/js/common.js`, its colour in `assets/js/theme.js`, and its variables in `app.css`.

## Payment companies: one configuration each

Each payment company has its own configuration in **Admin > Lacag**:

- **WaafiPay** (one shared configuration): EVC Plus, ZAAD, Sahal (and Salaam Bank). Credentials are saved under `secrets/waafi`.
- **eDahab**, **Premier Wallet**, **eBesa** (section *1b*): a separate card for each. For every one the admin chooses:
  - **Toos (API)**: the provider's own HTTPS API. The admin pastes what the provider's API documentation says: sandbox/production URL, optional headers (JSON), a JSON body template using `{{amount}} {{phone}} {{ref}} {{desc}} {{currency}} {{merchantId}} {{apiKey}} {{apiSecret}} {{timestamp}}`, and which response field means "paid" (`okPath` equals `okValue`). Credentials are stored server-side under `secrets/p_<id>` (never returned to the browser). Implemented in `functions/gateway.js` and tested with a mock; it has **not** been tested against the real eDahab, Premier Wallet or eBesa APIs, so use the provider's sandbox first. Only synchronous request/response APIs are supported (no webhook yet).
  - **Gacan (manual)**: the payer sends money to the admin's account and enters the Transaction ID (`manualClaim`); the admin verifies it and records it.
- Provider settings (`on`, `mode`, `env`, `account`) are stored in `settings/main.pay.providers.<id>`; wallets for WaafiPay in `pay.wallets`.
- Deploy the new/changed functions with the list in the section above (includes `manualClaim`).

