// Storage rules tests. Run alongside the Firestore emulator: firebase emulators:exec --only firestore,storage "node tests/rules/storage.rules.test.mjs"
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails } from "@firebase/rules-unit-testing";
import { ref, getBytes, uploadBytes } from "firebase/storage";

const env = await initializeTestEnvironment({
  projectId: "iskaashi-storage-rules",
  storage: { rules: readFileSync("storage.rules", "utf8") },
});
const member = env.authenticatedContext("member").storage();
const anonymous = env.unauthenticatedContext().storage();
const sample = new Uint8Array([1, 2, 3]);
const checks = [
  assertFails(uploadBytes(ref(member, "memberChat/member/one"), new Blob([sample], { type: "image/png" }))),
  assertFails(getBytes(ref(member, "memberChat/member/one"))),
  assertFails(getBytes(ref(anonymous, "memberChat/member/one"))),
];
let failures = 0;
for (const check of checks) { try { await check; console.log("ok  storage is server-only"); } catch (error) { failures++; console.log("FAIL storage is server-only -", String(error.message).slice(0, 100)); } }
await env.cleanup();
process.exit(failures ? 1 : 0);
