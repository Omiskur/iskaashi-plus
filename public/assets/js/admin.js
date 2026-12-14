import { auth, A, db, F, call, uploadChatWallpaper, deleteChatWallpaperFile } from "./firebase.js";
import { applyTheme } from "./theme.js?v=1";
import { payBadge, safeLogo, fileToLogo } from "./pay-ui.js";
import { passwordResetForm, submitPasswordReset } from "./auth-ui.js?v=4";
import { $, esc, money, sum, bal, memIn, DUES, THEMES, CHAT_BACKGROUNDS, WALLETS, OTHER_PROVIDERS, ALL_WALLETS, PUBLIC_PAYMENT_CATEGORIES, today, byDate, txForm, readTx, txRow, ic, ROLES, roleKeys, roleNames, hasRole, auditFields, late, unpaid, initials, profileDisplayName, uid, normPhone, phoneEmail } from "./common.js?v=28";
import { D, watch, stop } from "./data.js";
import { ms, inboxItems, notifyButtons, bellPanel, envelopePanel, markRead, printReceipt } from "./notify-ui.js?v=24";
import { buildSummary } from "./publish.js?v=28";
import { applyLanguage, getLanguage, languageLocale, languageOptions, normalizeLanguage, setLanguage } from "./i18n.js?v=3";
import { linView, linInit } from "./lineage-admin.js?v=2";

const root = $("#app");
const CHAT_WALLPAPER_MAX = 2 * 1024 * 1024;
let flashT = 0;
let bellOpen = false, envOpen = false, rcptOpen = null;
let U = null, P = null, tab = "act", eid = null, mid = null, pend = null, secState = null, paymentSection = "settings", flash = "", unsub = null, started = false, profileError = false;
let txAdding = false, txMode = "in", txFilter = { query: "", type: "all", from: "", to: "" }, memberQuery = "", duesFilter = "all", userQuery = "", userRoleFilter = "all", logQuery = "";
let userStateFilter = "all", expandedUserId = null, expandedMemberAccountsId = null, createAccountMemberId = "", userPanel = "list", roleSaveResult = null, pendingRoleConfirmation = null, pendingRejectConfirmation = null;
let pendingSaveConfirmation = null, confirmedSaveForm = null, confirmedSaveSummary = "", activeSaveSummary = "";
const userDrafts = new Map(), userSectionById = new Map(), savingUsers = new Set(), pendingAdminWrites = new Set(), busyForms = new WeakSet();
const isAdmin = () => P?.accountStatus !== "suspended" && P?.accountStatus !== "removed" && hasRole(P, "admin");

let bootT = null;
A.onAuthStateChanged(auth, (u) => {
  unsub?.(); stop(); started = false; profileError = false; U = u; P = null; delete root.dataset.bootFailed; clearTimeout(bootT);
  if (!u) return login();
  screen(`<p class="mute" style="text-align:center">Waa la furayaa…</p>`);
  bootT = setTimeout(() => { if (!P) { root.dataset.bootFailed = "true"; screen(`<h1>Lama xiriiri karo</h1><p>Hubi internetka ama ogolaanshahaaga, kadibna dib u day.</p><button class="btn" onclick="location.reload()">Dib u day</button><button class="btn ghost" data-act="out">Ka bax</button>`); } }, 12000);
  unsub = F.onSnapshot(F.doc(db, "users", u.uid), (s) => { profileError = false; delete root.dataset.bootFailed; P = s.exists() ? s.data() : null; applyLanguage(P ? (P.language || "so") : getLanguage()); gate(); }, () => { profileError = true; root.dataset.bootFailed = "true"; P = null; gate(); });
});

function screen(html) { root.innerHTML = `<div class="center"><div class="card auth"><div class="logo">${ic("safe")}</div>${html}</div></div>`; applyLanguage(P ? (P.language || "so") : getLanguage(), root); }
function login() {
  screen(`<h1>Maamulka sare</h1><p class="hint">Gal akoon leh doorka maamulaha. Qofka aan maamul ahayn lama oggolaanayo boggan.</p><form id="af" class="form"><label>Email ama taleefan<input name="email" autocomplete="username" required></label><label>Erayga sirta<input name="pw" type="password" autocomplete="current-password" required></label><p class="err" id="ae" role="alert"></p><button class="btn">Gal</button></form><button class="link" type="button" data-act="forgot-password">Ma illowday erayga sirta?</button>`);
}
function gate() {
  if (!U) return;
  clearTimeout(bootT);
  if (profileError) { root.dataset.bootFailed = "true"; return screen(`<h1>Xogta lama heli karo</h1><p>Hubi internetka iyo ogolaanshahaaga Firebase, kadibna dib u day.</p><button class="btn" onclick="location.reload()">Dib u day</button><button class="btn ghost" data-act="out">Ku gal akoon maamul</button>`); }
  if (!P) return screen(`<h1>Profiilka ma jirto</h1><p>Akoonkaan ma laha xog dad (users) ah. Maamule u abuuro koontada, kadibna hubi bogga Xubnaha.</p><button class="btn ghost" data-act="out">Ku gal akoon maamul</button>`);
  if (P.accountStatus === "suspended" || P.accountStatus === "removed") return screen(`<h1>Akoonka waa ${P.accountStatus === "suspended" ? "la hakiyay" : "la xiray"}</h1><p>Ma geli kartid bogga maamulka. La xiriir maamulaha kale ee iskaashatada.</p><button class="btn ghost" data-act="out">Ka bax</button>`);
  if (!isAdmin()) return screen(`<h1>Ogolaansho ma jirto</h1><p>Akoonkaan wuxuu leeyahay doorarka “${esc(roleNames(P).join(" · ") || "aan la dejin")}”. Bogga maamulka waxaa geli kara maamulaha sare oo keliya.</p><button class="btn ghost" data-act="out">Ku gal akoon maamul</button>`);
  if (!started) { started = true; watch(["members", "tx", "users", "log", "contacts", "payments", "smslog", "memberNotices", "publicNotices", "appointments", "editRequests", "lineage", { col: "inbox", where: ["uid", "==", U.uid] }], () => render(), () => { flash = "Xogta lama heli karo."; render(true); }); }
  render(true);
}

function render(force) {
  applyTheme(D?.cfg?.theme);
  if (!P || !isAdmin()) return;
  if (!force && document.activeElement?.closest("form,select,input[type=search]")) return;
  const tabs = [["act", "Dhaqaaq", "act"], ["mem", "Xubnaha", "users"], ["lin", "Abtirsiin", "users"], ["usr", "Akkoonno", "users"], ["cfg", "Dejin", "cfg"], ["pub", "Dadweyne", "heart"], ["pay", "Lacag", "wallet"], ["bk", "Kaydin", "safe"]];
  const alerts = inboxItems(D.inbox, ["alert"]), msgs = inboxItems(D.inbox, ["receipt", "reminder"]);
  const pending = D.users.filter((u) => hasRole(u, "pending")).length, pendingReq = D.editRequests.filter((r) => r.status === "pending").length;
  const view = { act, mem: memv, lin: linView, usr, cfg, pub: pubv, pay: payv, bk }[tab]();
  const displayName = profileDisplayName(P, D.members);
  root.innerHTML = `<header class="top"><div class="in"><div><small>Maamul · ${esc(D.cfg.org)}</small><b>${money(D, bal(D))}</b></div><div class="top-actions">${notifyButtons(ic, alerts.filter((i) => i.unread).length, msgs.filter((i) => i.unread).length)}<span class="top-user" aria-label="Akoonka: ${esc(displayName)}" title="${esc(displayName)}"><span class="top-user-avatar" aria-hidden="true">${esc(initials(displayName))}</span><span class="top-user-name">${esc(displayName)}</span></span><label class="language-select"><span>Luqadda app-ka</span><select data-language aria-label="Luqadda app-ka">${languageOptions(P.language || "so")}</select></label><button class="ico" data-act="out" aria-label="Ka bax" title="Ka bax">${ic("out")}</button></div></div></header><main>${activeSaveSummary ? `<div class="note save-progress" role="status" aria-live="polite"><span class="save-spinner" aria-hidden="true"></span>${esc(activeSaveSummary)} — cusboonaysiinta way socotaa…</div>` : flash ? `<div class="note" role="status">${esc(flash)}</div>` : ""}${bellOpen ? bellPanel(alerts) : ""}${envOpen ? envelopePanel(msgs, rcptOpen) : ""}${view}</main><nav class="bar" style="--n:8">${tabs.map(([k, l, i]) => `<button data-tab="${k}" aria-current="${tab === k}">${ic(i)}<span>${l}</span>${(k === "usr" && pending) || (k === "act" && pendingReq) || (k === "pay" && D.payments.some((p) => p.status === "awaiting_verification")) ? '<i class="dot"></i>' : ""}</button>`).join("")}</nav>`;
  applyLanguage(P.language || "so", root);
  if (roleSaveResult) {
    const row = [...root.querySelectorAll("[data-user-row]")].find((item) => item.dataset.userRow === roleSaveResult.userId);
    row?.querySelector("[data-save-user]")?.insertAdjacentHTML("afterend", roleSaveResultMarkup(roleSaveResult));
  }
  if (pendingRoleConfirmation) {
    const row = [...root.querySelectorAll("[data-user-row]")].find((item) => item.dataset.userRow === pendingRoleConfirmation.userId);
    row?.querySelector("[data-save-user]")?.insertAdjacentHTML("afterend", roleConfirmationMarkup(pendingRoleConfirmation));
  }
  // Keep the confirmation visible for a few seconds (a snapshot re-render right after saving used to erase it instantly).
  if (flash) { clearTimeout(flashT); flashT = setTimeout(() => { flash = ""; document.querySelector("main > .note")?.remove(); }, 4000); }
}

function needsSaveConfirmation(form) {
  return !!form.dataset.notice || !!form.dataset.appointment || form.id === "tf" || form.id === "mf" || form.id === "sf" ||
    form.id === "pf" || form.id === "pset" || form.id === "wfm" || form.id === "rmf" ||
    form.id === "smsf" || form.id === "uaf" || form.id === "rp" || form.id?.startsWith("pf-");
}

function saveSummary(form, data) {
  if (form.dataset.notice) {
    const channel = form.dataset.notice === "publicNotices" ? "fariin dadweyne" : "fariin xubnaha";
    return `Diri ${channel}: “${data.title.trim()}”`;
  }
  if (form.dataset.appointment) return `Ku dar ballan dadweyne: “${data.title.trim()}”`;
  if (form.id === "tf") {
    const tx = readTx(form, form.dataset.t), who = tx.party === "public" ? tx.donor || "Qof dadweyne" : D.members.find((m) => m.id === tx.party)?.name || tx.party;
    return `${eid ? "Sixidda" : "Diiwaangelinta"} dhaqdhaqaaq: ${tx.cat} · ${money(D, tx.amt)} · ${who}`;
  }
  if (form.id === "mf") return `${mid ? "Cusboonaysiinta" : "Ku darista"} xubinta: ${data.name.trim()}`;
  if (form.id === "sf") {
    const background = data.chatBackground === "custom" ? "sawir admin soo geliyo" : CHAT_BACKGROUNDS.find((item) => item.id === data.chatBackground)?.name || CHAT_BACKGROUNDS[0].name;
    return `Dejimaha iskaashatada: ${data.org.trim() || "Iskudan"} · asalka chat-ka: ${background}`;
  }
  if (form.id === "pf") return `Bogga dadweynaha: ${data.on === "on" ? "soo bandhig" : "qarin"} · fariinta iyo qaybaha muuqda`;
  if (form.id === "pset") {
    const categories = [...new Set(new FormData(form).getAll("categories"))].join(", ") || "ma jiro";
    return `Dejinta lacag-bixinta · qaybaha: ${categories}`;
  }
  if (form.id?.startsWith("pf-")) {
    const provider = OTHER_PROVIDERS.find((item) => item.id === form.dataset.prov);
    return `Dejinta ${provider?.name || "bixiyaha lacagta"}: ${data.on === "on" ? "shid" : "dami"} · ${data.mode === "manual" ? "gacan" : "toos"}`;
  }
  if (form.id === "wfm") return "Xogta xiriirka WaafiPay (furayaasha gaarka ah)";
  if (form.id === "smsf") return `Dejinta SMS: ${data.on === "on" ? "shid" : "dami"} · maalmaha ${data.days.trim() || "caadiga ah"}`;
  if (form.id === "rmf") return `Kanaallada xusuusinta: ${[data.envelope === "on" ? "fariimaha xubnaha" : "", data.webhook === "on" ? "webhook" : ""].filter(Boolean).join(" iyo ") || "dami"}`;
  if (form.id === "uaf") return `Akoon gelitaan cusub: ${data.name.trim()}`;
  if (form.id === "rp") return `Dib u dejinta erayga sirta: ${D.users.find((u) => u.id === data.uid)?.name || "akoonta la doortay"}`;
  return "Isbeddelka dejinta";
}

function showSaveConfirmation(form, data) {
  const summary = saveSummary(form, data);
  pendingSaveConfirmation = { form, summary };
  root.insertAdjacentHTML("beforeend", `<dialog class="save-dialog" data-save-dialog aria-labelledby="save-dialog-title"><div class="save-dialog-icon" aria-hidden="true">?</div><h2 id="save-dialog-title">Xaqiiji isbeddelka</h2><p>Ma hubtaa inaad sii waddo? Waxaad cusboonaysiinaysaa:</p><b>${esc(summary)}</b><div class="save-dialog-actions"><button type="button" class="btn ghost" data-save-cancel>Jooji</button><button type="button" class="btn" data-save-confirm>Haa, sii wad</button></div></dialog>`);
  const dialog = root.querySelector("[data-save-dialog]");
  dialog.addEventListener("close", () => {
    if (pendingSaveConfirmation?.form === form) pendingSaveConfirmation = null;
  }, { once: true });
  dialog.showModal();
  dialog.querySelector("[data-save-confirm]")?.focus();
}

function startSaveProgress(form, summary) {
  activeSaveSummary = summary;
  flash = "";
  const button = form.querySelector('button[type="submit"], button:not([type])');
  if (button) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Waa la kaydinayaa…";
    const status = document.createElement("p");
    status.className = "save-progress-inline";
    status.setAttribute("role", "status");
    status.textContent = `${summary} — fadlan sug.`;
    button.insertAdjacentElement("beforebegin", status);
  }
}

function act() {
  const e = eid && D.tx.find((x) => x.id === eid), editing = !!e || txAdding;
  const form = editing ? `<h2>${e ? "Sixid dhaqdhaqaaq" : "Diiwaangeli dhaqdhaqaaq cusub"}</h2>${e ? "" : `<div class="seg"><button type="button" data-mode="in" aria-pressed="${txMode === "in"}">Soo-gal</button><button type="button" data-mode="out" aria-pressed="${txMode === "out"}">Kharash</button></div>`}${txForm(D, e?.type || txMode, e || {}, { allowPublic: true })}<button class="btn ghost" data-act="cancel">Jooji</button>` : "";
  const filt = `<div class="card form"><label>Raadi dhaqdhaqaaq<input id="txq" type="search" value="${esc(txFilter.query)}" placeholder="Magac, nooc, qayb ama faahfaahin"></label><div class="two"><label>Nooca<select data-txf="type"><option value="all"${txFilter.type === "all" ? " selected" : ""}>Dhammaan</option><option value="in"${txFilter.type === "in" ? " selected" : ""}>Soo-gal</option><option value="out"${txFilter.type === "out" ? " selected" : ""}>Kharash</option></select></label><label>Laga bilaabo<input type="date" data-txf="from" value="${esc(txFilter.from)}"></label></div><label>Ilaa taariikhda<input type="date" data-txf="to" value="${esc(txFilter.to)}"></label><div class="acts"><button type="button" class="btn ghost" data-act="reset-txf">Nadiifi shaandhaynta</button><button type="button" class="btn ghost" data-act="csv-filtered">Soo deji natiijooyinka (CSV)</button></div></div>`;
  return `${reqAdminPanel()}${overview()}${editing ? "" : '<button class="btn" data-act="addtx">＋ Diiwaangeli dhaqdhaqaaq</button>'}${form}<h2>Dhaqdhaqaaqyada (${D.tx.length})</h2>${filt}<div id="tx-results">${txList()}</div>`;
}

const REQ_FIELDS = { amt: "Qadar", date: "Taariikh", note: "Faahfaahin" };
function reqAdminPanel() {
  const list = D.editRequests.filter((r) => r.status === "pending").sort((a, b) => (a.requested_at?.toMillis?.() || 0) - (b.requested_at?.toMillis?.() || 0));
  if (!list.length) return "";
  return `<h2>Codsiyada sixitaanka (${list.length})</h2><div class="card list">${list.map((r) => {
    const t = D.tx.find((x) => x.id === r.txId), p = r.proposed || {};
    const who = t ? (D.members.find((m) => m.id === t.party)?.name || t.donor || t.party) : "";
    const chg = Object.entries(p).map(([k, v]) => `${esc(REQ_FIELDS[k] || k)}: ${esc(t?.[k] ?? "—")} → ${esc(v)}`).join(" · ");
    return `<div class="it"><div class="tx"><b>${r.action === "delete" ? "Tirtirid" : "Sixid"} · ${esc(r.requested_by_name || "")}</b><small>${t ? `${esc(who)} · ${money(D, t.amt)} · ${esc(t.date)}` : "Dhaqdhaqaaqa lama helin"}</small>${chg ? `<small>${chg}</small>` : ""}<small>Sabab: ${esc(r.reason)}</small><div class="acts"><button class="chip ok" data-rq-ok="${esc(r.id)}">Ogolow</button><button class="chip danger" data-rq-no="${esc(r.id)}">Diid</button></div></div></div>`;
  }).join("")}</div>`;
}
async function resolveRequest(id, ok) {
  const r = D.editRequests.find((x) => x.id === id), key = `req:${id}`;
  if (!r || r.status !== "pending" || pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  try {
    const t = D.tx.find((x) => x.id === r.txId), batch = F.writeBatch(db);
    let nextTx = D.tx;
    if (ok && !t) { flash = "Dhaqdhaqaaqa lama helin; codsiga diid."; return; }
    if (ok && r.action === "delete") { batch.delete(F.doc(db, "tx", r.txId)); nextTx = D.tx.filter((x) => x.id !== r.txId); }
    else if (ok) {
      const p = r.proposed || {}, patch = {};
      if (Number.isFinite(p.amt) && p.amt > 0) patch.amt = p.amt;
      if (typeof p.date === "string" && p.date) patch.date = p.date;
      if (typeof p.note === "string") patch.note = p.note.slice(0, 80);
      if (!Object.keys(patch).length) { flash = "Codsigu wax isbeddel ah ma leh."; return; }
      batch.update(F.doc(db, "tx", r.txId), { ...patch, edited_by_user_id: U.uid, edited_at: F.serverTimestamp() });
      nextTx = D.tx.map((x) => x.id === r.txId ? { ...x, ...patch } : x);
    }
    batch.update(F.doc(db, "editRequests", id), { status: ok ? "approved" : "rejected", resolved_by_user_id: U.uid, resolved_at: F.serverTimestamp() });
    await commitAdminBatch(batch, ok ? "Codsi sixitaan la ogolaaday" : "Codsi sixitaan la diiday", `${r.action} · ${r.txId} · ${r.requested_by_name || ""}`, { ...D, tx: nextTx });
    D.tx = nextTx;
    flash = ok ? "Codsiga waa la ogolaaday ✓" : "Codsiga waa la diiday ✓";
  } catch { flash = "Codsiga lama dhammaystirin. Isku day mar kale."; }
  finally { pendingAdminWrites.delete(key); render(true); }
}

function txList() {
  const rows = filteredTx();
  return `<div class="card list">${rows.map((x) => txRow(D, x, `<div class="acts"><button class="chip" data-ed="${esc(x.id)}">Sixid</button><button class="chip ${pend === x.id ? "danger" : ""}" data-del="${esc(x.id)}">${pend === x.id ? "Hubi: tirtir" : "Tirtir"}</button></div>`)).join("") || '<p class="empty">Wax dhaqdhaqaaq ah lama helin.</p>'}</div>`;
}

function filteredTx() {
  const q = txFilter.query.trim().toLowerCase();
  return [...D.tx].filter((x) => {
    const name = x.type === "in" ? (x.party === "public" ? x.donor || "Deeq dadweyne" : D.members.find((m) => m.id === x.party)?.name || "") : x.party;
    const text = [name, x.cat, x.ev, x.note, x.location, x.date, x.amt].join(" ").toLowerCase();
    return (txFilter.type === "all" || x.type === txFilter.type) &&
      (!txFilter.from || x.date >= txFilter.from) && (!txFilter.to || x.date <= txFilter.to) &&
      (!q || text.includes(q));
  }).sort(byDate);
}

function usr() {
  const pending = D.users.filter((u) => hasRole(u, "pending") && (u.accountStatus || "active") === "active").length;
  const approved = D.users.filter((u) => !hasRole(u, "pending") && (u.accountStatus || "active") === "active").length;
  const stateButton = (key, label, count) => `<button type="button" data-user-state="${key}" aria-pressed="${userStateFilter === key}">${label} (${count})</button>`;
  const suspended = D.users.filter((u) => u.accountStatus === "suspended").length;
  const rejected = D.users.filter((u) => u.applicationStatus === "rejected" && u.accountStatus === "removed").length;
  const removed = D.users.filter((u) => u.accountStatus === "removed" && !(u.applicationStatus === "rejected")).length;
  const nav = `<nav class="user-workspace-nav" aria-label="Maamulka akoonnada">${[
    ["list", "Akkoonno"],
    ["create", "＋ Akkoon cusub"],
    ["reset", "Dib u deji erayga sirta"],
  ].map(([key, label]) => `<button type="button" data-user-panel="${key}" aria-pressed="${userPanel === key || (userPanel === "edit" && key === "list")}">${label}</button>`).join("")}</nav>`;
  const filters = `<div class="seg three">${stateButton("all", "Dhammaan", D.users.length)}${stateButton("pending", "Sugaya", pending)}${stateButton("approved", "Firfircoon", approved)}</div><div class="card form"><label>Raadi qof<input id="userq" type="search" value="${esc(userQuery)}" placeholder="Magac, taleefan ama email"></label><label>Xaaladda<select id="user-state-filter"><option value="all"${userStateFilter === "all" ? " selected" : ""}>Dhammaan xaaladaha</option><option value="pending"${userStateFilter === "pending" ? " selected" : ""}>Sugaya</option><option value="approved"${userStateFilter === "approved" ? " selected" : ""}>Firfircoon</option><option value="suspended"${userStateFilter === "suspended" ? " selected" : ""}>La hakiyay (${suspended})</option><option value="removed"${userStateFilter === "removed" ? " selected" : ""}>La xiray (${removed})</option><option value="rejected"${userStateFilter === "rejected" ? " selected" : ""}>Codsi la diiday (${rejected})</option></select></label><label>Shaandhee liiska (doorka)<small>Shaandhayntani role ma beddesho.</small><select id="user-role-filter"><option value="all">Dhammaan doorarka</option>${Object.entries(ROLES).map(([k, v]) => `<option value="${k}"${userRoleFilter === k ? " selected" : ""}>${v}</option>`).join("")}</select></label></div><p class="hint">Fur akoon si aad u maamusho hal qayb markiiba.</p>`;
  const header = `<header class="user-workspace-header"><h2>Akkoonno iyo doorar</h2><p class="hint">Maamul akoonnada, doorarka iyo xiriirka xubnaha. Akkoon firfircoon wuxuu ahaan karaa role la'aan; xogta xubinnimadu way sii jiraysaa.</p></header>`;
  const content = userPanel === "create" ? createAccountForm()
    : userPanel === "reset" ? resetForm()
      : userPanel === "edit" ? `<button type="button" class="chip user-back" data-user-panel="list">← Ku noqo akoonnada</button><div id="user-results">${userList()}</div>`
        : `${filters}<div id="user-results">${userList()}</div>`;
  return `<section class="user-workspace">${header}${nav}<div class="user-workspace-content">${content}</div></section>`;
}

function userList() {
  const q = userQuery.trim().toLowerCase();
  const sourceUsers = userPanel === "edit" ? D.users.filter((u) => u.id === expandedUserId) : D.users;
  const users = [...sourceUsers].filter((u) => {
    const roles = roleKeys(u), status = u.accountStatus || "active", isPending = hasRole(u, "pending") && status === "active", isRejected = u.applicationStatus === "rejected" && status === "removed", text = [u.name, u.phone, u.email, ...roleNames(u)].join(" ").toLowerCase();
    const stateMatches = userStateFilter === "all" || (userStateFilter === "pending" && isPending) ||
      (userStateFilter === "approved" && !isPending && status === "active") ||
      (userStateFilter === "rejected" && isRejected) ||
      (userStateFilter === "removed" && status === "removed" && !isRejected) ||
      (userStateFilter === status && !isRejected);
    return stateMatches &&
      (userRoleFilter === "all" || roles.includes(userRoleFilter)) && (!q || text.includes(q));
  }).sort((a, b) => (hasRole(a, "pending") && (a.accountStatus || "active") === "active" ? -1 : 0) - (hasRole(b, "pending") && (b.accountStatus || "active") === "active" ? -1 : 0) || (a.name || "").localeCompare(b.name || ""));
  const filtersActive = !!q || userStateFilter !== "all" || userRoleFilter !== "all";
  const rows = users.map((u) => {
    const draft = userDraft(u);
    const savedRoles = roleKeys(u).filter((r) => r !== "pending").sort();
    const changed = JSON.stringify([...draft.roles].sort()) !== JSON.stringify(savedRoles) || draft.memberId !== (u.memberId || "") || draft.publicRoleConsent !== (u.publicRoleConsent === true) || !!draft.perms?.collect !== !!u.perms?.collect || !!draft.perms?.pay !== !!u.perms?.pay || !!draft.perms?.can_print_others !== !!u.perms?.can_print_others;
    const status = u.accountStatus || "active", isPending = hasRole(u, "pending") && status === "active", isRejected = u.applicationStatus === "rejected" && status === "removed", expanded = userPanel === "edit" && expandedUserId === u.id;
    const disabled = u.id === U.uid || savingUsers.has(u.id) || status === "removed" || pendingRoleConfirmation?.userId === u.id || pendingRejectConfirmation?.userId === u.id;
    const statusText = isRejected ? "Codsi la diiday" : isPending ? "Sugaya oggolaanshaha maamulaha" : status === "suspended" ? "Akoon la hakiyay" : status === "removed" ? "Akoon la xiray" : "Akoon firfircoon";
    const statusClass = isPending || status !== "active" ? "bad" : "ok";
    const nextStatus = status === "removed" ? "active" : status === "suspended" ? "active" : "suspended";
    const actionText = status === "removed" ? "Dib u fur (xubin caadi ah)" : status === "suspended" ? "Dib u hawlgeli" : "Hakadi gelitaanka";
    const created = u.created?.toDate?.()?.toLocaleString(languageLocale(P.language || getLanguage())) || u.createdAt?.toDate?.()?.toLocaleString(languageLocale(P.language || getLanguage())) || (u.created ? esc(u.created) : "Lama hayo");
    const linkedMember = D.members.find((m) => m.id === draft.memberId);
    const verifiedRoleBadges = status === "active" && !isPending ? roleNames(u).map((role) => `<span class="chip ok">✓ ${esc(role)} · La xaqiijiyay</span>`).join("") : "";
    const selectedRoleRemovals = draft.roles.map((role) => `<button type="button" class="chip danger" data-remove-role="${esc(u.id)}" data-role-key="${esc(role)}"${disabled ? " disabled" : ""}>Ka saar ${esc(ROLES[role] || role)}</button>`).join("");
    const roleHelp = isPending ? "Dooro hal ama ka badan si aad u ansixiso akoonka." : "Ka saar roles-ka oo dhan haddii loo baahdo. Akkoonku wuu sii firfircoonaanayaa, balse ma geli karo adeegyada u baahan role.";
    const rejectionPrompt = pendingRejectConfirmation?.userId === u.id ? rejectionConfirmationMarkup(pendingRejectConfirmation) : "";
    const accountActions = u.id === U.uid
      ? '<p class="hint">Ma beddeli kartid xaaladda ama doorarka akoonka aad hadda ku jirto.</p>'
      : isPending
        ? `<div class="acts account-actions"><button type="button" class="chip danger" data-reject-application="${esc(u.id)}">Diid codsiga</button></div>`
        : `<div class="acts account-actions"><button type="button" class="chip" data-user-status="${nextStatus}" data-user-id="${esc(u.id)}">${actionText}</button>${status !== "removed" ? `<button type="button" class="chip danger" data-user-status="removed" data-user-id="${esc(u.id)}">Xir oo ka saar akoonka</button>` : ""}</div>`;
    const activeSection = userSectionById.get(u.id) || "roles";
    const sections = [
      { key: "profile", title: "Faahfaahin", content: `<div class="two"><div><small>Magaca</small><b>${esc(u.name || "Lama hayo")}</b></div><div><small>Taleefan</small><b>${esc(u.phone ? "+" + u.phone : "Lama hayo")}</b></div><div><small>Email</small><b>${esc(u.email || "Lama hayo")}</b></div><div><small>La diiwaangeliyay</small><b>${created}</b></div><div><small>Aqoonsiga akoonka</small><b>${esc(u.id)}</b></div></div>` },
      { key: "roles", title: "Doorarka", content: `${isPending ? `<div class="note"><b>Waxa uu sugayaa:</b> Maamuluhu inuu eego xogta, u qoondeeyo hal ama ka badan doorar, kadibna kaydiyo si akoonka loo ansixiyo.${D.members.length ? " Haddii uu hore ugu jiro liiska xubnaha, ku xiriiri xubintaas." : ""}</div>` : ""}<fieldset class="role-picker"><legend>${isPending ? "Doorarka lagu ansixinayo (mid ama ka badan)" : "Doorarka (dooro dhowr haddii loo baahdo)"}</legend>${Object.entries(ROLES).filter(([k]) => k !== "pending").map(([k, l]) => `<label><input type="checkbox" data-role="${esc(u.id)}" value="${esc(k)}"${draft.roles.includes(k) ? " checked" : ""}${disabled ? " disabled" : ""}>${esc(l)}</label>`).join("")}</fieldset><div class="role-actions"><small>${roleHelp}</small>${!isPending ? `<button type="button" class="chip" data-user-basic="${esc(u.id)}" ${disabled ? "disabled" : ""}>U qoondee xubin caadi ah</button>` : ""}${selectedRoleRemovals ? `<div class="role-removals">${selectedRoleRemovals}</div>` : ""}</div>` },
      { key: "member", title: "Xubinta", content: `<label>Xubinta lala xiriirinayo<select data-link="${esc(u.id)}" aria-label="Xubinta la xiriirta" ${disabled ? "disabled" : ""}><option value="">— xubin la xiriirin —</option>${D.members.filter((m) => (m.membershipStatus || "active") === "active").map((m) => `<option value="${esc(m.id)}"${draft.memberId === m.id ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>` },
      { key: "public", title: "Dadweyne", content: `<div class="public-consent-setting"><h3>Magaca iyo xilalka dadweynaha</h3><p class="hint">Magaca xubinta waxaa lagu soo bandhigi karaa bogga dadweynaha oo keliya marka ay si cad u oggolaato. Xogta taleefanka iyo xiriirka lama daabaco. Doorarka gudaha sida hanti-dhowrka iyo diiwaangelintu magac ahaan lama muujiyo.</p><label class="ck"><input type="checkbox" data-public-role-consent="${esc(u.id)}"${draft.publicRoleConsent ? " checked" : ""}${disabled ? " disabled" : ""}> Xubintu way oggolaatay in magaceeda iyo xilalka dadweynaha lagu muujiyo</label></div>` },
      { key: "permissions", title: "Oggolaansho", content: permBox({ ...u, roles: draft.roles, perms: draft.perms, disabled }) },
      { key: "status", title: "Xaalad", content: `<div><small>Xaaladda hadda</small><b>${statusText}</b></div>${rejectionPrompt}${accountActions}` },
    ];
    const sectionNav = `<nav class="user-section-tabs" role="tablist" aria-label="Qaybaha akoonka">${sections.map(({ key, title }) => `<button type="button" role="tab" id="user-tab-${esc(u.id)}-${key}" class="user-section-tab" data-user-section="${key}" aria-controls="user-panel-${esc(u.id)}-${key}" aria-selected="${activeSection === key}">${title}</button>`).join("")}</nav>`;
    const selectedSection = sections.find(({ key }) => key === activeSection) || sections[1];
    const selfLockNotice = u.id === U.uid ? '<div class="note user-self-notice">Kani waa akoonka aad hadda ku gashay. Si looga hortago in maamulka lagaa xiro, role-yada iyo xaaladda akoonkan lama beddeli karo.</div>' : "";
    const saveAction = u.id === U.uid ? "" : `<button type="button" class="btn" data-save-user="${esc(u.id)}" ${!changed || disabled ? "disabled" : ""}>${savingUsers.has(u.id) ? "Kaydinaya…" : isPending ? "Ansixi oo kaydi doorarka" : "Kaydi isbeddellada"}</button>`;
    const editor = expanded ? `<section class="user-detail">${selfLockNotice}${sectionNav}<div class="user-editor-panel" id="user-panel-${esc(u.id)}-${selectedSection.key}" role="tabpanel" aria-labelledby="user-tab-${esc(u.id)}-${selectedSection.key}">${selectedSection.content}</div>${saveAction ? `<div class="user-editor-actions">${saveAction}</div>` : ""}</section>` : "";
    return `<article class="user-account card" data-user-row="${esc(u.id)}"><div class="it"><div class="av ${statusClass === "bad" ? "exp" : "inc"}">${esc(initials(u.name))}</div><div class="tx"><b>${esc(u.name || "Magac ma jiro")}</b><span class="chip ${statusClass}">${statusText}</span><small>${esc(u.phone ? "+" + u.phone : u.email || "Xiriir lama hayo")}</small><small class="role-summary">${esc(roleNames(u).join(" · ") || (isPending ? "Door weli lama siin" : "Door lama hayo"))}</small>${verifiedRoleBadges ? `<div class="acts">${verifiedRoleBadges}</div>` : ""}</div>${expanded ? "" : `<button type="button" class="chip" data-open-user="${esc(u.id)}">Maamul akoonka</button>`}</div>${editor}</article>`;
  }).join("");
  return `<div class="card list">${rows || (filtersActive
    ? '<div class="empty user-empty"><p>Qof ku habboon lama helin. Shaandhaynta ayaa laga yaabaa inay qarisay akoonka.</p><button type="button" class="btn ghost" data-clear-user-filters="true">Nadiifi shaandhaynta</button></div>'
    : '<p class="empty">Akoon lama helin.</p>')}</div>`;
}

function userDraft(u) {
  const saved = userDrafts.get(u.id) || {};
  return {
    roles: saved.roles ?? roleKeys(u).filter((r) => r !== "pending"),
    memberId: saved.memberId ?? u.memberId ?? "",
    publicRoleConsent: saved.publicRoleConsent ?? (u.publicRoleConsent === true),
    perms: { ...(u.perms || {}), ...(saved.perms || {}) },
  };
}

function clearRoleSaveResult(id) {
  if (roleSaveResult?.userId === id) roleSaveResult = null;
  if (pendingRoleConfirmation?.userId === id) pendingRoleConfirmation = null;
}

function roleConfirmationMarkup(confirmation) {
  const labels = (roles) => roles.map((role) => ROLES[role] || role).join(" · ") || "Door ma laha";
  const memberOnly = confirmation.after.length === 1 && confirmation.after[0] === "member";
  const roleless = confirmation.after.length === 0;
  const explanation = roleless
    ? "Dhammaan roles-ka waa laga qaadayaa. Akoonku wuu sii firfircoonaanayaa, laakiin ma geli karo adeegyada u baahan role ilaa mid cusub loo qoondeeyo."
    : memberOnly
      ? "Doorarka shaqo ee hadda waa laga qaadi doonaa. Xubin caadi ah role kale ayaa mustaqbalka loo qoondeyn karaa."
      : "Isbeddelkan wuxuu dhaqan gelayaa marka aad xaqiijiso kaydinta.";
  return `<section class="role-confirmation" role="group" aria-labelledby="role-confirmation-title" data-role-confirmation="${esc(confirmation.userId)}"><div class="role-confirmation-head"><span class="role-confirmation-icon" aria-hidden="true">!</span><div><b id="role-confirmation-title">Xaqiiji isbeddelka doorarka</b><small>Akoonka: ${esc(confirmation.name || "Magac ma jiro")} · ${esc(confirmation.userId)}</small></div></div><div class="role-save-roles"><div><small>Role hadda</small><b>${esc(labels(confirmation.before))}</b></div><span aria-hidden="true">→</span><div><small>Role cusub</small><b>${esc(labels(confirmation.after))}</b></div></div><p>${explanation}</p><div class="role-confirmation-actions"><button type="button" class="btn ghost" data-cancel-role-confirmation="${esc(confirmation.userId)}">Jooji</button><button type="button" class="btn" data-confirm-role-save="${esc(confirmation.userId)}">Haa, kaydi doorarka</button></div></section>`;
}

function rejectionConfirmationMarkup(confirmation) {
  return `<section class="role-confirmation rejection-confirmation" role="group" aria-labelledby="rejection-confirmation-title" data-rejection-confirmation="${esc(confirmation.userId)}"><div class="role-confirmation-head"><span class="role-confirmation-icon" aria-hidden="true">!</span><div><b id="rejection-confirmation-title">Xaqiiji diidmada codsiga</b><small>Akoonka: ${esc(confirmation.name || "Magac ma jiro")} · ${esc(confirmation.userId)}</small></div></div><p>Akoonka gelitaankiisa waa la xirayaa, doorkiisa shaqona waa laga qaadi doonaa. Diiwaanka xubinnimada iyo taariikhdiisa lama tirtirayo.</p><div class="role-confirmation-actions"><button type="button" class="btn ghost" data-cancel-rejection="${esc(confirmation.userId)}">Jooji</button><button type="button" class="chip danger" data-confirm-rejection="${esc(confirmation.userId)}">Haa, diid codsiga</button></div></section>`;
}

function roleSaveResultMarkup(result) {
  const status = result.success
    ? result.publicUpdated === false ? "Bogga dadweynaha wali lama cusboonaysiin" : "La kaydiyay"
    : "Lama kaydin";
  const description = !result.success
    ? "Doorashadii cusub weli lama kaydin. Dib u eeg koodhka qaladka, kadibna mar kale kaydi."
    : result.publicUpdated === true ? "Liiska dadweynaha waa lala waafajiyay."
      : result.publicUpdated === false ? "Doorarka waa la kaydiyay, balse summary-ga dadweynaha lama cusboonaysiin."
        : "Daabacaadda bogga dadweynaha way dansan tahay.";
  const error = result.errorCode ? `<small class="role-save-error">Koodhka qaladka: ${esc(result.errorCode)}</small>` : "";
  const retry = result.success && result.publicUpdated === false
    ? `<button type="button" class="chip" data-refresh-public-roles="${esc(result.userId)}"${pendingAdminWrites.has(`role-summary:${result.userId}`) ? " disabled" : ""}>${pendingAdminWrites.has(`role-summary:${result.userId}`) ? "Cusboonaysiinaya…" : "Dib u cusboonaysii liiska dadweynaha"}</button>`
    : "";
  return `<section class="role-save-result ${result.success ? result.publicUpdated === false ? "partial" : "success" : "failure"}" role="status" data-role-save-result="${esc(result.userId)}"><div class="role-save-head"><b>${result.success ? "Isbeddelka role-ka waa la kaydiyay" : "Isbeddelka role-ka lama kaydin"}</b><span class="chip ${result.success ? result.publicUpdated === false ? "bad" : "ok" : "bad"}">${status}</span></div><div class="role-save-roles"><div><small>Role hore</small><b>${esc(roleNames({ roles: result.before }).join(" · ") || "Door ma laha")}</b></div><span aria-hidden="true">→</span><div><small>Role cusub</small><b>${esc(roleNames({ roles: result.after }).join(" · ") || "Door ma laha")}</b></div></div><p>${description}</p>${error}${retry}${result.savedAt ? `<small>Waqtiga kaydinta: ${esc(result.savedAt)}</small>` : ""}</section>`;
}

function createAccountForm() {
  const members = D.members.filter((m) => (m.membershipStatus || "active") === "active");
  return `<section class="card user-tool-panel"><h3>U samee xubin akoon gelitaan</h3><p class="hint">Akoonka cusub wuxuu helayaa doorka aasaasiga ah ee “Xubin caadi ah”. U gudbi qofka lambarka taleefanka iyo erayga sirta ah ee ku meelgaarka ah; ha ku dirin diiwaanka dhaqdhaqaaqa.</p><form id="uaf" class="form"><label>Magaca<input name="name" maxlength="80" required></label><label>Taleefanka (+252…)<input name="phone" type="tel" inputmode="tel" required></label><label>Eray sir ah oo ku meelgaar ah (ugu yaraan 8 xaraf)<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label><label>Xubinta lala xiriirinayo<select name="memberId"><option value="">— hadda ha xiriirin —</option>${members.map((m) => `<option value="${esc(m.id)}"${m.id === createAccountMemberId ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label><button class="btn">Abuur akoonka</button></form></section>`;
}

function openUserRoleEditor(id) {
  tab = "usr";
  userPanel = "edit";
  userQuery = "";
  userStateFilter = "all";
  userRoleFilter = "all";
  expandedUserId = id;
  createAccountMemberId = "";
  render(true);
  scrollTo(0, 0);
}

function openMemberAccountSearch() {
  tab = "usr";
  userPanel = "list";
  userQuery = "";
  userStateFilter = "all";
  userRoleFilter = "all";
  expandedUserId = null;
  createAccountMemberId = "";
  flash = "Raadi akoonka jira, kadibna dooro xubintan liiska “Xubinta lala xiriirinayo”.";
  render(true);
  scrollTo(0, 0);
}

function openMemberAccountCreation(memberId) {
  tab = "usr";
  userPanel = "create";
  userQuery = "";
  userStateFilter = "all";
  userRoleFilter = "all";
  expandedUserId = null;
  createAccountMemberId = memberId;
  render(true);
  scrollTo(0, 0);
  setTimeout(() => $("#uaf [name=name]")?.focus(), 0);
}

async function saveUser(id, confirmed = false) {
  const u = D.users.find((x) => x.id === id);
  if (!u) return;
  const wasPending = hasRole(u, "pending");
  const draft = userDraft(u);
  if (draft.roles.some((role) => !Object.prototype.hasOwnProperty.call(ROLES, role) || role === "pending") || (wasPending && !draft.roles.length)) { flash = "Dooro ugu yaraan hal door oo sax ah."; render(true); return; }
  const currentRoles = roleKeys(u).filter((role) => role !== "pending").sort();
  const nextRoles = [...draft.roles].sort();
  const rolesChanged = JSON.stringify(currentRoles) !== JSON.stringify(nextRoles);
  const publicRoleChanged = draft.publicRoleConsent !== (u.publicRoleConsent === true);
  if (rolesChanged) {
    if (!confirmed) {
      pendingRoleConfirmation = { userId: id, name: u.name || "", before: currentRoles, after: nextRoles };
      render(true);
      return;
    }
    const pending = pendingRoleConfirmation;
    if (pending?.userId !== id || JSON.stringify(pending.before) !== JSON.stringify(currentRoles) || JSON.stringify(pending.after) !== JSON.stringify(nextRoles)) {
      pendingRoleConfirmation = null;
      flash = "Doorarku way isbedeleen. Dib u eeg doorashada oo mar kale kaydi.";
      render(true);
      return;
    }
    pendingRoleConfirmation = null;
  }
  savingUsers.add(id);
  render(true);
  try {
    const perms = {
      ...(nextRoles.some((role) => ["viewer", "adder"].includes(role)) ? { collect: !!draft.perms.collect, pay: !!draft.perms.pay } : { collect: false, pay: false }),
      can_print_others: !!nextRoles.length && !(nextRoles.length === 1 && nextRoles[0] === "member") && !!draft.perms.can_print_others,
    };
    const primaryRole = nextRoles.includes(u.role) ? u.role : nextRoles[0];
    const roleFields = nextRoles.length ? { role: primaryRole, roles: nextRoles } : { role: "", roles: [] };
    const updatedUser = { ...u, ...roleFields, memberId: draft.memberId, publicRoleConsent: draft.publicRoleConsent, perms, applicationStatus: "approved" };
    const nextData = { ...D, users: D.users.map((user) => user.id === id ? updatedUser : user) };
    const batch = F.writeBatch(db);
    batch.set(F.doc(db, "users", id), { ...roleFields, memberId: draft.memberId, publicRoleConsent: draft.publicRoleConsent, perms, applicationStatus: "approved" }, { merge: true });
    await commitAdminBatch(batch, "Doorar iyo xiriir xubin", `${id}: ${nextRoles.join(", ") || "door ma laha"} · ${draft.memberId || "xubin lama xiriirin"} · bandhig dadweyne: ${draft.publicRoleConsent ? "oggolaansho la helay" : "maya"}`);
    userDrafts.delete(id);
    D.users = nextData.users;
    if (wasPending) { userStateFilter = "approved"; userRoleFilter = "all"; expandedUserId = id; }
    const name = u.name || "Akoonka";
    const savedRoles = nextRoles.map((role) => ROLES[role] || role).join(" · ");
    roleSaveResult = rolesChanged ? {
      userId: id,
      before: currentRoles,
      after: nextRoles,
      success: true,
      publicUpdated: D.cfg.pub?.on ? false : null,
      savedAt: new Date().toLocaleString(languageLocale(P.language || getLanguage())),
    } : roleSaveResult;
    let publicSummaryUpdated = null;
    if ((rolesChanged || publicRoleChanged) && D.cfg.pub?.on) {
      try {
        const publicBatch = F.writeBatch(db);
        publicBatch.set(F.doc(db, "pub", "summary"), buildSummary(nextData));
        await publicBatch.commit();
        publicSummaryUpdated = true;
        if (rolesChanged) roleSaveResult = { ...roleSaveResult, publicUpdated: true };
      } catch (error) {
        publicSummaryUpdated = false;
        if (rolesChanged) roleSaveResult = { ...roleSaveResult, publicUpdated: false, errorCode: String(error?.code || "unknown").replace(/^firestore\//, "") };
        console.error("Could not refresh the public role summary", error);
      }
    }
    flash = rolesChanged
      ? roleSaveResult.publicUpdated === false
        ? `${name}: ${savedRoles} waa la kaydiyay, balse liiska dadweynaha lama cusboonaysiin.`
        : `${name}: roles-ka cusub waa ${savedRoles}. Waa la kaydiyay${roleSaveResult.publicUpdated ? ", bogga dadweynahana waa la cusboonaysiiyay" : ""} ✓`
      : publicRoleChanged
        ? `${name}: oggolaanshaha bandhigga dadweynaha waa la kaydiyay${publicSummaryUpdated === false ? ", balse bogga dadweynaha lama cusboonaysiin" : publicSummaryUpdated ? ", bogga dadweynahana waa la cusboonaysiiyay" : ""} ✓`
        : `${name}: xiriirka xubinta iyo ogolaanshaha waa la kaydiyay ✓`;
  } catch (error) {
    if (rolesChanged) roleSaveResult = { userId: id, before: currentRoles, after: nextRoles, success: false, errorCode: String(error?.code || "unknown").replace(/^firestore\//, "") };
    console.error("Could not save account roles", error);
    flash = "Doorashada lama kaydin. Hubi internetka iyo ogolaanshahaaga.";
  } finally {
    savingUsers.delete(id);
    render(true);
  }
}

async function refreshPublicRoles(id) {
  const key = `role-summary:${id}`;
  if (pendingAdminWrites.has(key) || roleSaveResult?.userId !== id || !roleSaveResult.success || !D.cfg.pub?.on) return;
  pendingAdminWrites.add(key);
  render(true);
  try {
    const batch = F.writeBatch(db);
    batch.set(F.doc(db, "pub", "summary"), buildSummary(D));
    await batch.commit();
    roleSaveResult = { ...roleSaveResult, publicUpdated: true, errorCode: "" };
    flash = "Doorarka waa la kaydiyay, liiska dadweynahana waa la cusboonaysiiyay ✓";
  } catch (error) {
    roleSaveResult = { ...roleSaveResult, publicUpdated: false, errorCode: String(error?.code || "unknown").replace(/^firestore\//, "") };
    console.error("Could not retry the public role summary refresh", error);
    flash = "Doorarka waa la kaydiyay, balse liiska dadweynaha wali lama cusboonaysiin.";
  } finally {
    pendingAdminWrites.delete(key);
    render(true);
  }
}

async function rejectPendingApplication(id, confirmed = false) {
  const u = D.users.find((user) => user.id === id);
  if (!u || u.id === U.uid || !hasRole(u, "pending") || (u.accountStatus || "active") !== "active") return;
  if (!confirmed) {
    pendingRejectConfirmation = { userId: id, name: u.name || "" };
    expandedUserId = id;
    render(true);
    return;
  }
  if (pendingRejectConfirmation?.userId !== id || !hasRole(u, "pending") || (u.accountStatus || "active") !== "active") {
    pendingRejectConfirmation = null;
    flash = "Xaaladda codsigu way isbeddelay. Dib u eeg xogta oo isku day mar kale.";
    render(true);
    return;
  }
  const key = `reject-application:${id}`;
  if (pendingAdminWrites.has(key)) return;
  pendingRejectConfirmation = null;
  pendingAdminWrites.add(key);
  render(true);
  try {
    const updatedUser = {
      ...u,
      role: "member",
      roles: ["member"],
      perms: {},
      accountStatus: "removed",
      applicationStatus: "rejected",
      applicationRejectedAt: F.serverTimestamp(),
      applicationRejectedBy: U.uid,
      statusChangedAt: F.serverTimestamp(),
      statusChangedBy: U.uid,
    };
    const nextData = { ...D, users: D.users.map((user) => user.id === id ? updatedUser : user) };
    const batch = F.writeBatch(db);
    batch.set(F.doc(db, "users", id), {
      role: "member",
      roles: ["member"],
      perms: {},
      accountStatus: "removed",
      applicationStatus: "rejected",
      applicationRejectedAt: F.serverTimestamp(),
      applicationRejectedBy: U.uid,
      statusChangedAt: F.serverTimestamp(),
      statusChangedBy: U.uid,
    }, { merge: true });
    await commitAdminBatch(batch, "Diid codsi isdiiwaangelin", `${u.name || id}: codsiga waa la diiday; diiwaanka xubinnimada lama tirtirin`, nextData);
    userDrafts.delete(id);
    D.users = nextData.users;
    userStateFilter = "rejected";
    userRoleFilter = "all";
    expandedUserId = id;
    flash = `${u.name || "Codsadaha"} codsigiisa waa la diiday; diiwaanka xubinnimada waa la ilaaliyay ✓`;
  } catch (error) {
    console.error("Could not reject pending application", error);
    flash = "Codsiga lama diidi karin. Hubi internetka iyo ogolaanshahaaga.";
  } finally {
    pendingAdminWrites.delete(key);
    render(true);
  }
}

async function changeAccountStatus(id, status) {
  if (!id || id === U.uid || !["active", "suspended", "removed"].includes(status)) return;
  const labels = { active: "dib u furayaa", suspended: "hakad gelinayaa", removed: "xirayaa oo ka saaraya" };
  if (!confirm(`Ma hubtaa inaad ${labels[status]} akoonkan? Xogtii iyo taariikhdiisu way sii jirayaan.`)) return;
  try {
    await call("setAccountStatus", { uid: id, status });
    flash = status === "suspended" ? "Akoonka waa la hakiyay; dib uma geli karo ✓" : status === "removed" ? "Akoonka waa la xiray, xogtiisana waa la ilaaliyay ✓" : "Akoonka waa la hawlgeliyay; hadda wuxuu leeyahay doorka xubin caadi ah ✓";
  } catch (e) {
    flash = e.message || "Xaaladda akoonka lama beddeli karin. Hubi internetka iyo Functions.";
  }
  render(true);
}

async function changeMembershipStatus(id, status) {
  const member = D.members.find((m) => m.id === id);
  if (!member || !["active", "suspended", "removed"].includes(status)) return;
  const label = status === "active" ? "dib u hawlgelinaysaa" : status === "suspended" ? "hakad gelinaysaa" : "xubinimada ka qaadaysaa";
  if (!confirm(`Ma hubtaa inaad ${label} ${member.name}? Diiwaanka iyo dhaqdhaqaaqyadii hore lama tirtirayo.`)) return;
  const nextMember = { ...member, membershipStatus: status };
  const nextData = { ...D, members: D.members.map((m) => m.id === id ? nextMember : m) };
  const batch = F.writeBatch(db);
  batch.set(F.doc(db, "members", id), { membershipStatus: status, statusChangedAt: F.serverTimestamp(), statusChangedBy: U.uid }, { merge: true });
  try {
    await commitAdminBatch(batch, status === "active" ? "Soo celi xubinnimo" : status === "suspended" ? "Hakadi xubinnimo" : "Ka qaad xubinnimo", `${member.name}: ${status}`, nextData);
    D.members = nextData.members;
    flash = status === "active" ? "Xubinnimada waa la soo celiyay ✓" : status === "suspended" ? "Xubinnimada waa la hakiyay; xogtii hore way taallaa ✓" : "Xubinnimada waa laga qaaday; xogtii hore way badbaadsan tahay ✓";
  } catch (e) {
    flash = e.message || "Xaaladda xubinta lama kaydin. Hubi internetka iyo ogolaanshahaaga.";
  }
  render(true);
}

function cfg() {
  const c = D.cfg;
  const savedWallpaper = c.chatBackground === "custom" && c.chatWallpaper?.path ? c.chatWallpaper : null;
  const chatBackground = CHAT_BACKGROUNDS.some((item) => item.id === c.chatBackground) ? c.chatBackground : CHAT_BACKGROUNDS[0].id;
  const chatBackgrounds = CHAT_BACKGROUNDS.map((background) => `<option value="${background.id}"${chatBackground === background.id ? " selected" : ""}>${esc(background.name)}</option>`).join("");
  return `<h2>Dejinta iyo ogeysiisyada</h2><section class="admin-section"><h3>1. Muuqaalka app-ka</h3><div class="themes" role="radiogroup" aria-label="Dising-ka app-ka">${THEMES.map((t) => `<button type="button" class="theme${(c.theme || "teal") === t.id ? " on" : ""}" role="radio" aria-checked="${(c.theme || "teal") === t.id}" data-act="theme" data-t="${t.id}"><span class="sw" style="background:linear-gradient(135deg,${t.sw[0]},${t.sw[1]})"><i style="background:${t.sw[2]}"></i></span><b>${esc(t.name)}</b><small>${esc(t.sub)}</small></button>`).join("")}</div><p class="hint">Dising-ka waxaa lagu beddelaa app-ka oo dhan: xubnaha, dadweynaha iyo maamulka.</p></section><section class="admin-section"><h3>2. Macluumaadka iskaashatada iyo gelitaanka</h3><form id="sf" class="card form"><label>Magaca iskaashatada<input name="org" value="${esc(c.org)}" required></label><label>Lacagta (calaamad)<input name="cur" value="${esc(c.cur)}" maxlength="5"></label><label>Lacagta la rabo xubin kasta<input name="dueAmt" type="number" min="0" step="0.01" inputmode="decimal" value="${c.dueAmt}"></label><label>Xilliga bilaabmay<input name="pStart" type="date" value="${esc(c.pStart)}"></label><label>Ugu dambeyn bixinta<input name="dueDate" type="date" value="${esc(c.dueDate)}"></label><label>Habka xubnaha ku samaysanayaan akoonka<select name="authMode"><option value="phone"${(c.authMode || "phone") === "phone" ? " selected" : ""}>Taleefan + eray sir (Recommended)</option><option value="email"${c.authMode === "email" ? " selected" : ""}>Email + eray sir</option><option value="either"${c.authMode === "either" ? " selected" : ""}>Email ama taleefan + eray sir</option></select></label><label>Asalka sheekaysiga xubnaha<select name="chatBackground">${chatBackgrounds}<option value="custom"${savedWallpaper ? " selected" : ""}>Sawir gaar ah (maamuluhu soo geliyo)</option></select></label><label>Sawirka gaarka ah ee chat-ka<input name="chatWallpaperFile" type="file" accept="image/jpeg,image/png,image/webp"><small class="hint" data-chat-wallpaper-file-status>${savedWallpaper ? `Sawirka hadda: ${esc(savedWallpaper.name || "Sawir la geliyay")}` : "JPEG, PNG ama WebP · ugu badnaan 2 MB. Doorashada sawirku waxay dooranaysaa asalka gaarka ah."}</small></label><p class="hint">Dooro mid ka mid ah asalka diyaarsan ama geli sawir cusub. Asalku wuxuu ka muuqanayaa gadaasha fariimaha, mana beddelayo asturnaanta chat-ka.</p><p class="hint">Isbeddelkani wuxuu khuseeyaa is-diiwaangelinta cusub iyo gelitaanka. Akoonnadii hore sidoodii ayay u shaqaynayaan. OTP/SMS lama diro.</p><button class="btn">Kaydi dejimaha guud</button></form></section>${noticeManager("memberNotices")}${noticeManager("publicNotices")}${appointmentManager()}`;
}

function noticeManager(collection) {
  const isGeneral = collection === "publicNotices";
  const notices = [...D[collection]].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  const label = isGeneral ? "Ogeysiis dadweyne (dhammaan dadka)" : "Ogeysiis xubnaha";
  return `<section class="notice-manager admin-section"><h3>${label}</h3><p class="hint">${isGeneral ? "Fariintan waxaa arki kara qof kasta oo booqda bogga Dadweynaha, login la'aan. Ha ku darin xog gaar ah." : "Fariintan waxaa arka oo keliya xubnaha la ansixiyay ee bogga xubnaha."}</p><form class="card form" data-notice="${collection}"><label>Ciwaanka<input name="title" maxlength="100" required></label><label>Fariinta<textarea name="body" rows="3" maxlength="2000" required></textarea></label><button class="btn">U dir ${isGeneral ? "dadweynaha" : "xubnaha"}</button></form><div class="card list">${notices.map((n) => `<article class="notice-item"><div><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${esc(n.createdBy || "Maamulka")}${n.createdAt?.toDate ? " · " + esc(n.createdAt.toDate().toLocaleDateString(languageLocale(P.language || getLanguage()))) : ""}</small></div><button class="chip danger" data-notice-delete="${collection}" data-id="${esc(n.id)}" aria-label="Tirtir ogeysiiska">Tirtir</button></article>`).join("") || '<p class="empty">Ogeysiis lama dirin.</p>'}</div></section>`;
}

function appointmentManager() {
  const dateOf = (value) => value?.toDate?.() || (value instanceof Date ? value : null);
  const appointments = [...D.appointments].sort((a, b) => (dateOf(a.startsAt)?.getTime() || 0) - (dateOf(b.startsAt)?.getTime() || 0));
  return `<section class="notice-manager admin-section"><h3>Ballamaha dadweynaha</h3><p class="hint">Ballamaha la geliyo halkan waxay u muuqdaan qof kasta oo booqda bogga Dadweynaha. Ha gelin xog gaar ah.</p><form class="card form" data-appointment="new"><label>Ciwaanka<input name="title" maxlength="100" required></label><label>Taariikhda iyo waqtiga<input name="startsAt" type="datetime-local" required></label><label>Goobta<input name="location" maxlength="160" placeholder="Ikhtiyaari"></label><label>Faahfaahin<textarea name="body" rows="3" maxlength="1000"></textarea></label><button class="btn">Ku dar ballan</button></form><div class="card list">${appointments.map((a) => { const date = dateOf(a.startsAt); return `<article class="notice-item"><div><b>${esc(a.title)}</b><p>${esc(a.body || "")}</p><small>${date ? esc(date.toLocaleString(languageLocale(P.language || getLanguage()))) : "Waqti lama hayo"}${a.location ? " · " + esc(a.location) : ""}</small></div><button class="chip danger" data-appointment-delete="${esc(a.id)}" aria-label="Tirtir ballanta">Tirtir</button></article>`; }).join("") || '<p class="empty">Ballan lama daabicin.</p>'}</div></section>`;
}

function pubv() {
  const p = D.cfg.pub || {}, cm = p.campaigns || {}, evs = [...new Set([...D.tx.map((x) => x.ev).filter(Boolean), ...Object.keys(cm)])];
  const ck = (n, l, v) => `<label class="ck"><input type="checkbox" name="${n}"${v ? " checked" : ""}> ${l}</label>`;
  return `<h2>Bogga dadweynaha</h2><p class="hint">Bog furan oo aan login u baahnayn (<b>/dadweyne/</b>). Xogta maaliyadeed waa wadareed; magacyada bixiyeyaasha, dhaqdhaqaaq qof-qof ah, ama xog xiriir lama daabaco. Fariimaha dadweynaha ee aad ku dirto Dejinta waxay ka muuqanayaan boggan.</p><form id="pf" class="card form"><section class="settings-group"><h3>Muuqaalka iyo warbixinta guud</h3>${ck("on", "Daabac bogga dadweynaha", p.on ?? true)}${ck("showBalance", "Muuji hadhaagga guud iyo wadarta dakhliga/kharashka", p.showBalance)}${ck("showMemberCount", "Muuji tirada guud ee xubnaha iyo qoysaska", p.showMemberCount !== false)}${ck("showRoleSummary", "Muuji tirada xilalka guud iyo xil-hayayaasha oggolaaday", p.showRoleSummary !== false)}<p class="hint">Tirooyinka xubnaha iyo xilalku ma muujiyaan magacyo. Magac iyo xil waxaa la soo bandhigaa oo keliya marka maamulka diiwaangeliyo oggolaanshaha xubinta qaybta Akkoonno → Dadweyne. Kaydintu waxay dib u daabacaysaa xogta dadweynaha iyadoo raacaysa xeerarkan cusub.</p></section><section class="settings-group"><h3>Liiska bixiyay / aan bixin</h3><p class="hint">Haddii la daabaco, bogga dadweynaha wuxuu muujinayaa liiska iyo wadarta. Magacyada iyo taleefannada waa la qarin karaa.</p>${ck("ledgerOn", "Daabac liiska bixiyay / aan bixin", p.ledgerOn)}${ck("maskNames", "Qari magacyada (tus. C••• A••••)", p.maskNames !== false)}${ck("maskPhones", "Qari lambarrada taleefanka (tus. •••3456)", p.maskPhones !== false)}</section><section class="settings-group"><h3>Fariinta iyo xiriirka</h3><label>Fariin guud<textarea name="note" rows="3">${esc(p.note || "")}</textarea></label><label>Sida loo gacan geysto<textarea name="how" rows="3" placeholder="tus. EVC Plus 061xxxxxxx — magaca">${esc(p.how || "")}</textarea></label><label>Xiriirka (taleefan)<input name="contact" type="tel" value="${esc(p.contact || "")}"></label></section><section class="settings-group"><h3>Qaaraan iyo ololeyaal la muujinayo</h3>${evs.map((n, i) => `<div class="campaign-setting">${ck("o" + i, esc(n), cm[n]?.on)}<label>Hadaf (ikhtiyaari)<input name="g${i}" type="number" min="0" step="0.01" inputmode="decimal" value="${cm[n]?.target || ""}"></label></div>`).join("") || '<p class="hint">Marka aad lacag ku darto “Dhacdo/ujeeddo”, halkan ayay ka soo muuqan kartaa.</p>'}</section><button class="btn">Kaydi & cusboonaysii bogga</button></form><p class="hint">Bogga dadweynaha wuxuu muujiyaa xogta marka ugu dambeysay ee aad riixdo kaydinta.</p>`;
}

function overview() {
  const income = sum("in", D.tx), expense = sum("out", D.tx);
  const pending = D.users.filter((u) => hasRole(u, "pending")).length;
  const dueMembers = Number(D.cfg.dueAmt) > 0 ? D.members.map((m) => ({ paid: memIn(D, m.id) })).filter((m) => m.paid < D.cfg.dueAmt) : [];
  const overdue = late(D) ? dueMembers.length : 0;
  const paidCount = D.cfg.dueAmt > 0 ? D.members.length - dueMembers.length : 0;
  return `<section class="dashboard-grid"><div class="card stat-card hero-stat"><small>Hadhaagga guud</small><b>${money(D, income - expense)}</b></div><div class="card stat-card"><small>Soo-gal</small><b class="inc">${money(D, income)}</b></div><div class="card stat-card"><small>Kharash</small><b class="exp">${money(D, expense)}</b></div><div class="card stat-card"><small>Xubno</small><b>${D.members.length}</b></div><div class="card stat-card"><small>Akoon sugaya</small><b class="${pending ? "exp" : ""}">${pending}</b></div><div class="card stat-card"><small>Dhaqdhaqaaq</small><b>${D.tx.length}</b></div></section><div class="acts"><button class="chip" data-tab="mem">Maamul xubnaha</button><button class="chip" data-tab="usr">Maamul akoonnada (${D.users.length})</button><button class="chip" data-tab="bk">Diiwaanka iyo kaydinta</button></div><section class="card dashboard-section"><h2>La socodka lacagta xubnaha</h2>${D.cfg.dueAmt > 0 ? `<div class="two"><div><small>Bixiyay</small><b class="inc">${paidCount}</b></div><div><small>Aan bixin</small><b class="exp">${dueMembers.length}</b></div></div><p class="hint">Lacagta la rabo: ${money(D, D.cfg.dueAmt)} xubin kasta${D.cfg.dueDate ? ` · ugu dambayn ${esc(D.cfg.dueDate)}` : ""}. Lacagta dhiman guud ahaan: ${money(D, dueMembers.reduce((n, m) => n + Math.max(0, D.cfg.dueAmt - m.paid), 0))}.</p><button class="btn ghost" data-tab="mem">Fur warbixinta bixinta</button>` : `<p>Deji lacagta xubin kasta si loo bilaabo warbixinta bixiyay/aan-bixin.</p><button class="btn ghost" data-tab="cfg">Dejin lacagta xubnaha</button>`}</section>${pending ? `<button class="alert" data-act="show-pending">⚠ ${pending} akoon oo cusub ayaa sugaya oggolaansho iyo door</button>` : ""}${!D.cfg.pub?.on ? '<button class="alert" data-tab="pub">Bogga dadweynaha lama daabicin — fur dejintiisa</button>' : ""}${overdue ? `<button class="alert" data-tab="mem">⚠ Waqtigu wuu dhaafay: ${overdue} xubnood weli ma bixin</button>` : ""}`;
}

function memv() {
  const e = (mid && D.members.find((m) => m.id === mid)) || {}, fams = [...new Set(D.members.map((m) => m.family).filter(Boolean))];
  return `<h2>${e.id ? "Sixid xubin" : "Ku dar xubin"}</h2><form id="mf" class="card form"><label>Magaca<input name="name" value="${esc(e.name || "")}" required></label><label>Taleefan (+252…)<input name="tel" type="tel" inputmode="tel" value="${esc(e.tel || "")}"></label><label>Qoyska (isku-darsan)<input name="family" list="fl" value="${esc(e.family || "")}"><datalist id="fl">${fams.map((x) => `<option value="${esc(x)}">`).join("")}</datalist></label><button class="btn">${e.id ? "Kaydi isbeddelka" : "Ku dar"}</button>${e.id ? '<button type="button" class="btn ghost" data-act="cancel">Jooji</button>' : ""}</form><h2>Xubnaha (${D.members.length})</h2><label class="card form">Raadi xubin<input id="memberq" type="search" value="${esc(memberQuery)}" placeholder="Magac, qoys ama taleefan"></label><div id="member-results">${memberList()}</div>`;
}

function memberList() {
  const q = memberQuery.trim().toLowerCase();
  const tot = (id) => sum("in", D.tx.filter((x) => x.party === id));
  const ms = [...D.members].filter((m) => [m.name, m.family, m.tel].join(" ").toLowerCase().includes(q)).sort((x, y) => (x.name || "").localeCompare(y.name || ""));
  return `<div class="card list">${ms.map((m) => {
    const status = m.membershipStatus || "active", next = status === "active" ? "suspended" : "active";
    const statusText = status === "suspended" ? "Xubinnimada hakad ku jirta" : status === "removed" ? "Xubinnimada laga qaaday" : "Xubin firfircoon";
    const accounts = D.users.filter((u) => u.memberId === m.id).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    const accountsOpen = expandedMemberAccountsId === m.id;
    const accountPreview = accounts.length ? accounts.map((u) => {
      const state = u.applicationStatus === "rejected" && u.accountStatus === "removed" ? "Codsi la diiday" : hasRole(u, "pending") ? "Sugaya oggolaansho" : u.accountStatus === "suspended" ? "Akoon la hakiyay" : u.accountStatus === "removed" ? "Akoon la xiray" : "Akoon firfircoon";
      const roles = roleNames(u).filter((r) => r !== "Sugaya ogolaansho");
      return `<div class="member-account"><div class="member-account-info"><b>${esc(u.name || "Magac ma jiro")}</b><span class="chip ${(u.accountStatus || "active") === "active" && !hasRole(u, "pending") ? "ok" : "bad"}">${state}</span><small>${esc(u.phone ? "+" + u.phone : u.email || "Xiriir lama hayo")}</small><div class="role-badges">${roles.map((r) => `<span class="chip">${esc(r)}</span>`).join("") || '<span class="hint">Door lama siin</span>'}</div></div><button type="button" class="btn ghost" data-manage-user-roles="${esc(u.id)}">Maamul doorarka</button></div>`;
    }).join("") : '<p class="empty">Akoon gelitaan oo xubintan ku xiran lama helin.</p>';
    const accountActions = status === "active"
      ? `<button type="button" class="chip" data-link-member-account="${esc(m.id)}">Ka raadi akoon hore</button><button type="button" class="btn" data-create-account-for="${esc(m.id)}">U samee akoon gelitaan</button>`
      : '<p class="hint">Xubinnimadu firfircoon ma aha. Dib u hawlgeli xubinta ka hor inta aan akoon cusub lagu xirin.</p>';
    return `<div class="it member-row"><div class="av ${status === "active" ? "inc" : "exp"}">${esc(initials(m.name))}</div><div class="tx"><b>${esc(m.name)}</b><span class="chip ${status === "active" ? "ok" : "bad"}">${statusText}</span><small>${esc(m.family || "Aan qoys lahayn")} · ${esc(m.tel || "")}</small><section class="member-access"><div class="member-access-head"><b>Akoonnada gelitaanka <span class="chip">${accounts.length}</span></b><button type="button" class="chip" data-member-accounts="${esc(m.id)}" aria-expanded="${accountsOpen}">${accountsOpen ? "Qari" : accounts.length ? "Roles-ka iyo akoonnada" : "Raadi ama samee akoon"}</button></div>${accountsOpen ? `<div class="member-account-panel">${accountPreview}<div class="role-actions">${accountActions}</div><p class="hint">Doorarka akoonku way ka duwan yihiin xaaladda xubinnimada. Door dooro, kadibna kaydi si isbeddelku u dhaqan galo.</p></div>` : ""}</section><div class="acts member-actions"><button type="button" class="chip" data-edm="${esc(m.id)}">Sixid</button><button type="button" class="chip" data-membership-status="${next}" data-member-id="${esc(m.id)}">${status === "active" ? "Hakadi xubinnimada" : "Dib u hawlgeli"}</button>${status !== "removed" ? `<button type="button" class="chip danger" data-membership-status="removed" data-member-id="${esc(m.id)}">Xubin ka qaad</button>` : ""}<button type="button" class="chip ${pend === m.id ? "danger" : ""}" data-delm="${esc(m.id)}">${pend === m.id ? "Hubi: tirtir" : "Tirtir diiwaanka"}</button></div></div><div class="am inc">${money(D, tot(m.id))}</div></div>`;
  }).join("") || '<p class="empty">Xubin ku habboon lama helin.</p>'}</div>${duesReport()}`;
}

function duesReport() {
  const target = Number(D.cfg.dueAmt) || 0;
  if (!target) return `<section class="card"><h2>Warbixinta bixinta</h2><p>Deji lacagta xubin kasta bogga <b>Dejin</b> si loo xisaabiyo bixiyay iyo kuwa dhiman.</p></section>`;
  const records = D.members.map((m) => {
    const paid = memIn(D, m.id), owed = Math.max(0, target - paid);
    const last = D.tx.filter((x) => x.type === "in" && x.party === m.id && x.cat === DUES && (!D.cfg.pStart || x.date >= D.cfg.pStart)).sort(byDate)[0];
    return { ...m, paid, owed, status: owed === 0 ? "paid" : D.cfg.dueDate && today() > D.cfg.dueDate ? "late" : "unpaid", lastDate: last?.date || "" };
  }).filter((m) => (duesFilter === "all" || m.status === duesFilter) && [m.name, m.family, m.tel].join(" ").toLowerCase().includes(memberQuery.trim().toLowerCase()));
  const paidCount = records.filter((m) => m.status === "paid").length;
  const unpaidCount = records.filter((m) => m.status !== "paid").length;
  const dueTotal = records.reduce((n, m) => n + m.owed, 0);
  return `<section class="dues-report"><h2>Warbixinta bixinta</h2><p class="hint">Lacagta la rabo: ${money(D, target)} xubin kasta${D.cfg.dueDate ? ` · waqtiga kama dambaysta ah ${esc(D.cfg.dueDate)}` : ""}. Xisaabtu waxay ka bilaabataa ${esc(D.cfg.pStart || "bilowga diiwaanka")}.</p><div class="two"><div class="card"><small>Bixiyay</small><b class="big inc">${paidCount}</b></div><div class="card"><small>Aan weli bixin</small><b class="big exp">${unpaidCount}</b></div><div class="card"><small>Lacag la sugayo</small><b class="big exp">${money(D, dueTotal)}</b></div></div><div class="card form"><label>Xaaladda<select id="dues-filter"><option value="all"${duesFilter === "all" ? " selected" : ""}>Dhammaan</option><option value="paid"${duesFilter === "paid" ? " selected" : ""}>Bixiyay</option><option value="unpaid"${duesFilter === "unpaid" ? " selected" : ""}>Aan bixin (waqtigu ma dhammaan)</option><option value="late"${duesFilter === "late" ? " selected" : ""}>Waqtigu dhaafay</option></select></label><button type="button" class="btn ghost" data-act="dues-csv">Soo deji warbixinta (CSV)</button></div><div class="card list">${records.map((m) => `<div class="it"><div class="av ${m.status === "paid" ? "inc" : "exp"}">${esc(initials(m.name))}</div><div class="tx"><b>${esc(m.name)}</b><small>${esc(m.family || "Aan qoys lahayn")} · ${esc(m.tel || "Taleefan ma jiro")}</small><small>La bixiyay ${money(D, m.paid)} · Dhiman ${money(D, m.owed)}${m.lastDate ? ` · Ugu dambayn ${esc(m.lastDate)}` : ""}</small><span class="chip ${m.status === "paid" ? "ok" : "bad"}">${m.status === "paid" ? "Bixiyay" : m.status === "late" ? "Waqtigu dhaafay" : "Aan bixin"}</span></div></div>`).join("") || '<p class="empty">Xubno ku habboon lama helin.</p>'}</div></section>`;
}

function exportDues() {
  const target = Number(D.cfg.dueAmt) || 0;
  const quote = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = D.members.map((m) => {
    const paid = memIn(D, m.id), owed = Math.max(0, target - paid);
    const status = owed === 0 ? "Bixiyay" : D.cfg.dueDate && today() > D.cfg.dueDate ? "Waqtigu dhaafay" : "Aan bixin";
    const lastDate = D.tx.filter((x) => x.type === "in" && x.party === m.id && x.cat === DUES && (!D.cfg.pStart || x.date >= D.cfg.pStart)).sort(byDate)[0]?.date || "";
    return [m.name, m.family, m.tel, paid, owed, status, D.cfg.dueDate || "", lastDate];
  }).filter((r) => {
    const s = r[5] === "Bixiyay" ? "paid" : r[5] === "Waqtigu dhaafay" ? "late" : "unpaid";
    return (duesFilter === "all" || s === duesFilter) && r.slice(0, 3).join(" ").toLowerCase().includes(memberQuery.trim().toLowerCase());
  });
  const data = [["Xubin", "Qoys", "Taleefan", "La bixiyay", "Dhiman", "Xaalad", "Waqtiga kama dambaysta ah", "Bixintii ugu dambaysay"], ...rows];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + data.map((r) => r.map(quote).join(",")).join("\n")], { type: "text/csv" }));
  a.download = `warbixinta-bixinta-${today()}.csv`; a.click();
}

function csv(transactions = D.tx) {
  const q = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const nm = (x) => (x.type === "in" ? D.members.find((m) => m.id === x.party)?.name || (x.party === "public" ? x.donor || "Deeq dadweyne" : "") : x.party);
  const rows = [["Taariikh", "Nooc", "Cidda", "Qaybta", "Dhacdo", "Xiriir", "Goob", "Lacag", "Faahfaahin"], ...[...transactions].sort(byDate).map((x) => [x.date, x.type === "in" ? "Soo gasha" : "Kharash", nm(x), x.cat, x.ev, x.rel, x.location || "", x.amt, x.note])];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" }));
  a.download = `dhaqdhaqaaq-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
}

const permBox = (u) => {
  const roles = u.roles || roleKeys(u);
  if (roles.includes("pending")) return '<small class="mute">Weli lama ogolaan</small>';
  if (roles.includes("admin") || roles.includes("treasurer")) return '<small class="mute">Awoodaha lacagta oo dhan</small>';
  const optional = roles.includes("viewer") || roles.includes("adder");
  const disabled = u.disabled ? " disabled" : "";
  return `${roles.includes("member") ? '<small class="mute">Xubin caadi ah: akhris iyo warbixinnada xubnaha</small>' : ""}${roles.includes("registrar") ? '<small class="mute">Diiwaangeliye lacag: wuu diiwaangelin karaa; sixitaan ama tirtirid wuxuu u codsadaa maamulaha</small>' : ""}${roles.includes("collector") ? '<small class="mute">Qabo lacagta xubnaha iyo dadweynaha</small>' : ""}${roles.includes("secretary") || roles.includes("membership_coordinator") ? '<small class="mute">Isku-duwaha xubnaha: diiwaangelin iyo xiriir</small>' : ""}${roles.includes("expense_recorder") ? '<small class="mute">Diiwaangeliye kharash: kaliya ku darid; ma sixi karo/tirtiri karo</small>' : ""}${roles.includes("communications_officer") ? '<small class="mute">Xiriiriye ogeysiis: fariimaha xubnaha</small>' : ""}${roles.includes("auditor") ? '<small class="mute">Hanti-dhowre: akhris-keliya</small>' : ""}${optional ? `${roles.includes("collector") ? "" : `<label class="ck sm"><input type="checkbox" data-perm="collect" data-u="${esc(u.id)}"${u.perms?.collect ? " checked" : ""}${disabled}> Qabo lacagta xubnaha/dadweynaha</label>`}<label class="ck sm"><input type="checkbox" data-perm="pay" data-u="${esc(u.id)}"${u.perms?.pay ? " checked" : ""}${disabled}> Bixi lacag wallet-kaaga</label>` : ""}<label class="ck sm"><input type="checkbox" data-perm="can_print_others" data-u="${esc(u.id)}"${u.perms?.can_print_others ? " checked" : ""}${disabled}> Daabac warbixinta dadka kale</label>`;
};

const resetForm = () => `<section class="card user-tool-panel"><h3>Dib u deji erayga sirta</h3><form id="rp" class="form"><label>Qofka<select name="uid">${D.users.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("")}</select></label><label>Eray sir ah oo cusub (ugu yaraan 8 xaraf)<input name="pw" type="password" minlength="8" autocomplete="new-password" required></label><button class="btn">Deji erayga sirta</button></form><p class="hint">Waxay u baahan tahay Cloud Functions la shido. Marka aad dejiso, u sheeg qofka inuu beddelo erayga sirta gudaha app-ka (Akoonkayga).</p></section>`;

let secError = false;
let reminding = false;
async function loadSec() {
  try { secState = await call("secretsStatus"); secError = false; }
  catch { secState = {}; secError = true; }
  render(true);
}
async function remind() {
  if (reminding) return;
  const rm = D.cfg.remind || {};
  if (!(D.cfg.sms?.on && secState?.sms?.set) && rm.envelope === false && !(rm.webhook && secState?.hook?.set)) { flash = "Kanaal xusuusin ma shidna. Shid envelope, SMS ama webhook."; render(true); return; }
  if (!confirm("Ma dirtaa SMS hadda? Waxay fariin u diri kartaa xubnaha lacagta lagu leeyahay, adeeg-bixiyuhuna lacag ayuu kaa qaadi karaa. Xusuusinta toos ah maalin kasta ayay socotaa.")) return;
  reminding = true; flash = "Waa la dirayaa…"; render(true);
  try { const r = await call("sendReminders"); flash = `Xusuusin: ${r.envelopes || 0} fariin, ${r.sent || 0} SMS, ${r.hooks || 0} webhook, ${r.failed || 0} fashilmay, ${r.skipped || 0} la dhaafay.`; } catch (e) { flash = e.message || "SMS lama diri karo."; }
  reminding = false;
  render(true);
}

const PST = { awaiting_verification: "sugaya xaqiijin ⚠", paid: "la bixiyay ✓", failed: "fashilmay", pending: "sugaya", unknown: "lama hubo ⚠", paid_unrecorded: "la helay, lama diiwaangelin ⚠" };
function payv() {
  const c = D.cfg, pay = c.pay || {}, sm = c.sms || {}, rm = c.remind || {}, st = secState || {};
  const ck = (n, l, v) => `<label class="ck"><input type="checkbox" name="${n}"${v ? " checked" : ""}> ${l}</label>`;
  const wallets = Array.isArray(pay.wallets) ? pay.wallets : WALLETS;
  const manualWallets = pay.manualWallets || {};
  const manualChannel = (wallet, key) => {
    const m = manualWallets[wallet] || {};
    return `<section class="manual-channel"><h4>${esc(wallet)}</h4><label class="ck"><input type="checkbox" name="manual${key}On"${m.on ? " checked" : ""}> Oggolow lacag-bixin gacanta ah</label><label>Lambarka qaataha<input name="manual${key}Account" type="tel" inputmode="tel" maxlength="80" value="${esc(m.account || "")}" placeholder="Tusaale: 061234567"></label></section>`;
  };
  const categories = Array.isArray(pay.categories) ? pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : PUBLIC_PAYMENT_CATEGORIES;
  const badge = (ok, l) => `<span class="chip ${ok ? "ok" : "bad"}">${ok ? "✓" : "✗"} ${l}</span>`;
  const pvs = pay.providers || {};
  const provReady = (p) => { const c = pvs[p.id] || {}; return c.on && (c.mode === "manual" ? !!c.account : !!st.providers?.[p.id]?.set); };
  const waafiWarning = !secError && pay.on && (wallets.length > 0 || pay.bank) && !st.waafi?.set
    ? '<p class="note" role="status">Habka tooska ah ee EVC/ZAAD/Sahal iyo Salaam Bank ma shaqaynayo ilaa furayaasha WaafiPay la dejiyo. Hababka gacanta ah ee lambarradooda la kaydiyay si gooni ah ayay u shaqaynayaan.</p>' : "";
  const providerCard = (p) => {
    const c = pvs[p.id] || {}, mode = c.mode === "manual" ? "manual" : "auto", set = !!st.providers?.[p.id]?.set, env = c.env === "production" ? "production" : "sandbox";
    return `<details class="card prov" name="payment-providers"><summary><span class="lp">${payBadge(p.wallets[0], pay.logos)}</span><b>${esc(p.name)}</b><span class="chip ${provReady(p) ? "ok" : c.on ? "bad" : ""}">${!c.on ? "Maqan" : provReady(p) ? "Diyaar" : "Dhammaystir"}</span></summary>
<form id="pf-${p.id}" class="form" data-prov="${p.id}">${ck("on", "Shid " + esc(p.name), c.on)}
<label>Habka lacag-qaadista<select name="mode"><option value="auto"${mode === "auto" ? " selected" : ""}>Toos: API-ga ${esc(p.name)} (PIN prompt)</option><option value="manual"${mode === "manual" ? " selected" : ""}>Gacan: bixiyuhu wuu diraa, adiga ayaa xaqiijiya</option></select></label>
<div data-when="manual"${mode === "manual" ? "" : " hidden"}><label>Lambarka/akoonka lagu diro lacagta<input name="account" value="${esc(c.account || "")}" maxlength="80" placeholder="tus. 61xxxxxxx — Magaca"></label></div>
<div data-when="auto"${mode === "auto" ? "" : " hidden"}><p class="hint">Xaaladda furayaasha: <b>${set ? "✓ la dejiyay" : "✗ lama dejin"}</b>. Ka qaad qiimayaasha dukumeentiga API-ga ee ${esc(p.name)} (waxay u baahan tahay akoon merchant). Meelaha banaan way ilaaliyaan qiimihii hore.</p>
<label>Deegaanka<select name="env"><option value="sandbox"${env === "sandbox" ? " selected" : ""}>Tijaabo (sandbox)</option><option value="production"${env === "production" ? " selected" : ""}>Dhab ah (production)</option></select></label>
<label>Merchant ID<input name="merchantId" autocomplete="off"></label><label>API Key<input name="apiKey" type="password" autocomplete="off"></label><label>API Secret (ikhtiyaari)<input name="apiSecret" type="password" autocomplete="off"></label>
<label>URL tijaabo (https)<input name="sandboxUrl" placeholder="https://…"></label><label>URL dhab ah (https)<input name="url" placeholder="https://…"></label>
<label>Headers (JSON, ikhtiyaari)<textarea name="headers" rows="3" placeholder='{"Authorization":"Bearer {{apiKey}}"}'></textarea></label>
<label>Body (template)<textarea name="body" rows="5" placeholder='{"merchant":"{{merchantId}}","phone":"{{phone}}","amount":"{{amount}}","ref":"{{ref}}"}'></textarea></label>
<label>Goobta guusha ee jawaabta (okPath)<input name="okPath" placeholder="tus. data.status"></label><label>Qiimaha guusha (okValue)<input name="okValue" placeholder="tus. SUCCESS"></label>
<label>Goobta Transaction ID (ikhtiyaari)<input name="txnPath" placeholder="tus. data.id"></label><label>Goobta fariinta qaladka (ikhtiyaari)<input name="msgPath" placeholder="tus. message"></label>
<p class="hint">Ereyada lagu isticmaali karo Headers/Body: {{amount}} {{phone}} {{ref}} {{desc}} {{currency}} {{merchantId}} {{apiKey}} {{apiSecret}} {{timestamp}}. Jawaabtu waa inay ahaataa JSON oo si toos ah u soo noqota (webhook weli lama taageero).</p></div>
<p class="err" data-err></p><button class="btn">Kaydi ${esc(p.name)}</button></form></details>`;
  };
  const ms = (x) => x.at?.toMillis?.() || 0;
  const pendingPayments = [...D.payments].filter((x) => x.status === "awaiting_verification").sort((x, y) => ms(y) - ms(x));
  const pays = [...D.payments].filter((x) => x.status !== "awaiting_verification").sort((x, y) => ms(y) - ms(x)).slice(0, 15), sms = [...D.smslog].sort((x, y) => ms(y) - ms(x)).slice(0, 15);
  const pendingRows = pendingPayments.map((p) => {
    const member = D.members.find((m) => m.id === p.memberId);
    return `<article class="manual-review"><div class="it"><div class="tx"><b>${money(D, p.amount)} · ${esc(p.walletProvider || "Manual")}</b><small>${esc(member?.name || p.byName || "Dadweyne")} · ${esc(p.cat || "")} · ${esc(p.date || "")}</small></div><span class="chip bad">Sugaya</span></div><div class="manual-ref"><span>Reference</span><code>${esc(p.txnId || "—")}</code></div><small>Lambarka bixiyaha: ${esc(p.phone || "—")}${p.ev ? " · " + esc(p.ev) : ""}</small><div class="acts"><button class="chip ok" data-pact="record" data-pref="${esc(p.id)}">Xaqiiji oo diiwaangeli</button><button class="chip danger" data-pact="dismiss" data-pref="${esc(p.id)}">Diid / lama helin</button></div></article>`;
  }).join("");
  const sections = [
    ["waafi", "WaafiPay", `<section class="admin-section"><h3>Xiriirka WaafiPay</h3><form id="wfm" class="card form"><label>Merchant UID<input name="merchantUid" autocomplete="off"></label><label>API User ID<input name="apiUserId" autocomplete="off"></label><label>API Key<input name="apiKey" type="password" autocomplete="off" placeholder="${st.waafi?.set ? "•••• la kaydiyay (ka tag haddii aadan beddelayn)" : ""}"></label><label>Deegaan<select name="env"><option value="sandbox">Tijaabo (sandbox)</option><option value="production"${st.waafi?.env === "production" ? " selected" : ""}>Dhabta (production)</option></select></label><label>Endpoint (ikhtiyaari, https)<input name="endpoint" placeholder="https://…/asm"></label><button class="btn">Kaydi xiriirka</button></form></section>`],
    ["providers", "Bixiyeyaasha", `<section class="admin-section"><h3>Bixiyeyaasha kale</h3><p class="hint">eDahab, Premier Wallet iyo eBesa mid walba gooni ayuu u dejisan yahay. Fur hal shirkad markiiba, dooro API toos ah ama hab gacanta ah, kadibna habka ka shid dejinta lacag-bixinta.</p>${OTHER_PROVIDERS.map(providerCard).join("")}</section>`],
    ["settings", "Lacag-bixin", `<section class="admin-section"><h3>Dejinta lacag-bixinta</h3><form id="pset" class="card form">${ck("on", "Shid lacag-bixinta (xubnaha)", pay.on)}${ck("public", "Ogolow dadweynaha inay bixiyaan lacag", pay.public)}${ck("bank", "Ogolow Salaam Bank (bank account)", pay.bank)}<h4>Wallet-yada WaafiPay</h4>${WALLETS.map((w) => `<label class="ck"><input type="checkbox" name="wallets" value="${esc(w)}"${wallets.includes(w) ? " checked" : ""}> ${esc(w)}</label>`).join("")}<p class="hint">Dooro kuwa ku jira heshiiska merchant-ka WaafiPay. Habka tooska ahi wuxuu u baahan yahay furayaasha WaafiPay.</p><h4>Noocyada lacag-bixinta</h4>${PUBLIC_PAYMENT_CATEGORIES.map((c) => `<label class="ck"><input type="checkbox" name="categories" value="${esc(c)}"${categories.includes(c) ? " checked" : ""}> ${esc(c)}</label>`).join("")}<p class="hint">Qaybahani waxay ka muuqdaan foomamka wallet-ka iyo bogga dadweynaha. “Lacag iskaashato” waa sanduuqa wadajirka ah; “Maalgelin” waa mashruuc la isla oggolaaday; “Qaaraan” waa tabaruc loo qoondeeyey.</p><div class="two"><label>Ugu yaraan<input name="min" type="number" step="0.01" min="0.5" value="${pay.min || 1}" required></label><label>Ugu badnaan (dadweyne)<input name="maxPublic" type="number" step="0.01" min="0.5" value="${pay.maxPublic || 500}" required></label></div><label>Ugu badnaan (xubnaha)<input name="maxMember" type="number" step="0.01" min="0.5" value="${pay.maxMember || 5000}" required></label><label>Lacagta (3 xaraf, tusaale USD)<input name="currency" value="${esc(pay.currency || "USD")}" maxlength="3" pattern="[A-Za-z]{3}" required></label><label>Tilmaamo guud oo lacag-bixin ah<textarea name="manual" rows="3" placeholder="Magaca qaataha, bank account ama tilmaamo guud">${esc(pay.manual || "")}</textarea></label><h4>Hababka gacanta ah (WaafiPay uma baahna)</h4><p class="hint">Lambarrada halkan ku qoran waxaa arki doona xubnaha; dadweynuhu waxay arkaan marka lacag-bixinta dadweynaha la oggolaado. Labada hab ee manual iyo toos way isla shaqayn karaan.</p><div class="manual-channel-grid">${manualChannel("EVC Plus", "Evc")}${manualChannel("eDahab", "Edahab")}</div><button class="btn">Kaydi dejinta</button></form></section>`],
    ["logos", "Astaamaha", `<section class="admin-section"><h3>Astaamaha wallet-yada</h3><p class="hint">Soo geli astaanta shirkad kasta (PNG, JPG ama WebP). Waxay ka muuqataa foomamka xubnaha iyo dadweynaha.</p><div class="card list">${ALL_WALLETS.map((w) => { const lg = safeLogo((pay.logos || {})[w]); return `<div class="it"><div class="lp">${payBadge(w, pay.logos)}</div><div class="tx"><b>${esc(w)}</b><small>${lg ? "La geliyay ✓" : "Ma jirto (astaan ku-meel-gaar)"}</small></div><label class="chip" style="cursor:pointer">Dooro<input type="file" accept="image/png,image/jpeg,image/webp" data-logo="${esc(w)}" hidden></label>${lg ? `<button type="button" class="chip danger" data-act="logoDel" data-lname="${esc(w)}">Ka saar</button>` : ""}</div>`; }).join("")}</div></section>`],
    ["sms", "Dejinta SMS", `<section class="admin-section"><h3>Dejinta SMS xusuusinta</h3><p class="hint">Xusuusinta tooska ahi waxay socotaa 09:00 Muqdisho maalmaha la doortay. Dirista SMS-ka adeeg-bixiyaha ayaa lacag ka qaadi karta fariin kasta.</p><form id="smsf" class="card form">${ck("on", "Oggolow dirista SMS-ka gacanta", sm.on)}<label>Adeeg bixiye<select name="provider"><option value="twilio">Twilio</option><option value="http"${st.sms?.provider === "http" ? " selected" : ""}>HTTP gateway (Hormuud, SMS.to…)</option></select></label><label>Twilio SID<input name="sid" autocomplete="off"></label><label>Twilio Token<input name="token" type="password" autocomplete="off"></label><label>Sender (magac ≤11 xaraf ama lambar)<input name="from" value="${esc(sm.sender || "")}" maxlength="15"></label><label>HTTP URL (https)<input name="url" placeholder="https://api.sms.to/sms/send"></label><label>HTTP headers (JSON)<input name="headers" placeholder='{"Authorization":"Bearer KEY","Content-Type":"application/json"}'></label><label>HTTP body (JSON, {{to}} {{message}} {{sender}})<input name="body" placeholder='{"to":"{{to}}","message":"{{message}}","sender_id":"{{sender}}"}'></label><label>Maalmaha xusuusinta (tus. 3,0,-3,-7)<input name="days" value="${esc((sm.remindDays || [3, 0, -3, -7]).join(","))}"></label><label>Qoraalka ({name} {amount} {due} {org})<textarea name="template" rows="3">${esc(sm.template || "")}</textarea></label><button class="btn">Kaydi SMS</button></form></section>`],
    ["reminders", "Kanaalada", `<section class="admin-section"><h3>Kanaalada xusuusinta</h3><form id="rmf" class="card form"><label class="ck"><input type="checkbox" name="envelope"${rm.envelope !== false ? " checked" : ""}> Gelinka fariimaha (envelope) ee xubinta</label><label class="ck"><input type="checkbox" name="webhook"${rm.webhook ? " checked" : ""}> Webhook (WhatsApp / SMS bridge)</label><label>Webhook URL (https)<input name="url" type="url" placeholder="${st.hook?.set ? "•••• la kaydiyay (ka tag haddii aadan beddelayn)" : "https://bridge.example.com/hook"}" autocomplete="off"></label><label>Webhook token (HMAC)<input name="token" type="password" autocomplete="off" placeholder="${st.hook?.set ? "••••" : ""}"></label><p class="hint">Webhook-ku wuxuu helaa POST JSON ah oo la saxiixay. Ma aqbalayo IP gudaha ah ama redirect.</p><button class="btn">Kaydi kanaalada</button></form><button class="btn ghost" data-act="remind" ${reminding || (!(sm.on && st.sms?.set) && rm.envelope === false && !(rm.webhook && st.hook?.set)) ? "disabled" : ""}>✉ Dir xusuusin hadda</button></section>`],
    ["pending", `Sugaya xaqiijin (${pendingPayments.length})`, `<section class="admin-section"><h3>Codsiyada gacanta ee sugaya xaqiijin (${pendingPayments.length})</h3><p class="hint">Hubi reference-ka iyo in lacagtu dhab ahaan soo gashay ka hor diiwaangelinta.</p><div class="manual-review-list">${pendingRows || '<p class="empty">Codsi sugaya ma jiro.</p>'}</div></section>`],
    ["recent", "Lacagihii u dambeeyay", `<section class="admin-section"><h3>Lacag-bixinnadii u dambeeyay</h3><div class="card list">${pays.map((p) => `<div class="it"><div class="tx"><b>${money(D, p.amount)} · ${esc(PST[p.status] || p.status)}</b><small>${esc(p.cat || "")} · ${esc(p.walletProvider || p.method || "")} · ${esc(p.phone || "")} ${esc(p.ev || "")} ${esc(p.msg || "")}</small>${["unknown", "paid_unrecorded"].includes(p.status) ? `<small class="exp">Hubi dashboard-ka shirkadda: haddii lacagta la helay, diiwaangeli.</small><div class="acts"><button class="chip ok" data-pact="record" data-pref="${esc(p.id)}">Diiwaangeli (la helay)</button><button class="chip danger" data-pact="dismiss" data-pref="${esc(p.id)}">Ma helin</button></div>` : ""}</div></div>`).join("") || '<p class="empty">Madhan.</p>'}</div></section>`],
    ["smslog", "SMS-kii u dambeeyay", `<section class="admin-section"><h3>SMS-kii u dambeeyay</h3><div class="card list">${sms.map((s) => `<div class="it"><div class="tx"><b>${esc(s.name)} · ${esc(s.status)}</b><small>${esc(s.phone || "")} · ${esc(s.day || "")} · ${esc(s.kind || "")}</small></div></div>`).join("") || '<p class="empty">Madhan.</p>'}</div></section>`],
  ];
  const selected = sections.find(([key]) => key === paymentSection) || sections[2];
  const sectionNav = `<nav class="user-workspace-nav payment-section-tabs" role="tablist" aria-label="Qaybaha lacagta">${sections.map(([key, label]) => `<button type="button" role="tab" id="payment-tab-${key}" data-payment-section="${key}" aria-controls="payment-panel" aria-pressed="${selected[0] === key}" aria-selected="${selected[0] === key}">${label}</button>`).join("")}</nav>`;
  return `<div class="payment-workspace"><h2>Lacag-bixinta</h2><div class="acts">${badge(st.waafi?.set, "WaafiPay")}${OTHER_PROVIDERS.map((p) => badge(provReady(p), esc(p.name))).join("")}${badge(st.sms?.set, "SMS")}${badge(pay.on, "La shiday")}</div>${secError ? '<p class="note" role="alert">Xaaladda furayaasha lama xaqiijin karo. Hubi internetka iyo Cloud Functions ka hor intaadan adeeg lacag leh shidin.</p>' : waafiWarning}<p class="hint">Dooro qaybta lacagta aad rabto inaad maamusho; hal qayb oo keliya ayaa markiiba muuqata. Furayaasha sirta ah browser-ka dib looguma soo celiyo.</p>${sectionNav}<div id="payment-panel" class="payment-current" role="tabpanel" aria-labelledby="payment-tab-${selected[0]}">${selected[2]}</div></div>`;
}

function bk() {
  return `<h2>Backup iyo warbixin</h2><div class="card form"><button class="btn" data-act="bk">⬇ Soo deji backup (JSON)</button><button class="btn ghost" data-act="csv">⬇ Soo deji Excel (CSV)</button><label class="btn ghost">⬆ Soo celi backup<input type="file" id="rs" accept=".json" hidden></label></div><p class="hint">Backup-ku wuxuu xafidaa dejinta, xubnaha, taleefannada iyo dhaqdhaqaaqa. Faylka si ammaan ah u hay; wuxuu xanbaarsan yahay xog gaar ah.</p><h2>Diiwaanka isbeddellada (${D.log.length})</h2><label class="card form">Raadi diiwaanka<input id="logq" type="search" value="${esc(logQuery)}" placeholder="Ficil, qof ama faahfaahin"></label><div id="log-results">${logList()}</div>`;
}

function logList() {
  const q = logQuery.trim().toLowerCase();
  const logs = [...D.log].map((x) => ({ ...x, ts: x.t?.toDate?.().toISOString().slice(0, 16).replace("T", " ") || "" }))
    .filter((x) => [x.a, x.u, x.d, x.uid, x.ts].join(" ").toLowerCase().includes(q))
    .sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 100);
  return `<div class="card list">${logs.map((x) => `<div class="it"><div class="tx"><b>${esc(x.a)}</b><small>${esc(x.u)} · ${esc(x.ts)} · ${esc(x.d)}</small></div></div>`).join("") || '<p class="empty">Diiwaan ku habboon lama helin.</p>'}</div>`;
}

function backup() {
  const o = { v: 1, at: new Date().toISOString(), cfg: D.cfg, members: D.members.map(({ tel, ...r }) => r), contacts: Object.fromEntries(D.members.filter((m) => m.tel).map((m) => [m.id, { tel: m.tel }])), tx: D.tx.map(({ at, ...r }) => r) };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: "application/json" }));
  a.download = `backup-${o.at.slice(0, 10)}.json`; a.click();
}

async function restore(file) {
  const o = JSON.parse(await file.text());
  if (!o || !Array.isArray(o.tx) || !Array.isArray(o.members) || (o.cfg && typeof o.cfg !== "object")) throw new Error("bad");
  if (![...o.tx, ...o.members].every((x) => x && typeof x.id === "string" && x.id)) throw new Error("bad");
  const contacts = o.contacts && typeof o.contacts === "object" && !Array.isArray(o.contacts) ? o.contacts : {};
  if (Object.values(contacts).some((contact) => !contact || typeof contact !== "object" || Array.isArray(contact) || (contact.tel != null && typeof contact.tel !== "string"))) throw new Error("bad");
  const items = [
    ...o.members.map(({ tel, ...member }) => ["members", member]),
    ...o.members.map((member) => contacts[member.id] ? ["contacts", { id: member.id, ...contacts[member.id] }] : ["contacts", { id: member.id, __delete: true }]),
    ...o.tx.map((tx) => ["tx", tx]),
  ];
  const nextMembers = new Map(D.members.map((member) => [member.id, member]));
  o.members.forEach((member) => nextMembers.set(member.id, { ...member, tel: contacts[member.id]?.tel || "" }));
  const nextTx = new Map(D.tx.map((tx) => [tx.id, tx]));
  o.tx.forEach((tx) => nextTx.set(tx.id, tx));
  const nextCfg = o.cfg ? { ...o.cfg } : D.cfg;
  const nextData = { ...D, cfg: nextCfg, members: [...nextMembers.values()], tx: [...nextTx.values()] };
  let writeStarted = false;
  try {
    for (let i = 0; i < items.length; i += 400) {
      const b = F.writeBatch(db);
      items.slice(i, i + 400).forEach(([collection, { id, __delete, ...record }]) => {
        if (collection === "contacts" && __delete) b.delete(F.doc(db, collection, id));
        else b.set(F.doc(db, collection, id), record);
      });
      await b.commit();
      writeStarted = true;
    }
    const batch = F.writeBatch(db);
    if (o.cfg) batch.set(F.doc(db, "settings", "main"), o.cfg);
    batch.set(F.doc(db, "pub", "summary"), buildSummary(nextData));
    stageAudit(batch, "Soo celin", `backup · ${o.members.length} xubin · ${o.tx.length} dhaqdhaqaaq`);
    await batch.commit();
    writeStarted = true;
  } catch (error) {
    if (writeStarted) throw new Error("restore-partial", { cause: error });
    throw error;
  }
  D.cfg = nextCfg;
  D.members = nextData.members;
  D.tx = nextData.tx;
  D.contacts = Object.fromEntries(nextData.members.filter((member) => member.tel).map((member) => [member.id, member.tel]));
}

function stageAudit(batch, action, detail) {
  const ref = F.doc(F.collection(db, "log"));
  batch.set(ref, { a: action, d: detail, u: P?.name || "", uid: U.uid, t: F.serverTimestamp() });
}

function paymentChangeDetail(before = {}, after = {}) {
  const changes = [];
  const flag = (key, label) => {
    if (!!before[key] !== !!after[key]) changes.push(`${label}: ${after[key] ? "waa la shiday" : "waa la damiyay"}`);
  };
  flag("on", "Lacag-bixinta xubnaha");
  flag("public", "Lacag-bixinta dadweynaha");
  flag("bank", "Salaam Bank");
  const list = (value) => [...new Set(Array.isArray(value) ? value : [])].sort().join(", ") || "midna";
  if (list(before.wallets) !== list(after.wallets)) changes.push(`Wallet-yada: ${list(before.wallets)} → ${list(after.wallets)}`);
  if (list(before.categories) !== list(after.categories)) changes.push(`Qaybaha: ${list(before.categories)} → ${list(after.categories)}`);
  const account = (value) => {
    const digits = String(value || "").replace(/\D/g, "");
    return digits ? `••••${digits.slice(-4)}` : "maqan";
  };
  for (const [wallet, config] of Object.entries(after.manualWallets || {})) {
    const old = before.manualWallets?.[wallet] || {}, next = config || {};
    if (!!old.on !== !!next.on || old.account !== next.account) {
      changes.push(`${wallet} gacanta: ${next.on ? "waa la shiday" : "waa la damiyay"}${next.on ? ` · qaataha ${account(next.account)}` : ""}`);
    }
  }
  for (const key of ["min", "maxPublic", "maxMember", "currency"]) {
    if (before[key] !== after[key]) changes.push(`${key}: ${before[key] ?? "—"} → ${after[key] ?? "—"}`);
  }
  if (before.manual !== after.manual) changes.push("Tilmaamaha lacag-bixinta waa la beddelay");
  return changes.join(" · ").slice(0, 500) || "Dejinta dib ayaa loo kaydiyay; wax isbeddel ah ma jirin";
}

async function saveProvider(id, d) {
  const p = OTHER_PROVIDERS.find((x) => x.id === id); if (!p) return;
  const mode = d.mode === "manual" ? "manual" : "auto", on = d.on === "on", account = String(d.account || "").trim().slice(0, 80), env = d.env === "production" ? "production" : "sandbox";
  if (on && mode === "manual" && !account) { flash = `${p.name}: geli lambarka/akoonka lagu diro lacagta.`; render(true); return; }
  try {
    if (mode === "auto") {
      const data = { env };
      for (const k of ["merchantId", "apiKey", "apiSecret", "sandboxUrl", "url", "headers", "body", "okPath", "okValue", "txnPath", "msgPath"]) if (String(d[k] || "").trim()) data[k] = String(d[k]);
      await call("saveSecrets", { name: "p_" + id, data });
      await loadSec();
      if (on && !secState?.providers?.[id]?.set) { flash = `${p.name}: furayaasha weli kuma dhammaystirna (URL, body, okPath iyo okValue). Lama shidin.`; render(true); return; }
    }
    const conf = { on, mode, env, account }, updatedAt = new Date().toISOString(), pay = { ...(D.cfg.pay || {}), providers: { ...(D.cfg.pay?.providers || {}), [id]: conf }, updatedAt }, nextCfg = { ...D.cfg, pay }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), { pay: { providers: { [id]: conf }, updatedAt } }, { merge: true });
    await commitAdminBatch(batch, "Habka lacag-bixinta", `${p.name}: ${on ? mode : "la damiyay"}`, { ...D, cfg: nextCfg });
    D.cfg = nextCfg; flash = `${p.name} waa la kaydiyay ✓`;
  } catch (x) { flash = x.message || `${p.name} lama kaydin. Hubi internetka iyo ogolaanshahaaga.`; }
  render(true);
}
async function saveTheme(t) {
  if (!THEMES.some((x) => x.id === t)) return;
  const cfg = { ...D.cfg, theme: t }, batch = F.writeBatch(db);
  batch.set(F.doc(db, "settings", "main"), { theme: t }, { merge: true });
  try { await commitAdminBatch(batch, "Dising", t, { ...D, cfg }); D.cfg = cfg; applyTheme(t); flash = "Dising-ka waa la beddelay ✓"; }
  catch { flash = "Dising-ka lama beddelin. Hubi internetka iyo ogolaanshahaaga."; }
  render(true);
}
async function saveLogo(name, file) {
  if (!ALL_WALLETS.includes(name)) return;
  let url = "";
  try { if (file) url = await fileToLogo(file); } catch (x) { flash = x.message || "Astaanta lama akhriyi karo."; render(true); return; }
  const updatedAt = new Date().toISOString(), pay = { ...(D.cfg.pay || {}), logos: { ...(D.cfg.pay?.logos || {}), [name]: url }, updatedAt }, nextCfg = { ...D.cfg, pay }, nextData = { ...D, cfg: nextCfg }, batch = F.writeBatch(db);
  batch.set(F.doc(db, "settings", "main"), { pay: { logos: { [name]: url }, updatedAt } }, { merge: true });
  try { await commitAdminBatch(batch, "Astaan wallet", `${name}: ${url ? "la geliyay" : "la saaray"}`, nextData); D.cfg = nextCfg; flash = url ? `Astaanta ${name} waa la kaydiyay ✓` : `Astaanta ${name} waa la saaray.`; }
  catch { flash = "Astaanta lama kaydin. Hubi internetka iyo ogolaanshahaaga."; }
  render(true);
}
async function commitAdminBatch(batch, action, detail, nextData = null, forceSummary = false) {
  if (nextData && (forceSummary || D.cfg.pub?.on || nextData.cfg?.pub?.on)) {
    batch.set(F.doc(db, "pub", "summary"), buildSummary(nextData));
  }
  stageAudit(batch, action, detail);
  await batch.commit();
}

async function deleteTransaction(id) {
  const key = `tx:${id}`;
  if (pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  const tx = D.tx.find((item) => item.id === id);
  if (!tx) { pendingAdminWrites.delete(key); flash = "Dhaqdhaqaaqa lama helin; dib u cusboonaysii."; render(true); return; }
  const nextData = { ...D, tx: D.tx.filter((item) => item.id !== id) };
  const detail = `${tx.type} ${tx.amt} · ${tx.cat} · ${tx.date}`;
  const batch = F.writeBatch(db);
  batch.delete(F.doc(db, "tx", id));
  try {
    await commitAdminBatch(batch, "Tirtir dhaqdhaqaaq", detail, nextData);
    D.tx = nextData.tx;
    flash = "Dhaqdhaqaaqa waa la tirtiray ✓";
  } catch {
    flash = "Dhaqdhaqaaqa lama tirtirin. Hubi internetka iyo ogolaanshahaaga.";
  }
  pendingAdminWrites.delete(key);
  pend = null;
  render(true);
}

async function saveMember(data) {
  const name = data.name.trim(), family = data.family.trim(), rawPhone = data.tel.trim();
  const tel = rawPhone ? normPhone(rawPhone) : "";
  if (!name || (rawPhone && !tel)) {
    flash = !name ? "Geli magaca xubinta." : "Lambarka taleefanku sax ma aha.";
    render(true);
    return;
  }

  const existing = mid ? D.members.find((member) => member.id === mid) : null;
  if (mid && !existing) {
    flash = "Xubinta lama helin; dib u cusboonaysii liiska.";
    mid = null;
    render(true);
    return;
  }
  const id = existing?.id || uid();
  const member = { id, name, family, tel, membershipStatus: existing?.membershipStatus || "active" };
  // Expenses reference a member by NAME (tx.party), so a rename must carry them along or they lose their link (reports, delete guard).
  const renamed = existing && existing.name !== name ? D.tx.filter((t) => t.type === "out" && t.party === existing.name) : [];
  if (renamed.length > 450) { flash = "Xubintan waxay leedahay in ka badan 450 kharash; magaca lama bedeli karo hal mar."; render(true); return; }
  const linkedUsers = existing ? D.users.filter((user) => user.memberId === id) : [];
  const nextData = {
    ...D,
    members: existing
      ? D.members.map((item) => item.id === id ? member : item)
      : [...D.members, member],
    users: D.users.map((user) => linkedUsers.some((linked) => linked.id === user.id) ? { ...user, name } : user),
    tx: renamed.length ? D.tx.map((t) => renamed.includes(t) ? { ...t, party: name } : t) : D.tx,
  };
  const batch = F.writeBatch(db);
  renamed.forEach((t) => batch.update(F.doc(db, "tx", t.id), { party: name }));
  batch.set(F.doc(db, "members", id), { name, family, membershipStatus: member.membershipStatus });
  batch.set(F.doc(db, "contacts", id), { tel });
  linkedUsers.forEach((user) => batch.set(F.doc(db, "users", user.id), { name }, { merge: true }));
  try {
    await commitAdminBatch(batch, existing ? "Sixid xubin" : "Xubin cusub", name, nextData);
    D.members = nextData.members;
    D.users = nextData.users;
    D.tx = nextData.tx;
    mid = null;
    flash = D.cfg.pub?.on ? "Xogta xubinta waa la kaydiyay, bogga dadweynahana waa la cusboonaysiiyay ✓" : existing ? "Xubinta waa la sixay ✓" : "Xubinta waa la daray ✓";
  } catch {
    flash = "Xogta xubinta lama kaydin. Hubi lambarka, internetka iyo ogolaanshahaaga.";
  }
  render(true);
}

async function deleteMember(id) {
  const key = `member:${id}`;
  if (pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  const member = D.members.find((item) => item.id === id);
  if (!member) { pendingAdminWrites.delete(key); flash = "Xubinta lama helin; dib u cusboonaysii."; pend = null; render(true); return; }
  if (D.users.some((user) => user.memberId === id)) {
    flash = "Xubintan akoon ayaa ku xiran. Marka hore ka saar xiriirka akoonka.";
  } else if (D.tx.some((tx) => tx.party === id || (tx.type === "out" && tx.party === member.name))) {
    flash = "Xubintan waxaa la xiriira dhaqdhaqaaqyo. Xogta maaliyadeed awgeed lama tirtiri karo.";
  } else {
    const nextData = { ...D, members: D.members.filter((item) => item.id !== id) };
    const batch = F.writeBatch(db);
    batch.delete(F.doc(db, "members", id));
    batch.delete(F.doc(db, "contacts", id));
    try {
      await commitAdminBatch(batch, "Tirtir xubin", member.name, nextData);
      D.members = nextData.members;
      delete D.contacts[id];
      flash = D.cfg.pub?.on ? "Xubinta waa la tirtiray, bogga dadweynahana waa la cusboonaysiiyay ✓" : "Xubinta waa la tirtiray ✓";
    } catch {
      flash = "Xubinta lama tirtirin. Hubi internetka iyo ogolaanshahaaga.";
    }
  }
  pendingAdminWrites.delete(key);
  pend = null;
  render(true);
}

async function deleteNotice(collection, id) {
  const key = `notice:${collection}:${id}`;
  if (pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  const batch = F.writeBatch(db);
  batch.delete(F.doc(db, collection, id));
  try {
    await commitAdminBatch(batch, "Tirtir ogeysiis", collection);
    flash = "Ogeysiiska waa la tirtiray ✓";
  } catch {
    flash = "Ogeysiiska lama tirtiri karo.";
  }
  pendingAdminWrites.delete(key);
  render(true);
}

async function deleteAppointment(id) {
  const key = `appointment:${id}`;
  if (pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  const batch = F.writeBatch(db);
  batch.delete(F.doc(db, "appointments", id));
  try {
    await commitAdminBatch(batch, "Tirtir ballan dadweyne", id);
    flash = "Ballanta waa la tirtiray ✓";
  } catch {
    flash = "Ballanta lama tirtiri karo.";
  }
  pendingAdminWrites.delete(key);
  render(true);
}

linInit({ root, db, F, D, getP: () => P, getU: () => U, commit: commitAdminBatch, setFlash: (m) => { flash = m; }, rerender: () => render(true) });

root.addEventListener("click", (e) => {
  const b = e.target.closest("[data-save-confirm],[data-save-cancel],[data-tab],[data-act],[data-mode],[data-ed],[data-del],[data-edm],[data-delm],[data-pact],[data-rq-ok],[data-rq-no],[data-inbox],[data-notice-delete],[data-appointment-delete],[data-save-user],[data-refresh-public-roles],[data-confirm-role-save],[data-cancel-role-confirmation],[data-reject-application],[data-cancel-rejection],[data-confirm-rejection],[data-open-user],[data-user-panel],[data-user-section],[data-payment-section],[data-user-state],[data-user-status],[data-membership-status],[data-member-accounts],[data-manage-user-roles],[data-user-basic],[data-remove-role],[data-clear-user-filters],[data-link-member-account],[data-create-account-for]");
  if (!b) return;
  const s = b.dataset;
  if (b.hasAttribute("data-save-confirm") || b.hasAttribute("data-save-cancel")) {
    const pending = pendingSaveConfirmation;
    pendingSaveConfirmation = null;
    root.querySelector("[data-save-dialog]")?.close();
    if (b.hasAttribute("data-save-confirm") && pending) {
      confirmedSaveForm = pending.form;
      confirmedSaveSummary = pending.summary;
      pending.form.requestSubmit();
    }
    return;
  }
  if (s.tab) { tab = s.tab; eid = null; mid = null; txAdding = false; pend = null; render(true); scrollTo(0, 0); if (tab === "pay" && (!secState || secError)) loadSec(); }
  else if (s.mode) { txMode = s.mode; render(true); }
  else if (s.ed) { eid = s.ed; txAdding = false; txMode = D.tx.find((x) => x.id === eid)?.type || "in"; render(true); scrollTo(0, 0); }
  else if (s.del) {
    if (pend === s.del) deleteTransaction(s.del);
    else pend = s.del;
    render(true);
  } else if (s.act === "notices") { bellOpen = !bellOpen; envOpen = false; render(true);
  } else if (s.act === "env") { envOpen = !envOpen; bellOpen = false; rcptOpen = null; render(true);
  } else if (s.act === "readall") {
    const ids = D.inbox.filter((d) => (s.ch === "bell" ? d.kind === "alert" : d.kind !== "alert") && !d.read).map((d) => d.id);
    markRead(db, F, ids).catch(() => { flash = "Lama calaamadin. Hubi internetka."; render(true); });
  } else if (s.inbox) {
    const m = D.inbox.find((d) => d.id === s.inbox);
    if (m?.receipt) { rcptOpen = rcptOpen === m.id ? null : m.id; render(true); }
    if (m && !m.read) markRead(db, F, [m.id]).catch(() => {});
  } else if (s.act === "printrcpt") printReceipt();
  else if (s.rqOk) resolveRequest(s.rqOk, true);
  else if (s.rqNo) resolveRequest(s.rqNo, false);
  else if (s.act === "out") A.signOut(auth);
  else if (s.act === "forgot-password") passwordResetForm(root, "Maamulka sare", "admin");
  else if (s.act === "reset-back") login();
  else if (s.act === "cancel") { eid = null; mid = null; txAdding = false; render(true); }
  else if (s.act === "addtx") { eid = null; txAdding = true; txMode = "in"; render(true); scrollTo(0, 0); }
  else if (s.act === "reset-txf") { txFilter = { query: "", type: "all", from: "", to: "" }; render(true); }
  else if (s.act === "show-pending") { tab = "usr"; userStateFilter = "pending"; userRoleFilter = "all"; render(true); scrollTo(0, 0); }
  else if (s.act === "dues-csv") exportDues();
  else if (s.clearUserFilters) { userQuery = ""; userStateFilter = "all"; userRoleFilter = "all"; expandedUserId = null; userPanel = "list"; render(true); }
  else if (s.userState) { userStateFilter = s.userState; expandedUserId = null; userPanel = "list"; render(true); }
  else if (s.userPanel) {
    userPanel = s.userPanel;
    if (userPanel !== "edit") expandedUserId = null;
    if (userPanel === "create") createAccountMemberId = "";
    render(true);
    if (userPanel === "create") setTimeout(() => $("#uaf [name=name]")?.focus(), 0);
  }
  else if (s.userSection) {
    const row = b.closest("[data-user-row]");
    if (row) userSectionById.set(row.dataset.userRow, s.userSection);
    render(true);
  }
  else if (s.paymentSection) { paymentSection = s.paymentSection; render(true); }
  else if (s.openUser) { expandedUserId = s.openUser; userPanel = "edit"; render(true); scrollTo(0, 0); }
  else if (s.memberAccounts) { expandedMemberAccountsId = expandedMemberAccountsId === s.memberAccounts ? null : s.memberAccounts; render(true); }
  else if (s.manageUserRoles) openUserRoleEditor(s.manageUserRoles);
  else if (s.refreshPublicRoles) refreshPublicRoles(s.refreshPublicRoles);
  else if (s.userBasic) {
    const u = D.users.find((x) => x.id === s.userBasic);
    if (u && u.id !== U.uid && (u.accountStatus || "active") !== "removed") {
      clearRoleSaveResult(u.id);
      userDrafts.set(u.id, { ...userDraft(u), roles: ["member"], perms: { collect: false, pay: false, can_print_others: false } });
      flash = "Doorarka waxaa loo diyaariyay “Xubin caadi ah”. Riix “Kaydi doorarka” si loo xaqiijiyo.";
      render(true);
    }
  }
  else if (s.rejectApplication) rejectPendingApplication(s.rejectApplication);
  else if (s.cancelRejection) {
    if (pendingRejectConfirmation?.userId === s.cancelRejection) {
      pendingRejectConfirmation = null;
      render(true);
    }
  }
  else if (s.confirmRejection) rejectPendingApplication(s.confirmRejection, true);
  else if (s.cancelRoleConfirmation) {
    if (pendingRoleConfirmation?.userId === s.cancelRoleConfirmation) {
      pendingRoleConfirmation = null;
      flash = "Isbeddelka role-ka waa la joojiyay; doorashadii waa la hayaa.";
      render(true);
    }
  }
  else if (s.confirmRoleSave) saveUser(s.confirmRoleSave, true);
  else if (s.removeRole) {
    const u = D.users.find((x) => x.id === s.removeRole), draft = u ? userDraft(u) : null;
    if (u && draft.roles.includes(s.roleKey) && u.id !== U.uid && (u.accountStatus || "active") !== "removed") {
      clearRoleSaveResult(u.id);
      const roles = draft.roles.filter((role) => role !== s.roleKey);
      userDrafts.set(u.id, { ...draft, roles });
      flash = roles.length
        ? "Role-ka waa laga saaray diyaar-garowga; riix “Kaydi isbeddellada” si uu u dhaqan galo."
        : "Dhammaan roles-ka waa laga qaadayaa; akoonku wuu sii firfircoonaanayaa balse ma geli karo adeegyada u baahan role. Riix kaydi si loo xaqiijiyo.";
      render(true);
    }
  }
  else if (s.linkMemberAccount) openMemberAccountSearch();
  else if (s.createAccountFor) openMemberAccountCreation(s.createAccountFor);
  else if (s.userStatus) changeAccountStatus(s.userId, s.userStatus);
  else if (s.membershipStatus) changeMembershipStatus(s.memberId, s.membershipStatus);
  else if (s.noticeDelete) {
    if (!confirm("Ma hubtaa inaad tirtirayso ogeysiiskan?")) return;
    deleteNotice(s.noticeDelete, s.id);
  }
  else if (s.appointmentDelete) {
    if (!confirm("Ma hubtaa inaad tirtirayso ballantan?")) return;
    deleteAppointment(s.appointmentDelete);
  }
  else if (s.saveUser) saveUser(s.saveUser);
  else if (s.edm) { mid = s.edm; render(true); scrollTo(0, 0); }
  else if (s.delm) {
    if (pend === s.delm) {
      deleteMember(s.delm);
    } else pend = s.delm;
    render(true);
  }
  else if (s.pact) {
    const key = `payment:${s.pref}`;
    if (!pendingAdminWrites.has(key)) {
      pendingAdminWrites.add(key);
      call("resolvePayment", { ref: s.pref, action: s.pact })
        .then(() => { flash = "Lacag-bixinta waa la xalliyay ✓"; })
        .catch((x) => { flash = x.message || "Waa la diiday."; })
        .finally(() => { pendingAdminWrites.delete(key); render(true); });
    }
  }
  else if (s.act === "bk") backup();
  else if (s.act === "csv") csv();
  else if (s.act === "csv-filtered") csv(filteredTx());
  else if (s.act === "remind") remind();
  else if (s.act === "logoDel") saveLogo(s.lname, null);
  else if (s.act === "theme") saveTheme(s.t);
});

root.addEventListener("input", (e) => {
  if (e.target.id === "txq") { txFilter.query = e.target.value; const el = $("#tx-results"); if (el) el.innerHTML = txList(); }
  else if (e.target.id === "memberq") { memberQuery = e.target.value; const el = $("#member-results"); if (el) el.innerHTML = memberList(); }
  else if (e.target.id === "userq") { userQuery = e.target.value; const el = $("#user-results"); if (el) el.innerHTML = userList(); }
  else if (e.target.id === "logq") { logQuery = e.target.value; const el = $("#log-results"); if (el) el.innerHTML = logList(); }
});

root.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.matches("[data-language]")) {
    const language = normalizeLanguage(t.value), previous = normalizeLanguage(P?.language);
    P.language = language;
    setLanguage(language, root);
    try { await F.setDoc(F.doc(db, "users", U.uid), { language }, { merge: true }); }
    catch {
      P.language = previous;
      setLanguage(previous, root);
      flash = "Luqadda lama kaydin karin. Isku day mar kale.";
      render(true);
    }
    return;
  }
  if (t.name === "mode" && t.form?.dataset.prov) { t.form.querySelectorAll("[data-when]").forEach((x) => { x.hidden = x.dataset.when !== t.value; }); return; }
  if (t.name === "chatWallpaperFile" && t.form?.id === "sf") {
    const file = t.files?.[0], status = t.form.querySelector("[data-chat-wallpaper-file-status]");
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > CHAT_WALLPAPER_MAX) {
      t.value = "";
      if (status) status.textContent = "Dooro JPEG, PNG ama WebP aan ka weynayn 2 MB.";
      return;
    }
    t.form.querySelector('[name="chatBackground"]').value = "custom";
    if (status) status.textContent = `La doortay: ${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    return;
  }
  if (t.dataset?.logo) { const f = t.files?.[0]; t.value = ""; if (f) await saveLogo(t.dataset.logo, f); return; }
  if (t.name === "party" && t.form?.id === "tf") {
    const field = t.form.querySelector("[data-donor-field]"), input = field?.querySelector("[name=donor]");
    if (field && input) { const isPublic = t.value === "public"; field.style.display = isPublic ? "grid" : "none"; input.required = isPublic; }
  }
  else if (t.dataset.txf) { txFilter[t.dataset.txf] = t.value; const el = $("#tx-results"); if (el) el.innerHTML = txList(); }
  else if (t.id === "user-state-filter") { userStateFilter = t.value; const el = $("#user-results"); if (el) el.innerHTML = userList(); }
  else if (t.id === "user-role-filter") { userRoleFilter = t.value; const el = $("#user-results"); if (el) el.innerHTML = userList(); }
  else if (t.id === "dues-filter") { duesFilter = t.value; const el = $(".dues-report"); if (el) el.outerHTML = duesReport(); }
  else if (t.dataset.role) {
    const id = t.dataset.role, row = t.closest("[data-user-row]"), u = D.users.find((x) => x.id === id);
    const roles = [...row.querySelectorAll("input[data-role]:checked")].map((x) => x.value);
    if (u) { clearRoleSaveResult(id); userDrafts.set(id, { ...userDraft(u), roles }); }
    render(true);
  }
  else if (t.dataset.perm) {
    const id = t.dataset.u, u = D.users.find((x) => x.id === id);
    const draft = u ? userDraft(u) : { roles: [], memberId: "", perms: {} };
    clearRoleSaveResult(id);
    userDrafts.set(id, { ...draft, perms: { ...draft.perms, [t.dataset.perm]: t.checked } });
    render(true);
  }
  else if (t.dataset.publicRoleConsent) {
    const id = t.dataset.publicRoleConsent, u = D.users.find((x) => x.id === id);
    if (u) { clearRoleSaveResult(id); userDrafts.set(id, { ...userDraft(u), publicRoleConsent: t.checked }); }
    render(true);
  }
  else if (t.dataset.link) { const u = D.users.find((x) => x.id === t.dataset.link); if (u) { clearRoleSaveResult(t.dataset.link); userDrafts.set(t.dataset.link, { ...userDraft(u), memberId: t.value }); } render(true); }
  else if (t.id === "rs" && t.files[0]) {
    if (!confirm("Soo celintu waxay dib u qortaa xubnaha, dhaqdhaqaaqa iyo dejinta oo leh isla aqoonsiga. Ma hubtaa inaad rabto inaad sii wadato?")) { t.value = ""; return; }
    try { await restore(t.files[0]); flash = "Backup waa la soo celiyay, warbixinta dadweynahana waa la cusboonaysiiyay ✓"; }
    catch (x) { flash = x.message === "restore-partial" ? "Dib-u-celintu qayb ahaan ayay u dhacday: qaar ka mid ah diiwaannada waa la qoray, balse soo celintu ma dhammaan. Hubi xogta ka hor isku-day kale." : "Soo celintu way fashilantay: faylka ma saxna ama ogolaansho kuma filna."; }
    t.value = "";
    render(true);
  }
});

root.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  if (busyForms.has(f)) return;
  if (needsSaveConfirmation(f)) {
    if (confirmedSaveForm !== f) { showSaveConfirmation(f, d); return; }
    confirmedSaveForm = null;
    const summary = confirmedSaveSummary;
    confirmedSaveSummary = "";
    startSaveProgress(f, summary);
  }
  busyForms.add(f);
  try {
  if (f.id === "password-reset-form") {
    await submitPasswordReset(f);
    return;
  } else if (f.dataset.appointment) {
    const title = d.title.trim().slice(0, 100), body = d.body.trim().slice(0, 1000), location = d.location.trim().slice(0, 160), startsAt = new Date(d.startsAt);
    if (!title || !d.startsAt || !Number.isFinite(startsAt.getTime())) { flash = "Geli ciwaan iyo taariikh/waqti sax ah."; render(true); return; }
    const batch = F.writeBatch(db), ref = F.doc(F.collection(db, "appointments"));
    batch.set(ref, { title, body, location, startsAt, createdAt: F.serverTimestamp(), createdBy: P.name || "", createdByUid: U.uid });
    try {
      await commitAdminBatch(batch, "Ballan dadweyne cusub", `${title} · ${startsAt.toISOString()}`);
      flash = "Ballanta dadweynaha waa la daabacay ✓";
    } catch {
      flash = "Ballanta lama daabici karin. Hubi internetka iyo ogolaanshaha Firebase.";
    }
    render(true);
  } else if (f.dataset.notice) {
    const collection = f.dataset.notice;
    const title = d.title.trim(), body = d.body.trim();
    if (!title || !body) { flash = "Geli cinwaan iyo fariin aan bannaanayn."; render(true); return; }
    try {
      const batch = F.writeBatch(db), ref = F.doc(F.collection(db, collection));
      batch.set(ref, { title, body, createdAt: F.serverTimestamp(), createdBy: P.name || "", createdByUid: U.uid });
      await commitAdminBatch(batch, "Ogeysiis cusub", collection);
      flash = "Ogeysiiska waa la diray ✓";
    } catch {
      flash = "Ogeysiiska lama diri karin. Hubi internetka iyo ogolaanshaha Firebase.";
    }
    render(true);
  } else if (f.id === "af") {
    $("#ae").textContent = "";
    const id = d.email.includes("@") ? d.email.trim() : phoneEmail(normPhone(d.email) || "x");
    try { await A.signInWithEmailAndPassword(auth, id, d.pw); }
    catch { $("#ae").textContent = "Email/taleefanka ama erayga sirta waa khalad."; busyForms.delete(f); }
  } else if (f.id === "tf") {
    const x = readTx(f, f.dataset.t);
    const old = eid ? D.tx.find((t) => t.id === eid) : null;
    const id = old?.id || uid();
    const record = old ? x : { ...x, by: U.uid, byName: P.name || "", at: F.serverTimestamp(), ...auditFields(U.uid, F.serverTimestamp()) };
    const nextTx = old ? D.tx.map((item) => item.id === id ? { ...item, ...x } : item) : [...D.tx, { ...record, id }];
    const nextData = { ...D, tx: nextTx }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "tx", id), record, { merge: !!old });
    try {
      await commitAdminBatch(batch, old ? "Sixid dhaqdhaqaaq" : "Dhaqdhaqaaq cusub", `${x.type} ${x.amt} · ${x.cat} · ${x.date}`, nextData);
    } catch {
      flash = "Dhaqdhaqaaqa lama kaydin. Hubi xogta, internetka iyo ogolaanshahaaga.";
      render(true);
      return;
    }
    D.tx = nextTx;
    if (old) { eid = null; flash = "Dhaqdhaqaaqa waa la sixay ✓"; }
    else { txAdding = false; flash = "Dhaqdhaqaaqa waa la diiwaangeliyay ✓"; }
    render(true);
  } else if (f.id === "uaf") {
    try {
      await call("createMemberAccount", { name: d.name.trim(), phone: normPhone(d.phone) || "", password: d.password, memberId: d.memberId });
      createAccountMemberId = "";
      flash = "Akoonka xubin cusub waa la abuuray, doorkiisa aasaasiga ahna waa Xubin caadi ah ✓";
    } catch (x) { flash = x.message || "Akoonka lama abuurin. Hubi xogta iyo ogolaanshahaaga."; }
    render(true);
  } else if (f.id === "rp") {
    call("resetPassword", { uid: d.uid, password: d.pw }).then(() => { flash = "Erayga sirta waa la dejiyay ✓"; }).catch((x) => { flash = x.message || "Waa la diiday (Functions ma shidmin?)."; }).finally(() => render(true));
  } else if (f.id?.startsWith("pf-")) {
    await saveProvider(f.dataset.prov, d);
  } else if (f.id === "wfm") {
    try {
      await call("saveSecrets", { name: "waafi", data: { merchantUid: d.merchantUid, apiUserId: d.apiUserId, apiKey: d.apiKey, env: d.env, endpoint: d.endpoint } });
      flash = "Furayaasha WaafiPay waa la kaydiyay ✓";
      await loadSec();
    } catch (x) { flash = x.message || "Furayaasha WaafiPay lama kaydin."; }
    render(true);
  } else if (f.id === "pset") {
    const min = Number(d.min), maxPublic = Number(d.maxPublic), maxMember = Number(d.maxMember), currency = d.currency.trim().toUpperCase();
    if (![min, maxPublic, maxMember].every(Number.isFinite) || min < 0.5 || maxPublic < min || maxMember < min || !/^[A-Z]{3}$/.test(currency)) {
      flash = "Hubi xadka lacagta iyo koodhka lacagta (3 xaraf); xadka ugu badan waa inuu ka sarreeyaa kan ugu yar."; render(true); return;
    }
    const wallets = Array.from(new FormData(f).getAll("wallets")).filter((w) => WALLETS.includes(w));
    const categories = Array.from(new FormData(f).getAll("categories")).filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c));
    if (d.public === "on" && !categories.length) { flash = "Dooro ugu yaraan hal qayb oo dadweynuhu lacag ku bixin karaan."; render(true); return; }
    const manualWallets = { ...(D.cfg.pay?.manualWallets || {}) };
    for (const [wallet, key] of [["EVC Plus", "Evc"], ["eDahab", "Edahab"]]) {
      const on = d[`manual${key}On`] === "on", account = String(d[`manual${key}Account`] || "").trim().slice(0, 80);
      if (on && account.length < 5) { flash = `${wallet}: geli lambarka qaataha ama dami habka manual-ka.`; render(true); return; }
      manualWallets[wallet] = { on, account };
    }
    const pay = { on: d.on === "on", public: d.public === "on", bank: d.bank === "on", wallets, providers: D.cfg.pay?.providers || {}, manualWallets, categories, min, maxPublic, maxMember, currency, manual: d.manual.trim(), logos: D.cfg.pay?.logos || {}, updatedAt: new Date().toISOString() };
    const waafiMissing = !secError && pay.on && (wallets.length > 0 || pay.bank) && !secState?.waafi?.set;
    const nextCfg = { ...D.cfg, pay }, nextData = { ...D, cfg: nextCfg }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), { pay }, { merge: true });
    try {
      await commitAdminBatch(batch, "Lacag-bixin", paymentChangeDetail(D.cfg.pay || {}, pay), nextData);
      D.cfg = nextCfg;
      const publicPaymentVisible = !!nextCfg.pub?.on && pay.on && pay.public;
      flash = publicPaymentVisible
        ? "Dejinta waa la kaydiyay; bogga xubnaha iyo kan dadweynaha waa la cusboonaysiiyay ✓"
        : "Dejinta waa la kaydiyay; bogga xubnaha waa la cusboonaysiiyay. Bixinta dadweynaha waxay muuqanaysaa marka bogga dadweynaha, lacag-bixinta iyo oggolaanshaha dadweynaha la shido.";
      if (waafiMissing) flash += " Lacag-bixinta tooska ah ee wallet/bank waxay u baahan tahay furayaasha WaafiPay; hababka gacanta way shaqayn karaan.";
    } catch { flash = "Dejinta lacag-bixinta lama kaydin. Hubi internetka iyo ogolaanshahaaga."; }
    render(true);
  } else if (f.id === "rmf") {
    const remind = { envelope: d.envelope === "on", webhook: d.webhook === "on" }, batch = F.writeBatch(db);
    try {
      if ((d.url || "").trim() || (d.token || "").trim()) await call("saveSecrets", { name: "remindhook", data: { url: d.url, token: d.token } });
      secState = await call("secretsStatus");
      if (remind.webhook && !secState?.hook?.set) { flash = "Webhook-ku ma dhammaystirna: geli URL https ah."; render(true); return; }
      batch.set(F.doc(db, "settings", "main"), { remind }, { merge: true });
      await commitAdminBatch(batch, "Kanaalada xusuusinta", `envelope=${remind.envelope} webhook=${remind.webhook}`);
      D.cfg = { ...D.cfg, remind }; flash = "Kanaalada xusuusinta waa la kaydiyay ✓";
    } catch (x) { flash = x.message || "Lama kaydin. Hubi Functions iyo ogolaanshaha."; }
    render(true);
  } else if (f.id === "smsf") {
    const dayTokens = d.days.split(",").map((x) => x.trim());
    const remindDays = dayTokens.map((x) => Number(x));
    if (!dayTokens.length || dayTokens.some((x) => !/^-?\d+$/.test(x)) || remindDays.some((x) => !Number.isInteger(x) || x < -60 || x > 60)) {
      flash = "Maalmaha xusuusintu waa inay ahaadaan tirooyin u dhexeeya -60 iyo 60, sida 3,0,-3,-7.";
      render(true);
      return;
    }
    const sms = { on: d.on === "on", remindDays: [...new Set(remindDays)], template: d.template.trim(), sender: d.from.trim() };
    try {
      await call("saveSecrets", { name: "sms", data: { provider: d.provider, sid: d.sid, token: d.token, from: d.from, url: d.url, headers: d.headers, body: d.body } });
    } catch (x) {
      flash = x.message || "Xogta adeegga SMS lama kaydin; dejinta lama beddelin.";
      render(true);
      return;
    }
    let status;
    try { status = await call("secretsStatus"); secState = status; secError = false; }
    catch {
      secState = {};
      secError = true;
      flash = "Furayaasha waa la kaydiyay, laakiin xaaladda adeegga lama xaqiijin; dejinta lama beddelin.";
      render(true);
      return;
    }
    if (sms.on && !status.sms?.set) {
      flash = "Furayaasha waa la kaydiyay, balse SMS lama shidin: hubi SID/Token/Sender ama URL/Headers/Body.";
      render(true);
      return;
    }
    const nextCfg = { ...D.cfg, sms }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), { sms }, { merge: true });
    try {
      await commitAdminBatch(batch, "Dejinta SMS", sms.on ? "dirista gacanta waa la oggolaaday" : "dirista waa la damiyay");
      D.cfg = nextCfg;
      flash = "Dejinta SMS waa la kaydiyay. Xusuusinta maalinlaha ahi waxay socotaa 09:00 Muqdisho marka kanaalladu diyaar yihiin.";
      await loadSec();
    } catch { flash = "Furayaasha SMS waa la kaydiyay, laakiin dejinta lama kaydin. Isku day mar kale."; }
    render(true);
  } else if (f.id === "mf") {
    await saveMember(d);
  } else if (f.id === "pf") {
    const savedCampaigns = D.cfg.pub?.campaigns || {};
    const evs = [...new Set([...D.tx.map((x) => x.ev).filter(Boolean), ...Object.keys(savedCampaigns)])], campaigns = {};
    evs.forEach((n, i) => { campaigns[n] = { on: d["o" + i] === "on", target: parseFloat(d["g" + i]) || 0 }; });
    const pub = { on: d.on === "on", showBalance: d.showBalance === "on", showMemberCount: d.showMemberCount === "on", showRoleSummary: d.showRoleSummary === "on", note: d.note.trim(), how: d.how.trim(), contact: d.contact.trim(), campaigns, ledgerOn: d.ledgerOn === "on", maskNames: d.maskNames === "on", maskPhones: d.maskPhones === "on" };
    const nextCfg = { ...D.cfg, pub }, nextData = { ...D, cfg: nextCfg }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), { pub }, { merge: true });
    batch.set(F.doc(db, "pub", "summary"), buildSummary(nextData));
    try {
      await commitAdminBatch(batch, "Bogga dadweynaha", pub.on ? "la daabacay" : "la qariyay", null, true);
      D.cfg = nextCfg;
      flash = pub.on ? "Bogga dadweynaha iyo dejintiisa waa la cusboonaysiiyay ✓" : "Bogga dadweynaha waa la qariyay.";
      try { await call("publishLedger"); } catch { flash += " · Liiska Bixiyay/Aan bixin lama cusboonaysiin (hubi Functions)."; }
    } catch { flash = "Bogga dadweynaha lama cusboonaysiin. Hubi internetka iyo ogolaanshahaaga."; }
    render(true);
  } else if (f.id === "sf") {
    const authMode = ["phone", "email", "either"].includes(d.authMode) ? d.authMode : "phone";
    const chatBackground = d.chatBackground === "custom" || CHAT_BACKGROUNDS.some((item) => item.id === d.chatBackground) ? d.chatBackground : CHAT_BACKGROUNDS[0].id;
    const wallpaperFile = d.chatWallpaperFile instanceof File && d.chatWallpaperFile.size ? d.chatWallpaperFile : null;
    if (wallpaperFile && (!["image/jpeg", "image/png", "image/webp"].includes(wallpaperFile.type) || wallpaperFile.size > CHAT_WALLPAPER_MAX)) {
      flash = "Dooro JPEG, PNG ama WebP aan ka weynayn 2 MB."; render(true); return;
    }
    if (chatBackground === "custom" && !wallpaperFile && !D.cfg.chatWallpaper?.path) {
      flash = "Geli sawirka gaarka ah ka hor intaadan dooran asalka gaarka ah."; render(true); return;
    }
    const oldWallpaperPath = D.cfg.chatWallpaper?.path || "";
    let uploadedWallpaper = null;
    try {
      if (chatBackground === "custom" && wallpaperFile) uploadedWallpaper = await uploadChatWallpaper(U, wallpaperFile, uid());
      const chatWallpaper = chatBackground === "custom" ? uploadedWallpaper || D.cfg.chatWallpaper : null;
      if (chatBackground === "custom" && !chatWallpaper?.path) throw new Error("Sawirka chat-ka lama diyaarin.");
      const settings = { org: d.org.trim() || "Iskudan", cur: d.cur.trim() || "$", dueAmt: parseFloat(d.dueAmt) || 0, pStart: d.pStart, dueDate: d.dueDate, authMode, chatBackground, chatWallpaper };
      const nextCfg = { ...D.cfg, ...settings }, nextData = { ...D, cfg: nextCfg }, batch = F.writeBatch(db);
      batch.set(F.doc(db, "settings", "main"), settings, { merge: true });
      batch.set(F.doc(db, "publicConfig", "membership"), { authMode });
      const backgroundName = chatBackground === "custom" ? `sawir gaar ah${chatWallpaper.name ? ` (${chatWallpaper.name})` : ""}` : CHAT_BACKGROUNDS.find((item) => item.id === chatBackground)?.name || chatBackground;
      try {
        await commitAdminBatch(batch, "Dejin", `habka akoonka: ${authMode}; asalka chat-ka: ${backgroundName}`, nextData);
      } catch (error) {
        let cleanupWarning = "";
        if (uploadedWallpaper?.path) {
          try { await deleteChatWallpaperFile(uploadedWallpaper.path); }
          catch (cleanupError) { cleanupWarning = ` Sawirka cusub lama nadiifin karin: ${cleanupError.message || "isku day mar kale."}`; }
        }
        flash = `${error.message || "Dejinta akoonka lama kaydin. Hubi in Firestore rules-ka la deploy-gareeyay."}${cleanupWarning}`;
        render(true); return;
      }
      D.cfg = nextCfg;
      let cleanupWarning = "";
      if (oldWallpaperPath && oldWallpaperPath !== chatWallpaper?.path) {
        try { await deleteChatWallpaperFile(oldWallpaperPath); }
        catch (error) { cleanupWarning = ` Sawirkii hore lama tirtiri karin: ${error.message || "isku day mar kale."}`; }
      }
      flash = "Waa la kaydiyay ✓" + cleanupWarning + (parseFloat(d.dueAmt) > 0 && !d.dueDate ? " · ⚠ Deji taariikhda si qorshaha xusuusinta gacanta loo diyaariyo." : "");
    } catch (error) {
      let cleanupWarning = "";
      if (uploadedWallpaper?.path) {
        try { await deleteChatWallpaperFile(uploadedWallpaper.path); }
        catch (cleanupError) { cleanupWarning = ` Sawirka cusub lama nadiifin karin: ${cleanupError.message || "isku day mar kale."}`; }
      }
      flash = `${error.message || "Dejinta akoonka lama kaydin. Hubi internetka iyo ogolaanshahaaga."}${cleanupWarning}`;
    }
    render(true);
    return;
  }
  } finally {
    busyForms.delete(f);
    if (activeSaveSummary) {
      const summary = activeSaveSummary;
      activeSaveSummary = "";
      flash = `${summary}: ${flash || "Hawshu waa la dhammaystiray."}`;
      render(true);
    }
  }
});
