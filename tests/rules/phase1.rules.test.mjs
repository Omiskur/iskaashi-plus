// Phase 1 rules tests. NOT part of `npm test` (needs the Firestore emulator, so CI is untouched).
// One-time:  npm i --no-save @firebase/rules-unit-testing firebase   (run inside functions/)
// Run:       firebase emulators:exec --only firestore "node tests/rules/phase1.rules.test.mjs"
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, collection, setDoc, getDoc, getDocs, updateDoc, deleteDoc, serverTimestamp } from "firebase/firestore";

const env = await initializeTestEnvironment({ projectId: "iskudan-rules", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
await env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore();
  await setDoc(doc(db, "users/reg"), { role: "registrar", roles: ["registrar"], name: "R" });
  await setDoc(doc(db, "users/reg2"), { role: "registrar", roles: ["registrar"], name: "R2" });
  await setDoc(doc(db, "users/adm"), { role: "admin", roles: ["admin"], name: "A" });
  await setDoc(doc(db, "users/basic"), { role: "member", roles: ["member"], name: "B" });
  await setDoc(doc(db, "users/roleless"), { role: "", roles: [], accountStatus: "active", name: "No role" });
  await setDoc(doc(db, "users/suspended"), { role: "admin", roles: ["admin"], accountStatus: "suspended", name: "S" });
  await setDoc(doc(db, "settings/main"), { org: "O" });
  await setDoc(doc(db, "members/m1"), { name: "Active", membershipStatus: "active" });
  await setDoc(doc(db, "members/inactive"), { name: "Inactive", membershipStatus: "suspended" });
  await setDoc(doc(db, "tx/t1"), { type: "in", amt: 10, date: "2026-12-01", party: "m1", cat: "Qaaraan", by: "reg" });
  await setDoc(doc(db, "inbox/i1"), { uid: "reg", kind: "receipt", title: "x", body: "y", read: false, readAt: null });
  await setDoc(doc(db, "inbox/i2"), { uid: "reg2", kind: "alert", title: "x", body: "y", read: false, readAt: null });
  await setDoc(doc(db, "publicNotices/p1"), { title: "Public", body: "Everyone can read", createdAt: new Date(), createdBy: "Admin", createdByUid: "adm" });
  await setDoc(doc(db, "memberNotices/m1"), { title: "Members", body: "Members only", createdAt: new Date(), createdBy: "Admin", createdByUid: "adm" });
  await setDoc(doc(db, "appointments/next"), { title: "Meeting", body: "Everyone is welcome", location: "Hall", startsAt: new Date(Date.now() + 86400000), createdAt: new Date(), createdBy: "Admin", createdByUid: "adm" });
  await setDoc(doc(db, "memberChat/c-basic"), { uid: "basic", name: "B", text: "Hello group", createdAt: new Date(), deleted: false });
  await setDoc(doc(db, "memberChat/c-other"), { uid: "reg", name: "R", text: "A group message", createdAt: new Date(), deleted: false });
  await setDoc(doc(db, "receipts/x"), { code: "ABCDEFGH2345" });
  await setDoc(doc(db, "editRequests/r1"), { txId: "t1", action: "edit", reason: "typo", status: "pending", requested_by_user_id: "reg" });
});
const reg = env.authenticatedContext("reg").firestore(), reg2 = env.authenticatedContext("reg2").firestore(), adm = env.authenticatedContext("adm").firestore(), basic = env.authenticatedContext("basic").firestore(), roleless = env.authenticatedContext("roleless").firestore(), suspended = env.authenticatedContext("suspended").firestore();
const anonymous = env.unauthenticatedContext().firestore();
const newMember = env.authenticatedContext("new-member").firestore();
await assertSucceeds(setDoc(doc(newMember, "users/new-member"), {
  name: "New member",
  email: "new@example.test",
  phone: "",
  language: "ar",
  role: "pending",
  created: serverTimestamp(),
}));
const adminAccounts = await assertSucceeds(getDocs(collection(adm, "users")));
if (!adminAccounts.docs.some((account) => account.id === "new-member")) throw new Error("Admin could not see the newly registered pending user.");
console.log("ok  new member registration is visible to admin");
await assertFails(setDoc(doc(env.authenticatedContext("bad-language").firestore(), "users/bad-language"), {
  name: "Bad language",
  email: "bad@example.test",
  language: "xx",
  role: "pending",
  created: serverTimestamp(),
}));
const tx = (extra = {}) => ({ type: "in", amt: 25, date: "2026-12-02", party: "m1", cat: "Qaaraan", by: "reg", ...extra });
const audit = (uid = "reg") => ({ recorded_by_user_id: uid, recorded_at: serverTimestamp() });
const req = (extra = {}) => ({ txId: "t1", action: "edit", reason: "wrong amount", proposed: { amt: 20 }, status: "pending", requested_by_user_id: "reg", requested_at: serverTimestamp(), ...extra });

const checks = [
  ["registrar logs income with audit stamp", assertSucceeds(setDoc(doc(reg, "tx/a1"), tx(audit())))],
  ["registrar cannot log income for a suspended member", assertFails(setDoc(doc(reg, "tx/a-inactive"), tx({ party: "inactive", ...audit() })))],
  ["admin can preserve historical income for an inactive member", assertSucceeds(setDoc(doc(adm, "tx/a-inactive-admin"), tx({ party: "inactive" })))],
  ["registrar income WITHOUT audit stamp is denied", assertFails(setDoc(doc(reg, "tx/a2"), tx()))],
  ["registrar cannot stamp another user's id", assertFails(setDoc(doc(reg, "tx/a3"), tx(audit("reg2"))))],
  ["registrar cannot log an expense", assertFails(setDoc(doc(reg, "tx/a4"), tx({ type: "out", ...audit() })))],
  ["registrar cannot edit an entry", assertFails(updateDoc(doc(reg, "tx/t1"), { amt: 1 }))],
  ["registrar cannot delete an entry", assertFails(deleteDoc(doc(reg, "tx/t1")))],
  ["admin can edit an entry", assertSucceeds(updateDoc(doc(adm, "tx/t1"), { amt: 11 }))],
  ["registrar files an edit request", assertSucceeds(setDoc(doc(reg, "editRequests/n1"), req()))],
  ["request must carry own uid", assertFails(setDoc(doc(reg, "editRequests/n2"), req({ requested_by_user_id: "reg2" })))],
  ["request cannot be pre-approved", assertFails(setDoc(doc(reg, "editRequests/n3"), req({ status: "approved" })))],
  ["registrar reads own request", assertSucceeds(getDoc(doc(reg, "editRequests/r1")))],
  ["registrar cannot read another's request", assertFails(getDoc(doc(reg2, "editRequests/r1")))],
  ["registrar cannot resolve a request", assertFails(updateDoc(doc(reg, "editRequests/r1"), { status: "approved" }))],
  ["user reads own inbox message", assertSucceeds(getDoc(doc(reg, "inbox/i1")))],
  ["user cannot read someone else's message", assertFails(getDoc(doc(reg, "inbox/i2")))],
  ["user marks own message read", assertSucceeds(updateDoc(doc(reg, "inbox/i1"), { read: true, readAt: serverTimestamp() }))],
  ["user cannot rewrite a message body", assertFails(updateDoc(doc(reg, "inbox/i1"), { body: "forged", read: true }))],
  ["user cannot mark someone else's message", assertFails(updateDoc(doc(reg, "inbox/i2"), { read: true }))],
  ["user cannot create inbox messages", assertFails(setDoc(doc(reg, "inbox/new"), { uid: "reg", kind: "receipt", title: "f", body: "f", read: false }))],
  ["receipts are server-only (even for admin)", assertFails(getDoc(doc(adm, "receipts/x")))],
  ["admin resolves a request", assertSucceeds(updateDoc(doc(adm, "editRequests/r1"), { status: "approved" }))],
  ["ordinary member role can read member settings", assertSucceeds(getDoc(doc(basic, "settings/main")))],
  ["active roleless account cannot read member settings", assertFails(getDoc(doc(roleless, "settings/main")))],
  ["active roleless account cannot create a transaction", assertFails(setDoc(doc(roleless, "tx/roleless"), tx({ by: "roleless" })))],
  ["anonymous visitor can read public announcements", assertSucceeds(getDoc(doc(anonymous, "publicNotices/p1")))],
  ["anonymous visitor cannot read member-only notices", assertFails(getDoc(doc(anonymous, "memberNotices/m1")))],
  ["anonymous visitor cannot create public announcements", assertFails(setDoc(doc(anonymous, "publicNotices/forged"), { title: "X", body: "X" }))],
  ["anonymous visitor can read public appointments", assertSucceeds(getDoc(doc(anonymous, "appointments/next")))],
  ["anonymous visitor cannot create public appointments", assertFails(setDoc(doc(anonymous, "appointments/forged"), { title: "X", body: "", location: "", startsAt: new Date(), createdAt: serverTimestamp(), createdBy: "", createdByUid: "visitor" }))],
  ["admin creates a validated public appointment", assertSucceeds(setDoc(doc(adm, "appointments/created"), { title: "Meeting", body: "Everyone is welcome", location: "Hall", startsAt: new Date(Date.now() + 86400000), createdAt: serverTimestamp(), createdBy: "Admin", createdByUid: "adm" }))],
  ["admin appointment must carry the authenticated author id", assertFails(setDoc(doc(adm, "appointments/forged-author"), { title: "Meeting", body: "", location: "", startsAt: new Date(), createdAt: serverTimestamp(), createdBy: "Admin", createdByUid: "reg" }))],
  ["ordinary member cannot delete an appointment", assertFails(deleteDoc(doc(basic, "appointments/next")))],
  ["ordinary member cannot create a transaction", assertFails(setDoc(doc(basic, "tx/basic"), tx({ by: "basic" })))],
  ["suspended account cannot read protected settings", assertFails(getDoc(doc(suspended, "settings/main")))],
  ["approved members can read the shared chat", assertSucceeds(getDoc(doc(basic, "memberChat/c-other")))],
  ["anonymous visitors cannot read the shared chat", assertFails(getDoc(doc(anonymous, "memberChat/c-other")))],
  ["roleless accounts cannot read the shared chat", assertFails(getDoc(doc(roleless, "memberChat/c-other")))],
  ["suspended accounts cannot read the shared chat", assertFails(getDoc(doc(suspended, "memberChat/c-other")))],
  ["approved members cannot bypass the rate-limited chat callable", assertFails(setDoc(doc(basic, "memberChat/direct"), { uid: "basic", name: "B", text: "Hello", createdAt: serverTimestamp() }))],
  ["members cannot bypass the chat deletion callable", assertFails(updateDoc(doc(basic, "memberChat/c-basic"), { deleted: true, deletedAt: serverTimestamp() }))],
  ["admins cannot bypass the chat deletion callable", assertFails(updateDoc(doc(adm, "memberChat/c-other"), { deleted: true, deletedAt: serverTimestamp() }))],
];
let bad = 0;
for (const [name, p] of checks) { try { await p; console.log("ok  ", name); } catch (e) { bad++; console.log("FAIL", name, "-", String(e.message).slice(0, 90)); } }
await env.cleanup();
process.exit(bad ? 1 : 0);
