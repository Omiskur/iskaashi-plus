// Header notifications shared by the member and admin pages.
//  - Bell     = system alerts (announcements + alert messages)
//  - Envelope = personal messages (payment receipts with QR, due reminders)
// Unread counts come straight from the live Firestore snapshots, so the badges update without a reload.
import { esc } from "./common.js?v=23";
import { qrSvg } from "./qr.js?v=22";
import { languageLocale } from "./i18n.js?v=3";

export const ms = (n) => n?.createdAt?.toMillis?.() || 0;
export function ago(ts, now = Date.now()) {
  const t = ts?.toMillis?.(); if (!t) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "hadda";
  if (s < 3600) return `${Math.floor(s / 60)} daqiiqo kahor`;
  if (s < 86400) return `${Math.floor(s / 3600)} saac kahor`;
  if (s < 604800) return `${Math.floor(s / 86400)} maalmood kahor`;
  return ts.toDate().toLocaleDateString(languageLocale(document.documentElement.lang));
}
const TAGS = { receipt: "Rasiid", reminder: "Xusuusin", alert: "Digniin" };
// Own inbox documents (already limited to the signed-in user by the query + rules) as list items, newest first.
export const inboxItems = (docs, kinds) => docs.filter((d) => kinds.includes(d.kind)).map((d) => ({ id: d.id, tag: TAGS[d.kind] || "Fariin", title: d.title, body: d.body, createdAt: d.createdAt, unread: !d.read, receipt: d.receipt || null })).sort((a, b) => ms(b) - ms(a));
export const badge = (n) => (n ? `<i class="notice-dot">${n > 9 ? "9+" : n}</i>` : "");
export const notifyButtons = (ic, bell, env) => `<button class="ico" data-act="env" aria-label="Fariimaha">${ic("mail")}${badge(env)}</button><button class="ico" data-act="notices" aria-label="Digniinaha">${ic("bell")}${badge(bell)}</button>`;
export const publicNoticeButton = (ic, count) => `<button class="ico" data-act="public-notices" aria-label="Ogeysiisyada dadweynaha">${ic("bell")}${badge(count)}</button>`;

export function publicNoticePanel(items, error = false) {
  const rows = items.map((n) => `<article class="public-notice"><div class="public-notice-head"><b>${esc(n.title)}</b><small>${n.createdAt?.toDate ? esc(n.createdAt.toDate().toLocaleDateString(languageLocale(document.documentElement.lang))) : ""}</small></div><p>${esc(n.body)}</p></article>`).join("");
  return `<section class="notice-panel public-bell-panel" role="dialog" aria-label="Ogeysiisyada dadweynaha"><div class="notice-head"><h2>Ogeysiisyada dadweynaha</h2><button class="chip" data-act="public-notices">Xir</button></div>${error ? '<p class="hint" role="status">Ogeysiisyada dadweynaha hadda lama soo bandhigi karo.</p>' : rows || '<p class="empty">Ogeysiis cusub ma jiro.</p>'}</section>`;
}

const msg = (i, open) => `<article class="msg${i.unread ? " unread" : ""}"${i.id && i.receipt ? ` data-inbox="${esc(i.id)}" role="button" tabindex="0"` : i.id ? ` data-inbox="${esc(i.id)}"` : ""}><div><span class="chip">${esc(i.tag)}</span><b>${esc(i.title)}</b><p>${esc(i.body)}</p><small>${esc(i.by ? i.by + " · " : "")}${esc(ago(i.createdAt))}</small>${open && i.receipt ? receiptCard(i.receipt) : ""}</div>${i.unread ? '<i class="udot" aria-label="Aan la akhriyin"></i>' : ""}</article>`;
const head = (title, ch, items) => `<div class="notice-head"><h2>${esc(title)}</h2><button class="chip" data-act="${ch === "bell" ? "notices" : "env"}">Xir</button></div>${items.some((i) => i.unread) ? `<button class="chip ok" data-act="readall" data-ch="${ch}">Calaamadi dhammaan la akhriyay</button>` : ""}`;
export const bellPanel = (items) => `<section class="notice-panel dd" role="dialog" aria-label="Digniinaha">${head("Digniinaha & ogeysiisyada", "bell", items)}${items.map((i) => msg(i, false)).join("") || '<p class="empty">Ogeysiis cusub ma jiro.</p>'}</section>`;
export const envelopePanel = (items, openId) => `<section class="notice-panel dd" role="dialog" aria-label="Fariimaha">${head("Fariimaha: rasiidhada & xusuusinta", "env", items)}${items.map((i) => msg(i, i.id === openId)).join("") || '<p class="empty">Fariin ma jirto.</p>'}</section>`;

// Digital receipt. The QR holds the verification link; scanning it opens the public page, which asks the server to confirm it.
export const receiptCard = (r) => `<div class="rcpt"><h3>${esc(r.org)}</h3><div class="amt">${esc(r.cur)}${esc(r.amt)}</div><small>${esc(r.date)} · ${esc(r.cat)}${r.ev ? " · " + esc(r.ev) : ""}</small><div class="qr">${typeof r.url === "string" ? qrSvg(r.url, 156) : ""}</div><small>Koodh: ${esc(r.code)}</small><small>Iskaan garee si aad u xaqiijiso rasiidkan.</small><button type="button" class="chip" data-act="printrcpt">Daabac</button></div>`;

// Mark Firestore inbox documents read (only `read` / `readAt` may change: enforced by firestore.rules).
export async function markRead(db, F, ids) {
  for (let i = 0; i < ids.length; i += 400) {
    const b = F.writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => b.update(F.doc(db, "inbox", id), { read: true, readAt: F.serverTimestamp() }));
    await b.commit();
  }
}
export const printReceipt = () => { document.body.classList.add("print-rcpt"); addEventListener("afterprint", () => document.body.classList.remove("print-rcpt"), { once: true }); print(); };
