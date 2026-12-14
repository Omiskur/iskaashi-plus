"use strict";
// Exercises index.js against an in-memory Firestore (no emulator, no network): receipts, ledger masking, statements,
// verification, envelope/webhook reminders, alerts. Run: node test.functions.js
const assert = require("node:assert/strict");
const Module = require("node:module");
const crypto = require("node:crypto");
const { Readable, Writable } = require("node:stream");
const store = new Map();
const storageFiles = new Map();
const authUsers = new Map();
let transactionRuns = 0;
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const snap = (path, d) => ({ id: path.split("/").pop(), exists: d !== undefined, data: () => (d === undefined ? undefined : structuredClone(d)) });
const storageFile = (path) => ({
  exists: async () => [storageFiles.has(path)],
  save: async (body, options) => storageFiles.set(path, { size: String(body.length), body: Buffer.from(body), contentType: options.metadata.contentType, metadata: structuredClone(options.metadata.metadata) }),
  getMetadata: async () => { const data = storageFiles.get(path); if (!data) throw Object.assign(new Error("not found"), { code: 404 }); return [data]; },
  delete: async () => { if (!storageFiles.delete(path)) throw Object.assign(new Error("not found"), { code: 404 }); },
  createReadStream: () => Readable.from(storageFiles.get(path)?.body || Buffer.alloc(0)),
});
const docRef = (path) => ({ id: path.split("/").pop(), path,
  get: async () => snap(path, store.get(path)),
  set: async (d, o) => { store.set(path, o?.merge ? { ...(store.get(path) || {}), ...d } : structuredClone(d)); },
  create: async (d) => { if (store.has(path)) throw Object.assign(new Error("ALREADY_EXISTS"), { code: 6 }); store.set(path, structuredClone(d)); },
  update: async (d) => { store.set(path, { ...store.get(path), ...d }); }, delete: async () => { store.delete(path); } });
const query = (col, filters = [], lim = Infinity) => ({
  where: (f, op, v) => query(col, [...filters, [f, op, v]], lim), limit: (n) => query(col, filters, n),
  get: async () => { const docs = [...store.entries()].filter(([p, d]) => p.startsWith(col + "/") && !p.slice(col.length + 1).includes("/") && filters.every(([f, , v]) => d[f] === v)).slice(0, lim).map(([p, d]) => snap(p, d)); return { docs, empty: !docs.length }; },
  doc: (id = "a" + store.size + Math.random().toString(36).slice(2, 6)) => docRef(`${col}/${id}`),
  add: async (d) => { const id = "a" + store.size + Math.random().toString(36).slice(2, 6); store.set(`${col}/${id}`, structuredClone(d)); return docRef(`${col}/${id}`); } });
const db = { doc: docRef, collection: (c) => query(c), batch: () => { const ops = []; return { set: (r, d, o) => ops.push(() => r.set(d, o)), commit: async () => { for (const op of ops) await op(); } }; }, runTransaction: async (fn) => { transactionRuns++; return fn({ get: (r) => r.get(), set: (r, d) => r.set(d), create: (r, d) => r.create(d), update: (r, d) => r.update(d), delete: (r) => r.delete() }); } };
const fsFn = () => db; fsFn.FieldValue = { serverTimestamp: () => "TS" };
let nextAuthId = 0;
const auth = { createUser: async (data) => { if ([...authUsers.values()].some((u) => u.email === data.email)) throw Object.assign(new Error("exists"), { code: "auth/email-already-exists" }); const uid = `created${++nextAuthId}`; authUsers.set(uid, { ...data, disabled: false }); return { uid }; },
  updateUser: async (uid, data) => { if (!authUsers.has(uid)) throw new Error("missing user"); authUsers.set(uid, { ...authUsers.get(uid), ...data }); },
  deleteUser: async (uid) => authUsers.delete(uid),
  verifyIdToken: async (token) => ({ uid: token }) };
const mocks = {
  "firebase-admin": { initializeApp() {}, firestore: fsFn, auth: () => auth, storage: () => ({ bucket: () => ({ file: storageFile }) }) },
  "firebase-admin/firestore": { FieldValue: fsFn.FieldValue },
  "firebase-functions/v2": { setGlobalOptions() {} },
  "firebase-functions/v2/https": { onCall: (a, b) => { const h = b || a; return h; }, onRequest: (_o, h) => h, HttpsError },
  "firebase-functions/v2/scheduler": { onSchedule: (_o, h) => h },
  "firebase-functions/v2/firestore": { onDocumentWritten: (_o, h) => h },
};
const orig = Module._load;
Module._load = function (req, ...r) { return mocks[req] || orig.call(this, req, ...r); };
const fx = require("./index.js");
const day = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Mogadishu" });
const put = (p, d) => store.set(p, d);
const failsWith = async (fn, code) => { try { await fn(); } catch (e) { assert.equal(e.code, code, e.message); return; } assert.fail("expected " + code); };
const callHttp = async (handler, { uid, id, name, contentType, body, method = "POST", path }) => {
  const result = { status: 200, body: null };
  const res = {
    status(code) { result.status = code; return this; },
    json(data) { result.body = data; return this; },
    set() { return this; },
  };
  const req = {
    method, query: { id, name, path }, rawBody: Buffer.from(body || ""),
    get(key) { return key.toLowerCase() === "authorization" ? `Bearer ${uid}` : key.toLowerCase() === "content-type" ? contentType : ""; },
  };
  await handler(req, res);
  return result;
};
const callDownload = async (handler, { uid, path }) => {
  const result = { status: 200, body: null, headers: {} }, chunks = [];
  const res = new Writable({ write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); } });
  res.status = (code) => { result.status = code; return res; };
  res.json = (data) => { result.body = data; return res; };
  res.set = (key, value) => { result.headers[key] = value; return res; };
  const done = new Promise((resolve) => res.on("finish", resolve));
  const req = { method: "GET", query: { path }, get(key) { return key.toLowerCase() === "authorization" ? `Bearer ${uid}` : ""; } };
  await handler(req, res);
  if (!result.body) { await done; result.body = Buffer.concat(chunks); }
  return result;
};
const ev = (id, b, a) => ({ params: { id }, data: { before: { exists: !!b, data: () => b }, after: { exists: !!a, data: () => a } } });

(async () => {
  put("settings/main", { org: "Iskudan", cur: "$", dueAmt: 20, dueDate: day, pStart: "2026-01-01", pub: { ledgerOn: true } });
  put("members/m1", { name: "Cali Axmed", family: "Axmed" }); put("members/m2", { name: "Hodan Jaamac" }); put("members/m3", { name: "Nuur Cabdi" });
  put("contacts/m1", { tel: "0615123456" }); put("contacts/m2", { tel: "0615999888" });
  put("users/u1", { name: "Cali", role: "viewer", memberId: "m1" }); put("users/u2", { name: "Hodan", role: "viewer", memberId: "m2" });
  put("users/adm", { name: "Admin", role: "admin" }); put("users/reg", { name: "Reg", role: "registrar" });
  put("users/roleless", { name: "Roleless", role: "", roles: [] });
  const chatTransactions = transactionRuns;
  const chat = await fx.sendMemberChat({ auth: { uid: "u1" }, data: { id: "text-chat", text: "  Salaan kooxda  " } });
  assert.deepEqual([chat.ok, store.get(`memberChat/${chat.id}`).uid, store.get(`memberChat/${chat.id}`).name, store.get(`memberChat/${chat.id}`).text, store.get(`memberChat/${chat.id}`).createdAt], [true, "u1", "Cali", "Salaan kooxda", "TS"]);
  assert.equal(transactionRuns - chatTransactions, 1, "chat send should use a single transaction");
  await failsWith(() => fx.sendMemberChat({ auth: { uid: "u1" }, data: { id: "too-fast", text: "Fariin degdeg ah" } }), "resource-exhausted");
  await failsWith(() => fx.sendMemberChat({ auth: { uid: "roleless" }, data: { id: "roleless-chat", text: "Maya" } }), "permission-denied");
  await failsWith(() => fx.sendMemberChat({ auth: { uid: "u1" }, data: { text: " " } }), "invalid-argument");
  await failsWith(() => fx.sendMemberChat({ auth: { uid: "u1" }, data: { text: "x".repeat(1001) } }), "invalid-argument");
  await failsWith(() => fx.sendMemberChat({ data: { text: "Fariin" } }), "unauthenticated");
  const upload = await callHttp(fx.uploadMemberChatAttachment, { uid: "u2", id: "media-chat", name: "Sawir.png", contentType: "image/png", body: "mock-image" });
  assert.deepEqual([upload.status, upload.body.path, storageFiles.get("memberChat/u2/media-chat").metadata.ownerUid], [200, "memberChat/u2/media-chat", "u2"]);
  const pdfUpload = await callHttp(fx.uploadMemberChatAttachment, { uid: "u2", id: "pdf-chat", name: "warbixin.pdf", contentType: "application/pdf", body: "mock-pdf" });
  const audioUpload = await callHttp(fx.uploadMemberChatAttachment, { uid: "u2", id: "audio-chat", name: "cod.mp3", contentType: "audio/mpeg", body: "mock-audio" });
  const invalidUpload = await callHttp(fx.uploadMemberChatAttachment, { uid: "u2", id: "invalid-chat", name: "script.txt", contentType: "text/plain", body: "not media" });
  assert.deepEqual([pdfUpload.status, pdfUpload.body.kind, audioUpload.status, audioUpload.body.kind, invalidUpload.status], [200, "pdf", 200, "audio", 400]);
  const wallpaperUpload = await callHttp(fx.uploadChatWallpaper, { uid: "adm", id: "wall-1", name: "background.jpg", contentType: "image/jpeg", body: "mock-wallpaper" });
  const deniedWallpaperUpload = await callHttp(fx.uploadChatWallpaper, { uid: "u2", id: "wall-denied", name: "background.jpg", contentType: "image/jpeg", body: "mock-wallpaper" });
  const invalidWallpaperUpload = await callHttp(fx.uploadChatWallpaper, { uid: "adm", id: "wall-svg", name: "background.svg", contentType: "image/svg+xml", body: "<svg/>" });
  const oversizedWallpaperUpload = await callHttp(fx.uploadChatWallpaper, { uid: "adm", id: "wall-large", name: "large.png", contentType: "image/png", body: Buffer.alloc(2 * 1024 * 1024 + 1) });
  assert.deepEqual([wallpaperUpload.status, wallpaperUpload.body.path, deniedWallpaperUpload.status, invalidWallpaperUpload.status, oversizedWallpaperUpload.status], [200, "chatWallpapers/adm/wall-1", 403, 400, 400]);
  assert.equal(storageFiles.get("chatWallpapers/adm/wall-1").metadata.kind, "chat-wallpaper");
  put("settings/main", { ...store.get("settings/main"), chatBackground: "custom", chatWallpaper: wallpaperUpload.body });
  const wallpaperDownload = await callDownload(fx.downloadChatWallpaper, { uid: "u2", path: wallpaperUpload.body.path });
  const deniedWallpaperDownload = await callDownload(fx.downloadChatWallpaper, { uid: "roleless", path: wallpaperUpload.body.path });
  assert.deepEqual([wallpaperDownload.status, wallpaperDownload.body.toString(), wallpaperDownload.headers["Content-Type"], deniedWallpaperDownload.status], [200, "mock-wallpaper", "image/jpeg", 403]);
  put("settings/main", { ...store.get("settings/main"), chatBackground: "soft" });
  const staleWallpaperDownload = await callDownload(fx.downloadChatWallpaper, { uid: "u2", path: wallpaperUpload.body.path });
  assert.equal(staleWallpaperDownload.status, 404);
  await failsWith(() => fx.deleteChatWallpaper({ auth: { uid: "u2" }, data: { path: wallpaperUpload.body.path } }), "permission-denied");
  put("settings/main", { ...store.get("settings/main"), chatBackground: "custom", chatWallpaper: wallpaperUpload.body });
  await failsWith(() => fx.deleteChatWallpaper({ auth: { uid: "adm" }, data: { path: wallpaperUpload.body.path } }), "failed-precondition");
  put("settings/main", { ...store.get("settings/main"), chatBackground: "soft", chatWallpaper: null });
  await fx.deleteChatWallpaper({ auth: { uid: "adm" }, data: { path: wallpaperUpload.body.path } });
  assert.equal(storageFiles.has(wallpaperUpload.body.path), false);
  await fx.discardMemberChatAttachment({ auth: { uid: "u2" }, data: { id: "pdf-chat" } });
  await fx.discardMemberChatAttachment({ auth: { uid: "u2" }, data: { id: "audio-chat" } });
  const mediaMessage = await fx.sendMemberChat({ auth: { uid: "u2" }, data: { id: "media-chat", text: "", attachment: { path: "memberChat/u2/media-chat" } } });
  assert.deepEqual([mediaMessage.ok, store.get("memberChat/media-chat").attachment.name, store.get("memberChat/media-chat").attachment.kind], [true, "Sawir.png", "image"]);
  await failsWith(() => fx.deleteMemberChatMessage({ auth: { uid: "u1" }, data: { id: "media-chat" } }), "permission-denied");
  assert.equal(storageFiles.has("memberChat/u2/media-chat"), true);
  await fx.deleteMemberChatMessage({ auth: { uid: "u2" }, data: { id: "media-chat" } });
  assert.equal(store.get("memberChat/media-chat").deleted, true); assert.equal(storageFiles.has("memberChat/u2/media-chat"), false);
  await fx.deleteMemberChatMessage({ auth: { uid: "u1" }, data: { id: chat.id } });
  assert.equal(store.get(`memberChat/${chat.id}`).deleted, true);
  const t1 = { type: "in", date: "2026-12-01", party: "m1", cat: "Lacagta xubinnimada", amt: 20, by: "reg" };
  put("tx/t1", t1);

  const created = await fx.createMemberAccount({ auth: { uid: "adm" }, data: { name: "Xubin", phone: "0615001234", password: "Temporary123", memberId: "m3" } });
  assert.deepEqual([created.ok, store.get(`users/${created.uid}`).roles, store.get(`users/${created.uid}`).memberId, authUsers.get(created.uid).disabled], [true, ["member"], "m3", false]);
  await failsWith(() => fx.createMemberAccount({ auth: { uid: "adm" }, data: { name: "X", phone: "0615001234", password: "Temporary123" } }), "already-exists");
  put("members/m2", { ...store.get("members/m2"), membershipStatus: "removed" });
  await failsWith(() => fx.createMemberAccount({ auth: { uid: "adm" }, data: { name: "X", phone: "0615001111", password: "Temporary123", memberId: "m2" } }), "failed-precondition");
  put("members/m2", { ...store.get("members/m2"), membershipStatus: "active" });
  await fx.setAccountStatus({ auth: { uid: "adm" }, data: { uid: created.uid, status: "suspended" } });
  assert.deepEqual([store.get(`users/${created.uid}`).accountStatus, authUsers.get(created.uid).disabled], ["suspended", true]);
  await failsWith(() => fx.getStatement({ auth: { uid: created.uid }, data: {} }), "permission-denied");
  await fx.setAccountStatus({ auth: { uid: "adm" }, data: { uid: created.uid, status: "removed" } });
  assert.deepEqual([store.get(`users/${created.uid}`).accountStatus, store.get(`users/${created.uid}`).roles], ["removed", ["member"]]);
  await fx.setAccountStatus({ auth: { uid: "adm" }, data: { uid: created.uid, status: "active" } });
  assert.deepEqual([store.get(`users/${created.uid}`).accountStatus, authUsers.get(created.uid).disabled, store.get(`users/${created.uid}`).roles, store.get(`users/${created.uid}`).applicationStatus], ["active", false, ["member"], "approved"]);
  await failsWith(() => fx.setAccountStatus({ auth: { uid: "adm" }, data: { uid: "adm", status: "suspended" } }), "failed-precondition");
  store.delete(`users/${created.uid}`); authUsers.delete(created.uid);

  // receipts + ledger
  await fx.onTxWritten(ev("t1", null, t1));
  const rc = store.get("receipts/t1"); assert.match(rc.code, /^[A-Z2-9]{12}$/);
  const inbox = store.get("inbox/rcpt_t1_u1"); assert.equal(inbox.uid, "u1"); assert.equal(inbox.read, false); assert.ok(inbox.receipt.url.endsWith("/dadweyne/?r=" + rc.code));
  assert.equal(store.has("inbox/rcpt_t1_u2"), false, "only the payer gets the receipt");
  await fx.onTxWritten(ev("t1", null, t1)); // retry: idempotent
  assert.equal(store.get("receipts/t1").code, rc.code); assert.equal([...store.keys()].filter((k) => k.startsWith("inbox/rcpt_")).length, 1);
  const led = store.get("pub/ledger"); assert.equal(led.on, true); assert.equal(led.totals.paidCount, 1); assert.equal(led.totals.unpaidCount, 2);
  const dump = JSON.stringify(led); for (const x of ["Cali", "Axmed", "Hodan", "Nuur", "615123456", "m1"]) assert.equal(dump.includes(x), false, "ledger leaked " + x);
  await fx.onTxWritten(ev("zz", { type: "out" }, null)); // expense changes do not touch receipts
  assert.equal([...store.keys()].filter((k) => k.startsWith("receipts/")).length, 1);

  // unpublish clears the public ledger; DB records are untouched
  put("settings/main", { ...store.get("settings/main"), pub: { ledgerOn: false } });
  await fx.publishLedger({ auth: { uid: "adm" } }); assert.deepEqual(Object.keys(store.get("pub/ledger")).sort(), ["at", "on"]); assert.equal(store.get("members/m1").name, "Cali Axmed");
  await failsWith(() => fx.publishLedger({ auth: { uid: "u1" } }), "permission-denied");
  put("settings/main", { ...store.get("settings/main"), pub: { ledgerOn: true, maskNames: false } });
  await fx.publishLedger({ auth: { uid: "adm" } }); assert.equal(store.get("pub/ledger").rows.some((r) => r.name === "Cali Axmed"), true);

  // QR verification
  const v = await fx.verifyReceipt({ data: { code: rc.code.toLowerCase() }, rawRequest: { ip: "1.1.1.1" } });
  assert.equal(v.valid, true); assert.equal(v.amount, 20); assert.equal(v.name, "C••• A••••"); assert.equal(v.amended, false); assert.equal(JSON.stringify(v).includes("Cali"), false);
  put("tx/t1", { ...t1, amt: 15 }); assert.equal((await fx.verifyReceipt({ data: { code: rc.code }, rawRequest: {} })).amended, true);
  assert.equal((await fx.verifyReceipt({ data: { code: "AAAAAAAAAAAA" }, rawRequest: {} })).valid, false);
  await failsWith(() => fx.verifyReceipt({ data: { code: "x" }, rawRequest: {} }), "invalid-argument");
  store.delete("tx/t1"); assert.deepEqual(await fx.verifyReceipt({ data: { code: rc.code }, rawRequest: {} }), { valid: false, reason: "cancelled" }); put("tx/t1", t1);

  // statements: isolation
  put("tx/t2", { type: "in", date: "2026-11-02", party: "m2", cat: "Qaaraan", amt: 9, by: "reg" });
  const mine = await fx.getStatement({ auth: { uid: "u1" }, data: {} });
  assert.deepEqual([mine.rows.length, mine.total, mine.member.name, mine.owed], [1, 20, "Cali Axmed", 0]);
  assert.equal(JSON.stringify(mine).includes("Hodan"), false);
  await failsWith(() => fx.getStatement({ auth: { uid: "u1" }, data: { memberId: "m2" } }), "permission-denied");
  assert.equal((await fx.getStatement({ auth: { uid: "adm" }, data: { memberId: "m2" } })).total, 9);
  put("users/u1", { ...store.get("users/u1"), perms: { can_print_others: true } });
  assert.equal((await fx.getStatement({ auth: { uid: "u1" }, data: { memberId: "m2" } })).total, 9);
  assert.equal((await fx.getStatement({ auth: { uid: "u1" }, data: { from: "2026-12-02" } })).rows.length, 0);
  await failsWith(() => fx.getStatement({ auth: { uid: "u1" }, data: { from: "nope" } }), "invalid-argument");
  await failsWith(() => fx.getStatement({ data: {} }), "unauthenticated");
  put("users/u1", { name: "Cali", role: "viewer", memberId: "m1", perms: { pay: true } });

  // Saved payment switches must not bypass the backend credential check.
  put("settings/main", { ...store.get("settings/main"), pay: { on: true, public: true, bank: true, wallets: ["EVC Plus"], min: 1, maxMember: 5000 } });
  const paymentCount = [...store.keys()].filter((p) => p.startsWith("payments/")).length;
  await failsWith(() => fx.payRequest({ auth: { uid: "u1" }, data: { amount: 1, phone: "0615123456", method: "bank" } }), "failed-precondition");
  assert.equal([...store.keys()].filter((p) => p.startsWith("payments/")).length, paymentCount, "payment was created without WaafiPay credentials");

  // Manual EVC/eDahab claims are independent of WaafiPay and stay pending until an admin verifies them.
  const manualSettings = { ...store.get("settings/main"), pub: { on: true }, pay: { on: true, public: true, min: 1, maxMember: 5000, maxPublic: 500,
    categories: ["Qaaraan", "Deeq"], manualWallets: { "EVC Plus": { on: true, account: "0615999000" }, eDahab: { on: true, account: "0625999000" } } } };
  put("settings/main", manualSettings);
  put("members/m1", { ...store.get("members/m1"), membershipStatus: "suspended" });
  await failsWith(() => fx.payRequest({ auth: { uid: "u1" }, data: { amount: 20, phone: "0615123456", walletProvider: "EVC Plus" } }), "failed-precondition");
  await failsWith(() => fx.manualClaim({ auth: { uid: "u1" }, rawRequest: { ip: "10.0.0.1" }, data: { amount: 20, phone: "0615123456", walletProvider: "EVC Plus", category: "Qaaraan", txnId: "SUSP-REF-001" } }), "failed-precondition");
  put("members/m1", { ...store.get("members/m1"), membershipStatus: "active" });
  const claim = await fx.manualClaim({ auth: { uid: "u1" }, rawRequest: { ip: "10.0.0.1" }, data: { amount: 20, phone: "0615123456", walletProvider: "EVC Plus", category: "Lacagta xubinnimada", txnId: " evc-REF-001 " } });
  assert.equal(claim.pending, true);
  const pendingPayment = store.get(`payments/${claim.ref}`);
  assert.deepEqual([pendingPayment.status, pendingPayment.method, pendingPayment.walletProvider, pendingPayment.txnId, pendingPayment.memberId], ["awaiting_verification", "manual", "EVC Plus", "evc-REF-001", "m1"]);
  assert.equal(store.has(`tx/${claim.ref}`), false, "pending claim was recorded as income");
  await failsWith(() => fx.manualClaim({ auth: { uid: "u1" }, rawRequest: { ip: "10.0.0.1" }, data: { amount: 20, phone: "0615123456", walletProvider: "EVC Plus", category: "Lacagta xubinnimada", txnId: "EVC-ref-001" } }), "already-exists");
  const otherProviderClaim = await fx.manualClaim({ auth: { uid: "u1" }, rawRequest: { ip: "10.0.0.1" }, data: { amount: 20, phone: "0615123456", walletProvider: "eDahab", category: "Lacagta xubinnimada", txnId: "evc-REF-001" } });
  assert.equal(otherProviderClaim.pending, true, "same reference at a different provider must be reviewed independently");
  await fx.resolvePayment({ auth: { uid: "adm" }, data: { ref: otherProviderClaim.ref, action: "dismiss" } });
  await failsWith(() => fx.resolvePayment({ auth: { uid: "u1" }, data: { ref: claim.ref, action: "record" } }), "permission-denied");
  await fx.resolvePayment({ auth: { uid: "adm" }, data: { ref: claim.ref, action: "record" } });
  const manualIncome = store.get(`tx/${claim.ref}`);
  assert.deepEqual([manualIncome.type, manualIncome.party, manualIncome.amt, manualIncome.via, manualIncome.txnId], ["in", "m1", 20, "manual", "evc-REF-001"]);
  assert.equal(store.get(`payments/${claim.ref}`).status, "paid");
  assert.equal(store.get(`inbox/pay_${claim.ref}_u1`).title, "Lacagtaada waa la xaqiijiyay");
  const statementWithManual = await fx.getStatement({ auth: { uid: "u1" }, data: {} });
  assert.equal(statementWithManual.rows.some((r) => r.id === claim.ref && r.amt === 20), true, "confirmed manual payment missing from member statement");
  put("users/u2", { ...store.get("users/u2"), perms: { pay: true } });
  const rejected = await fx.manualClaim({ auth: { uid: "u2" }, rawRequest: { ip: "10.0.0.2" }, data: { amount: 5, phone: "0615999888", walletProvider: "eDahab", category: "Qaaraan", txnId: "ED-REJECT-001" } });
  await fx.resolvePayment({ auth: { uid: "adm" }, data: { ref: rejected.ref, action: "dismiss" } });
  assert.equal(store.get(`payments/${rejected.ref}`).status, "failed");
  assert.equal(store.has(`tx/${rejected.ref}`), false, "rejected manual payment was recorded as income");
  assert.equal(store.get(`inbox/pay_${rejected.ref}_u2`).title, "Lacagtaada lama xaqiijin");
  const publicClaim = await fx.manualClaim({ data: { amount: 5, phone: "0625111222", walletProvider: "eDahab", category: "Deeq", ev: "Qaaraan", name: "Deeq-bixiye", txnId: "ED-PUBLIC-001" }, rawRequest: { ip: "10.0.0.3" } });
  assert.deepEqual([store.get(`payments/${publicClaim.ref}`).by, store.get(`payments/${publicClaim.ref}`).ev], ["public", "Qaaraan"]);
  await failsWith(() => fx.manualClaim({ data: { amount: 5, phone: "0625111222", walletProvider: "eDahab", category: "Deeq", ev: "Ujeeddo aan jirin", txnId: "ED-PUBLIC-003" }, rawRequest: { ip: "10.0.0.3" } }), "invalid-argument");
  put("settings/main", { ...store.get("settings/main"), pay: { ...manualSettings.pay, public: false } });
  await failsWith(() => fx.manualClaim({ data: { amount: 5, phone: "0625111222", walletProvider: "eDahab", category: "Deeq", txnId: "ED-PUBLIC-002" }, rawRequest: { ip: "10.0.0.3" } }), "failed-precondition");

  // reminders: envelope works with SMS off, once per day; webhook is signed
  put("settings/main", { org: "Iskudan", cur: "$", dueAmt: 20, dueDate: day, pStart: "2026-01-01", pub: {} });
  let r = await fx.sendReminders({ auth: { uid: "adm" }, data: {} });
  assert.equal(r.envelopes, 1, JSON.stringify(r)); // m2 (u2) owes; m1 paid; m3 has no account
  const rem = store.get(`inbox/rem_m2_${day}_u2`); assert.equal(rem.kind, "reminder"); assert.equal(rem.remind.owed, 20);
  assert.equal((await fx.sendReminders({ auth: { uid: "adm" }, data: {} })).envelopes, 0);
  put("settings/main", { ...store.get("settings/main"), remind: { envelope: false } });
  await failsWith(() => fx.sendReminders({ auth: { uid: "adm" }, data: {} }), "failed-precondition");
  put("settings/main", { ...store.get("settings/main"), remind: { envelope: false, webhook: true } });
  put("secrets/remindhook", { url: "https://bridge.example.com/hook", token: "tok" });
  const calls = []; global.fetch = async (url, o) => { calls.push({ url, o }); return { ok: true, status: 200 }; };
  r = await fx.sendReminders({ auth: { uid: "adm" }, data: {} });
  assert.equal(r.hooks, 1, JSON.stringify(r)); // only m2 owes AND has a phone (m1 paid, m3 has no phone)
  const body = calls[0].o.body, sig = crypto.createHmac("sha256", "tok").update(body).digest("hex");
  assert.equal(calls[0].url, "https://bridge.example.com/hook"); assert.equal(calls[0].o.headers["X-Iskudan-Signature"], "sha256=" + sig); assert.equal(calls[0].o.redirect, "error");
  assert.equal(JSON.parse(body).phone, "+252615999888");
  assert.equal([...store.values()].some((d) => d.channel === "webhook" && d.phone === "•••9888" && d.status === "sent"), true);
  // an admin-supplied private/IP webhook is never called
  put("secrets/remindhook", { url: "https://127.0.0.1/x", token: "t" }); calls.length = 0;
  await failsWith(() => fx.sendReminders({ auth: { uid: "adm" }, data: {} }), "failed-precondition"); assert.equal(calls.length, 0);
  // registrar edit-request alerts
  put("editRequests/e1", { status: "pending", requested_by_user_id: "reg", requested_by_name: "Reg", reason: "typo" });
  await fx.onEditRequestWritten(ev("e1", null, store.get("editRequests/e1")));
  assert.equal(store.get("inbox/alt_e1_adm").kind, "alert"); assert.equal(store.has("inbox/alt_e1_u1"), false);
  await fx.onEditRequestWritten(ev("e1", { status: "pending" }, { ...store.get("editRequests/e1"), status: "approved" }));
  assert.equal(store.get("inbox/alt_e1_res").uid, "reg");
  await failsWith(() => fx.sendReminders({ auth: { uid: "u1" }, data: {} }), "permission-denied");
  console.log("function tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
