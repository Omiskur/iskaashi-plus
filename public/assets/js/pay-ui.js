// Shared payment UI: wallet badges, phone-prefix detection, payment status box.
// Badges are neutral placeholders until the admin uploads each company's logo (Admin > Lacag > Astaamaha). Use only logos you have permission for. Prefixes are from functions/lib.js and must be confirmed with each operator.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const LOGO_DIR = ""; // e.g. "../assets/pay/"
export const WALLET_META = {
  "EVC Plus": { k: "evc", t: "EVC", c: "#0e7a4f" }, eDahab: { k: "edahab", t: "eD", c: "#c98a10" },
  ZAAD: { k: "zaad", t: "ZAAD", c: "#1f5fbf" }, Sahal: { k: "sahal", t: "Sahal", c: "#7a3fb0" }, "Premier Wallet": { k: "premier", t: "PW", c: "#a02f3c" }, eBesa: { k: "ebesa", t: "eB", c: "#d4581f" },
};
export const PREFIX = { 61: "EVC Plus", 77: "EVC Plus", 62: "eDahab", 65: "eDahab", 66: "eDahab", 63: "ZAAD", 90: "Sahal" };
export function detectWallet(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("252")) d = d.slice(3); else if (d.startsWith("0")) d = d.slice(1);
  return d.length >= 2 ? PREFIX[d.slice(0, 2)] || "" : "";
}
// A logo uploaded by the admin is stored as a small data URL (pay.logos[wallet]); only safe raster images are ever rendered.
export const safeLogo = (v) => (typeof v === "string" && v.length < 90000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{20,}$/.test(v) ? v : "");
export const payBadge = (w, logos = {}) => { const m = WALLET_META[w] || { k: "x", t: w.slice(0, 3), c: "#5a6b66" }, up = safeLogo(logos?.[w]);
  if (up) return `<img class="wl" src="${up}" alt="${esc(w)}">`;
  return LOGO_DIR ? `<img class="wl" src="${LOGO_DIR}${m.k}.svg" alt="${esc(w)}">` : `<i class="wb" style="background:${m.c}">${esc(m.t)}</i>`; };
// Admin upload: resize to a small square PNG (<= ~45 KB) so it can live in the settings document and the public summary.
export async function fileToLogo(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Isticmaal sawir PNG, JPG ama WebP.");
  if (file.size > 3e6) throw new Error("Sawirku aad buu u weyn yahay (ugu badnaan 3 MB).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("Sawirka lama akhriyi karo.")); i.src = url; });
    for (const size of [160, 128, 96, 64]) {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const g = c.getContext("2d"), k = Math.min(size / img.width, size / img.height), w = img.width * k, h = img.height * k;
      g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      const out = c.toDataURL("image/png");
      if (out.length <= 45000) return out;
    }
    throw new Error("Sawirku aad buu u adag yahay; isticmaal astaan fudud.");
  } finally { URL.revokeObjectURL(url); }
}
const tile = (w, logos, manual = [], automatic = []) => {
  const man = manual.includes(w), auto = automatic.includes(w);
  const label = man && auto ? "Toos ama gacan" : man ? "Gacan · reference" : "Toos · PIN";
  return `<button type="button" class="pm" role="radio" aria-checked="false" data-w="${esc(w)}">${payBadge(w, logos)}<span class="pt"><b>${esc(w)}</b><small>${label}</small></span></button>`;
};
// Wallet cards choose the provider; the adjacent mode selector chooses manual or automatic when both are enabled.
export const payLogos = (list, logos = {}, manual = [], automatic = []) => {
  if (!list?.length) return "";
  return `<div class="pmwrap" role="radiogroup" aria-label="Dooro wallet-ka"><div class="pmhead">Dooro wallet-ka</div><div class="pmgrid">${list.map((w) => tile(w, logos, manual, automatic)).join("")}</div></div><p class="hint wdet" aria-live="polite"></p>`;
};
function walletModes(form, wallet) {
  let manual = {}, automatic = [];
  try { manual = JSON.parse(form?.dataset?.manual || "{}"); } catch {}
  try { automatic = JSON.parse(form?.dataset?.automatic || "[]"); } catch {}
  return { manual: typeof manual[wallet] === "string", automatic: automatic.includes(wallet) };
}
export function updatePaymentMode(form, preferred = "") {
  const sel = form?.querySelector("[name=paymentMode]"), wallet = form?.querySelector("[name=walletProvider]")?.value;
  if (!sel) return;
  const modes = walletModes(form, wallet), values = [...(modes.automatic ? ["auto"] : []), ...(modes.manual ? ["manual"] : [])];
  const current = preferred || sel.value;
  sel.innerHTML = values.map((v) => `<option value="${v}">${v === "manual" ? "Gacan: lacag dir oo reference geli" : "Toos: taleefanka ku xaqiiji"}</option>`).join("");
  sel.value = values.includes(current) ? current : values[0] || "";
  const label = sel.closest("[data-mode-picker]");
  if (label) label.hidden = values.length < 2;
  sel.disabled = values.length === 0;
}
// When the phone number is typed, preselect its matching wallet and automatic mode when available.
export function autoWallet(form) {
  const ph = form?.querySelector("[name=phone]"), sel = form?.querySelector("[name=walletProvider]");
  if (!ph || !sel) return;
  const w = detectWallet(ph.value), ok = w && [...sel.options].some((o) => o.value === w);
  if (ok && form.dataset.manualWallet !== "1") {
    sel.value = w;
    updatePaymentMode(form, walletModes(form, w).automatic ? "auto" : "manual");
  }
  form.querySelectorAll(".pm").forEach((e) => { const on = e.dataset.w === sel.value; e.classList.toggle("on", on); e.setAttribute("aria-checked", on ? "true" : "false"); });
  const h = form.querySelector(".wdet");
  if (h) h.textContent = ok && sel.value === w ? `Waxaan ku aqoonsanay ${w}. Beddel haddii aan sax ahayn.` : "";
}
// Manual wallets (Premier Wallet, eBesa): show where to send the money and ask for the Transaction ID.
export const isManualWallet = (form, w) => form?.querySelector("[name=paymentMode]")?.value === "manual" || (walletModes(form, w).manual && !walletModes(form, w).automatic);
export function capturePaymentForm(form) {
  if (!form) return null;
  const active = document.activeElement;
  const status = form.querySelector("#dmsg");
  return {
    controls: [...form.elements].filter((el) => el.name).map((el) => ({
      name: el.name, type: el.type, value: el.value, checked: el.checked,
    })),
    manualWallet: form.dataset.manualWallet || "",
    activeName: active?.form === form ? active.name : "",
    status: status?.innerHTML || "",
    statusClass: status?.className || "",
  };
}
export function restorePaymentForm(form, state) {
  if (!form || !state) return;
  if (state.manualWallet) form.dataset.manualWallet = state.manualWallet;
  for (const saved of state.controls) {
    const matches = [...form.elements].filter((el) => el.name === saved.name);
    const el = matches.find((item) => item.type === saved.type && item.value === saved.value) || matches[0];
    if (!el) continue;
    if (el.type === "checkbox" || el.type === "radio") el.checked = saved.checked;
    else if (el.tagName !== "SELECT" || [...el.options].some((option) => option.value === saved.value)) el.value = saved.value;
  }
  const mode = state.controls.find((el) => el.name === "paymentMode")?.value || "";
  updatePaymentMode(form, mode);
  applyManual(form);
  if (!form.dataset.manualWallet) autoWallet(form);
  const status = form.querySelector("#dmsg");
  if (status) { status.innerHTML = state.status; status.className = state.statusClass; }
  if (state.activeName) form.elements.namedItem(state.activeName)?.focus({ preventScroll: true });
}
export function applyManual(form) {
  const sel = form?.querySelector("[name=walletProvider]"), mode = form?.querySelector("[name=paymentMode]"), box = form?.querySelector("[data-manual-box]"), tx = form?.querySelector("[data-manual-only]");
  if (!sel || !box || !tx) return;
  let map = {}; try { map = JSON.parse(form.dataset.manual || "{}"); } catch { map = {}; }
  const acc = map[sel.value], on = mode?.value === "manual" && typeof acc === "string";
  box.hidden = tx.hidden = !on; tx.querySelector("input").required = on;
  box.innerHTML = on ? `<div class="pst pending"><b>${esc(sel.value)}: u dir lacagta</b><span>${esc(acc)}</span><span>Markaad dirto, geli reference-ka fariinta xaqiijinta. Maamuluhu wuxuu hubin doonaa lacagta ka hor diiwaangelinta.</span></div>` : "";
}
// Tapping a tile selects that wallet (the payer overrides auto-detection).
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".pm"); if (!b) return;
  const f = b.closest("form"), sel = f?.querySelector("[name=walletProvider]"); if (!sel) return;
  sel.value = b.dataset.w; sel.dispatchEvent(new Event("change", { bubbles: true }));
});
export function onWalletInput(e) {
  const f = e.target.form; if (!f) return;
  if (e.target.name === "phone") autoWallet(f);
  else if (e.target.name === "walletProvider") { f.dataset.manualWallet = "1"; updatePaymentMode(f); autoWallet(f); }
  else if (e.target.name === "paymentMode") f.dataset.manualWallet = "1";
  applyManual(f);
}
const ST = { pending: ["⏳", "Sugaya", "Fur taleefankaaga oo geli PIN-ka (ilaa 1 daqiiqo)…"], paid: ["✓", "La dhammaystiray", ""], failed: ["✕", "Fashilmay", ""] };
export const payStatus = (state, msg = "") => { const s = ST[state] || ST.pending;
  return `<div class="pst ${state}" role="status"><b>${s[0]} ${s[1]}</b><span>${esc(msg || s[2])}</span></div>`; };
