"use strict";
// WaafiPay API (https://docs.waafipay.com): one gateway for EVC Plus, eDahab, ZAAD, Sahal... (MWALLET_ACCOUNT)
// and bank accounts such as Salaam (MWALLET_BANKACCOUNT). The customer receives a PIN prompt on their phone.
const PROD = "https://api.waafipay.net/asm";
const SANDBOX = "https://sandbox.waafipay.net/asm"; // confirm the sandbox URL in your WaafiPay dashboard; override via `endpoint`.

async function purchase(sec, { phone, amount, ref, desc, method, currency }) {
  const url = sec.endpoint || (sec.env === "production" ? PROD : SANDBOX);
  const body = {
    schemaVersion: "1.0", requestId: ref, timestamp: new Date().toISOString(), channelName: "WEB", serviceName: "API_PURCHASE",
    serviceParams: {
      merchantUid: sec.merchantUid, apiUserId: sec.apiUserId, apiKey: sec.apiKey,
      paymentMethod: method === "bank" ? "MWALLET_BANKACCOUNT" : "MWALLET_ACCOUNT",
      payerInfo: { accountNo: phone },
      transactionInfo: { referenceId: ref, invoiceId: ref, amount: Number(amount).toFixed(2), currency: currency || "USD", description: String(desc).slice(0, 60) },
    },
  };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 80000); // customer needs time to enter the PIN
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await res.json();
    const approved = !j.params?.state || String(j.params.state).toUpperCase() === "APPROVED";
    return { ok: j.responseCode === "2001" && approved, msg: j.responseMsg || String(j.errorCode || res.status), txnId: j.params?.transactionId || null };
  } finally { clearTimeout(t); }
}
module.exports = { purchase };
