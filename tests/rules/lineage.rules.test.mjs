// Abtirsiin rules tests. NOT part of `npm test` (needs the Firestore emulator).
// One-time:  npm i --no-save @firebase/rules-unit-testing firebase   (run inside functions/)
// Run:       firebase emulators:exec --only firestore "node tests/rules/lineage.rules.test.mjs"
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, deleteDoc, writeBatch, serverTimestamp } from "firebase/firestore";

const env = await initializeTestEnvironment({ projectId: "iskudan-lineage", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
await env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore();
  await setDoc(doc(db, "users/adm"), { role: "admin", roles: ["admin"], name: "A" });
  await setDoc(doc(db, "users/sec"), { role: "secretary", roles: ["secretary"], name: "S" });
  await setDoc(doc(db, "users/mem"), { role: "member", roles: ["member"], name: "M" });
  await setDoc(doc(db, "users/pend"), { role: "pending", roles: ["pending"], name: "P" });
  await setDoc(doc(db, "lineage/root"), { name: "Daarood", kind: "qabiil", parentId: "", aliases: [], status: "approved" });
});
const as = (uid) => env.authenticatedContext(uid).firestore();
const node = (o = {}) => ({ name: "Mareehaan", kind: "qolo", parentId: "root", aliases: [], status: "approved", createdAt: serverTimestamp(), createdBy: "A", createdByUid: "adm", ...o });
let n = 0;
const ok = async (label, p) => { await p; n++; console.log("ok  ", label); };

await ok("admin creates a child", assertSucceeds(setDoc(doc(as("adm"), "lineage/c1"), node())));
await ok("admin creates a root node", assertSucceeds(setDoc(doc(as("adm"), "lineage/r2"), node({ parentId: "", kind: "qabiil", name: "Isaaq" }))));
await ok("admin imports parent+child in one batch", (async () => {
  const db = as("adm"), b = writeBatch(db);
  b.set(doc(db, "lineage/p1"), node({ parentId: "", name: "Hawiye", kind: "qabiil" }));
  b.set(doc(db, "lineage/p2"), node({ parentId: "p1", name: "Abgaal", kind: "qolo" }));
  return assertSucceeds(b.commit());
})());
await ok("parent that does not exist is refused", assertFails(setDoc(doc(as("adm"), "lineage/c2"), node({ parentId: "nope" }))));
await ok("own parent is refused", assertFails(setDoc(doc(as("adm"), "lineage/c3"), node({ parentId: "c3" }))));
await ok("unknown kind is refused", assertFails(setDoc(doc(as("adm"), "lineage/c4"), node({ kind: "x" }))));
await ok("extra field is refused", assertFails(setDoc(doc(as("adm"), "lineage/c5"), node({ extra: 1 }))));
await ok("pending status is refused for now", assertFails(setDoc(doc(as("adm"), "lineage/c6"), node({ status: "pending" }))));
await ok("secretary cannot write", assertFails(setDoc(doc(as("sec"), "lineage/c7"), node())));
await ok("member cannot write", assertFails(setDoc(doc(as("mem"), "lineage/c8"), node())));
await ok("member can read", assertSucceeds(getDoc(doc(as("mem"), "lineage/root"))));
await ok("pending account cannot read", assertFails(getDoc(doc(as("pend"), "lineage/root"))));
await ok("signed-out cannot read", assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "lineage/root"))));
await ok("member cannot delete", assertFails(deleteDoc(doc(as("mem"), "lineage/c1"))));
await ok("admin deletes", assertSucceeds(deleteDoc(doc(as("adm"), "lineage/c1"))));
await env.cleanup();
console.log(`lineage rules: ${n} checks passed`);
