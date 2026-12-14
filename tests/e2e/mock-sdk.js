import { S, snapOf, notify, fireAuth, stamp, merge } from "https://mock.local/core.js";
export const initializeApp = (c) => ({ c });
// ---- auth
export const getAuth = () => ({ get currentUser() { return S.cur; } });
export const onAuthStateChanged = (a, cb) => { S.authCbs.push(cb); setTimeout(() => cb(S.cur), 0); return () => { S.authCbs = S.authCbs.filter((x) => x !== cb); }; };
export const signInWithEmailAndPassword = async (a, email, pw) => { const u = S.users.get(email); if (!u || u.pw !== pw) throw { code: "auth/invalid-credential" }; S.cur = { uid: u.uid, email }; fireAuth(); return { user: S.cur }; };
export const createUserWithEmailAndPassword = async (a, email, pw) => { if (S.users.has(email)) throw { code: "auth/email-already-in-use" }; if (pw.length < 6) throw { code: "auth/weak-password" }; const uid = "u" + ++S.n + "x"; S.users.set(email, { uid, email, pw }); S.cur = { uid, email }; fireAuth(); return { user: S.cur }; };
export const signOut = async () => { S.cur = null; fireAuth(); };
export const sendPasswordResetEmail = async (a, email) => { S.calls.push({ name: "sendPasswordResetEmail", email }); if (window.__RESET_ERROR) throw { code: window.__RESET_ERROR }; };
export const updatePassword = async (u, pw) => { S.users.get(u.email).pw = pw; };
export const reauthenticateWithCredential = async (u, c) => { if (S.users.get(u.email).pw !== c.pw) throw { code: "auth/invalid-credential" }; };
export const getIdToken = async (u) => u.uid;
export const EmailAuthProvider = { credential: (email, pw) => ({ email, pw }) };
// ---- firestore
export const initializeFirestore = () => ({});
export const persistentLocalCache = () => ({});
export const persistentMultipleTabManager = () => ({});
export const collection = (db, name) => ({ __col: name });
export const doc = (a, ...p) => { const id = p.length ? p.join("/") : "a" + ++S.n + Math.random().toString(36).slice(2, 6), path = a.__col ? a.__col + "/" + id : id; return { __doc: path, id: path.split("/").pop() }; };
export const serverTimestamp = () => ({ __ts: true });
const put = (path, data, opt) => { window.__WRITES ??= []; window.__WRITES.push(path); const v = stamp(data); S.docs.set(path, opt?.merge && S.docs.has(path) ? merge(S.docs.get(path), v) : structuredClone(v)); };
const chk = (op, path, data) => { const e = window.__DENY?.(op, path, data, S.cur); if (e) throw { code: "permission-denied", message: "denied" }; };
export const setDoc = async (ref, data, opt) => { chk("set", ref.__doc, data); S.pendingWrites.add(ref.__doc); put(ref.__doc, data, opt); notify(); if (window.__SETDOC_DELAY) await new Promise((resolve) => setTimeout(resolve, window.__SETDOC_DELAY)); S.pendingWrites.delete(ref.__doc); notify(); };
export const addDoc = async (ref, data) => { const id = "a" + ++S.n + Math.random().toString(36).slice(2, 6); chk("add", ref.__col + "/" + id, data); put(ref.__col + "/" + id, data); notify(); return { id }; };
export const updateDoc = async (ref, data) => { chk("update", ref.__doc, data); put(ref.__doc, data, { merge: true }); notify(); };
export const deleteDoc = async (ref) => { chk("delete", ref.__doc); S.docs.delete(ref.__doc); notify(); };
export const writeBatch = () => { const ops = []; return { set: (r, d, o) => ops.push(["set", r, d, o]), update: (r, d) => ops.push(["update", r, d]), delete: (r) => ops.push(["del", r]), commit: async () => { ops.forEach(([k, r, d, o]) => chk(k, r.__doc, d)); ops.forEach(([k, r, d, o]) => { if (k === "set") put(r.__doc, d, o); else if (k === "update") put(r.__doc, d, { merge: true }); else S.docs.delete(r.__doc); }); notify(); } }; };
export const onSnapshot = (ref, optionsOrCb, cbOrError, error) => {
  const cb = typeof optionsOrCb === "function" ? optionsOrCb : cbOrError;
  const err = typeof optionsOrCb === "function" ? cbOrError : error;
  const l = { ref, cb, err }; S.ls.push(l); setTimeout(() => cb(snapOf(ref)), 0); return () => { S.ls = S.ls.filter((x) => x !== l); };
};
export const getDoc = async (ref) => ({ id: ref.id, exists: () => S.docs.has(ref.__doc), data: () => S.docs.get(ref.__doc) });
// ---- functions
export const getFunctions = () => ({});
export const httpsCallable = (f, name) => async (data) => {
  S.calls.push({ name, data });
  const h = window.__FN?.[name];
  if (h?.error) throw { message: h.error, code: "functions/x" };
  if (h?.delay) await new Promise((resolve) => setTimeout(resolve, h.delay));
  if (name === "sendMemberChat") {
    const user = S.cur && S.docs.get(`users/${S.cur.uid}`);
    const roles = new Set(Array.isArray(user?.roles) && user.roles.length ? user.roles : [user?.role]);
    const allowed = ["member", "admin", "treasurer", "secretary", "membership_coordinator", "collector", "auditor", "adder", "expense_recorder", "communications_officer", "registrar", "viewer"];
    const id = String(data.id || ""), attachment = data.attachment;
    const text = String(data.text || "").trim();
    if (!user || user.accountStatus === "suspended" || user.accountStatus === "removed" || !allowed.some((role) => roles.has(role))) throw { message: "Ogolaansho uma haysatid.", code: "functions/permission-denied" };
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || (!text && !attachment) || text.length > 1000) throw { message: "Fariin qoraal ama lifaaq ah ayaa loo baahan yahay.", code: "functions/invalid-argument" };
    const path = `memberChat/${S.cur.uid}/${id}`;
    if (attachment && attachment.path !== path) throw { message: "Lifaaqa lama xaqiijin.", code: "functions/permission-denied" };
    const media = attachment ? window.__CHAT_UPLOAD_META?.[path] || { name: "Lifaaq", contentType: "application/pdf", size: 1, kind: "pdf" } : null;
    S.docs.set(`memberChat/${id}`, { uid: S.cur.uid, name: String(user.name || "").trim().slice(0, 100), text, ...(media ? { attachment: { path, ...media } } : {}), createdAt: { __t: Date.now() } });
    notify();
    return { data: { ok: true, id } };
  }
  if (name === "deleteMemberChatMessage") {
    const message = S.docs.get(`memberChat/${data.id}`);
    if (message) { message.deleted = true; S.docs.set(`memberChat/${data.id}`, message); notify(); }
    return { data: { ok: true } };
  }
  if (name === "discardMemberChatAttachment") return { data: { ok: true, retained: false } };
  if (name === "createMemberAccount") {
    const uid = "u" + ++S.n + "x", phone = String(data.phone || "");
    const user = { name: data.name, phone, email: `${phone}@phone.iskaashato.app`, role: "member", roles: ["member"], memberId: data.memberId || "", accountStatus: "active" };
    S.docs.set(`users/${uid}`, user); notify(); return { data: h?.result ?? { ok: true, uid } };
  }
  if (name === "setAccountStatus") {
    const user = S.docs.get(`users/${data.uid}`);
    if (user) {
      user.accountStatus = data.status;
      if (data.status === "removed") { user.role = "member"; user.roles = ["member"]; user.perms = {}; }
      S.docs.set(`users/${data.uid}`, user); notify();
    }
    return { data: h?.result ?? { ok: true, status: data.status } };
  }
  return { data: h?.result ?? { ok: true } };
};

// constrained queries (own inbox / own edit requests)
export const where = (f, o, v) => ({ __where: [f, o, v] });
export const orderBy = (field, direction = "asc") => ({ __orderBy: [field, direction] });
export const limit = (count) => ({ __limit: count });
export const startAfter = (cursor) => ({ __startAfter: cursor });
export const query = (ref, ...c) => ({ ...ref, __where: c.filter((x) => x.__where).map((x) => x.__where), __constraints: c });
export const getDocs = async (ref) => snapOf(ref);
