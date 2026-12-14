"use strict";
// SMS adapters. "twilio" supports Somalia (alphanumeric sender IDs, one-way). "http" is a generic JSON gateway
// (Hormuud portal REST API, SMS.to, ...): the admin supplies url, headers and a body using {{to}} {{message}} {{sender}}.
function validateSms(sec, sender = "") {
  if (sec?.provider === "twilio") {
    if (!sec.sid || !sec.token || !(sender || sec.from)) throw new Error("Twilio wuxuu u baahan yahay SID, Token iyo Sender.");
    return;
  }
  if (sec?.provider === "http") {
    let url, headers;
    try { url = new URL(sec.url); } catch { throw new Error("HTTP gateway URL sax ma aha."); }
    if (url.protocol !== "https:") throw new Error("HTTP gateway waa inuu adeegsadaa HTTPS.");
    if (!sec.body) throw new Error("HTTP gateway body-ga lama dejin.");
    try { headers = JSON.parse(sec.headers || '{"Content-Type":"application/json"}'); } catch { throw new Error("HTTP headers waa inay noqdaan JSON sax ah."); }
    if (!headers || typeof headers !== "object" || Array.isArray(headers)) throw new Error("HTTP headers waa inay noqdaan JSON object.");
    const fill = (s) => String(s).replace(/\{\{to\}\}/g, "252615123456").replace(/\{\{message\}\}/g, "Fariin tijaabo").replace(/\{\{sender\}\}/g, sender || sec.from || "");
    try { JSON.parse(fill(sec.body)); } catch { throw new Error("HTTP body-ga waa inuu noqdaa JSON sax ah oo leh placeholders la soo xigtay."); }
    return;
  }
  throw new Error("Dooro Twilio ama HTTP gateway oo sax ah.");
}

async function sendSms(sec, { to, text, sender }) {
  validateSms(sec, sender);
  if (sec.provider === "twilio") {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sec.sid)}/Messages.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + Buffer.from(`${sec.sid}:${sec.token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: to, Body: text, From: sender || sec.from || "" }),
    });
    const j = await res.json().catch(() => ({}));
    return { ok: res.ok && !!j.sid, msg: res.ok ? j.status : j.message || `HTTP ${res.status}` };
  }
  if (sec.provider === "http") {
    const esc = (s) => JSON.stringify(String(s)).slice(1, -1);
    const fill = (s) => String(s).replace(/\{\{to\}\}/g, esc(to)).replace(/\{\{message\}\}/g, esc(text)).replace(/\{\{sender\}\}/g, esc(sender || sec.from || ""));
    const res = await fetch(sec.url, { method: "POST", headers: JSON.parse(fill(sec.headers || '{"Content-Type":"application/json"}')), body: fill(sec.body) });
    return { ok: res.ok, msg: `HTTP ${res.status}` };
  }
}
module.exports = { sendSms, validateSms };
