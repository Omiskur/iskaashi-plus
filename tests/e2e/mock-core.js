// In-memory fake of the Firebase SDK pieces the app uses (auth, firestore, functions).
const S = (window.__FB ??= (() => {
  const seed = window.__SEED || {};
  const s = { docs: new Map(), ls: [], users: new Map(), cur: null, authCbs: [], calls: [], pendingWrites: new Set(), n: 0 };
  for (const [p, v] of Object.entries(seed.docs || {})) s.docs.set(p, structuredClone(v));
  for (const u of seed.accounts || []) s.users.set(u.email, { ...u });
  if (seed.signedIn) s.cur = { ...seed.signedIn };
  return s;
})());
const fix = (v) => v && typeof v === "object" ? (v.__t !== undefined ? { toMillis: () => v.__t, toDate: () => new Date(v.__t) } : v instanceof Date ? { toMillis: () => v.getTime(), toDate: () => new Date(v.getTime()) } : Array.isArray(v) ? v.map(fix) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]))) : v;
const stamp = (v) => v && typeof v === "object" ? (v.__ts ? { __t: Date.now() } : v instanceof Date ? { __t: v.getTime() } : Array.isArray(v) ? v.map(stamp) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stamp(x)]))) : v;
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === "object" && !Array.isArray(v) && !v.__t && a?.[k] && typeof a[k] === "object" ? merge(a[k], v) : v; return o; };
const snapOf = (ref) => ref.__doc !== undefined
  ? { id: ref.id, metadata: { hasPendingWrites: S.pendingWrites.has(ref.__doc), fromCache: false }, exists: () => S.docs.has(ref.__doc), data: () => (S.docs.has(ref.__doc) ? fix(structuredClone(S.docs.get(ref.__doc))) : undefined) }
  : (() => {
    let rows = [...S.docs.entries()]
      .filter(([p, v]) => !ref.__where || ref.__where.every(([f, o, val]) => v[f] === val))
      .filter(([p]) => p.startsWith(ref.__col + "/") && !p.slice(ref.__col.length + 1).includes("/"));
    const order = ref.__constraints?.find((x) => x.__orderBy)?.__orderBy;
    if (order) {
      const [field, direction] = order;
      const millis = (v) => v?.__t ?? v?.toMillis?.() ?? v ?? 0;
      rows.sort(([pa, a], [pb, b]) => {
        const result = millis(a[field]) < millis(b[field]) ? -1 : millis(a[field]) > millis(b[field]) ? 1 : pa.localeCompare(pb);
        return direction === "desc" ? -result : result;
      });
    }
    const cursor = ref.__constraints?.find((x) => x.__startAfter)?.__startAfter;
    if (cursor) {
      const at = rows.findIndex(([p]) => p.split("/").pop() === cursor.id);
      if (at >= 0) rows = rows.slice(at + 1);
    }
    const max = ref.__constraints?.find((x) => x.__limit)?.__limit;
    if (max) rows = rows.slice(0, max);
    return { docs: rows.map(([p, v]) => ({ id: p.split("/").pop(), data: () => fix(structuredClone(v)) })) };
  })();
const notify = () => setTimeout(() => S.ls.forEach((l) => { try { l.cb(snapOf(l.ref)); } catch (e) { console.error("listener error", e); } }), 0);
S.refresh = notify;
const fireAuth = () => setTimeout(() => S.authCbs.forEach((cb) => cb(S.cur)), 0);
export { S, snapOf, notify, fireAuth, stamp, merge };
