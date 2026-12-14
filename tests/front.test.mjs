// Front-end logic tests (no browser, no Firebase): node tests/front.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const js = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "assets", "js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "iska-"));
// 1. every script must at least parse as an ES module
for (const f of fs.readdirSync(js).filter((x) => x.endsWith(".js"))) {
  const copy = path.join(tmp, f.replace(/\.js$/, ".mjs"));
  fs.writeFileSync(copy, fs.readFileSync(path.join(js, f), "utf8"));
  execFileSync(process.execPath, ["--check", copy]);
}
// 2. pure modules (no Firebase imports) are loaded and exercised
for (const f of ["common", "publish", "reports", "i18n"]) fs.writeFileSync(path.join(tmp, f + ".mjs"), fs.readFileSync(path.join(js, f + ".js"), "utf8").replace(/\.\/common\.js/g, "./common.mjs"));
const load = (n) => import(pathToFileURL(path.join(tmp, n + ".mjs")).href);
const { today, normPhone, unpaid, late, memIn, txForm, txRow, roleKeys, hasRole, isPendingProfileWrite, roleNames, profileDisplayName, WALLETS, PUBLIC_PAYMENT_CATEGORIES, payOptions } = await load("common");
const { buildSummary } = await load("publish");
const { reportView } = await load("reports");
const { LANGUAGES, applyLanguage, languageLocale, languageOptions, normalizeLanguage } = await load("i18n");

// Service-worker offline navigation and Firebase module cache fallbacks.
const swSource = fs.readFileSync(path.join(js, "..", "..", "sw.js"), "utf8");
const swEvents = new Map(), swCache = new Map(), deletedAppCaches = [];
let swOffline = false;
const cacheKey = (request) => typeof request === "string" ? request : request.url;
const cache = {
  async put(request, response) { swCache.set(cacheKey(request), response.clone()); },
  async match(request, options = {}) {
    const key = cacheKey(request), exact = swCache.get(key);
    if (exact) return exact.clone();
    if (options.ignoreSearch) {
      const clean = new URL(key).pathname;
      for (const [cachedUrl, response] of swCache) if (new URL(cachedUrl).pathname === clean) return response.clone();
    }
    return undefined;
  },
};
const swSelf = {
  location: { origin: "https://app.test" },
  registration: { scope: "https://app.test/" },
  clients: { claim: async () => { swSelf.claimed = true; } },
  addEventListener(name, handler) { swEvents.set(name, handler); },
  skipWaiting: async () => {},
};
const swCaches = {
  open: async () => cache,
  match: (...args) => cache.match(...args),
  keys: async () => ["iskudan-v61", "unrelated-cache"],
  delete: async (name) => { deletedAppCaches.push(name); return true; },
};
const swFetch = async (input) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (swOffline) throw new Error("offline");
  if (url.origin === "https://www.gstatic.com") {
    const body = url.pathname.endsWith("/firebase-app.js") ? 'import {x} from "./component.js";' : "";
    return new Response(body, { status: 200 });
  }
  return new Response(`cached:${url.pathname}`, { status: 200 });
};
vm.runInNewContext(swSource, { self: swSelf, caches: swCaches, fetch: swFetch, URL, Response });
const installWaits = [];
swEvents.get("install")({ waitUntil: (promise) => installWaits.push(promise) });
await Promise.all(installWaits);
assert.ok(swCache.has("https://app.test/admin/index.html"), "admin page is precached for offline navigation");
assert.ok(swCache.has("https://www.gstatic.com/firebasejs/10.14.1/component.js"), "Firebase module dependencies are precached");
const activateWaits = [];
swEvents.get("activate")({ waitUntil: (promise) => activateWaits.push(promise) });
await Promise.all(activateWaits);
assert.deepEqual(deletedAppCaches, ["iskudan-v61"], "activating the new app version removes its previous app cache");
assert.equal(swSelf.claimed, true, "the updated service worker takes control of existing app windows");
swOffline = true;
const offlineNav = async (url) => {
  let response;
  const waits = [];
  swEvents.get("fetch")({
    request: { url, method: "GET", mode: "navigate" },
    respondWith: (promise) => { response = promise; },
    waitUntil: (promise) => waits.push(promise),
  });
  const result = await response;
  await Promise.all(waits);
  return result;
};
assert.equal(await (await offlineNav("https://app.test/admin/")).text(), "cached:/admin/index.html");
assert.equal(await (await offlineNav("https://app.test/xubin")).text(), "cached:/xubin/index.html");
const firebaseOffline = await offlineNav("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");
assert.equal(firebaseOffline.status, 200, "cached Firebase SDK remains available offline");
swOffline = false;

const offlineSource = fs.readFileSync(path.join(js, "offline.js"), "utf8");
const connectionEvents = new Map(), visibilityEvents = new Map(), connectionTimers = [];
let connectionReloads = 0, registeredWorker = "", workerUpdateChecks = 0;
const connectionBanner = { dataset: {}, hidden: true, setAttribute() {} };
const connectionRoot = { dataset: { bootFailed: "true" }, querySelector: () => null };
const offlineDocument = {
  documentElement: { lang: "en" },
  visibilityState: "visible",
  addEventListener: (name, handler) => visibilityEvents.set(name, handler),
  body: { append: (element) => { assert.equal(element, connectionBanner); } },
  createElement: () => connectionBanner,
  getElementById: () => connectionRoot,
};
const offlineNavigator = { onLine: false, serviceWorker: { register: async (url) => { registeredWorker = url; return { update: async () => { workerUpdateChecks++; } }; } } };
vm.runInNewContext(offlineSource, {
  document: offlineDocument,
  navigator: offlineNavigator,
  addEventListener: (name, handler) => connectionEvents.set(name, handler),
  clearTimeout() {},
  setTimeout: (callback) => { connectionTimers.push(callback); return connectionTimers.length; },
  location: { reload: () => { connectionReloads += 1; } },
});
await Promise.resolve();
assert.equal(connectionBanner.dataset.state, "offline");
assert.match(connectionBanner.textContent, /You're offline/);
assert.equal(registeredWorker, "/sw.js");
assert.equal(workerUpdateChecks, 0, "offline startup should not request an update");
offlineNavigator.onLine = true;
connectionEvents.get("online")();
await Promise.resolve();
await Promise.resolve();
assert.equal(connectionBanner.dataset.state, "online");
assert.equal(workerUpdateChecks, 1, "the app checks for a service-worker update when it reconnects");
connectionEvents.get("focus")();
visibilityEvents.get("visibilitychange")();
await Promise.resolve();
await Promise.resolve();
assert.equal(workerUpdateChecks, 3, "the app checks for updates when focused or foregrounded");
connectionTimers[1]();
assert.equal(connectionReloads, 1, "an app that failed to boot reloads when connectivity returns");

const D = { cfg: { org: "Test", cur: "$", dueAmt: 20, dueDate: "2026-11-01", pStart: "", pub: { on: true, showFeed: true, showNames: true, showBalance: true, campaigns: { "Qaaraan A": { on: true, target: 100 }, Ghost: { on: true, target: 0 } } }, pay: { on: true, public: true } },
  members: [{ id: "m1", name: "Cabdi", family: "Bin A", tel: "0615123456" }, { id: "m2", name: "Hodan", family: "", tel: "" }],
  tx: [{ id: "t1", type: "in", date: "2026-10-05", party: "m1", cat: "Lacagta xubinnimada", amt: 20, ev: "" },
    { id: "t2", type: "in", date: "2026-11-02", party: "public", cat: "Deeq", amt: 15.5, ev: "Qaaraan A", donor: "Ali" },
    { id: "t3", type: "in", date: "2026-11-02", party: "public", cat: "Deeq", amt: 5, ev: "Qaaraan A", donor: "Faadumo" },
    { id: "t4", type: "out", date: "2026-11-03", party: "Cabdi", cat: "Cilaaj/Xanuun", amt: 7.25, ev: "Qaaraan A", rel: "Xubin" }],
  smslog: [], users: [], payments: [], log: [], contacts: {} };

const adminIncomeForm = txForm({ ...D, members: [], tx: [] }, "in", {}, { allowPublic: true });
assert.match(adminIncomeForm, /Dooro qofka lacagta bixiyay/);
assert.match(adminIncomeForm, /value="public"/);
assert.match(adminIncomeForm, /disabled selected/);
assert.match(adminIncomeForm, /name="location"/);
assert.match(adminIncomeForm, /name="donor"/);
const membersWithInactive = [{ id: "m1", name: "Active" }, { id: "m2", name: "Suspended", membershipStatus: "suspended" }];
assert.match(txForm({ ...D, members: membersWithInactive }, "in"), /value="m1"/);
assert.doesNotMatch(txForm({ ...D, members: membersWithInactive }, "in"), /value="m2"/);
assert.match(txForm({ ...D, members: membersWithInactive }, "in", { party: "m2" }), /value="m2"/);
assert.doesNotMatch(txForm({ ...D, members: [], tx: [] }, "out"), /name="location"/);
assert.ok(PUBLIC_PAYMENT_CATEGORIES.includes("Lacag iskaashato") && PUBLIC_PAYMENT_CATEGORIES.includes("Tabaruc"));
assert.deepEqual(roleKeys({ role: " TREASURER\n" }), ["treasurer"]);
assert.deepEqual(roleKeys({ role: "member", roles: ["member"] }), ["member"]);
assert.equal(roleNames({ roles: ["member"] })[0], "Xubin caadi ah");
assert.deepEqual(roleKeys({ role: "treasurer", roles: ["treasurer", "collector"] }), ["treasurer", "collector"]);
assert.equal(hasRole({ roles: ["treasurer", "collector"] }, "collector"), true);
assert.equal(isPendingProfileWrite({ role: "pending" }, { metadata: { hasPendingWrites: true } }), true);
assert.equal(isPendingProfileWrite({ role: "pending" }, { metadata: { hasPendingWrites: false } }), false);
assert.equal(isPendingProfileWrite({ role: "member" }, { metadata: { hasPendingWrites: true } }), false);
assert.equal(hasRole({ role: "admin", roles: ["viewer"] }, "admin"), false);
assert.deepEqual(roleNames({ roles: ["treasurer", "collector"] }), ["Lacag-qabte", "Qabaha lacagta"]);
assert.deepEqual(roleNames({ roles: ["membership_coordinator", "expense_recorder", "communications_officer"] }), ["Isku-duwaha xubnaha", "Diiwaangeliye kharash", "Xiriiriye ogeysiis"]);
assert.equal(profileDisplayName({ name: "  Maamule  ", memberId: "m1" }, D.members), "Maamule");
assert.equal(profileDisplayName({ name: "", memberId: "m1", email: "private@example.test" }, D.members), "Cabdi");
assert.equal(profileDisplayName({ name: "", memberId: "missing", phone: "252615000000" }, D.members), "Akoon");
assert.deepEqual(LANGUAGES.map(({ code }) => code), ["so", "en", "ar"]);
assert.equal(normalizeLanguage("ar"), "ar");
assert.equal(normalizeLanguage("unsupported"), "so");
assert.equal(languageLocale("en"), "en");
assert.match(languageOptions("ar"), /value="ar" selected>العربية/);
const originalDocument = globalThis.document, originalNodeFilter = globalThis.NodeFilter, originalLocalStorage = globalThis.localStorage;
const localizedNode = { nodeValue: "Magacaaga" };
globalThis.NodeFilter = { SHOW_TEXT: 4 };
globalThis.localStorage = { setItem() {}, getItem() { return "so"; } };
const localizationRoot = {
  createTreeWalker: () => { let visited = false; return { nextNode: () => visited ? null : (visited = true, localizedNode) }; },
  querySelectorAll: () => [],
};
globalThis.document = { documentElement: { dataset: {} }, createTreeWalker: (root) => root.createTreeWalker() };
applyLanguage("ar", localizationRoot);
assert.equal(localizedNode.nodeValue, "اسمك");
assert.equal(globalThis.document.documentElement.dir, "rtl");
applyLanguage("en", localizationRoot);
assert.equal(localizedNode.nodeValue, "Your name");
assert.equal(globalThis.document.documentElement.dir, "ltr");
applyLanguage("so", localizationRoot);
assert.equal(localizedNode.nodeValue, "Magacaaga", "switching back restores the original Somali text");
const localizedChatText = (source, language) => {
  const node = { nodeValue: source };
  let visited = false;
  const root = { createTreeWalker: () => ({ nextNode: () => visited ? null : (visited = true, node) }), querySelectorAll: () => [] };
  applyLanguage(language, root);
  return node.nodeValue;
};
assert.match(localizedChatText("Dooro ama duub codka taleefanka", "en"), /Choose or record audio/);
assert.match(localizedChatText("Dooro ama duub codka taleefanka", "ar"), /اختر ملفًا صوتيًا/);
assert.match(localizedChatText("Makarafoonka lama oggolaan. Android ka fur Settings > Apps > Iskudan ama Chrome > Permissions > Microphone oo dooro Allow. Ama dooro/duub codka taleefanka.", "en"), /Settings > Apps/);
assert.match(localizedChatText("Tirtir duubista", "en"), /Discard recording/);
assert.match(localizedChatText("Sii wad duubista", "ar"), /متابعة التسجيل/);
assert.match(localizedChatText("Lifaaqa lama gaarsiin server-ka. Hubi internetka oo isku day mar kale.", "en"), /could not reach the server/);
assert.match(localizedChatText("Fariimaha waxaa arki kara xubnaha la ansixiyay. Ha wadaagin PIN, eray-sir ama xog gaar ah. Maamuluhu wuu tirtiri karaa fariimaha aan habboonayn.", "en"), /Messages are visible to approved members/);
globalThis.document = originalDocument;
globalThis.NodeFilter = originalNodeFilter;
globalThis.localStorage = originalLocalStorage;
assert.match(txRow(D, { type: "in", party: "m1", cat: "Xubin", date: "2026-11-27", amt: 5, location: "<x>" }), /&lt;x&gt;/);
// date is the Somali calendar day, not UTC
assert.equal(today(), new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Mogadishu" }));
// public summary: no ghost campaign, donors counted individually, aid recipients never published
const S = buildSummary(D);
assert.deepEqual(S.campaigns.map((c) => c.name), ["Qaaraan A"]);
assert.equal(S.campaigns[0].donors, 2);
assert.equal(S.showMemberCount, true);
assert.equal(S.members, 2);
assert.equal(S.families, 1);
assert.deepEqual(S.pay.wallets, WALLETS);
assert.ok(S.pay.categories.includes("Lacag iskaashato"));
const manualOptions = payOptions({ wallets: ["EVC Plus"], manualWallets: { "EVC Plus": { on: true, account: "061123456" }, eDahab: { on: true, account: "062123456" } } });
assert.deepEqual(manualOptions, [
  { wallet: "EVC Plus", manual: false, account: "" },
  { wallet: "EVC Plus", manual: true, account: "061123456" },
  { wallet: "eDahab", manual: true, account: "062123456" },
]);
const publicManual = buildSummary({ ...D, cfg: { ...D.cfg, pay: { on: true, public: true, wallets: ["EVC Plus"], manualWallets: {
  "EVC Plus": { on: true, account: "061123456", apiKey: "NEVER-PUBLISH" }, eDahab: { on: false, account: "062123456" },
}, updatedAt: "2026-12-03T10:00:00.000Z" } } });
assert.deepEqual(publicManual.pay.manualWallets, { "EVC Plus": { on: true, account: "061123456" } });
assert.equal(publicManual.pay.updatedAt, "2026-12-03T10:00:00.000Z");
assert.ok(!JSON.stringify(publicManual).includes("NEVER-PUBLISH"), "private settings leaked to the public payment summary");
const categoriesFallback = buildSummary({ ...D, cfg: { ...D.cfg, pay: { ...D.cfg.pay, categories: [] } } });
assert.ok(categoriesFallback.pay.categories.includes("Qaaraan") && categoriesFallback.pay.categories.includes("Lacag iskaashato"));
assert.ok(!("feed" in S), "individual activity feed was exposed publicly");
assert.ok(!JSON.stringify(S).includes("Cabdi") && !JSON.stringify(S).includes("Hodan"), "member names leaked to public summary");
const verified = buildSummary({ ...D, users: [
  { id: "c1", name: "Amina", roles: ["collector", "secretary"], phone: "252611111111", publicRoleConsent: true },
  { id: "p1", name: "Pending", roles: ["pending", "collector"] },
  { id: "e1", name: "Expense", roles: ["expense_recorder"] },
  { id: "v1", name: "Hodan", roles: ["viewer"], perms: { collect: true } },
  { id: "a1", name: "Ahmed", roles: ["adder"] },
  { id: "n1", name: "", roles: ["treasurer"] },
  { id: "m1", name: "Xubin", roles: ["member"] },
  { id: "r1", name: "La xiray", roles: ["treasurer"], accountStatus: "removed" },
  { id: "s1", name: "Xubin hakad ku jira", memberId: "m3", roles: ["treasurer"], publicRoleConsent: true },
  { id: "x1", name: "Aan la aqoon", roles: ["unknown_role"] },
], members: [...D.members, { id: "m3", membershipStatus: "suspended" }] });
assert.deepEqual(verified.roleMembers, [{ name: "Amina", roles: ["Qabaha lacagta", "Xoghaye"] }]);
assert.deepEqual(verified.roleCounts, [
  { role: "Lacag-qabte", count: 1 },
  { role: "Xoghaye", count: 1 },
  { role: "Qabaha lacagta", count: 1 },
]);
assert.ok(!JSON.stringify(verified.roleMembers).includes("252611111111"), "member phone leaked to public role summary");
assert.ok(!JSON.stringify(verified.roleMembers).includes("Pending"), "pending registrations leaked to the public role list");
assert.ok(!JSON.stringify(verified.roleMembers).includes("La xiray"), "inactive accounts leaked to the public role list");
assert.ok(!JSON.stringify(verified.roleMembers).includes("Xubin hakad ku jira"), "suspended members leaked to the public role list");
assert.ok(!JSON.stringify(verified.roleMembers).includes("Xubin"), "baseline membership was shown as a work role");
assert.deepEqual(Object.keys(verified.roleMembers[0]).sort(), ["name", "roles"], "public roles must not expose contact data or account IDs");
assert.ok(!JSON.stringify(verified.roleCounts).includes("Amina"), "aggregate role counts exposed a member's name");
const noConsent = buildSummary({ ...D, users: [{ id: "c1", name: "Amina", roles: ["collector"], phone: "252611111111" }] });
assert.deepEqual(noConsent.roleMembers, [], "a member without explicit consent was named publicly");
assert.deepEqual(noConsent.roleCounts, [{ role: "Qabaha lacagta", count: 1 }], "privacy-safe role count was not published");
const hiddenRoles = buildSummary({ ...D, cfg: { ...D.cfg, pub: { ...D.cfg.pub, showRoleSummary: false } }, users: [{ id: "c1", name: "Amina", roles: ["collector"], publicRoleConsent: true }] });
assert.deepEqual([hiddenRoles.showRoleSummary, hiddenRoles.roleCounts, hiddenRoles.roleMembers], [false, [], []], "disabled role summary still exposed public role data");
assert.equal(buildSummary({ ...D, cfg: { ...D.cfg, pub: { on: false } } }).on, false);
const activeOnly = buildSummary({ ...D, cfg: { ...D.cfg, pub: { ...D.cfg.pub, showMemberCount: true } }, members: [...D.members, { id: "m3", name: "Hakadsan", family: "Bin A", membershipStatus: "suspended" }] });
assert.deepEqual([activeOnly.members, activeOnly.families], [2, 1]);
const privateCounts = buildSummary({ ...D, cfg: { ...D.cfg, pub: { ...D.cfg.pub, showMemberCount: false } } });
assert.deepEqual([privateCounts.showMemberCount, privateCounts.members, privateCounts.families], [false, null, null]);
// all report kinds render
for (const k of ["g", "b", "x", "d", "h", "u", "q"]) assert.ok(reportView(D, { k, a: "", b: "", m: "" }).includes("<table") || k === "x");
// dues + phones
assert.deepEqual(unpaid(D).map((m) => m.name), ["Hodan"]); assert.equal(late(D), true); assert.equal(memIn(D, "m1"), 20);
assert.equal(normPhone("061 5123456"), "252615123456"); assert.equal(normPhone("12345"), null);
fs.rmSync(tmp, { recursive: true, force: true });
console.log("front-end tests passed");
