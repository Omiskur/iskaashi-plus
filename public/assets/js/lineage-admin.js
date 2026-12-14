// Admin > Abtirsiin: the base lineage tree that members later pick from. Admin-only; the server rules enforce it too.
import { esc } from "./common.js";
import { KINDS, byId, childrenMap, pathLabel, descendantIds, validateNode, findDuplicate, searchNodes, canMove, parseImport, planSync, exportCsv } from "./lineage-core.js";

let ctx = null;
const st = { parent: "", edit: "", q: "", importOpen: false, confirmDel: "", open: new Set(), importText: "", importMode: "outline", importKind: "aabe", fileName: "", plan: null };
const nodes = () => ctx.D.lineage || [];
const kindOptions = (sel) => Object.entries(KINDS).map(([k, l]) => `<option value="${k}"${k === sel ? " selected" : ""}>${l}</option>`).join("");

export function linInit(c) {
  ctx = c;
  const root = ctx.root;
  root.addEventListener("toggle", (e) => { const id = e.target?.dataset?.linId; if (id) e.target.open ? st.open.add(id) : st.open.delete(id); }, true);
  root.addEventListener("input", (e) => { if (e.target.id === "lin-q") { st.q = e.target.value; const box = root.querySelector("#lin-results"); if (box) box.innerHTML = results(); } });
  root.addEventListener("change", onFile);
  root.addEventListener("click", onClick);
  root.addEventListener("submit", onSubmit, true);
}

function row(n, map, kids) {
  const k = kids.get(n.id) || [];
  const alias = (n.aliases || []).length ? `<small>Higaadyo: ${esc(n.aliases.join(", "))}</small>` : "";
  const confirm = st.confirmDel === n.id;
  const acts = `<div class="acts"><button type="button" class="chip" data-lin-add="${esc(n.id)}">＋ Hoosaad</button><button type="button" class="chip" data-lin-edit="${esc(n.id)}">Sixid</button><button type="button" class="chip ${confirm ? "bad" : ""}" data-lin-del="${esc(n.id)}">${confirm ? "Hubi: tirtir" : "Tirtir"}</button></div>`;
  return `<div class="it"><div class="tx"><b>${esc(n.name)}</b> <span class="chip">${esc(KINDS[n.kind] || n.kind)}</span>${k.length ? `<small>${k.length} hoosaad</small>` : ""}${alias}${acts}</div></div>`;
}
function tree(id, map, kids, depth) {
  return (kids.get(id) || []).map((n) => {
    const k = kids.get(n.id) || [];
    if (!k.length || depth > 30) return `<div class="lin-node">${row(n, map, kids)}</div>`;
    return `<details class="lin-node" data-lin-id="${esc(n.id)}"${st.open.has(n.id) ? " open" : ""}><summary><b>${esc(n.name)}</b> <small>${esc(KINDS[n.kind] || "")} · ${k.length}</small></summary>${row(n, map, kids)}${tree(n.id, map, kids, depth + 1)}</details>`;
  }).join("");
}
function results() {
  const map = byId(nodes()), found = searchNodes(st.q, nodes());
  if (!st.q.trim()) return "";
  return `<div class="card list">${found.map((n) => `<div class="it"><div class="tx"><b>${esc(n.name)}</b><small>${esc(pathLabel(n.id, map))}</small><div class="acts"><button type="button" class="chip" data-lin-add="${esc(n.id)}">＋ Hoosaad</button><button type="button" class="chip" data-lin-edit="${esc(n.id)}">Sixid</button></div></div></div>`).join("") || '<p class="empty">Lama helin.</p>'}</div>`;
}

function planView(map) {
  const p = st.plan;
  if (!p) return "";
  if (p.errors.length && !p.creates.length && !p.updates.length) return `<div class="card"><p class="empty">${esc(p.errors.slice(0, 5).join(" · "))}</p></div>`;
  const all = new Map(map);
  p.creates.forEach((n) => all.set(n.id, n));
  const lines = p.creates.slice(0, 30).map((n) => `<div class="it"><div class="tx"><b>${esc(n.name)}</b> <span class="chip ok">Cusub</span><small>${esc(pathLabel(n.id, all))}</small></div></div>`).join("")
    + p.updates.slice(0, 10).map((n) => `<div class="it"><div class="tx"><b>${esc(n.name)}</b> <span class="chip">Higaad cusub</span><small>${esc(n.aliases.join(", "))}</small></div></div>`).join("");
  const none = !p.creates.length && !p.updates.length;
  return `<div class="card list"><p class="hint"><b>Cusub: ${p.creates.length}</b> · Higaadyo lagu daray: ${p.updates.length} · Isbeddel la’aan: ${p.same}${p.errors.length ? ` · <b>${p.errors.length} saf khalad leh waa laga booday</b>` : ""}</p>${p.errors.length ? `<p class="hint">${esc(p.errors.slice(0, 3).join(" · "))}</p>` : ""}${lines}${p.creates.length > 30 ? `<p class="hint">…iyo ${p.creates.length - 30} kale.</p>` : ""}${none ? '<p class="empty">Wax isbeddel ah ma jiro, geedka hore ayaa isku mid ah.</p>' : '<button type="button" class="btn" data-lin-apply>Codso isbeddelka</button>'}</div>`;
}

export function linView() {
  const all = nodes(), map = byId(all), kids = childrenMap(all);
  const e = st.edit && map.get(st.edit), parent = st.parent && map.get(st.parent);
  let form;
  if (e) {
    const banned = descendantIds(e.id, kids);
    const opts = all.filter((n) => n.id !== e.id && !banned.has(n.id)).sort((a, b) => pathLabel(a.id, map).localeCompare(pathLabel(b.id, map), "so"));
    form = `<h3>Sixid: ${esc(e.name)}</h3><form class="card form" data-lin="edit"><label>Magaca<input name="name" value="${esc(e.name)}" maxlength="60" required></label><label>Nooca<select name="kind">${kindOptions(e.kind)}</select></label><label>Higaadyo kale (kala saar koma)<input name="aliases" value="${esc((e.aliases || []).join(", "))}" placeholder="Cabdi, Abdi, Cabdii"></label><label>Waalidka (ku-hoos-jira)<select name="parentId"><option value=""${e.parentId ? "" : " selected"}>— Heer sare (ma laha waalid) —</option>${opts.map((n) => `<option value="${esc(n.id)}"${n.id === e.parentId ? " selected" : ""}>${esc(pathLabel(n.id, map))}</option>`).join("")}</select></label><button class="btn">Kaydi</button><button type="button" class="btn ghost" data-lin-cancel>Jooji</button></form>`;
  } else {
    form = `<h3>Ku dar magac</h3><form class="card form" data-lin="add"><p class="hint">${parent ? `Hoosaad u ah: <b>${esc(pathLabel(parent.id, map))}</b> <button type="button" class="chip" data-lin-add="">Ka saar</button>` : "Heer sare (qabiil ama qolo weyn). Si aad hoosaad ugu darto, taabo “＋ Hoosaad” magac hoose."}</p><label>Magaca<input name="name" maxlength="60" required></label><label>Nooca<select name="kind">${kindOptions(parent ? "aabe" : "qabiil")}</select></label><label>Higaadyo kale (kala saar koma)<input name="aliases" placeholder="Cabdi, Abdi, Cabdii"></label><button class="btn">Ku dar</button></form>`;
  }
  const imp = st.importOpen
    ? `<form class="card form" data-lin="import"><p class="hint"><b>Fayl</b> (.csv oo Excel/Sheets laga kaydiyay, ama .txt) ama qoraal la paste gareeyay. Fayl isku mid ah mar kale gelinta waxay <b>cusboonaysiisaa</b>: waxa cusub oo kaliya ayaa lagu daraa, waxna lama tirtirayo. Waxaa lagu dari doonaa ${parent ? `<b>${esc(pathLabel(parent.id, map))}</b>` : "heerka sare"}.</p><label>Dooro fayl<input type="file" data-lin-file accept=".csv,.tsv,.txt,text/csv,text/plain"></label>${st.fileName ? `<p class="hint">Fayl: <b>${esc(st.fileName)}</b> (${st.importMode === "table" ? "tiir = jiil" : "hoosaad = gelitaan"})</p>` : ""}<label>ama qoraalka halkan ku qor<textarea name="outline" rows="8" placeholder="Qabiil A&#10;  Qolo A1&#10;    Cabdi | Abdi&#10;      Diiriye">${esc(st.importText)}</textarea></label><label>Nooca magacyada cusub<select name="kind">${kindOptions(st.importKind)}</select></label><p class="hint">CSV: tiir kasta waa hal jiil (Jiilka 1, Jiilka 2…), saf kasta hal khad. Higaadyada ku qor <b>|</b> (Cabdi | Abdi). Qoraal: 2 space, tab ama <b>-</b> = hal heer.</p><button class="btn">Hubi isbeddelka</button><button type="button" class="btn ghost" data-lin-import="0">Jooji</button></form>${planView(map)}`
    : '<div class="acts"><button type="button" class="btn ghost" data-lin-import="1">Soo geli fayl / liis</button><button type="button" class="btn ghost" data-lin-export>Soo deji liiska (CSV)</button></div>';
  const body = st.q.trim() ? `<div id="lin-results">${results()}</div>` : `<div id="lin-results"></div>${all.length ? tree("", map, kids, 0) : '<p class="empty">Geed weli ma jiro. Ku bilow qabiilka ugu weyn.</p>'}`;
  return `<h2>Abtirsiinta (${all.length})</h2><p class="hint">Halkan waxaa laga dhisaa geedka aasaaska ah. Xubnaha ayaa magacooda iyo kan waalidkood ka dooranaya. Magac liiska ku jirin xubintu gacanta ayay ku qorayaan, admin ayaa ansixinaya (Marxalad 2).</p>${form}${imp}<label class="card form">Raadi magac ama higaad<input id="lin-q" type="search" value="${esc(st.q)}" placeholder="Magac…" autocomplete="off"></label>${body}`;
}

function buildPlan() {
  const { paths, errors } = parseImport(st.importText, st.importMode);
  const plan = planSync(paths, nodes(), st.parent, st.importKind, () => ctx.F.doc(ctx.F.collection(ctx.db, "lineage")).id);
  return { ...plan, errors };
}
async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); } // old Excel "CSV" files
}
async function onFile(e) {
  const inp = e.target;
  if (!inp?.matches?.("[data-lin-file]") || !inp.files?.[0]) return;
  const file = inp.files[0];
  if (file.size > 2e6) { ctx.setFlash("Faylku aad buu u weyn yahay (ugu badnaan 2 MB)."); return ctx.rerender(); }
  st.importText = await readText(file);
  st.importMode = /\.(csv|tsv)$/i.test(file.name) ? "table" : "outline";
  st.fileName = file.name;
  st.plan = buildPlan();
  ctx.rerender();
}
function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function applyPlan() {
  const plan = buildPlan(), P = ctx.getP(), U = ctx.getU();
  const ops = [...plan.creates.map((n) => ["set", n]), ...plan.updates.map((n) => ["upd", n])];
  if (!ops.length) { st.plan = plan; return ctx.rerender(); }
  const stamp = { createdAt: ctx.F.serverTimestamp(), createdBy: P?.name || "", createdByUid: U?.uid || "" };
  let done = 0;
  try {
    for (let i = 0; i < ops.length; i += 400) { // Firestore allows 500 writes per batch; parents are always listed before their children
      const batch = ctx.F.writeBatch(ctx.db), part = ops.slice(i, i + 400);
      for (const [kind, n] of part) {
        const ref = ctx.F.doc(ctx.db, "lineage", n.id);
        if (kind === "set") batch.set(ref, { name: n.name, kind: n.kind, parentId: n.parentId, aliases: n.aliases, status: "approved", ...stamp });
        else batch.update(ref, { aliases: n.aliases, updatedAt: ctx.F.serverTimestamp() });
      }
      await ctx.commit(batch, "Abtirsiin: fayl la geliyay", `${st.fileName || "liis"}: ${part.length}`);
      done += part.length;
    }
    st.importOpen = false; st.importText = ""; st.fileName = ""; st.plan = null;
    if (st.parent) st.open.add(st.parent);
    ctx.setFlash(`Waa la codsaday ✓ (${plan.creates.length} cusub, ${plan.updates.length} higaad)`);
  } catch {
    ctx.setFlash(`Waa la joojiyay ${done}/${ops.length} kaddib. Fayl isku mid ah mar kale geli: waxa hore loo kaydiyay lama laba jeerayo.`);
  }
  ctx.rerender();
}

async function onClick(e) {
  const b = e.target.closest("[data-lin-add],[data-lin-edit],[data-lin-del],[data-lin-cancel],[data-lin-import],[data-lin-apply],[data-lin-export]");
  if (!b) return;
  const s = b.dataset;
  if ("linAdd" in s) { st.parent = s.linAdd; st.edit = ""; st.confirmDel = ""; ctx.rerender(); scrollTo(0, 0); }
  else if ("linEdit" in s) { st.edit = s.linEdit; st.confirmDel = ""; ctx.rerender(); scrollTo(0, 0); }
  else if ("linCancel" in s) { st.edit = ""; ctx.rerender(); }
  else if ("linImport" in s) { st.importOpen = s.linImport === "1"; if (!st.importOpen) { st.plan = null; st.importText = ""; st.fileName = ""; } ctx.rerender(); }
  else if ("linApply" in s) { if (!b.disabled) { b.disabled = true; await applyPlan(); } }
  else if ("linExport" in s) download("abtirsiin.csv", exportCsv(nodes()));
  else if ("linDel" in s) {
    const id = s.linDel, n = nodes().find((x) => x.id === id);
    if (!n) return;
    if ((childrenMap(nodes()).get(id) || []).length) { st.confirmDel = ""; ctx.setFlash("Marka hore tirtir ama wareeji hoosaadyada magacan."); return ctx.rerender(); }
    if (st.confirmDel !== id) { st.confirmDel = id; return ctx.rerender(); }
    st.confirmDel = "";
    const batch = ctx.F.writeBatch(ctx.db);
    batch.delete(ctx.F.doc(ctx.db, "lineage", id));
    try { await ctx.commit(batch, "Abtirsiin: tirtir", n.name); ctx.setFlash("Magaca waa la tirtiray ✓"); } catch { ctx.setFlash("Lama tirtiri karin. Hubi internetka iyo ogolaanshaha."); }
    ctx.rerender();
  }
}

async function onSubmit(e) {
  const f = e.target, mode = f?.dataset?.lin;
  if (!mode) return;
  e.preventDefault(); e.stopImmediatePropagation(); // keep admin.js's own submit handler out of this form
  if (f.dataset.busy) return;
  f.dataset.busy = "1";
  const d = Object.fromEntries(new FormData(f)), all = nodes(), P = ctx.getP(), U = ctx.getU();
  const stamp = { createdAt: ctx.F.serverTimestamp(), createdBy: P?.name || "", createdByUid: U?.uid || "" };
  try {
    if (mode === "import") {
      st.importText = String(d.outline ?? "");
      st.importKind = d.kind in KINDS ? d.kind : "aabe";
      if (!st.fileName) st.importMode = "outline"; // pasted text is always an outline; a chosen file keeps its own format
      st.plan = buildPlan();
      return ctx.rerender();
    } else {
      const v = validateNode(d);
      if (!v.ok) { ctx.setFlash(v.error); return ctx.rerender(); }
      const parentId = mode === "edit" ? (d.parentId || "") : st.parent;
      if (mode === "edit" && !canMove(st.edit, parentId, all)) { ctx.setFlash("Waalid sidaas looma dooran karo."); return ctx.rerender(); }
      const dup = findDuplicate(v.value.name, parentId, all, mode === "edit" ? st.edit : "");
      if (dup) { ctx.setFlash(`“${dup.name}” hore ayuu halkan ugu jiray (magac ama higaad).`); return ctx.rerender(); }
      const batch = ctx.F.writeBatch(ctx.db);
      if (mode === "edit") {
        const old = all.find((x) => x.id === st.edit);
        batch.set(ctx.F.doc(ctx.db, "lineage", st.edit), { ...v.value, parentId, status: "approved", createdAt: old?.createdAt || ctx.F.serverTimestamp(), createdBy: old?.createdBy || "", createdByUid: old?.createdByUid || "", updatedAt: ctx.F.serverTimestamp() });
        await ctx.commit(batch, "Abtirsiin: sixid", v.value.name);
        st.edit = "";
        ctx.setFlash("Waa la kaydiyay ✓");
      } else {
        batch.set(ctx.F.doc(ctx.F.collection(ctx.db, "lineage")), { ...v.value, parentId, status: "approved", ...stamp });
        await ctx.commit(batch, "Abtirsiin: ku dar", v.value.name);
        if (parentId) st.open.add(parentId); // stay on the same parent so siblings can be added quickly
        ctx.setFlash("Waa la daray ✓");
      }
    }
  } catch {
    ctx.setFlash("Lama kaydin karin. Hubi internetka iyo ogolaanshaha Firebase.");
  } finally { delete f.dataset.busy; }
  ctx.rerender();
}
