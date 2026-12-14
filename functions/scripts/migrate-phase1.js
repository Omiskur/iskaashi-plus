"use strict";
// Phase 1 data migration (idempotent). Dry-run by default; pass --apply to write.
//   cd functions && node scripts/migrate-phase1.js            # report only
//   cd functions && node scripts/migrate-phase1.js --apply    # write changes
// Uses Application Default Credentials (gcloud auth application-default login) for the project in ../.firebaserc.
//
// 1) users: clean `role` / `roles` (trim, lower-case, de-duplicate) so rules never depend on the whitespace workarounds.
// 2) tx:    backfill recorded_by_user_id (from `by`) and recorded_at (from `at`) on legacy entries.
// Nothing is deleted and no existing field is overwritten.
const { userRoles, normRole } = require("../lib");

function planUserFix(u) {
  const patch = {};
  const roles = userRoles(u);
  const cur = Array.isArray(u.roles) ? u.roles : null;
  if (roles.length && JSON.stringify(cur) !== JSON.stringify(roles)) patch.roles = roles;
  const role = normRole(u.role);
  if (role && role !== u.role) patch.role = role;
  return patch;
}

function planTxFix(t) {
  const patch = {};
  if (t.recorded_by_user_id === undefined && typeof t.by === "string" && t.by && t.by !== "public") patch.recorded_by_user_id = t.by;
  if (t.recorded_at === undefined && t.at !== undefined && t.at !== null) patch.recorded_at = t.at;
  return patch;
}

async function main() {
  const admin = require("firebase-admin");
  const apply = process.argv.includes("--apply");
  admin.initializeApp();
  const db = admin.firestore();
  const stats = { users: { scanned: 0, changed: 0 }, tx: { scanned: 0, changed: 0 } };
  for (const [col, plan, key] of [["users", planUserFix, "users"], ["tx", planTxFix, "tx"]]) {
    const snap = await db.collection(col).get();
    let batch = db.batch(), n = 0;
    for (const doc of snap.docs) {
      stats[key].scanned++;
      const patch = plan(doc.data());
      if (!Object.keys(patch).length) continue;
      stats[key].changed++;
      if (!apply) { console.log(`[dry-run] ${col}/${doc.id}`, JSON.stringify(patch)); continue; }
      batch.update(doc.ref, patch);
      if (++n % 400 === 0) { await batch.commit(); batch = db.batch(); }
    }
    if (apply && n % 400) await batch.commit();
  }
  console.log(apply ? "APPLIED" : "DRY RUN (nothing written)", JSON.stringify(stats));
}

module.exports = { planUserFix, planTxFix };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
