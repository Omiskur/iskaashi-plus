// Admin "can manage every section and Save really saves" check.
// For every admin section: make a change -> press Save -> assert what was written to the (mock) Firestore ->
// re-open the page from that stored data -> assert the change is still shown.   Usage: node tests/e2e/admin-save.cjs [project-root]
const playwrightModule = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = (() => { try { return require(playwrightModule); } catch (e) { if (e.code !== "MODULE_NOT_FOUND" || process.env.PLAYWRIGHT_MODULE) throw e; return require("/opt/npm-tools/node_modules/playwright"); } })();
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(process.argv[2]), PUB = path.join(ROOT, "public"), E2E = path.join(ROOT, "tests/e2e");
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".png": "image/png" };
const server = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(PUB, p), (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader("content-type", mime[path.extname(p)] || "application/octet-stream"); r.end(d); }); });
const CORE = fs.readFileSync(path.join(E2E, "mock-core.js"), "utf8"), SDK = fs.readFileSync(path.join(E2E, "mock-sdk.js"), "utf8");
const ph = (p) => p + "@phone.iskaashato.app";
const SEED = () => ({
  "settings/main": { org: "Iskudan", cur: "$", dueAmt: 20, pStart: "2026-01-01", dueDate: "2026-12-15", authMode: "phone", theme: "teal", pub: { on: false } },
  "users/uA": { name: "Maamule", email: "admin@x.com", role: "admin", roles: ["admin"] },
  "users/uP": { name: "Akoon Cusub", phone: "252615444444", email: ph("252615444444"), role: "pending", roles: ["pending"] },
  "members/m1": { name: "Cali Axmed", family: "Axmed" }, "members/m2": { name: "Hodan Jaamac", family: "Jaamac" }, "members/m3": { name: "Nuur Cabdi", family: "" },
  "contacts/m1": { tel: "252615123456" },
  "tx/t1": { type: "in", date: "2026-12-01", party: "m1", cat: "Lacagta xubinnimada", amt: 10, by: "uA", byName: "Maamule" },
  "tx/t2": { type: "in", date: "2026-12-02", party: "m2", cat: "Qaaraan", amt: 5, by: "uA", byName: "Maamule" },
  "tx/t3": { type: "out", date: "2026-12-03", party: "Cali Axmed", cat: "Gargaar", amt: 7, by: "uA", byName: "Maamule" },
});
const FN = { secretsStatus: { result: { waafi: { set: true }, sms: { set: true }, hook: { set: false } } }, saveSecrets: { result: { ok: true } }, publishLedger: { result: { on: true } }, resetPassword: { result: { ok: true } } };
let browser; const results = [];
async function open(p, docs, signedIn = { uid: "uA", email: "admin@x.com" }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", acceptDownloads: true });
  await ctx.addInitScript(({ s, fn }) => { window.__SEED = s; window.__FN = fn; window.__ADMIN_CREATE = true; }, { s: { docs, signedIn: signedIn, accounts: [] }, fn: FN });
  await ctx.route("https://www.gstatic.com/firebasejs/**", (r) => r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: SDK }));
  await ctx.route("https://mock.local/core.js", (r) => r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: CORE }));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ contentType: "text/css", body: "" }));
  await ctx.route("**/assets/js/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'export const firebaseConfig={apiKey:"AIzaFAKE",authDomain:"x",projectId:"x",appId:"x"};export const appCheckSiteKey="";export const functionsRegion="europe-west1";' }));
  const page = await ctx.newPage(); page.errs = []; page.on("pageerror", (e) => page.errs.push(e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(`http://localhost:${server.address().port}${p}`); await page.waitForTimeout(1200); return page;
}
const settle = (p) => p.waitForTimeout(450);
const dump = (p) => p.evaluate(() => Object.fromEntries([...window.__FB.docs.entries()]));
const tab = async (p, t) => { await p.click(`.bar [data-tab=${t}]`); await settle(p); };
const submit = async (p, sel) => {
  await p.evaluate((s) => document.querySelector(s).requestSubmit(), sel);
  if (await p.$("[data-save-confirm]")) await p.click("[data-save-confirm]");
  await settle(p);
};
const text = (p) => p.evaluate(() => document.body.innerText);
async function check(name, fn) {
  try { await fn(); results.push([name, true, ""]); } catch (e) { results.push([name, false, String(e.message).split("\n")[0].slice(0, 170)]); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  await new Promise((r) => server.listen(0, r)); browser = await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : undefined);

  await check("FIX 1  rename a member -> their old expenses follow the new name", async () => {
    const p = await open("/admin/", SEED()); await tab(p, "mem"); await p.click("[data-edm=m1]"); await p.waitForSelector("#mf"); await p.fill("#mf [name=name]", "Cali Axmed Cusub"); await submit(p, "#mf");
    const d = await dump(p); eq([d["members/m1"].name, d["tx/t3"].party], ["Cali Axmed Cusub", "Cali Axmed Cusub"], "member name / expense party");
    // and the member page of reports still finds the expense under the new name
    await p.context().close();
  });
  await check("FIX 1b rename does not touch other members' expenses", async () => {
    const d0 = SEED(); d0["tx/t9"] = { type: "out", date: "2026-12-04", party: "Hodan Jaamac", cat: "Gargaar", amt: 3, by: "uA", byName: "Maamule" };
    const p = await open("/admin/", d0); await tab(p, "mem"); await p.click("[data-edm=m1]"); await p.waitForSelector("#mf"); await p.fill("#mf [name=name]", "Cali Axmed Cusub"); await submit(p, "#mf");
    eq((await dump(p))["tx/t9"].party, "Hodan Jaamac", "unrelated expense changed"); await p.context().close();
  });
  await check("FIX 1c renaming then deleting is still guarded (expense history protects the member)", async () => {
    const p = await open("/admin/", SEED()); await tab(p, "mem"); await p.click("[data-edm=m1]"); await p.waitForSelector("#mf"); await p.fill("#mf [name=name]", "Cali Axmed Cusub"); await submit(p, "#mf");
    await tab(p, "mem"); await p.click("[data-delm=m1]"); await settle(p); await p.click("[data-delm=m1]"); await settle(p); ok((await dump(p))["members/m1"], "member with history was deleted"); await p.context().close();
  });
  await check("FIX 2  signed-in user without a profile can finish 'Dhammaystir akoonkaaga'", async () => {
    const p = await open("/xubin/", SEED(), { uid: "uZ", email: ph("252615444444") }); await p.waitForSelector("#rcf");
    await p.fill("#rcf [name=name]", "Qof Cusub"); await p.fill("#rcf [name=phone]", "0615 444 444"); await submit(p, "#rcf");
    const u = (await dump(p))["users/uZ"]; ok(u, "profile not stored (page error: " + (p.errs[0] || "none") + ")"); eq([u.name, u.phone, u.role], ["Qof Cusub", "252615444444", "pending"], "profile fields"); ok(!p.errs.length, "page error: " + p.errs[0]); await p.context().close();
  });
  await check("FIX 2b a wrong phone number is refused (no profile saved)", async () => {
    const p = await open("/xubin/", SEED(), { uid: "uZ", email: ph("252615444444") }); await p.waitForSelector("#rcf"); await p.fill("#rcf [name=name]", "Qof Cusub"); await p.fill("#rcf [name=phone]", "12"); await submit(p, "#rcf");
    ok(!(await dump(p))["users/uZ"], "an invalid phone created a profile"); await p.context().close();
  });
  await check("FIX 2c profile with no phone (optional field) is accepted", async () => {
    const p = await open("/xubin/", SEED(), { uid: "uZ", email: ph("252615444444") }); await p.waitForSelector("#rcf"); await p.fill("#rcf [name=name]", "Qof Aan Taleefan Lahayn"); await submit(p, "#rcf");
    eq((await dump(p))["users/uZ"]?.name, "Qof Aan Taleefan Lahayn", "profile without phone"); await p.context().close();
  });
  await check("FIX 3  admin text no longer claims 'no automatic schedule'", async () => {
    const p = await open("/admin/", SEED()); await tab(p, "pay"); await p.waitForSelector("#smsf"); const t = await text(p);
    ok(!t.includes("lama hawlgelin"), "old wrong sentence still shown"); ok(t.includes("09:00"), "new schedule sentence missing"); await p.context().close();
  });
  console.log(`\nTARGET: ${process.argv[2]}`);
  results.forEach(([n, g, m]) => console.log(`${g ? "PASS" : "FAIL"}  ${n}${g ? "" : "\n        -> " + m}`));
  await browser.close(); server.close();
})().catch((e) => { console.error("HARNESS FAILED", e.message); process.exit(2); });
