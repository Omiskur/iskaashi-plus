// Abtirsiin (lineage) tree logic. Pure functions only: no DOM, no Firebase, so they can be unit-tested in Node.
export const KINDS = { qabiil: "Qabiil", qolo: "Qolo / laan", qoys: "Qoys", aabe: "Aabbe / awoowe" };
export const MAX_NAME = 60, MAX_ALIASES = 10, MAX_IMPORT = 300, MAX_FILE_ROWS = 2000, MAX_DEPTH = 40;

// Comparison key: case, accents and punctuation ignored ("Cabdi-Rashiid" == "cabdi rashiid").
export const normName = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u0600-\u06ff ]+/g, " ").replace(/\s+/g, " ").trim();

export const byId = (nodes) => new Map(nodes.map((n) => [n.id, n]));
export function childrenMap(nodes) {
  const m = new Map();
  for (const n of nodes) { const k = n.parentId || ""; if (!m.has(k)) m.set(k, []); m.get(k).push(n); }
  for (const a of m.values()) a.sort((x, y) => String(x.name || "").localeCompare(String(y.name || ""), "so"));
  return m;
}
// Root first. Stops on a cycle or after MAX_DEPTH, so bad data can never hang the page.
export function pathOf(id, map) {
  const out = [], seen = new Set();
  let cur = map.get(id);
  while (cur && !seen.has(cur.id) && out.length < MAX_DEPTH) { seen.add(cur.id); out.unshift(cur); cur = cur.parentId ? map.get(cur.parentId) : null; }
  return out;
}
export const pathLabel = (id, map) => pathOf(id, map).map((n) => n.name).join(" › ");
export function descendantIds(id, kids) {
  const out = new Set(), stack = [id];
  while (stack.length) for (const c of kids.get(stack.pop()) || []) if (!out.has(c.id)) { out.add(c.id); stack.push(c.id); }
  return out;
}
// A node may move under any node except itself or one of its own descendants.
export const canMove = (id, newParentId, nodes) => !newParentId || (newParentId !== id && !descendantIds(id, childrenMap(nodes)).has(newParentId));

export function cleanAliases(raw, name = "") {
  const list = Array.isArray(raw) ? raw : String(raw ?? "").split(/[,\n;|]+/);
  const seen = new Set([normName(name)]), out = [];
  for (const a of list) {
    const v = String(a).trim().slice(0, MAX_NAME), k = normName(v);
    if (v && k && !seen.has(k)) { seen.add(k); out.push(v); }
  }
  return out.slice(0, MAX_ALIASES);
}
export function validateNode({ name, kind, aliases }) {
  const n = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!n) return { ok: false, error: "Geli magaca." };
  if (n.length > MAX_NAME) return { ok: false, error: `Magacu waa inuu ka yar yahay ${MAX_NAME} xaraf.` };
  if (!KINDS[kind]) return { ok: false, error: "Dooro nooca." };
  return { ok: true, value: { name: n, kind, aliases: cleanAliases(aliases, n) } };
}
// Same name (or alias) under the same parent, so the admin does not create the same person twice.
export function findDuplicate(name, parentId, nodes, ignoreId = "") {
  const k = normName(name);
  return nodes.find((x) => x.id !== ignoreId && (x.parentId || "") === (parentId || "") && [x.name, ...(x.aliases || [])].some((v) => normName(v) === k)) || null;
}
// Search by name or spelling variant. Every word typed must match.
export function searchNodes(q, nodes, limit = 50) {
  const words = normName(q).split(" ").filter(Boolean);
  if (!words.length) return [];
  return nodes.filter((n) => { const hay = normName([n.name, ...(n.aliases || [])].join(" ")); return words.every((w) => hay.includes(w)); }).slice(0, limit);
}

// Pasted outline -> flat list with depth. One name per line; depth = leading tabs, groups of 2 spaces, or "-" marks.
// "Cabdi | Abdi | Cabdii" puts the spelling variants after the first name.
export function parseOutline(text, max = MAX_IMPORT) {
  const rows = [], errors = [];
  const lines = String(text ?? "").replace(/\r/g, "").split("\n");
  let prev = -1;
  lines.forEach((raw, i) => {
    if (!raw.trim()) return;
    const m = raw.match(/^([\t ]*)((?:-\s*)*)(.*)$/);
    const indent = (m[1].match(/\t/g) || []).length + Math.floor((m[1].replace(/\t/g, "").length) / 2), depth = indent + (m[2].match(/-/g) || []).length;
    const [first, ...rest] = m[3].split("|");
    const v = validateNode({ name: first, kind: "aabe", aliases: rest.join(",") });
    if (!v.ok) { errors.push(`Safka ${i + 1}: ${v.error}`); return; }
    if (depth > prev + 1) { errors.push(`Safka ${i + 1}: heerka waa ka bood (${v.value.name}).`); return; }
    if (depth >= MAX_DEPTH) { errors.push(`Safka ${i + 1}: aad u qoto dheer.`); return; }
    rows.push({ line: i + 1, depth, name: v.value.name, aliases: v.value.aliases });
    prev = depth;
  });
  if (rows.length > max) errors.push(`Ugu badnaan ${max} magac hal mar.`);
  return { rows: rows.slice(0, max), errors };
}
// Attach parents to parsed rows. ids[i] is the (pre-generated) document id of rows[i].
export function planImport(rows, ids, rootParentId, kind) {
  const stack = [], out = [];
  rows.forEach((r, i) => {
    stack.length = r.depth;
    const parentId = r.depth === 0 ? (rootParentId || "") : stack[r.depth - 1];
    out.push({ id: ids[i], name: r.name, aliases: r.aliases, kind, parentId });
    stack[r.depth] = ids[i];
  });
  return out;
}

// ---------- File import / update (CSV exported from Excel or Sheets, or an indented .txt) ----------
// Both formats become "paths": [{name, aliases}, ...] from the top of the tree down to one node.
// planSync() then matches every path against the tree that already exists, so uploading the same
// file again (or an edited copy) only creates what is new and adds new spelling variants. It never deletes.
function splitCell(c) {
  const [name, ...rest] = String(c ?? "").split("|");
  return validateNode({ name, kind: "aabe", aliases: rest.join(",") });
}
export function parseCsv(text, delimiter = ",") {
  const s = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === delimiter) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}
export function detectDelimiter(text) {
  const line = String(text ?? "").replace(/^\uFEFF/, "").split(/\r?\n/).find((l) => l.trim()) || "";
  const c = { ",": 0, ";": 0, "\t": 0 };
  let q = false;
  for (const ch of line) { if (ch === '"') q = !q; else if (!q && ch in c) c[ch]++; }
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] : ",";
}
const HEADER = /^(qabiil|qolo|laan|qoys|aabbe?|awoowe|farac|waalid|magac|name|parent|level|heer|generation|jiil)/i;
// One column per generation, one row per line of descent. Empty cells at the start of a row repeat the row above (spreadsheet style).
export function parseTable(text, delimiter = detectDelimiter(text), max = MAX_FILE_ROWS) {
  const raw = parseCsv(text, delimiter), paths = [], errors = [];
  let prev = [];
  raw.forEach((cells, i) => {
    cells = cells.map((c) => c.trim());
    let end = cells.length;
    while (end > 0 && !cells[end - 1]) end--;
    cells = cells.slice(0, end);
    if (!cells.length) return;
    if (i === 0 && cells.filter(Boolean).every((c) => HEADER.test(c))) return;
    const lead = cells.findIndex(Boolean);
    if (lead > prev.length) { errors.push(`Safka ${i + 1}: ma jiro waalid hore oo lagu buuxiyo.`); return; }
    const own = cells.slice(lead);
    if (own.some((c) => !c)) { errors.push(`Safka ${i + 1}: ceel madhan ayaa dhexda ku jira.`); return; }
    const parsed = own.map(splitCell), bad = parsed.find((p) => !p.ok);
    if (bad) { errors.push(`Safka ${i + 1}: ${bad.error}`); return; }
    if (lead + own.length > MAX_DEPTH) { errors.push(`Safka ${i + 1}: aad u qoto dheer.`); return; }
    const path = [...prev.slice(0, lead), ...parsed.map((p) => ({ name: p.value.name, aliases: p.value.aliases }))];
    paths.push(path);
    prev = path;
  });
  if (paths.length > max) errors.push(`Ugu badnaan ${max} saf hal fayl.`);
  return { paths: paths.slice(0, max), errors };
}
export function parseOutlinePaths(text, max = MAX_FILE_ROWS) {
  const { rows, errors } = parseOutline(text, max), stack = [], paths = [];
  for (const r of rows) { stack.length = r.depth; stack[r.depth] = { name: r.name, aliases: r.aliases }; paths.push(stack.slice(0, r.depth + 1)); }
  return { paths, errors };
}
export const parseImport = (text, mode) => (mode === "table" ? parseTable(text) : parseOutlinePaths(text));

// Compare paths with the existing tree. Matches by name or spelling variant under the same parent.
// creates: parents always before children. updates: only new spelling variants added to existing nodes.
export function planSync(paths, nodes, rootParentId = "", kind = "aabe", newId = () => "n" + Math.random().toString(36).slice(2, 12)) {
  const kids = childrenMap(nodes), cache = new Map(), loaded = new Set(), creates = [], updated = new Map(), touched = new Set();
  const key = (p, v) => p + "\u0001" + normName(v);
  const reg = (p, n) => [n.name, ...(n.aliases || [])].forEach((v) => cache.set(key(p, v), n));
  const find = (p, nm) => {
    if (!loaded.has(p)) { loaded.add(p); for (const x of kids.get(p) || []) reg(p, { ...x, aliases: [...(x.aliases || [])], _old: true }); }
    return cache.get(key(p, nm));
  };
  for (const path of paths) {
    let parent = rootParentId || "";
    for (const seg of path) {
      let n = find(parent, seg.name);
      if (!n) { n = { id: newId(), name: seg.name, kind, parentId: parent, aliases: cleanAliases(seg.aliases, seg.name), _new: true }; creates.push(n); reg(parent, n); }
      else if (seg.aliases.length) {
        const merged = cleanAliases([...n.aliases, ...seg.aliases], n.name);
        if (merged.length !== n.aliases.length) { n.aliases = merged; reg(parent, n); if (n._old) updated.set(n.id, n); }
      }
      if (n._old) touched.add(n.id);
      parent = n.id;
    }
  }
  const clean = ({ _new, _old, ...n }) => n;
  return { creates: creates.map(clean), updates: [...updated.values()].map(clean), same: [...touched].filter((id) => !updated.has(id)).length };
}

// CSV with one row per line of descent (leaf nodes), UTF-8 BOM so Excel shows Somali letters correctly.
export function exportCsv(nodes) {
  const map = byId(nodes), kids = childrenMap(nodes);
  const leaves = nodes.filter((n) => !(kids.get(n.id) || []).length).map((n) => pathOf(n.id, map));
  leaves.sort((a, b) => a.map((x) => normName(x.name)).join("\u0001").localeCompare(b.map((x) => normName(x.name)).join("\u0001")));
  const width = Math.max(1, ...leaves.map((p) => p.length));
  const esc = (v) => (/[",\n;\t]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const cell = (n) => [n.name, ...(n.aliases || [])].join(" | ");
  const lines = [Array.from({ length: width }, (_, i) => "Jiilka " + (i + 1)).map(esc).join(",")];
  for (const p of leaves) lines.push(Array.from({ length: width }, (_, i) => (p[i] ? esc(cell(p[i])) : "")).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
