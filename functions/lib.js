"use strict";
// Pure helpers (no network, no Firestore) so they can be unit-tested.

// Somali mobile numbers: 252 + 9 digits starting with 6, 7 or 9 (EVC Plus 61/77, eDahab 62/65/66, ZAAD 63, Sahal 90, ...).
function normPhone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (!d.startsWith("252")) d = d.startsWith("0") ? "252" + d.slice(1) : d.length === 9 ? "252" + d : d;
  return /^252[679]\d{8}$/.test(d) ? d : null;
}
const normRole = (v) => String(v || "").trim().toLowerCase();
const userRoles = (user = {}) => {
  const saved = Array.isArray(user.roles) && user.roles.length ? user.roles : [user.role];
  return [...new Set(saved.map(normRole).filter(Boolean))];
};
const userHasRole = (user, ...expected) => userRoles(user).some((role) => expected.includes(role));
const hasPerm = (user, permission) => userHasRole(user, "admin", "treasurer") ||
  (permission === "collect" && userHasRole(user, "collector")) ||
  (userHasRole(user, "adder", "viewer") && user.perms?.[permission] === true);
// Phase 1: printing other members' summaries needs admin/treasurer or the explicit can_print_others permission.
const canPrintOthers = (user) => userHasRole(user, "admin", "treasurer") || user?.perms?.can_print_others === true;
const mask = (p) => "•••" + String(p).slice(-4);

function amount(v, min, max) {
  const n = Math.round(Number(v) * 100) / 100;
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5); // positive = `to` is in the future

const DEFAULT_TEMPLATE = "Salaan {name}, xusuusin: lacagta {org} ({amount}) waxaa kugu waajib ah ilaa {due}. Mahadsanid.";
const DUES = "Lacagta xubinnimada";
// Every payment company has its own configuration. EVC Plus, ZAAD and Sahal share ONE (WaafiPay); the others are separate.
const PROVIDERS = [
  { id: "waafi", name: "WaafiPay", wallets: ["EVC Plus", "ZAAD", "Sahal"] },
  { id: "edahab", name: "eDahab", wallets: ["eDahab"] },
  { id: "premier", name: "Premier Wallet", wallets: ["Premier Wallet"] },
  { id: "ebesa", name: "eBesa", wallets: ["eBesa"] },
];
const WALLETS = PROVIDERS[0].wallets; // WaafiPay wallets
const providerOf = (wallet) => PROVIDERS.find((p) => p.wallets.includes(wallet)) || null;
const PUBLIC_PAYMENT_CATEGORIES = ["Qaaraan", "Lacag iskaashato", "Maalgelin", "Tabaruc", "Deeq", "Sadaqo", "Zakaat", "Lacag dhigasho", "Dakhli kale"];

// Decides who gets a reminder today. `paid` maps memberId -> amount paid this period.
function planReminders({ cfg, sms, members, tel, paid, sentToday, today, manual, uidOf = {}, envelope = false }) {
  const due = Number(cfg.dueAmt) || 0;
  if (!due) return { error: "dueAmt", list: [] };
  if (!manual && !cfg.dueDate) return { skipped: "no-due-date", list: [] };
  const days = daysBetween(today, cfg.dueDate);
  const sched = (Array.isArray(sms.remindDays) && sms.remindDays.length ? sms.remindDays : [3, 0, -3, -7]).map(Number);
  if (!manual && !sched.includes(days)) return { skipped: "not-today", days, list: [] };
  const list = []; let skipped = 0;
  for (const m of members) {
    if ((m.membershipStatus || "active") !== "active") continue;
    const owed = due - (paid[m.id] || 0);
    if (owed <= 0) continue;
    const phone = normPhone(tel[m.id]), uid = uidOf[m.id] || null;
    if (sentToday.has(m.id) || (!phone && !(envelope && uid))) { skipped++; continue; }
    list.push({ id: m.id, name: m.name, phone, uid, owed: Math.round(owed * 100) / 100, text: fill(sms.template || DEFAULT_TEMPLATE, { name: m.name, amount: `${cfg.cur || "$"}${Math.round(owed * 100) / 100}`, due: cfg.dueDate || "", org: cfg.org || "" }) });
  }
  return { list, skipped, days };
}


// ---- Phase 2-4 helpers (pure, unit-tested) ----------------------------------------------------------------------
const roundMoney = (n) => Math.round(Number(n || 0) * 100) / 100;
// "Cali Axmed" -> "C••• A•••••" : first letter kept, the rest hidden. Used for the public ledger so real names never leave the server.
const maskName = (name) => String(name || "").trim().split(/\s+/).filter(Boolean).map((w) => { const c = [...w]; return c[0] + "•".repeat(Math.max(2, Math.min(c.length - 1, 5))); }).join(" ");

// Public Bixiyay / Aan Bixin ledger. Built on the server from the private data, with masking applied HERE (never in the browser),
// so the public document simply does not contain the hidden values. It carries no member ids.
function buildLedger({ cfg, members, tel = {}, paid = {}, now = new Date().toISOString() }) {
  const p = cfg.pub || {};
  if (!p.ledgerOn) return { on: false, at: now };
  const due = Number(cfg.dueAmt) || 0, hideNames = p.maskNames !== false, hidePhones = p.maskPhones !== false;
  const rows = members.filter((m) => (m.membershipStatus || "active") === "active").map((m) => {
    const got = roundMoney(paid[m.id]), owed = due > 0 ? Math.max(0, roundMoney(due - got)) : 0, ph = normPhone(tel[m.id]);
    return { name: hideNames ? maskName(m.name) : String(m.name || ""), phone: !ph ? "" : hidePhones ? mask(ph) : "+" + ph, paid: got, owed, status: (due > 0 ? owed === 0 : got > 0) ? "paid" : "unpaid" };
  }).sort((a, b) => b.paid - a.paid || a.name.localeCompare(b.name));
  const pd = rows.filter((r) => r.status === "paid"), up = rows.filter((r) => r.status === "unpaid");
  return { on: true, org: cfg.org || "", cur: cfg.cur || "$", due, dueDate: cfg.dueDate || "", maskNames: hideNames, maskPhones: hidePhones, rows,
    totals: { paidCount: pd.length, unpaidCount: up.length, paidTotal: roundMoney(pd.reduce((s, r) => s + r.paid, 0)), owedTotal: roundMoney(up.reduce((s, r) => s + r.owed, 0)) }, at: now };
}

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) && !Number.isNaN(Date.parse(v));
// One member's own statement of contributions, optionally limited to a date range. `openingTotal` = everything before `from`.
function statementFor({ tx, memberId, from, to }) {
  const mine = tx.filter((t) => t.type === "in" && t.party === memberId).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const inRange = mine.filter((t) => (!from || t.date >= from) && (!to || t.date <= to));
  const total = (l) => roundMoney(l.reduce((s, t) => s + (Number(t.amt) || 0), 0));
  return { rows: inRange.map((t) => ({ id: t.id, date: t.date, cat: t.cat || "", ev: t.ev || "", amt: Number(t.amt) || 0, note: t.note || "" })), total: total(inRange), openingTotal: total(from ? mine.filter((t) => t.date < from) : []) };
}

// Receipt shown in the payer's envelope. `code` is the unguessable value carried by the QR.
const receiptCopy = ({ tx, org, cur }) => ({ title: `Rasiid · ${cur}${roundMoney(tx.amt)}`, body: `${org || "Iskudan"}: waxaan helnay ${cur}${roundMoney(tx.amt)} (${tx.cat || "Lacag"}${tx.ev ? " · " + tx.ev : ""}) ${tx.date || ""}. Mahadsanid.` });
const RECEIPT_CODE = /^[A-Z2-9]{12}$/;

// Webhook target for WhatsApp/SMS bridges: https only, no localhost / private / link-local / IP-literal hosts (SSRF guard).
function validateWebhookUrl(u) {
  let x; try { x = new URL(String(u || "")); } catch { return "URL sax ma aha."; }
  const h = x.hostname.toLowerCase();
  if (x.protocol !== "https:") return "Webhook waa inuu ahaadaa https.";
  if (x.username || x.password) return "URL ma qaadanayo magac/eray sir.";
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return "Webhook-ka gudaha lama oggola.";
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":") || h.startsWith("[")) return "Isticmaal magac domain, ma aha IP.";
  return null;
}

module.exports = { maskName, buildLedger, isDate, statementFor, receiptCopy, RECEIPT_CODE, validateWebhookUrl, roundMoney, canPrintOthers, normPhone, normRole, userRoles, userHasRole, hasPerm, mask, amount, fill, daysBetween, planReminders, DEFAULT_TEMPLATE, DUES, WALLETS, PROVIDERS, providerOf, PUBLIC_PAYMENT_CATEGORIES };
