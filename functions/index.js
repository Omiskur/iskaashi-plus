"use strict";
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const crypto = require("crypto");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");
const { purchase } = require("./waafi");
const { sendSms, validateSms } = require("./sms");
const { canPrintOthers, buildLedger, isDate, statementFor, receiptCopy, RECEIPT_CODE, validateWebhookUrl, maskName, roundMoney, normPhone, normRole, userRoles, userHasRole, hasPerm, mask, amount, planReminders, DUES, WALLETS, PROVIDERS, providerOf, PUBLIC_PAYMENT_CATEGORIES } = require("./lib");
const gateway = require("./gateway");

admin.initializeApp();
const db = admin.firestore(), FV = FieldValue;
setGlobalOptions({ region: "europe-west1", maxInstances: 10 });
const TZ = "Africa/Mogadishu";
// Firestore triggers must run in the same location as the database. Set FIRESTORE_REGION in functions/.env if yours is elsewhere.
const FS_REGION = process.env.FIRESTORE_REGION || "europe-west1";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const denied = () => new HttpsError("permission-denied", "Ogolaansho uma haysatid.");

async function who(req) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Marka hore gal.");
  const s = await db.doc(`users/${req.auth.uid}`).get();
  if (!s.exists) throw denied();
  const data = s.data(), roles = userRoles(data);
  if (data.accountStatus === "suspended" || data.accountStatus === "removed") throw denied();
  return { uid: req.auth.uid, ...data, roles, role: normRole(data.role) || roles[0] || "" };
}
const isTreas = (u) => userHasRole(u, "admin", "treasurer");
const settings = async () => ((await db.doc("settings/main").get()).data() || {});
// Wallets a payer may be charged automatically: WaafiPay wallets (shared config) plus each own-API provider set to "auto".
function autoWallets(pay) {
  const w = (Array.isArray(pay.wallets) ? pay.wallets : WALLETS).filter((x) => WALLETS.includes(x));
  for (const p of PROVIDERS.slice(1)) if (pay.providers?.[p.id]?.on && pay.providers[p.id].mode === "auto") w.push(...p.wallets);
  return w;
}
const secret = async (n) => (await db.doc(`secrets/${n}`).get()).data() || null;

async function limit(key, max) { // simple hourly rate limit
  const ref = db.doc(`ratelimits/${key}_${Math.floor(Date.now() / 3600e3)}`);
  return db.runTransaction(async (t) => {
    const s = await t.get(ref), n = (s.exists ? s.data().n : 0) + 1;
    if (n > max) return false;
    t.set(ref, { n, exp: Date.now() + 7200e3 });
    return true;
  });
}

const OPTS = { enforceAppCheck: process.env.ENFORCE_APP_CHECK === "true" }; // set after App Check is configured (see README)

const CHAT_ROLES = ["member", "admin", "treasurer", "secretary", "membership_coordinator", "collector", "auditor", "adder", "expense_recorder", "communications_officer", "registrar", "viewer"];
const CHAT_FILE_MAX = 10 * 1024 * 1024;
const CHAT_WALLPAPER_MAX = 2 * 1024 * 1024;
const CHAT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const CHAT_WALLPAPER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const CHAT_AUDIO_TYPES = ["audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg", "audio/wav", "audio/x-wav", "audio/x-m4a", "audio/aac"];
const chatFileKind = (contentType) => CHAT_IMAGE_TYPES.includes(contentType) ? "image" : CHAT_AUDIO_TYPES.includes(contentType) ? "audio" : contentType === "application/pdf" ? "pdf" : "";
const safeChatFileName = (name) => String(name || "fayl").replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 120) || "fayl";
const CHAT_CORS = ["https://iskaashi-app.web.app", "https://iskaashi-app.firebaseapp.com", "http://localhost:8080", "http://127.0.0.1:8080", "http://127.0.0.1:8765", "http://127.0.0.1:8766"];
const chatHttpStatus = (code) => ({ "unauthenticated": 401, "permission-denied": 403, "invalid-argument": 400, "resource-exhausted": 429, "failed-precondition": 409, "already-exists": 409, "not-found": 404 })[code] || 500;
async function chatHttpUser(req) {
  const token = /^Bearer (.+)$/i.exec(String(req.get("authorization") || ""))?.[1];
  if (!token) throw new HttpsError("unauthenticated", "Marka hore gal.");
  let decoded;
  try { decoded = await admin.auth().verifyIdToken(token); }
  catch (error) {
    if (["auth/argument-error", "auth/id-token-expired", "auth/invalid-id-token"].includes(error.code)) throw new HttpsError("unauthenticated", "Fadlan mar kale gal.");
    throw error;
  }
  const u = await who({ auth: { uid: decoded.uid } });
  if (!userHasRole(u, ...CHAT_ROLES)) throw denied();
  return u;
}
async function chatHttpAdmin(req) {
  const u = await chatHttpUser(req);
  if (!userHasRole(u, "admin")) throw denied();
  return u;
}
function chatHttpFailure(res, error) {
  if (error instanceof HttpsError) return res.status(chatHttpStatus(error.code)).json({ error: error.message });
  console.error("member chat media request failed", error.message);
  return res.status(500).json({ error: "Faylka lama farsamayn karin. Isku day mar kale." });
}

exports.uploadMemberChatAttachment = onRequest({ ...OPTS, cors: CHAT_CORS }, async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Habka codsiga lama oggola." });
  try {
    const u = await chatHttpUser(req), id = String(req.query.id || ""), name = safeChatFileName(req.query.name);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new HttpsError("invalid-argument", "Fariinta lama aqoonsan.");
    const contentType = String(req.get("content-type") || "").split(";")[0].toLowerCase(), kind = chatFileKind(contentType);
    const body = req.rawBody, size = body?.length || 0;
    if (!kind || !Buffer.isBuffer(body) || !size || size > CHAT_FILE_MAX) throw new HttpsError("invalid-argument", "Nooca faylka lama oggola ama cabbirkiisu wuu ka weyn yahay 10 MB.");
    if (!(await limit(`memberchat_upload_${u.uid}`, 20))) throw new HttpsError("resource-exhausted", "Lifaaqyo badan ayaa la diray. Isku day saacad kadib.");
    const path = `memberChat/${u.uid}/${id}`, file = admin.storage().bucket().file(path), [exists] = await file.exists();
    if (exists) throw new HttpsError("already-exists", "Lifaaqa fariintan horay ayaa loo diray.");
    await file.save(body, { resumable: false, metadata: { contentType, cacheControl: "private, no-store", metadata: { ownerUid: u.uid, messageId: id, originalName: name } } });
    return res.status(200).json({ path, name, contentType, size, kind });
  } catch (error) { return chatHttpFailure(res, error); }
});

exports.uploadChatWallpaper = onRequest({ ...OPTS, cors: CHAT_CORS }, async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Habka codsiga lama oggola." });
  try {
    const u = await chatHttpAdmin(req), id = String(req.query.id || "");
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new HttpsError("invalid-argument", "Sawirka lama aqoonsan.");
    const contentType = String(req.get("content-type") || "").split(";")[0].toLowerCase();
    const body = req.rawBody, size = body?.length || 0;
    if (!CHAT_WALLPAPER_TYPES.includes(contentType) || !Buffer.isBuffer(body) || !size || size > CHAT_WALLPAPER_MAX) {
      throw new HttpsError("invalid-argument", "Dooro sawir PNG, JPEG ama WebP oo aan ka weynayn 2 MB.");
    }
    if (!(await limit(`chatwallpaper_upload_${u.uid}`, 10))) throw new HttpsError("resource-exhausted", "Sawirro badan ayaa la geliyay. Isku day saacad kadib.");
    const path = `chatWallpapers/${u.uid}/${id}`, file = admin.storage().bucket().file(path), [exists] = await file.exists();
    if (exists) throw new HttpsError("already-exists", "Sawirkan horay ayaa loo geliyay.");
    const name = safeChatFileName(req.query.name);
    await file.save(body, { resumable: false, metadata: { contentType, cacheControl: "private, no-store", metadata: { kind: "chat-wallpaper", ownerUid: u.uid, wallpaperId: id, originalName: name } } });
    return res.status(200).json({ path, name, contentType, size });
  } catch (error) { return chatHttpFailure(res, error); }
});

exports.downloadChatWallpaper = onRequest({ ...OPTS, cors: CHAT_CORS }, async (req, res) => {
  if (req.method !== "GET") return res.status(405).json({ error: "Habka codsiga lama oggola." });
  try {
    await chatHttpUser(req);
    const path = String(req.query.path || ""), match = /^chatWallpapers\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/.exec(path);
    if (!match) throw new HttpsError("invalid-argument", "Sawirka lama aqoonsan.");
    const config = await settings(), wallpaper = config.chatWallpaper;
    if (config.chatBackground !== "custom" || wallpaper?.path !== path) throw new HttpsError("not-found", "Sawirka sheekaysiga lama helin.");
    const file = admin.storage().bucket().file(path);
    let metadata;
    try { [metadata] = await file.getMetadata(); }
    catch (error) {
      if (error.code === 404 || error.code === "storage/object-not-found") throw new HttpsError("not-found", "Sawirka sheekaysiga lama helin.");
      throw error;
    }
    const contentType = String(metadata.contentType || "").split(";")[0].toLowerCase(), size = Number(metadata.size);
    if (!CHAT_WALLPAPER_TYPES.includes(contentType) || size <= 0 || size > CHAT_WALLPAPER_MAX ||
      metadata.metadata?.kind !== "chat-wallpaper" || metadata.metadata?.ownerUid !== match[1] || metadata.metadata?.wallpaperId !== match[2]) {
      throw new HttpsError("failed-precondition", "Sawirka sheekaysiga lama xaqiijin karo.");
    }
    res.set("Content-Type", contentType).set("X-Content-Type-Options", "nosniff")
      .set("Content-Security-Policy", "default-src 'none'; sandbox")
      .set("Cache-Control", "private, no-store")
      .set("Content-Disposition", "inline");
    file.createReadStream().on("error", (error) => {
      if (!res.headersSent) chatHttpFailure(res, error);
      else res.end();
    }).pipe(res);
  } catch (error) { return chatHttpFailure(res, error); }
});

exports.deleteChatWallpaper = onCall(OPTS, async (req) => {
  const u = await who(req), path = String(req.data?.path || "");
  if (!userHasRole(u, "admin")) throw denied();
  const match = /^chatWallpapers\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/.exec(path);
  if (!match) throw new HttpsError("invalid-argument", "Sawirka lama aqoonsan.");
  if ((await settings()).chatWallpaper?.path === path) throw new HttpsError("failed-precondition", "Sawirka hadda la isticmaalayo lama tirtiri karo.");
  const file = admin.storage().bucket().file(path);
  try {
    const [metadata] = await file.getMetadata();
    if (metadata.metadata?.kind !== "chat-wallpaper" || metadata.metadata?.ownerUid !== match[1] || metadata.metadata?.wallpaperId !== match[2]) throw denied();
    await file.delete();
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if (error.code !== 404 && error.code !== "storage/object-not-found") throw error;
  }
  return { ok: true };
});

exports.sendMemberChat = onCall(OPTS, async (req) => {
  const u = await who(req);
  if (!userHasRole(u, ...CHAT_ROLES)) throw denied();
  const text = String(req.data?.text || "").trim();
  const name = String(u.name || "").trim().slice(0, 100);
  const supplied = req.data?.attachment;
  const id = String(req.data?.id || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || (!text && !supplied) || text.length > 1000) {
    throw new HttpsError("invalid-argument", "Fariin qoraal ama lifaaq ah ayaa loo baahan yahay; qoraalku ugu badnaan waa 1,000 xaraf.");
  }
  if (!name) throw new HttpsError("failed-precondition", "Akoonkaaga magac kama diiwaangashana.");
  let attachment = null;
  if (supplied) {
    const path = `memberChat/${u.uid}/${id}`;
    if (supplied.path !== path) throw denied();
    let metadata;
    try { [metadata] = await admin.storage().bucket().file(path).getMetadata(); }
    catch (error) {
      if (error.code === 404 || error.code === "storage/object-not-found") throw new HttpsError("failed-precondition", "Lifaaqa lama helin. Mar kale ku lifaaq.");
      throw error;
    }
    const contentType = String(metadata.contentType || "").split(";")[0].toLowerCase(), size = Number(metadata.size);
    const custom = metadata.metadata || {}, kind = chatFileKind(contentType);
    if (!kind || size <= 0 || size > CHAT_FILE_MAX || custom.ownerUid !== u.uid || custom.messageId !== id || !custom.originalName) throw denied();
    attachment = { path, name: safeChatFileName(custom.originalName), contentType, size, kind };
  }
  const now = Date.now(), hour = Math.floor(now / 3600e3);
  const rate = db.doc(`ratelimits/memberchat_${u.uid}_${hour}`);
  const cooldown = db.doc(`ratelimits/memberchat_cooldown_${u.uid}`), message = db.doc(`memberChat/${id}`);
  await db.runTransaction(async (t) => {
    const [existing, previous, sent] = await Promise.all([t.get(message), t.get(cooldown), t.get(rate)]);
    if (existing.exists) {
      const saved = existing.data();
      if (saved.uid === u.uid && saved.text === text && (saved.attachment?.path || "") === (attachment?.path || "")) return;
      throw new HttpsError("already-exists", "Fariintan lama diri karo mar kale.");
    }
    const count = (sent.exists ? Number(sent.data().n || 0) : 0) + 1;
    if (count > 120) throw new HttpsError("resource-exhausted", "Fariimo badan ayaa la diray. Isku day saacad kadib.");
    const lastSentAt = previous.exists ? Number(previous.data().lastSentAt || 0) : 0;
    if (now - lastSentAt < 1500) throw new HttpsError("resource-exhausted", "Sug ilbiriqsi yar ka hor fariinta xigta.");
    t.set(rate, { n: count, exp: now + 7200e3 });
    t.set(cooldown, { lastSentAt: now, exp: now + 60_000 });
    t.create(message, { uid: u.uid, name, text, ...(attachment ? { attachment } : {}), createdAt: FV.serverTimestamp() });
  });
  return { ok: true, id: message.id };
});

exports.discardMemberChatAttachment = onCall(OPTS, async (req) => {
  const u = await who(req);
  if (!userHasRole(u, ...CHAT_ROLES)) throw denied();
  const id = String(req.data?.id || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new HttpsError("invalid-argument", "Lifaaqa lama aqoonsan.");
  const path = `memberChat/${u.uid}/${id}`, message = await db.doc(`memberChat/${id}`).get();
  if (message.exists) {
    const saved = message.data();
    if (saved.uid !== u.uid) throw denied();
    if (saved.deleted !== true && saved.attachment?.path === path) return { ok: true, retained: true };
    if (saved.deleted !== true) throw new HttpsError("already-exists", "Fariin ayaa horay u adeegsanaysa lifaaqan.");
  }
  try { await admin.storage().bucket().file(path).delete(); }
  catch (error) {
    if (error.code !== 404 && error.code !== "storage/object-not-found") throw error;
  }
  return { ok: true, retained: false };
});

exports.deleteMemberChatMessage = onCall(OPTS, async (req) => {
  const u = await who(req);
  if (!userHasRole(u, ...CHAT_ROLES)) throw denied();
  const id = String(req.data?.id || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new HttpsError("invalid-argument", "Fariinta lama aqoonsan.");
  const ref = db.doc(`memberChat/${id}`), snapshot = await ref.get();
  if (!snapshot.exists || snapshot.data().deleted === true) return { ok: true };
  const message = snapshot.data();
  if (message.uid !== u.uid && !userHasRole(u, "admin")) throw denied();
  if (message.attachment?.path) {
    const match = /^memberChat\/([^/]+)\/([A-Za-z0-9_-]+)$/.exec(message.attachment.path);
    if (!match || match[1] !== message.uid) throw new HttpsError("failed-precondition", "Lifaaqa fariinta lama xaqiijin karo.");
    try { await admin.storage().bucket().file(message.attachment.path).delete(); }
    catch (error) {
      if (error.code !== 404 && error.code !== "storage/object-not-found") throw error;
    }
  }
  await ref.update({ deleted: true, deletedAt: FV.serverTimestamp() });
  return { ok: true };
});

exports.downloadMemberChatAttachment = onRequest({ ...OPTS, cors: CHAT_CORS }, async (req, res) => {
  if (req.method !== "GET") return res.status(405).json({ error: "Habka codsiga lama oggola." });
  try {
    const u = await chatHttpUser(req), id = String(req.query.id || "");
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new HttpsError("invalid-argument", "Fariinta lama aqoonsan.");
    const snapshot = await db.doc(`memberChat/${id}`).get();
    if (!snapshot.exists || snapshot.data().deleted === true || !snapshot.data().attachment?.path) {
      throw new HttpsError("not-found", "Lifaaqa lama helin.");
    }
    const message = snapshot.data(), { attachment } = message;
    if (attachment.path !== `memberChat/${message.uid}/${id}`) throw new HttpsError("failed-precondition", "Lifaaqa fariinta lama xaqiijin karo.");
    const file = admin.storage().bucket().file(attachment.path);
    res.set("Content-Type", attachment.contentType).set("X-Content-Type-Options", "nosniff")
      .set("Cache-Control", "private, no-store")
      .set("Content-Disposition", `${attachment.kind === "pdf" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(attachment.name)}`);
    file.createReadStream().on("error", (error) => {
      if (!res.headersSent) chatHttpFailure(res, error);
      else res.end();
    }).pipe(res);
  } catch (error) { return chatHttpFailure(res, error); }
});

// The income entry for an approved payment. Its id is the payment reference, so it can only ever exist once (idempotent).
const incomeDoc = (ref, p, txnId) => ({ type: "in", date: p.date || today(), party: p.memberId || "public", cat: p.cat, amt: p.amount, note: String(p.desc || "").slice(0, 80), ev: p.ev || "", rel: "", location: String(p.location || "").slice(0, 120), by: p.by || "public", byName: p.byName || "Dadweyne", donor: p.donor || "", via: p.method === "manual" ? "manual" : "waafipay", ref, txnId: txnId || "", at: FV.serverTimestamp() });
async function createIncome(ref, p, txnId) {
  try { await db.doc(`tx/${ref}`).create(incomeDoc(ref, p, txnId)); } catch (e) { if (e.code !== 6 && !/ALREADY_EXISTS/.test(String(e.message))) throw e; }
}
// Keep the public summary in step with an approved payment (the public page cannot read private collections).
async function bumpSummary(amt, ev) {
  try {
    const ref = db.doc("pub/summary");
    await db.runTransaction(async (t) => {
      const s = await t.get(ref);
      if (!s.exists || !s.data().on) return;
      const S = s.data();
      if (S.showBalance) { S.income = (S.income || 0) + amt; S.balance = (S.balance || 0) + amt; }
      (S.campaigns || []).forEach((c) => { if (ev && c.name === ev) { c.collected += amt; c.donors = (c.donors || 0) + 1; } });
      S.at = new Date().toISOString();
      t.set(ref, S);
    });
  } catch (e) { console.warn("bumpSummary failed", e.message); }
}

// Core: ask the wallet for the money, and only if approved record the income. A timeout or network error is NOT treated as
// "failed" (the customer may still have approved): it is stored as "unknown" so the admin can check WaafiPay and resolve it.
async function charge({ amount: amt, phone, method, walletProvider, memberId, ev, cat, donor, by, byName, desc, location, cfg }) {
  const pay = cfg.pay || {};
  const prov = method === "bank" ? PROVIDERS[0] : providerOf(walletProvider), pc = prov && prov.id !== "waafi" ? pay.providers?.[prov.id] : null;
  if (!pay.on || !prov) throw new HttpsError("failed-precondition", "Lacag-bixinta weli lama dejin.");
  if (prov.id !== "waafi" && !(pc?.on && pc.mode === "auto")) throw new HttpsError("failed-precondition", `${prov.name} lama furin.`);
  const sec = await secret(prov.id === "waafi" ? "waafi" : "p_" + prov.id);
  if (!sec) throw new HttpsError("failed-precondition", `${prov.name}: furayaasha weli lama dejin.`);
  if (method === "bank" && !pay.bank) throw new HttpsError("failed-precondition", "Bank lama furin.");
  const ref = ("P" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).toUpperCase();
  const pref = db.doc(`payments/${ref}`);
  const rec = { amount: amt, phone: mask(phone), method, walletProvider: walletProvider || "", memberId: memberId || null, ev: ev || "", donor: donor || "", by: by || "public", byName: byName || donor || "Dadweyne", cat, desc: String(desc).slice(0, 80), location: String(location || "").trim().slice(0, 120), date: today() };
  await pref.set({ ...rec, status: "pending", at: FV.serverTimestamp() });
  let r;
  try { r = prov.id === "waafi" ? await purchase(sec, { phone, amount: amt, ref, desc, method, currency: pay.currency || "USD" }) : await gateway.charge({ ...sec, env: pc.env || "sandbox" }, { phone, amount: amt, ref, desc, currency: pay.currency || "USD" }); } catch (e) { r = { ok: false, unknown: true, msg: `Xiriirka ${prov.name} waa go'ay ama waqtigii wuu dhamaaday` }; }
  await pref.update({ status: r.ok ? "paid" : r.unknown ? "unknown" : "failed", msg: String(r.msg || "").slice(0, 200), txnId: r.txnId || null, done: FV.serverTimestamp() });
  if (r.unknown) throw new HttpsError("deadline-exceeded", "Xaaladda lacagta lama hubo. Haddii taleefankaaga lacag laga jaray, la xiriir maamulaha; waa la hubin doonaa.");
  if (!r.ok) throw new HttpsError("aborted", `Lacagta lama dhammaystirin (${String(r.msg || "").slice(0, 80)})`);
  try { await createIncome(ref, rec, r.txnId); }
  catch (e) {
    await pref.update({ status: "paid_unrecorded" }).catch(() => {});
    throw new HttpsError("internal", "Lacagta waa la helay laakiin si toos ah looma diiwaangelin. Maamuluhu ayaa hubin doona.");
  }
  await bumpSummary(amt, ev);
  await db.collection("log").add({ a: "Lacag-bixin", d: `${amt} · ${prov.name} · ${ref}`, u: byName || donor || "Dadweyne", uid: by || "public", t: FV.serverTimestamp() });
  return { ok: true, ref };
}

// Admin resolves a payment whose outcome was unknown or whose entry was not written, after checking the WaafiPay dashboard.
exports.resolvePayment = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const ref = String(req.data?.ref || ""), action = req.data?.action;
  if (!ref || !["record", "dismiss"].includes(action)) throw new HttpsError("invalid-argument", "Codsiga waa khalad.");
  const pr = db.doc(`payments/${ref}`), s = await pr.get();
  if (!s.exists) throw new HttpsError("not-found", "Lacag-bixinta lama helin.");
  const p = s.data();
  if (!["unknown", "paid_unrecorded", "awaiting_verification"].includes(p.status)) throw new HttpsError("failed-precondition", "Lacag-bixintan horay ayaa loo xalliyay.");
  if (action === "record") {
    await createIncome(ref, p, p.txnId);
    await pr.update({ status: "paid", resolvedBy: u.name, done: FV.serverTimestamp() });
    await bumpSummary(p.amount, p.ev);
  } else await pr.update({ status: "failed", msg: "Maamule ayaa xaqiijiyay inaan la helin", resolvedBy: u.name, done: FV.serverTimestamp() });
  if (p.status === "awaiting_verification" && p.by && p.by !== "public") {
    const approved = action === "record";
    await createOnce(db.doc(`inbox/pay_${ref}_${p.by}`), {
      ...inboxBase(p.by, p.memberId, "alert"),
      title: approved ? "Lacagtaada waa la xaqiijiyay" : "Lacagtaada lama xaqiijin",
      body: `${p.amount} · ${p.walletProvider || "Manual"} · Ref ${p.txnId || ref}`.slice(0, 200),
    });
  }
  await db.collection("log").add({ a: "Lacag-bixin la xalliyay", d: `${ref}: ${action}`, u: u.name, uid: u.uid, t: FV.serverTimestamp() });
  return { ok: true };
});

// Member pays their own dues / Qaaraan ("pay" permission) or a collector requests it from a member's wallet ("collect" permission).
exports.payRequest = onCall({ timeoutSeconds: 90, ...OPTS }, async (req) => {
  const u = await who(req), d = req.data || {}, cfg = await settings(), pay = cfg.pay || {};
  const mode = d.mode === "collect" ? "collect" : "pay";
  if (!hasPerm(u, mode)) throw denied();
  const amt = amount(d.amount, pay.min || 0.5, pay.maxMember || 5000);
  const phone = normPhone(d.phone);
  if (!amt) throw new HttpsError("invalid-argument", "Lacagta waa khalad.");
  if (!phone) throw new HttpsError("invalid-argument", "Lambarka taleefanka waa khalad.");
  const method = d.method === "bank" ? "bank" : "wallet";
  const wallets = autoWallets(pay);
  const walletProvider = String(d.walletProvider || "");
  if (method === "wallet" && !wallets.includes(walletProvider)) throw new HttpsError("failed-precondition", "Dooro wallet uu maamuluhu oggolaaday.");
  const memberId = mode === "pay" ? u.memberId : String(d.memberId || "");
  const m = memberId ? await db.doc(`members/${memberId}`).get() : null;
  if (!m?.exists) throw new HttpsError("failed-precondition", mode === "pay" ? "Akoonkaaga weli lama xiriirin xubin." : "Xubinta lama helin.");
  if ((m.data().membershipStatus || "active") !== "active") throw new HttpsError("failed-precondition", "Xubinnimada waa la hakiyay ama waa laga qaaday.");
  const categories = Array.isArray(pay.categories) ? pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : PUBLIC_PAYMENT_CATEGORIES;
  const legacyEvent = d.purpose === "event", cat = String(d.category || "").trim() || (legacyEvent ? "Qaaraan" : DUES);
  const ev = String(d.ev || "").trim().slice(0, 80);
  if (cat !== DUES && !categories.includes(cat)) throw new HttpsError("invalid-argument", "Dooro nooc lacag-bixin oo la oggolaaday.");
  if (legacyEvent && !ev) throw new HttpsError("invalid-argument", "Dooro Qaaraanka.");
  if (!(await limit("m_" + phone, 10))) throw new HttpsError("resource-exhausted", "Isku day mar dambe.");
  return charge({ amount: amt, phone, method, walletProvider, memberId, ev, cat, by: u.uid, byName: u.name, desc: `${cat} · ${cfg.org || "Iskudan"} - ${m.data().name}`, location: String(d.location || "").trim().slice(0, 120), cfg });
});

// Public donation: no login. Income only, to the treasury, optionally to a published campaign. There is no payout function anywhere.
exports.donate = onCall({ timeoutSeconds: 90, ...OPTS }, async (req) => {
  const d = req.data || {}, cfg = await settings(), pay = cfg.pay || {};
  if (!pay.on || !pay.public) throw new HttpsError("failed-precondition", "Gacan-geysiga dadweynaha lama furin.");
  const amt = amount(d.amount, pay.min || 1, pay.maxPublic || 500), phone = normPhone(d.phone);
  if (!amt) throw new HttpsError("invalid-argument", "Lacagta waa khalad.");
  if (!phone) throw new HttpsError("invalid-argument", "Lambarka taleefanka waa khalad.");
  const wallets = autoWallets(pay);
  const walletProvider = String(d.walletProvider || "");
  if (!wallets.includes(walletProvider)) throw new HttpsError("failed-precondition", "Dooro wallet uu maamuluhu oggolaaday.");
  const categories = Array.isArray(pay.categories) ? pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : PUBLIC_PAYMENT_CATEGORIES;
  const ev = String(d.ev || "").trim(), cat = String(d.category || "").trim() || (ev ? "Qaaraan" : "Deeq");
  if (!categories.includes(cat)) throw new HttpsError("invalid-argument", "Dooro nooc lacag-bixin oo la oggolaaday.");
  if (ev && !categories.includes(ev) && !cfg.pub?.campaigns?.[ev]?.on) throw new HttpsError("invalid-argument", "Mashruuca/ujeeddadaas lama heli karo.");
  const ip = String(req.rawRequest?.ip || "x").replace(/[^\w]/g, "_");
  if (!(await limit("dg", 60)) || !(await limit("dp_" + phone, 3)) || !(await limit("di_" + ip, 12))) throw new HttpsError("resource-exhausted", "Isku day mar dambe.");
  const donor = String(d.name || "").trim().slice(0, 60);
  return charge({ amount: amt, phone, method: "wallet", walletProvider, memberId: null, ev, cat, donor, desc: `${cat} · ${cfg.org || ""}`, cfg });
});

// Manual mode (any own-API provider set to "Gacan"): the payer sends money to the admin's account and submits the Transaction ID.
// Nothing is recorded as income until an admin verifies it with the wallet statement and resolves it (resolvePayment > record).
exports.manualClaim = onCall({ timeoutSeconds: 30, ...OPTS }, async (req) => {
  const d = req.data || {}, cfg = await settings(), pay = cfg.pay || {};
  const w = String(d.walletProvider || "").trim(), prov = providerOf(w), configuredManual = pay.manualWallets?.[w], legacyManual = prov && prov.id !== "waafi" ? pay.providers?.[prov.id] : null;
  const account = configuredManual?.on && typeof configuredManual.account === "string" && configuredManual.account.trim()
    ? configuredManual.account.trim()
    : legacyManual?.on && legacyManual.mode === "manual" && legacyManual.account ? String(legacyManual.account).trim() : "";
  if (!pay.on || !prov || !account) throw new HttpsError("failed-precondition", "Habkan lacag-bixinta gacanta lama furin.");
  const u = req.auth ? await who(req) : null;
  if (u && userHasRole(u, "pending")) throw denied();
  const member = u && hasPerm(u, "pay") && u.memberId ? u : null;
  if (!member && !pay.public) throw new HttpsError("failed-precondition", "Gacan-geysiga dadweynaha lama furin.");
  if (member) {
    const linkedMember = await db.doc(`members/${member.memberId}`).get();
    if (!linkedMember.exists) throw new HttpsError("failed-precondition", "Xubinta akoonkaaga ku xiran lama helin.");
    if ((linkedMember.data().membershipStatus || "active") !== "active") throw new HttpsError("failed-precondition", "Xubinnimada waa la hakiyay ama waa laga qaaday.");
  }
  const amt = amount(d.amount, pay.min || 1, member ? pay.maxMember || 5000 : pay.maxPublic || 500), phone = normPhone(d.phone);
  const txn = String(d.txnId || "").trim().replace(/\s+/g, " ").slice(0, 40), txnKey = txn.toLocaleUpperCase("en-US");
  if (!amt) throw new HttpsError("invalid-argument", "Lacagta waa khalad.");
  if (!phone) throw new HttpsError("invalid-argument", "Lambarka taleefanka waa khalad.");
  if (txn.length < 4) throw new HttpsError("invalid-argument", "Geli Transaction ID sax ah.");
  const categories = Array.isArray(pay.categories) ? pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : PUBLIC_PAYMENT_CATEGORIES;
  const ev = String(d.ev || "").trim().slice(0, 80), cat = String(d.category || "").trim() || (ev ? "Qaaraan" : "Deeq");
  if (cat !== DUES && !categories.includes(cat)) throw new HttpsError("invalid-argument", "Dooro nooc lacag-bixin oo la oggolaaday.");
  if (cat === DUES && !member) throw new HttpsError("invalid-argument", "Lacagta xubinnimada waxaa bixin kara xubin gal ah.");
  if (!member && ev && !categories.includes(ev) && !cfg.pub?.campaigns?.[ev]?.on) throw new HttpsError("invalid-argument", "Mashruuca/ujeeddadaas lama heli karo.");
  const ip = String(req.rawRequest?.ip || "x").replace(/[^\w]/g, "_");
  if (!(await limit("mg", 60)) || !(await limit("mp_" + phone, 5)) || !(await limit("mi_" + ip, 12))) throw new HttpsError("resource-exhausted", "Isku day mar dambe.");
  const ref = ("M" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).toUpperCase(), donor = String(d.name || "").trim().slice(0, 60);
  const record = { amount: amt, phone: mask(phone), method: "manual", walletProvider: w, memberId: member?.memberId || null, ev, donor, by: u?.uid || "public", byName: u?.name || donor || "Dadweyne", cat, desc: `${cat} · ${cfg.org || "Iskudan"}`.slice(0, 80), location: "", date: today(), status: "awaiting_verification", txnId: txn, msg: "Sugaya xaqiijin maamule", at: FV.serverTimestamp() };
  const refKey = crypto.createHash("sha256").update(`${w}:${txnKey}`).digest("hex");
  try {
    await db.runTransaction(async (t) => {
      const uniqueRef = db.doc(`paymentReferences/${refKey}`);
      if ((await t.get(uniqueRef)).exists) throw new HttpsError("already-exists", "Reference-kan horey ayaa loo diray habkan.");
      t.create(uniqueRef, { paymentId: ref, walletProvider: w, txnId: txn, by: record.by, at: FV.serverTimestamp() });
      t.create(db.doc(`payments/${ref}`), record);
    });
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError("internal", "Codsiga lacag-bixinta lama kaydin. Isku day mar kale.");
  }
  await db.collection("log").add({ a: "Lacag gacan (sugaya)", d: `${amt} · ${w} · ${ref}`, u: u?.name || donor || "Dadweyne", uid: u?.uid || "public", t: FV.serverTimestamp() });
  return { ok: true, ref, pending: true };
});

// Admin stores gateway/SMS credentials. Secrets are write-only: they are never sent back to any client.
exports.saveSecrets = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const name = req.data?.name;
  if (!["waafi", "sms", "remindhook", ...PROVIDERS.slice(1).map((p) => "p_" + p.id)].includes(name)) throw new HttpsError("invalid-argument", "Magac khalad ah.");
  const ref = db.doc(`secrets/${name}`), next = { ...((await ref.get()).data() || {}) };
  for (const [k, v] of Object.entries(req.data.data || {})) if (typeof v === "string" && v.trim()) next[k] = v.trim().slice(0, 2000);
  for (const k of ["endpoint", "url", "sandboxUrl"]) if (next[k] && !/^https:\/\//.test(next[k])) throw new HttpsError("invalid-argument", "Endpoint waa inuu ahaadaa https.");
  if (name === "remindhook") { const bad = validateWebhookUrl(next.url); if (bad) throw new HttpsError("invalid-argument", bad); }
  await ref.set(next);
  await db.collection("log").add({ a: "Furayaal", d: name, u: u.name, uid: u.uid, t: FV.serverTimestamp() });
  return { ok: true };
});
// Admin sets a new password for a member who forgot theirs (members sign in with phone + password, so there is no e-mail reset).
exports.resetPassword = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const uid = String(req.data?.uid || ""), pw = String(req.data?.password || "");
  if (!uid || pw.length < 8) throw new HttpsError("invalid-argument", "Erayga sirta waa ugu yaraan 8 xaraf.");
  await admin.auth().updateUser(uid, { password: pw });
  await db.collection("log").add({ a: "Eray sir", d: `la dejiyay: ${uid}`, u: u.name, uid: u.uid, t: FV.serverTimestamp() });
  return { ok: true };
});
exports.createMemberAccount = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const name = String(req.data?.name || "").trim().slice(0, 80);
  const phone = normPhone(req.data?.phone);
  const password = String(req.data?.password || "");
  const memberId = String(req.data?.memberId || "").trim().slice(0, 128);
  if (!name || !phone || password.length < 8 || password.length > 128) {
    throw new HttpsError("invalid-argument", "Geli magac, taleefan sax ah iyo eray sir ah oo ugu yaraan 8 xaraf ah.");
  }
  if (memberId) {
    const member = await db.doc(`members/${memberId}`).get();
    if (!member.exists) throw new HttpsError("not-found", "Xubinta lala xiriirinayo lama helin.");
    if ((member.data().membershipStatus || "active") !== "active") throw new HttpsError("failed-precondition", "Xubinta lama xiriirin karo akoon firfircoon.");
  }
  const email = `${phone}@phone.iskaashato.app`;
  let created;
  try {
    created = await admin.auth().createUser({ email, password, displayName: name });
  } catch (e) {
    if (e.code === "auth/email-already-exists") throw new HttpsError("already-exists", "Akoon taleefankan wata horay ayuu u jiray.");
    throw e;
  }
  try {
    const batch = db.batch();
    batch.set(db.doc(`users/${created.uid}`), {
      name, phone, email, role: "member", roles: ["member"], memberId,
      accountStatus: "active", created: FV.serverTimestamp(),
    });
    batch.set(db.collection("log").doc(), {
      a: "Akoon xubin cusub", d: `${mask(phone)} · ${memberId || "xubin lama xiriirin"}`,
      u: u.name || "", uid: u.uid, t: FV.serverTimestamp(),
    });
    await batch.commit();
  } catch (e) {
    await admin.auth().deleteUser(created.uid).catch(() => {});
    throw new HttpsError("internal", "Akoonka lama kaydin; isku day mar kale.");
  }
  return { ok: true, uid: created.uid };
});
exports.setAccountStatus = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const uid = String(req.data?.uid || "").trim();
  const status = String(req.data?.status || "");
  if (!uid || !["active", "suspended", "removed"].includes(status)) {
    throw new HttpsError("invalid-argument", "Xaaladda akoonka ama aqoonsigu sax ma aha.");
  }
  if (uid === u.uid) throw new HttpsError("failed-precondition", "Ma hakadin kartid ama ma xiri kartid akoonka aad hadda ku jirto.");
  const ref = db.doc(`users/${uid}`), snapshot = await ref.get();
  if (!snapshot.exists) throw new HttpsError("not-found", "Akoonka lama helin.");
  const patch = {
    accountStatus: status,
    statusChangedAt: FV.serverTimestamp(),
    statusChangedBy: u.uid,
  };
  if (status === "active") patch.applicationStatus = "approved";
  if (status === "removed") {
    patch.role = "member";
    patch.roles = ["member"];
    patch.perms = {};
  }
  await admin.auth().updateUser(uid, { disabled: status !== "active" });
  await ref.set(patch, { merge: true });
  await db.collection("log").add({
    a: status === "suspended" ? "Hakadi akoon" : status === "removed" ? "Xir akoon" : "Dib u fur akoon",
    d: uid, u: u.name || "", uid: u.uid, t: FV.serverTimestamp(),
  });
  return { ok: true, status };
});
exports.secretsStatus = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const [w, s, hk, ...pv] = await Promise.all([secret("waafi"), secret("sms"), secret("remindhook"), ...PROVIDERS.slice(1).map((p) => secret("p_" + p.id))]);
  const cfg = await settings();
  let smsReady = false;
  if (s) {
    try { validateSms(s, cfg.sms?.sender || ""); smsReady = true; }
    catch { smsReady = false; }
  }
  const providers = Object.fromEntries(PROVIDERS.slice(1).map((p, i) => [p.id, pv[i] ? { set: !gateway.validateGateway(pv[i]), env: pv[i].env || "sandbox" } : { set: false }]));
  return { providers, waafi: w ? { set: !!(w.merchantUid && w.apiUserId && w.apiKey), env: w.env || "sandbox" } : null, sms: s ? { set: smsReady, provider: s.provider } : null, hook: { set: !!hk && !validateWebhookUrl(hk.url) } };
});

// ---- Phase 2-4 ---------------------------------------------------------------------------------------------------------
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 12 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
const isExists = (e) => e.code === 6 || /ALREADY_EXISTS/.test(String(e.message));
const createOnce = async (ref, data) => { try { await ref.create(data); return true; } catch (e) { if (isExists(e)) return false; throw e; } };
const siteUrl = (cfg) => String(cfg.siteUrl || process.env.SITE_URL || `https://${process.env.GCLOUD_PROJECT}.web.app`).replace(/\/+$/, "");
// Accounts (login users) linked to a member: the receipt/reminder goes to their envelope.
async function accountsOf(memberId) {
  if (!memberId || memberId === "public") return [];
  return (await db.collection("users").where("memberId", "==", memberId).get()).docs.filter((x) => !userHasRole(x.data(), "pending")).map((x) => x.id);
}
const inboxBase = (uid, memberId, kind) => ({ uid, memberId: memberId || null, kind, createdAt: FV.serverTimestamp(), read: false, readAt: null });

// Digital receipt: one private receipt record (carries the unguessable QR code) + one envelope message per payer account. Idempotent.
async function issueReceipt(txId, t) {
  const cfg = await settings(), cur = cfg.cur || "$", site = siteUrl(cfg), rc = db.doc(`receipts/${txId}`);
  const member = t.party && t.party !== "public" ? (await db.doc(`members/${t.party}`).get()).data() : null;
  let code = newCode();
  if (!(await createOnce(rc, { code, txId, memberId: member ? t.party : null, memberName: member?.name || t.donor || "", org: cfg.org || "Iskudan", cur, amt: roundMoney(t.amt), cat: t.cat || "", ev: t.ev || "", date: t.date || today(), createdAt: FV.serverTimestamp() }))) code = (await rc.get()).data().code;
  const copy = receiptCopy({ tx: t, org: cfg.org, cur });
  for (const uid of await accountsOf(t.party)) {
    await createOnce(db.doc(`inbox/rcpt_${txId}_${uid}`), { ...inboxBase(uid, t.party, "receipt"), title: copy.title, body: copy.body,
      receipt: { code, txId, amt: roundMoney(t.amt), cur, date: t.date || today(), cat: t.cat || "", ev: t.ev || "", org: cfg.org || "Iskudan", url: `${site}/dadweyne/?r=${code}` } });
  }
}
// Sum of membership dues per member for the current period (shared by the ledger and the reminder job).
async function duesPaid(cfg) {
  const ts = await db.collection("tx").where("type", "==", "in").get(), paid = {};
  ts.docs.forEach((x) => { const t = x.data(); if (t.cat === DUES && (!cfg.pStart || t.date >= cfg.pStart)) paid[t.party] = (paid[t.party] || 0) + t.amt; });
  return paid;
}
// Public Bixiyay / Aan Bixin ledger. Masking happens here so the public document never holds the hidden values.
async function rebuildLedger({ force = false } = {}) {
  const cfg = await settings(), ref = db.doc("pub/ledger");
  if (!cfg.pub?.ledgerOn) {
    if (force || (await ref.get()).data()?.on) await ref.set({ on: false, at: new Date().toISOString() });
    return { on: false };
  }
  const [ms, cs, paid] = await Promise.all([db.collection("members").get(), db.collection("contacts").get(), duesPaid(cfg)]);
  const led = buildLedger({ cfg, members: ms.docs.map((x) => ({ id: x.id, ...x.data() })), tel: Object.fromEntries(cs.docs.map((x) => [x.id, x.data().tel])), paid });
  await ref.set(led);
  return { on: true, rows: led.rows.length };
}
// Every income entry, however it was created (wallet, manual, registrar, admin): issue the receipt, then keep the public ledger current.
exports.onTxWritten = onDocumentWritten({ document: "tx/{id}", region: FS_REGION }, async (event) => {
  const before = event.data?.before, after = event.data?.after;
  const b = before?.exists ? before.data() : null, a = after?.exists ? after.data() : null;
  try { if (!b && a && a.type === "in") await issueReceipt(event.params.id, a); } catch (e) { console.warn("receipt failed", event.params.id, e.message); }
  try { if ((a || b)?.type === "in") await rebuildLedger(); } catch (e) { console.warn("ledger failed", e.message); }
});
// System alerts in the bell: a new edit request alerts the admins; a decision alerts the registrar who asked.
exports.onEditRequestWritten = onDocumentWritten({ document: "editRequests/{id}", region: FS_REGION }, async (event) => {
  const before = event.data?.before, after = event.data?.after, id = event.params.id;
  const b = before?.exists ? before.data() : null, a = after?.exists ? after.data() : null;
  if (!a) return;
  try {
    if (!b && a.status === "pending") {
      const users = (await db.collection("users").get()).docs.filter((x) => userHasRole(x.data(), "admin"));
      for (const u of users) await createOnce(db.doc(`inbox/alt_${id}_${u.id}`), { ...inboxBase(u.id, null, "alert"), title: "Codsi sixitaan cusub", body: `${a.requested_by_name || "Diiwaangeliye"}: ${String(a.reason || "").slice(0, 120)}` });
    } else if (b?.status === "pending" && ["approved", "rejected"].includes(a.status) && a.requested_by_user_id) {
      await createOnce(db.doc(`inbox/alt_${id}_res`), { ...inboxBase(a.requested_by_user_id, null, "alert"), title: a.status === "approved" ? "Codsigaaga waa la ogolaaday" : "Codsigaaga waa la diiday", body: String(a.reason || "").slice(0, 120) });
    }
  } catch (e) { console.warn("alert failed", e.message); }
});

// Anyone holding the receipt (QR) can check it; only masked, minimal facts come back. Reflects later edits/cancellations of the entry.
exports.verifyReceipt = onCall(OPTS, async (req) => {
  const code = String(req.data?.code || "").trim().toUpperCase();
  if (!RECEIPT_CODE.test(code)) throw new HttpsError("invalid-argument", "Koodhka rasiidka waa khalad.");
  const ip = String(req.rawRequest?.ip || "x").replace(/[^\w]/g, "_");
  if (!(await limit("vg", 600)) || !(await limit("vi_" + ip, 40))) throw new HttpsError("resource-exhausted", "Isku day mar dambe.");
  const q = await db.collection("receipts").where("code", "==", code).limit(1).get();
  if (q.empty) return { valid: false };
  const r = q.docs[0].data(), tx = await db.doc(`tx/${r.txId}`).get();
  if (!tx.exists) return { valid: false, reason: "cancelled" };
  const t = tx.data();
  return { valid: true, org: r.org, cur: r.cur, amount: t.amt, amended: roundMoney(t.amt) !== r.amt, date: t.date, cat: t.cat || "", ev: t.ev || "", name: maskName(r.memberName), ref: r.txId.slice(-6).toUpperCase() };
});

// "My Statement": the server only ever returns the caller's own member record, unless they hold can_print_others (or are admin/treasurer).
exports.getStatement = onCall(async (req) => {
  const u = await who(req), d = req.data || {};
  if (userHasRole(u, "pending")) throw denied();
  const memberId = String(d.memberId || u.memberId || "");
  if (!memberId) throw new HttpsError("failed-precondition", "Akoonkaaga xubin looma xirin. La xiriir maamulaha.");
  if (memberId !== u.memberId && !canPrintOthers(u)) throw denied();
  const from = d.from ? String(d.from) : "", to = d.to ? String(d.to) : "";
  if ((from && !isDate(from)) || (to && !isDate(to))) throw new HttpsError("invalid-argument", "Taariikhda waa khalad.");
  const [cfg, mem, txs] = await Promise.all([settings(), db.doc(`members/${memberId}`).get(), db.collection("tx").where("party", "==", memberId).get()]);
  if (!mem.exists) throw new HttpsError("not-found", "Xubinta lama helin.");
  const all = txs.docs.map((x) => ({ id: x.id, ...x.data() })), st = statementFor({ tx: all, memberId, from, to });
  const paidDues = roundMoney(all.filter((t) => t.type === "in" && t.cat === DUES && (!cfg.pStart || t.date >= cfg.pStart)).reduce((sum, t) => sum + t.amt, 0)), due = Number(cfg.dueAmt) || 0;
  return { ...st, member: { name: mem.data().name, family: mem.data().family || "" }, org: cfg.org || "Iskudan", cur: cfg.cur || "$", due, dueDate: cfg.dueDate || "", paidDues, owed: due > 0 ? Math.max(0, roundMoney(due - paidDues)) : 0, from, to, generatedAt: new Date().toISOString() };
});

// Admin toggles Publish / Mask: rebuild the public ledger right away.
exports.publishLedger = onCall(async (req) => { const u = await who(req); if (!userHasRole(u, "admin")) throw denied(); return rebuildLedger({ force: true }); });

// Outbound reminder webhook (WhatsApp / SMS bridge). Signed with HMAC-SHA256, https-only, no redirects, 10 s timeout.
async function callHook(hook, payload) {
  const body = JSON.stringify(payload), ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 10000);
  try {
    const sig = crypto.createHmac("sha256", hook.token || "").update(body).digest("hex");
    const r = await fetch(hook.url, { method: "POST", redirect: "error", signal: ctl.signal, body, headers: { "Content-Type": "application/json", "X-Iskudan-Signature": `sha256=${sig}`, ...(hook.token ? { Authorization: `Bearer ${hook.token}` } : {}) } });
    return { ok: r.ok, msg: `HTTP ${r.status}` };
  } catch (e) { return { ok: false, msg: String(e.message || e).slice(0, 120) }; } finally { clearTimeout(to); }
}

// Reminders go to up to three channels: the member's in-app envelope (default on), SMS, and a webhook. Each channel is optional.
async function runReminders({ manual = false, by = "auto" }) {
  const cfg = await settings(), sms = cfg.sms || {}, rem = cfg.remind || {}, envelope = rem.envelope !== false;
  const sec = await secret("sms");
  let smsReady = false, smsWhy = "off", smsMsg = "SMS waa dansan. Marka hore ka oggolow dejinta SMS-ka.";
  if (sms.on && !sec) { smsWhy = "no-sms"; smsMsg = "SMS weli lama dejin."; }
  else if (sms.on) { try { validateSms(sec, sms.sender || ""); smsReady = true; } catch (e) { smsWhy = "invalid-sms"; smsMsg = e.message || "Dejinta SMS sax ma aha."; } }
  const hook = rem.webhook ? await secret("remindhook") : null, hookReady = !!hook && !validateWebhookUrl(hook.url);
  if (!smsReady && !hookReady && !envelope) {
    if (manual) throw new HttpsError("failed-precondition", smsMsg);
    return { skipped: smsWhy };
  }
  const [ms, cs, paid, sl, us] = await Promise.all([db.collection("members").get(), db.collection("contacts").get(), duesPaid(cfg), db.collection("smslog").where("day", "==", today()).get(), db.collection("users").get()]);
  const uidOf = {}; us.docs.forEach((x) => { const d = x.data(); if (d.memberId && !userHasRole(d, "pending") && !uidOf[d.memberId]) uidOf[d.memberId] = x.id; });
  const sentToday = new Set(sl.docs.map((x) => x.data().memberId));
  const plan = planReminders({ cfg, sms, members: ms.docs.map((x) => ({ id: x.id, ...x.data() })), tel: Object.fromEntries(cs.docs.map((x) => [x.id, x.data().tel])), paid, sentToday: new Set(), today: today(), manual, uidOf, envelope });
  if (plan.error && manual) throw new HttpsError("failed-precondition", "Marka hore deji lacagta la rabo (Dejin).");
  let sent = 0, failed = 0, envelopes = 0, hooks = 0;
  const log = (p, channel, r) => db.collection("smslog").add({ memberId: p.id, name: p.name, phone: p.phone ? mask(p.phone) : "", day: today(), kind: manual ? "manual" : "auto", channel, status: r.ok ? "sent" : "failed", msg: String(r.msg || "").slice(0, 160), by, at: FV.serverTimestamp() });
  for (const p of plan.list) {
    if (envelope && p.uid && await createOnce(db.doc(`inbox/rem_${p.id}_${today()}_${p.uid}`), { ...inboxBase(p.uid, p.id, "reminder"), title: "Xusuusin lacag-bixin", body: p.text, remind: { owed: p.owed, due: cfg.dueDate || "" } })) envelopes++;
    if (smsReady && p.phone && !sentToday.has(p.id)) {
      let r; try { r = await sendSms(sec, { to: "+" + p.phone, text: p.text, sender: sms.sender }); } catch (e) { r = { ok: false, msg: String(e.message || e) }; }
      await log(p, "sms", r); r.ok ? sent++ : failed++;
    }
    if (hookReady && p.phone) {
      const r = await callHook(hook, { event: "payment_reminder", org: cfg.org || "", member: p.name, phone: "+" + p.phone, text: p.text, owed: p.owed, currency: cfg.cur || "$", due: cfg.dueDate || "", day: today() });
      await log(p, "webhook", r); r.ok ? hooks++ : failed++;
    }
  }
  return { sent, failed, envelopes, hooks, skipped: plan.skipped || 0, days: plan.days ?? null };
}
exports.sendReminders = onCall({ timeoutSeconds: 300 }, async (req) => { const u = await who(req); if (!isTreas(u)) throw denied(); return runReminders({ manual: true, by: u.name }); });
exports.dailyReminders = onSchedule({ schedule: "0 9 * * *", timeZone: TZ, timeoutSeconds: 300 }, () => runReminders({}));
