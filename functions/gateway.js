"use strict";
// Generic HTTPS gateway for wallets that have their OWN API (eDahab, Premier Wallet, eBesa, ...).
// Nothing here is specific to one provider: the admin pastes the request format from that provider's API documentation
// (URL, headers, JSON body with {{placeholders}}, and which response field means "paid"). Synchronous request/response only.
const clean = (s) => JSON.stringify(String(s ?? "")).slice(1, -1); // safe to place inside a JSON string
const fill = (tpl, vars) => String(tpl || "").replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (k in vars ? clean(vars[k]) : ""));
const getPath = (o, path) => String(path || "").split(".").filter(Boolean).reduce((a, k) => (a == null ? undefined : a[k]), o);
const urlOf = (sec) => (sec.env === "production" ? sec.url : sec.sandboxUrl || sec.url) || "";

function validateGateway(sec) {
  if (!sec) return "Furayaasha lama dejin.";
  const url = urlOf(sec);
  let host = "";
  try { host = new URL(url).hostname; } catch { return "URL (https) ma jiro ama waa khalad."; }
  if (!/^https:\/\//.test(url)) return "URL waa inuu ahaadaa https.";
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return "URL-kan lama oggola.";
  if (!sec.body) return "Body template ma jiro.";
  if (!sec.okPath || !String(sec.okValue ?? "").trim()) return "Goobta guusha (okPath iyo okValue) ma jirto.";
  try { if (sec.headers) JSON.parse(fill(sec.headers, {})); } catch { return "Headers waa inay noqdaan JSON sax ah."; }
  return "";
}

async function charge(sec, { phone, amount, ref, desc, currency }, fetchImpl = fetch) {
  const bad = validateGateway(sec);
  if (bad) return { ok: false, msg: bad };
  const vars = { phone, amount: Number(amount).toFixed(2), ref, desc: String(desc || "").slice(0, 60), currency: currency || "USD", merchantId: sec.merchantId, apiKey: sec.apiKey, apiSecret: sec.apiSecret, timestamp: new Date().toISOString() };
  const headers = { "Content-Type": "application/json", ...(sec.headers ? JSON.parse(fill(sec.headers, vars)) : {}) };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 80000); // the customer needs time to enter a PIN
  try {
    const res = await fetchImpl(urlOf(sec), { method: "POST", headers, body: fill(sec.body, vars), signal: ctl.signal });
    const text = await res.text();
    let j = null; try { j = JSON.parse(text); } catch { j = null; }
    const got = j ? getPath(j, sec.okPath) : undefined;
    const ok = got !== undefined && String(got).toLowerCase() === String(sec.okValue).trim().toLowerCase();
    const msg = String((j && sec.msgPath && getPath(j, sec.msgPath)) || (ok ? "" : `HTTP ${res.status}`));
    const txn = j && sec.txnPath ? getPath(j, sec.txnPath) : null;
    return { ok, msg, txnId: txn == null || txn === "" ? null : String(txn) };
  } finally { clearTimeout(t); }
}
module.exports = { charge, validateGateway, fill, getPath };
