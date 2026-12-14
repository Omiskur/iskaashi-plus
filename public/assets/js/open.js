import { db, F, call } from "./firebase.js";
import { applyTheme } from "./theme.js";
import { $, esc, digits, ic, WALLETS, payOptions, PUBLIC_PAYMENT_CATEGORIES } from "./common.js?v=26";
import { payLogos, onWalletInput, payStatus, applyManual, autoWallet, updatePaymentMode, isManualWallet, capturePaymentForm, restorePaymentForm } from "./pay-ui.js";
import { publicNoticeButton, publicNoticePanel } from "./notify-ui.js?v=24";
import { applyLanguage, getLanguage, languageLocale, languageOptions, setLanguage } from "./i18n.js?v=3";

// Public page: no sign-in. Reads one document (pub/summary) that the admin publishes on purpose.
const root = $("#app");
const fmt = (c, n) => c + " " + Number(n).toLocaleString(languageLocale(getLanguage()), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function donateForm(S) {
  const configuredCategories = Array.isArray(S.pay.categories) ? S.pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : [];
  const categories = configuredCategories.length ? configuredCategories : PUBLIC_PAYMENT_CATEGORIES;
  const purposeOpts = `<optgroup label="Ujeeddooyinka guud">${categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</optgroup>${(S.campaigns || []).length ? `<optgroup label="Mashaariicda gaarka ah">${S.campaigns.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("")}</optgroup>` : ""}`;
  const catOpts = categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  const payOpts = payOptions(S.pay), manualMap = Object.fromEntries(payOpts.filter((o) => o.manual).map((o) => [o.wallet, o.account]));
  const autoWallets = payOpts.filter((o) => !o.manual).map((o) => o.wallet), walletList = [...new Set(payOpts.map((o) => o.wallet))];
  const hasDualMode = walletList.some((w) => manualMap[w] && autoWallets.includes(w));
  if (!walletList.length) return `<div class="card"><h2>Bixi lacag</h2><p>Ma jiro wallet otomaatig ah oo hadda la doortay. ${S.pay.manual ? "Adeegso tilmaamaha hoose." : "La xiriir maamulka si loo helo hab lacag-bixin."}</p>${S.pay.manual ? `<p class="hint" style="white-space:pre-wrap">${esc(S.pay.manual)}</p>` : ""}</div>`;
  if (!categories.length) return `<div class="card"><h2>Bixi lacag</h2><p>Maamulka weli ma dooran noocyada lacagta la bixin karo.</p></div>`;
  const updated = typeof S.pay.updatedAt === "string" && S.pay.updatedAt ? `<br>Dejinta lacag-bixinta waxaa la cusboonaysiiyay ${esc(S.pay.updatedAt.slice(0, 16).replace("T", " "))}.` : "";
  return `<h2>Bixi lacag / gacan ka geyso</h2><form id="df" class="card form" data-manual="${esc(JSON.stringify(manualMap))}" data-automatic="${esc(JSON.stringify(autoWallets))}"><label>Nooca lacagta<select name="category" required><option value="" selected disabled>Dooro waxa aad bixinayso</option>${catOpts}</select></label><p class="hint">Qaaraan waa lacag loo qoondeeyey ujeeddo; lacag iskaashato waa sanduuqa wadajirka ah; maalgelin waa mashruuc la isla oggolaaday; tabaruc/deeq waa gacan-bixin ikhtiyaari ah.</p><label>Lacagta (${esc(S.cur)})<input class="amt" name="amount" type="number" step="0.01" min="${S.pay.min}" max="${S.pay.max}" inputmode="decimal" required></label>${payLogos(walletList, S.pay.logos, Object.keys(manualMap), autoWallets)}<label>Wallet-ka aad ku bixinayso<select name="walletProvider" required><option value="" selected disabled>Dooro wallet-kaaga</option>${walletList.map((w) => `<option value="${esc(w)}">${esc(w)}</option>`).join("")}</select></label><label data-mode-picker${hasDualMode ? "" : " hidden"}>Habka lacag-bixinta<select name="paymentMode" disabled></select></label><label>Taleefanka aad ku bixinayso<input name="phone" type="tel" inputmode="tel" placeholder="Tusaale: 61xxxxxxx" autocomplete="tel" required></label><div data-manual-box hidden></div><label data-manual-only hidden>Reference number (lambarka fariinta lacag-bixinta)<input name="txnId" maxlength="40" autocomplete="off"></label><label>Magacaaga (ikhtiyaari)<input name="name" maxlength="60" autocomplete="name"></label><label>Mashruuca / ujeeddada (ikhtiyaari)<select name="ev"><option value="">Guud (aan mashruuc gaar ah ahayn)</option>${purposeOpts}</select></label><p class="hint">Dooro qaaraan, lacag iskaashato, deeq ama mashruuc gaar ah. Ujeeddooyinka mashruuc waxay muuqdaan marka maamulka daabaco.</p><button class="btn inc" id="dbtn">Bixi lacagta</button><div id="dmsg" role="status"></div><p class="hint">Habka tooska ah wuxuu taleefanka ka dalbanayaa PIN; habka gacanta ah waxaad lacagta u diraysaa lambarka la tusay, kadibna admin-ku wuxuu xaqiijinayaa reference-ka iyo lacagta soo dhacday. Dadweynuhu lacag ma saari karo.${S.pay.manual ? "<br><b>Tilmaamo kale:</b><br>" + esc(S.pay.manual).replace(/\n/g, "<br>") : ""}${updated}</p></form>`;
}

function roleMembersView(S) {
  if (S.rolePolicyVersion !== 1 || S.showRoleSummary !== true) return "";
  const counts = (Array.isArray(S.roleCounts) ? S.roleCounts : []).filter((item) => item && typeof item.role === "string" && Number.isSafeInteger(item.count) && item.count > 0);
  const people = (Array.isArray(S.roleMembers) ? S.roleMembers : []).filter((person) => person && typeof person.name === "string" && person.name.trim() && Array.isArray(person.roles) && person.roles.length);
  if (!counts.length && !people.length) return "";
  return `<section class="card public-role-list" aria-labelledby="public-role-title"><header class="public-role-header"><div><small>Mas’uuliyad iyo kalsooni</small><h2 id="public-role-title">Doorarka maamulka</h2></div><span class="chip">Xog guud</span></header><p class="hint">Tiradu waxay muujinaysaa xilalka dadweynaha ee firfircoon; ma muujinayso xogta xubnaha gaarka ah.</p>${counts.length ? `<div class="public-role-counts">${counts.map((item) => `<article class="public-role-count"><span>${esc(item.role)}</span><b>${item.count}</b></article>`).join("")}</div>` : ""}${people.length ? `<div class="public-role-holders"><h3>Xil-hayayaasha oggolaaday in la magacaabo</h3><div class="public-role-people">${people.map((person) => `<article class="public-role-person"><div class="av inc">${esc(person.name.trim().charAt(0).toUpperCase())}</div><div class="tx"><b>${esc(person.name.trim())}</b><div class="acts">${person.roles.filter((role) => typeof role === "string" && role.trim()).map((role) => `<span class="chip ok">${esc(role)}</span>`).join("")}</div></div></article>`).join("")}</div></div>` : '<p class="public-role-privacy">Magacyada iyo xilalka qof-qof lama soo bandhigo ilaa xubintu si cad u oggolaato.</p>'}</section>`;
}

let LED = null, RCP = null;
let PUBLIC_NOTICES = [], publicNoticeError = false, APPOINTMENTS = [], appointmentError = false, publicBellOpen = false;
let paymentNotice = "", paymentRefreshPending = false, publicView = "overview", paymentFormDraft = null;
const hasCode = () => new URLSearchParams(location.search).get("r");
const publicHeader = (title) => `<header class="top"><div class="in"><div><small>Bogga dadweynaha</small><b>${esc(title)}</b></div><div class="top-actions"><label class="language-select"><span>Luqadda app-ka</span><select data-public-language aria-label="Luqadda app-ka">${languageOptions()}</select></label>${publicNoticeButton(ic, PUBLIC_NOTICES.length)}</div></div></header>`;
const publicNoticeCards = () => PUBLIC_NOTICES.map((n) => `<article class="public-notice"><div class="public-notice-head"><b>${esc(n.title)}</b><small>${n.createdAt?.toDate ? esc(n.createdAt.toDate().toLocaleDateString(languageLocale(getLanguage()))) : ""}</small></div><p>${esc(n.body)}</p></article>`).join("");
function publicNoticesView() {
  if (publicNoticeError) return '<section class="public-notices"><h2>Fariimaha maamulka</h2><p class="hint" role="status">Fariimaha dadweynaha hadda lama soo bandhigi karo.</p></section>';
  if (!PUBLIC_NOTICES.length) return "";
  return `<section class="public-notices" aria-labelledby="public-notices-title"><h2 id="public-notices-title">Fariimaha muhiimka ah</h2><p class="hint">Ogeysiisyadan waxaa maamulka u diray dhammaan bulshada.</p><div class="public-notice-list">${publicNoticeCards()}</div></section>`;
}
function appointmentsView() {
  if (appointmentError) return '<section class="public-appointments"><h2>Ballamaha</h2><p class="hint" role="status">Ballamaha dadweynaha hadda lama soo bandhigi karo.</p></section>';
  const future = APPOINTMENTS.map((a) => ({ ...a, date: a.startsAt?.toDate?.() || null }))
    .filter((a) => a.date && a.date.getTime() >= Date.now())
    .sort((a, b) => a.date - b.date)
    .slice(0, 10);
  if (!future.length) return "";
  return `<section class="public-appointments" aria-labelledby="public-appointments-title"><h2 id="public-appointments-title">Ballamaha soo socda</h2><div class="public-appointment-list">${future.map((a) => `<article class="public-appointment"><b>${esc(a.title)}</b><small>${esc(a.date.toLocaleString(languageLocale(getLanguage())))}${a.location ? " · " + esc(a.location) : ""}</small>${a.body ? `<p>${esc(a.body)}</p>` : ""}</article>`).join("")}</div></section>`;
}
// Result of scanning a receipt QR: the server confirms the receipt and returns only masked, minimal facts.
function receiptBanner() {
  if (!hasCode()) return "";
  if (!RCP) return '<div class="card"><p>Rasiidka waa la xaqiijinayaa…</p></div>';
  if (RCP.error) return `<div class="card"><h2>Lama xaqiijin karo</h2><p>${esc(RCP.error)}</p></div>`;
  if (!RCP.valid) return `<div class="card"><h2 class="exp">✗ Rasiidkan lama xaqiijin</h2><p>${RCP.reason === "cancelled" ? "Diiwaankan waa la tirtiray." : "Koodhkan lama aqoonsan."}</p></div>`;
  return `<div class="card"><h2>✓ Rasiidkan waa sax</h2><p>${esc(RCP.org)}</p><p><b>${esc(fmt(RCP.cur, RCP.amount))}</b> · ${esc(RCP.date)} · ${esc(RCP.cat)}${RCP.ev ? " · " + esc(RCP.ev) : ""}</p><p>Bixiyaha: ${esc(RCP.name || "—")}</p><small>Ref ${esc(RCP.ref)}${RCP.amended ? " · ⚠ Qadarka waa la bedelay rasiidka kadib" : ""}</small></div>`;
}
// Public Bixiyay / Aan bixin ledger. The server already masked names/phones; this page just displays what it is given.
function ledgerView() {
  if (!LED?.on) return "";
  const f = (n) => fmt(LED.cur, n), row = (r, owe) => `<div class="it"><div class="tx"><b>${esc(r.name)}</b>${r.phone ? `<small>${esc(r.phone)}</small>` : ""}</div><b>${f(owe ? r.owed : r.paid)}</b></div>`;
  const paid = LED.rows.filter((r) => r.status === "paid"), unpaid = LED.rows.filter((r) => r.status === "unpaid"), t = LED.totals || {};
  return `<section class="public-data-section"><h2>Warbixinta bixinta${LED.dueDate ? ` · ilaa ${esc(LED.dueDate)}` : ""}</h2><div class="two public-ledger-totals"><div class="card"><small>Bixiyay (${esc(t.paidCount)})</small><b class="big">${f(t.paidTotal)}</b></div><div class="card"><small>Aan bixin (${esc(t.unpaidCount)})</small><b class="big">${f(t.owedTotal)}</b></div></div><details class="public-ledger-list"><summary>Bixiyay · ${paid.length}</summary><div class="card list">${paid.map((r) => row(r, false)).join("") || '<p class="empty">Weli ma jiro.</p>'}</div></details><details class="public-ledger-list"><summary>Aan bixin · ${unpaid.length}</summary><div class="card list">${unpaid.map((r) => row(r, true)).join("") || '<p class="empty">Dhammaantood way bixiyeen.</p>'}</div></details></section>`;
}

function updatesView() {
  const notices = publicNoticesView(), appointments = appointmentsView();
  return `<section class="public-section-content">${notices}${appointments}${!notices && !appointments ? '<div class="card public-empty-state"><b>Weli wax cusub lama daabicin</b><p class="hint">Ogeysiisyada iyo ballamaha maamulka ayaa halkan ka soo muuqan doona.</p></div>' : ""}</section>`;
}

function overviewView(S, f) {
  return `<section class="public-overview">${S.note ? `<details class="card public-intro"><summary>Fariinta maamulka</summary><p>${esc(S.note)}</p></details>` : ""}${S.showBalance ? `<section class="hero public-balance"><small>Hadhaagga iskaashatada</small><strong>${f(S.balance)}</strong><div class="two"><div><small>Soo gashay</small><b>${f(S.income)}</b></div><div><small>Baxay</small><b>${f(S.expense)}</b></div></div></section>` : ""}${S.showMemberCount ? `<div class="two public-member-counts"><div class="card"><small>Xubnaha firfircoon</small><b class="big">${S.members}</b></div><div class="card"><small>Qoysaska</small><b class="big">${S.families}</b></div></div>` : ""}<div class="public-quick-links">${S.pay ? '<button type="button" class="btn inc" data-public-view="payment">Bixi lacag</button>' : ""}<button type="button" class="btn ghost" data-public-view="updates">Ogeysiisyo iyo ballamo</button></div></section>`;
}

function view(S) {
  applyTheme(S?.theme);
  if (!S || !S.on) return `${publicHeader("Iskudan")}<main>${publicBellOpen ? publicNoticePanel(PUBLIC_NOTICES, publicNoticeError) : ""}${receiptBanner()}${publicNoticesView()}${appointmentsView()}<div class="card"><h2 style="margin-top:0">Soo dhawaaw</h2><p>Bogga warbixinta guud ee iskaashatada dhawaan ayaa la furi doonaa. Fadlan dib u soo eeg.</p><p class="hint">Xubnaha: <a href="../xubin/">gal halkan</a>.</p></div></main>`;
  const f = (n) => fmt(S.cur, n);
  const camps = (S.campaigns || []).map((c) => {
    const base = c.target > 0 ? c.target : c.collected, pct = base > 0 ? Math.min(100, (c.collected / base) * 100) : 0;
    return `<div class="card" style="margin-bottom:10px"><b>${esc(c.name)}</b><div class="bar2 g" role="img" aria-label="${Math.round(pct)}%"><i style="width:${pct}%"></i></div><div class="two"><div><small>La ururiyay${c.target > 0 ? " / hadafka" : ""}</small><b class="inc">${f(c.collected)}${c.target > 0 ? " / " + f(c.target) : ""}</b></div><div><small>La isticmaalay</small><b class="exp">${f(c.spent)}</b></div></div><small>${c.donors} xubnood ayaa gacan ka geystay · hadhaag ${f(c.collected - c.spent)}</small>${S.pay && (S.pay.wallets || [1]).length ? `<button class="chip" style="margin-top:10px" data-pay-ev="${esc(c.name)}">Gacan ka geyso</button>` : ""}</div>`;
  }).join("");
  const roles = roleMembersView(S), ledger = ledgerView();
  const participation = roles || ledger
    ? `${roles}${ledger}`
    : '<div class="card public-empty-state"><b>Xogta xubnaha lama daabicin</b><p class="hint">Warbixinta xubnaha iyo bixinta ayaa halkan ka soo muuqan doonta marka la daabaco.</p></div>';
  const sections = [
    ["overview", "Guudmar", overviewView(S, f)],
    ["updates", "Wararka", updatesView()],
    ["participation", "Xubnaha", `<section class="public-section-content">${participation}</section>`],
    ...(camps ? [["campaigns", "Ololayaasha", `<section class="public-section-content"><h2>Qaaraan iyo ololayaal</h2>${camps}</section>`]] : []),
    ...(S.pay ? [["payment", "Bixi lacag", `<section class="public-section-content public-payment-content">${donateForm(S)}${S.how || S.contact ? `<section class="public-contribution-help"><h2>Sida loo gacan geysto</h2><div class="card">${S.how ? `<p>${esc(S.how)}</p>` : ""}${S.contact ? `<div class="acts"><a class="chip" href="tel:${digits(S.contact)}">📞 Wac</a><a class="chip" href="https://wa.me/${digits(S.contact)}" target="_blank" rel="noopener">WhatsApp</a></div>` : ""}</div></section>` : ""}</section>`]] : []),
  ];
  const selected = sections.find(([key]) => key === publicView) || sections[0];
  publicView = selected[0];
  const nav = `<nav class="public-section-nav" role="tablist" aria-label="Qaybaha bogga dadweynaha">${sections.map(([key, title]) => `<button type="button" role="tab" id="public-tab-${key}" data-public-view="${key}" aria-controls="public-panel" aria-selected="${selected[0] === key}" tabindex="${selected[0] === key ? "0" : "-1"}">${title}</button>`).join("")}</nav>`;
  return `${publicHeader(S.org)}<main class="public-home">
${publicBellOpen ? publicNoticePanel(PUBLIC_NOTICES, publicNoticeError) : ""}${paymentNotice ? `<div class="note" role="status">${esc(paymentNotice)}</div>` : ""}${receiptBanner()}${nav}<section id="public-panel" class="public-panel" role="tabpanel" tabindex="0" aria-labelledby="public-tab-${selected[0]}">${selected[2]}</section>
<button class="btn ghost public-share" id="share">Ku wadaag WhatsApp</button>
<p class="hint public-footer">La cusbooneysiiyay ${esc(String(S.at).slice(0, 10))} · Xogta xiriirka iyo macluumaadka gaarka ah lama daabaco.</p></main>`;
}

// ---- boot
root.innerHTML = '<div class="center"><p class="mute" data-boot>Waa la furayaa…</p></div>';
let S0;
function draw(force = false) {
  if (S0 === undefined) { root.innerHTML = view(null); applyLanguage(getLanguage(), root); return; }
  const form = $("#df"), preserve = form ? capturePaymentForm(form) : paymentFormDraft;
  if (!force && document.activeElement?.closest("#df")) return;
  if ($("#dbtn")?.disabled) { paymentRefreshPending = true; return; }
  root.innerHTML = view(S0);
  applyLanguage(getLanguage(), root);
  const renderedForm = $("#df");
  restorePaymentForm(renderedForm, preserve);
  if (renderedForm) paymentFormDraft = capturePaymentForm(renderedForm);
  else if (form) paymentFormDraft = preserve;
}
F.onSnapshot(F.doc(db, "pub", "ledger"), (s) => { LED = s.exists() ? s.data() : null; draw(); }, () => {});
F.onSnapshot(F.collection(db, "publicNotices"), (s) => {
  publicNoticeError = false;
  PUBLIC_NOTICES = s.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
    .slice(0, 10);
  draw();
}, () => { publicNoticeError = true; draw(); });
F.onSnapshot(F.collection(db, "appointments"), (s) => {
  appointmentError = false;
  APPOINTMENTS = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  draw();
}, () => { appointmentError = true; draw(); });
if (hasCode()) call("verifyReceipt", { code: hasCode() }).then((r) => { RCP = r; draw(); }).catch((e) => { RCP = { error: e.message || "Lama xaqiijin karo." }; draw(); });
F.onSnapshot(F.doc(db, "pub", "summary"), (s) => {
  const next = s.exists() ? s.data() : null;
  const paymentChanged = S0 !== undefined && JSON.stringify(S0?.pay || null) !== JSON.stringify(next?.pay || null);
  S0 = next;
  if (paymentChanged) paymentNotice = "Maamulka ayaa cusboonaysiiyay hababka lacag-bixinta; xogta cusub ayaa la soo geliyay.";
  if (paymentChanged && $("#dbtn")?.disabled) { paymentRefreshPending = true; return; }
  draw(paymentChanged);
}, () => { root.innerHTML = '<main><div class="card"><p>Xogta lama heli karo hadda. Isku day mar kale.</p></div></main>'; });
root.addEventListener("input", onWalletInput);
root.addEventListener("change", onWalletInput);
root.addEventListener("change", (event) => {
  if (event.target.matches("[data-public-language]")) {
    setLanguage(event.target.value, root);
    draw(true);
  }
});
root.addEventListener("keydown", (e) => {
  const current = e.target.closest('.public-section-nav [role="tab"]');
  if (!current || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  const tabs = [...root.querySelectorAll('.public-section-nav [role="tab"]')];
  const index = tabs.indexOf(current);
  const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  e.preventDefault();
  tabs[next].focus();
  tabs[next].click();
});
root.addEventListener("click", (e) => {
  if (e.target.closest("[data-act=public-notices]")) { publicBellOpen = !publicBellOpen; draw(); return; }
  const section = e.target.closest("[data-public-view]");
  if (section) {
    publicView = section.dataset.publicView;
    draw();
    [...root.querySelectorAll('[role="tab"]')].find((tab) => tab.dataset.publicView === publicView)?.focus({ preventScroll: true });
    return;
  }
  const pe = e.target.closest("[data-pay-ev]");
  if (pe) {
    publicView = "payment";
    draw();
    const sel = $("#df [name=ev]"), f = $("#df");
    if (sel && f) { sel.value = pe.dataset.payEv; f.scrollIntoView({ behavior: "smooth", block: "start" }); f.querySelector("[name=amount]")?.focus({ preventScroll: true }); }
    return;
  }
  if (e.target.id !== "share") return;
  const u = location.href.split("#")[0], t = "Iskaashatada: halkan ka daawo warbixinta guud — " + u;
  navigator.share ? navigator.share({ title: document.title, text: t, url: u }).catch(() => {}) : window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener");
});
root.addEventListener("submit", async (e) => {
  if (e.target.id !== "df") return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target)), btn = $("#dbtn"), msg = $("#dmsg");
  btn.disabled = true; msg.className = ""; msg.innerHTML = payStatus("pending");
  try { if (isManualWallet(e.target, d.walletProvider)) { await call("manualClaim", { amount: parseFloat(d.amount), phone: d.phone, walletProvider: d.walletProvider, category: d.category, name: d.name, ev: d.ev, txnId: d.txnId }); msg.innerHTML = payStatus("pending", "Codsigaaga waa la helay. Maamuluhu wuxuu xaqiijin doonaa lacagta; mahadsanid."); e.target.reset(); paymentFormDraft = null; delete e.target.dataset.manualWallet; updatePaymentMode(e.target); applyManual(e.target); autoWallet(e.target); } else { await call("donate", { amount: parseFloat(d.amount), phone: d.phone, walletProvider: d.walletProvider, category: d.category, name: d.name, ev: d.ev }); msg.innerHTML = payStatus("paid", "Mahadsanid! Lacagta waa la helay."); e.target.reset(); paymentFormDraft = null; delete e.target.dataset.manualWallet; updatePaymentMode(e.target); autoWallet(e.target); } }
  catch (x) { msg.className = ""; msg.innerHTML = payStatus("failed", x.message || "Lacagta lama dhammaystirin."); }
  btn.disabled = false;
  if (paymentRefreshPending) { paymentRefreshPending = false; draw(true); }
});
