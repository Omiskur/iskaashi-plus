export const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Somali mobile numbers: 252 + 9 digits starting with 6, 7 or 9. Returns "2526XXXXXXXX" or null.
export function normPhone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (!d.startsWith("252")) d = d.startsWith("0") ? "252" + d.slice(1) : d.length === 9 ? "252" + d : d;
  return /^252[679]\d{8}$/.test(d) ? d : null;
}
// Members sign in with phone + password. Firebase Auth stores it as a private pseudo-email (nothing is ever sent to it).
export const phoneEmail = (p) => `${p}@phone.iskaashato.app`;
// Somalia is UTC+3: use its calendar day, not the UTC one (UTC would give "yesterday" between 00:00 and 03:00).
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Mogadishu" });
export const digits = (t) => String(t || "").replace(/\D/g, "");
export const initials = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
export const profileDisplayName = (profile, members = []) => {
  const name = typeof profile?.name === "string" ? profile.name.trim() : "";
  if (name) return name;
  const linkedName = members.find((member) => member.id === profile?.memberId)?.name;
  return typeof linkedName === "string" && linkedName.trim() ? linkedName.trim() : "Akoon";
};
export const byDate = (a, b) => b.date.localeCompare(a.date);

export const DUES = "Lacagta xubinnimada";
// Every payment company has its own configuration. EVC Plus, ZAAD and Sahal share ONE (WaafiPay); each other company is separate.
export const PROVIDERS = [
  { id: "waafi", name: "WaafiPay", wallets: ["EVC Plus", "ZAAD", "Sahal"] },
  { id: "edahab", name: "eDahab", wallets: ["eDahab"] },
  { id: "premier", name: "Premier Wallet", wallets: ["Premier Wallet"] },
  { id: "ebesa", name: "eBesa", wallets: ["eBesa"] },
];
export const WALLETS = PROVIDERS[0].wallets; // WaafiPay wallets
export const OTHER_PROVIDERS = PROVIDERS.slice(1);
export const ALL_WALLETS = PROVIDERS.flatMap((p) => p.wallets);
// What a payer can pick, and how each option is paid: automatically (PIN prompt) or manually (send money + Transaction ID).
export function payOptions(pay) {
  const out = [];
  const add = (wallet, manual, account = "") => {
    if (!out.some((x) => x.wallet === wallet && x.manual === manual)) out.push({ wallet, manual, account });
  };
  (Array.isArray(pay?.wallets) ? pay.wallets : WALLETS).filter((w) => WALLETS.includes(w)).forEach((w) => add(w, false));
  for (const [wallet, c] of Object.entries(pay?.manualWallets || {})) {
    if (ALL_WALLETS.includes(wallet) && c?.on && typeof c.account === "string" && c.account.trim()) add(wallet, true, c.account.trim().slice(0, 80));
  }
  for (const p of OTHER_PROVIDERS) {
    const c = pay?.providers?.[p.id];
    if (!c?.on) continue;
    if (c.mode === "manual") { if (c.account) add(p.wallets[0], true, String(c.account).slice(0, 80)); }
    else add(p.wallets[0], false);
  }
  return out;
}
export const PUBLIC_PAYMENT_CATEGORIES = ["Qaaraan", "Lacag iskaashato", "Maalgelin", "Tabaruc", "Deeq", "Sadaqo", "Zakaat", "Lacag dhigasho", "Dakhli kale"];
export const IG = {
  Xubinnimo: [DUES, "Gunno bille ah"],
  "Qaaraan & qaraabo": ["Qaaraan", "Qaaraan toleed", "Toleed (tol)", "Gargaar qaraabo", "Tacsi (dhimasho)", "Arooska/Munaasabad", "Cilaaj/Xanuun", "Diya/Mag"],
  "Deeq & maalgelin": ["Lacag iskaashato", "Maalgelin", "Tabaruc", "Deeq", "Sadaqo", "Zakaat", "Lacag dhigasho"],
  Kale: ["Dakhli kale"],
};
export const EG = {
  "Qaraabo & gargaar": ["Qof la kaalmeeyay", "Cilaaj/Xanuun", "Dhimasho (xabaal, tacsi)", "Arooska/Munaasabad", "Dhalmo", "Diya/Mag", "Waxbarasho/Kafaala", "Safar qof", "Gargaar degdeg ah", "Qaaraan la gaarsiiyay", "Sadaqo/Zakaat la bixiyay", "Ciid"],
  Hawlgal: ["Kiro", "Mushahar", "Gaadiid", "Adeegyo (koronto, biyo)", "Isgaarsiin", "Alaab", "Kharash bangi", "Kharash kale"],
};
export const REL = ["Xubin", "Qaraabo", "Deris/Saaxiib", "Shirkad/Adeeg", "Kale"];
export const ROLES = {
  member: "Xubin caadi ah",
  admin: "Maamule sare",
  treasurer: "Lacag-qabte",
  secretary: "Xoghaye",
  membership_coordinator: "Isku-duwaha xubnaha",
  collector: "Qabaha lacagta",
  registrar: "Diiwaangeliye lacag",
  adder: "Ku-darra lacagta",
  expense_recorder: "Diiwaangeliye kharash",
  communications_officer: "Xiriiriye ogeysiis",
  auditor: "Hanti-dhowre",
  viewer: "Daawade",
  pending: "Sugaya ogolaansho",
};
export const roleKeys = (profile) => {
  const saved = Array.isArray(profile?.roles) && profile.roles.length ? profile.roles : [profile?.role];
  return [...new Set(saved.map((r) => String(r || "").trim().toLowerCase()).filter(Boolean))];
};
export const hasRole = (profile, ...expected) => roleKeys(profile).some((r) => expected.includes(r));
export const isPendingProfileWrite = (profile, snapshot) => hasRole(profile, "pending") && snapshot?.metadata?.hasPendingWrites === true;
export const roleNames = (profile) => roleKeys(profile).map((r) => ROLES[r] || r);
// Printing another member's summary needs admin/treasurer or the explicit can_print_others permission (also enforced server-side).
export const canPrintOthers = (profile) => hasRole(profile, "admin", "treasurer") || profile?.perms?.can_print_others === true;
// Tamper-evident audit stamp for payments: who logged it and when (the server's clock, checked by firestore.rules for registrars).
export const auditFields = (uid, serverTs) => ({ recorded_by_user_id: uid, recorded_at: serverTs });
export const THEMES = [{ id: "teal", name: "Cagaar-buluug", sub: "Caadi", sw: ["#0b3d3a", "#17766b", "#e0b04a"] }, { id: "ocean", name: "Badweyn", sub: "Buluug qoto dheer", sw: ["#0a2a4d", "#1b6aa5", "#f0b429"] }, { id: "forest", name: "Duur", sub: "Cagaar dhalaalaya", sw: ["#0d3220", "#238455", "#d9a441"] }, { id: "royal", name: "Boqor", sub: "Guduud iyo dahab", sw: ["#231552", "#5b43b5", "#f0c968"] }, { id: "graphite", name: "Dhagax", sub: "Madow casri ah", sw: ["#14181d", "#3b4756", "#e0b04a"] }, { id: "rose", name: "Ubax", sub: "Casaan qurux badan", sw: ["#4d1424", "#a23551", "#f0c968"] }];
export const CHAT_BACKGROUNDS = [{ id: "soft", name: "Cawl deggan" }, { id: "paper", name: "Warqad khafiif ah" }, { id: "sage", name: "Cagaar khafiif ah" }, { id: "sky", name: "Buluug khafiif ah" }, { id: "sand", name: "Ciid khafiif ah" }];
export const defaultCfg = { org: "Iskudan", cur: "$", dueAmt: 0, dueDate: "", pStart: "", authMode: "phone", theme: "teal", chatBackground: "soft" };

const P = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10", plus: "M12 5v14M5 12h14",
  users: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M17 4.5a3.5 3.5 0 010 6.5M18.5 14.5c2 .7 3 2.6 3 5.5",
  bell: "M6 17V11a6 6 0 1112 0v6l1.5 2h-15zM10 21h4", mail: "M3 6h18v12H3zM3 7l9 6 9-6", doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  out: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10", book: "M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11",
  act: "M4 6h16M4 12h16M4 18h10", cfg: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3",
  heart: "M12 21s-7-4.4-9.3-9A5.3 5.3 0 0112 6.6 5.3 5.3 0 0121.3 12C19 16.6 12 21 12 21z",
  chat: "M20 11.5a7.5 7.5 0 01-8 7.5 8 8 0 01-3.5-.8L4 20l1.4-3.5A7.3 7.3 0 014 11.5 7.5 7.5 0 0112 4a7.5 7.5 0 018 7.5zM8 11h8M8 14h5",
  wallet: "M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 7l2-3h12M16 14h3",
  safe: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
};
// Stack of coins seen from the side (like a real pile), with a small + for "add". Solid shapes, so it has its own markup.
const COINS = `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><rect x="2.5" y="16.8" width="15" height="4.2" rx="2.1" opacity=".5"/><rect x="5" y="12.2" width="15" height="4.2" rx="2.1" opacity=".68"/><rect x="2.5" y="7.6" width="15" height="4.2" rx="2.1" opacity=".84"/><rect x="4.5" y="3" width="12.5" height="4.2" rx="2.1"/><path d="M20.3 2.4v5M17.8 4.9h5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
export const ic = (n) => n === "coins" ? COINS : `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n]}"/></svg>`;

export const money = (D, n) => D.cfg.cur + " " + Number(n).toLocaleString(({ so: "so-SO", en: "en", ar: "ar" })[localStorageLanguage()], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const localStorageLanguage = () => {
  try { return ["so", "en", "ar"].includes(localStorage.getItem("iskudan-language")) ? localStorage.getItem("iskudan-language") : "so"; }
  catch { return "so"; }
};
export const sum = (t, a) => a.filter((x) => x.type === t).reduce((s, x) => s + x.amt, 0);
export const bal = (D) => sum("in", D.tx) - sum("out", D.tx);
export const memName = (D, id) => (id === "public" ? "Deeq dadweyne" : D.members.find((m) => m.id === id)?.name || "(la tirtiray)");
export const memIn = (D, id) => D.tx.filter((x) => x.type === "in" && x.party === id && x.cat === DUES && (!D.cfg.pStart || x.date >= D.cfg.pStart)).reduce((s, x) => s + x.amt, 0);
export const unpaid = (D) => (D.cfg.dueAmt > 0 ? D.members.filter((m) => memIn(D, m.id) < D.cfg.dueAmt) : []);
export const late = (D) => !!D.cfg.dueDate && today() > D.cfg.dueDate && unpaid(D).length > 0;

export function txRow(D, x, extra = "") {
  const i = x.type === "in", n = i ? (x.party === "public" && x.donor ? x.donor : memName(D, x.party)) : x.party;
  return `<div class="it"><div class="av ${i ? "inc" : "exp"}">${esc(initials(n))}</div><div class="tx"><b>${esc(n)}</b><small>${esc(x.cat)} · ${esc(x.date)}${x.ev ? " · " + esc(x.ev) : ""}${x.rel ? " · " + esc(x.rel) : ""}${x.location ? " · " + esc(x.location) : ""}</small>${x.note ? `<small>${esc(x.note)}</small>` : ""}${extra}</div><div class="am ${i ? "inc" : "exp"}">${i ? "+" : "−"}${money(D, x.amt)}</div></div>`;
}

export function txForm(D, t, e = {}, { allowPublic = false } = {}) {
  const i = t === "in", G = i ? IG : EG, v = (k) => esc(e[k] ?? "");
  const activeMembers = D.members.filter((m) => (m.membershipStatus || "active") === "active" || m.id === e.party);
  const pay = [...new Set([...D.tx.filter((x) => x.type === "out").map((x) => x.party), ...activeMembers.map((m) => m.name)])];
  const evs = [...new Set(D.tx.map((x) => x.ev).filter(Boolean))];
  const who = i
    ? `<select name="party" required>${allowPublic ? `<option value="" disabled${e.party ? "" : " selected"}>Dooro qofka lacagta bixiyay</option>` : ""}${e.party === "public" || allowPublic ? `<option value="public"${e.party === "public" ? " selected" : ""}>Qof dadweyne / qaraabo</option>` : ""}${activeMembers.map((m) => `<option value="${esc(m.id)}"${m.id === e.party ? " selected" : ""}>${esc(m.name)}${m.family ? " (" + esc(m.family) + ")" : ""}</option>`).join("")}</select>`
    : `<input name="party" list="pl" value="${v("party")}" autocomplete="off" required><datalist id="pl">${pay.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>`;
  return `<form id="tf" class="card form" data-t="${t}">
<label>Lacagta (${esc(D.cfg.cur)})<input class="amt" type="number" name="amt" step="0.01" min="0.01" inputmode="decimal" value="${v("amt")}" required></label>
<label>${i ? "Cidda bixisay" : "Cidda la siiyay"}${who}</label>
${i && allowPublic ? `<label data-donor-field style="display:${e.party === "public" ? "grid" : "none"}">Magaca qofka dadweynaha/qaraabada ah<input name="donor" value="${v("donor")}" maxlength="60"${e.party === "public" ? " required" : ""}></label>` : ""}
<label>Nooca<select name="cat">${Object.entries(G).map(([g, l]) => `<optgroup label="${esc(g)}">${l.map((c) => `<option${c === e.cat ? " selected" : ""}>${esc(c)}</option>`).join("")}</optgroup>`).join("")}</select></label>
<label>Taariikh<input type="date" name="date" value="${esc(e.date || today())}" required></label>
<label>Dhacdo / ujeeddo (ikhtiyaari)<input name="ev" list="evl" value="${v("ev")}" placeholder="tus. Qaaraanka Axmed"><datalist id="evl">${evs.map((p) => `<option value="${esc(p)}">`).join("")}</datalist></label>
${i ? "" : `<label>Xiriirka<select name="rel"><option value="">—</option>${REL.map((r) => `<option${r === e.rel ? " selected" : ""}>${r}</option>`).join("")}</select></label>`}
<label>Faahfaahin<input name="note" value="${v("note")}"></label>
${i ? `<label>Goobta lacagta lagu qabtay (ikhtiyaari)<input name="location" value="${v("location")}" maxlength="120" placeholder="tusaale: Xafiiska, suuqa, ama xaafadda"></label>` : ""}
<button class="btn ${i ? "inc" : "exp"}">Kaydi</button></form>`;
}

export function readTx(form, t) {
  const d = Object.fromEntries(new FormData(form));
  return { type: t, date: d.date, party: String(d.party || "").trim(), cat: d.cat, amt: parseFloat(d.amt), note: (d.note || "").trim(), ev: (d.ev || "").trim(), rel: d.rel || "", donor: (d.donor || "").trim().slice(0, 60), location: (d.location || "").trim().slice(0, 120) };
}
