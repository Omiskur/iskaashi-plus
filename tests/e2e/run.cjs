const playwrightModule = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = (() => { try { return require(playwrightModule); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; return require("/opt/npm-tools/node_modules/playwright"); } })();
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), { pathToFileURL } = require("url");
const ROOT = process.argv[2], LABEL = process.argv[3] || ROOT;
const PUB = path.join(ROOT, "public");
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webmanifest": "application/json" };
const server = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(PUB, p); fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader("content-type", mime[path.extname(f)] || "text/plain"); r.end(d); }); });
const CORE = fs.readFileSync(path.join(__dirname, "mock-core.js"), "utf8"), SDK = fs.readFileSync(path.join(__dirname, "mock-sdk.js"), "utf8");
const FIXED_RULES = /isAdmin\(\) \|\|/.test(fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8"));
const results = [];
const T = async (name, fn) => { try { await fn(); results.push([name, true]); } catch (e) { results.push([name, false, String(e.message || e).split("\n")[0].slice(0, 140)]); } };
const ok = (c, m) => { if (!c) throw new Error(m || "assert"); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = "http://localhost:" + server.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-"));
  for (const f of ["common", "publish"]) fs.writeFileSync(path.join(tmp, f + ".mjs"), fs.readFileSync(path.join(PUB, "assets/js", f + ".js"), "utf8").replace(/\.\/common\.js/g, "./common.mjs"));
  const { phoneEmail, normPhone } = await import(pathToFileURL(path.join(tmp, "common.mjs")).href);
  const { buildSummary } = await import(pathToFileURL(path.join(tmp, "publish.mjs")).href);
  const browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}), args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });

  const cfg = { org: "Iskaashato Test", cur: "$", dueAmt: 20, dueDate: "2026-12-01", pStart: "2026-01-01", pub: { on: true, showFeed: true, showNames: true, showBalance: true, campaigns: { "Qaaraan A": { on: true, target: 100 }, Ghost: { on: true, target: 50 } } }, pay: { on: true, public: true } };
  const members = { m1: { name: "Cabdi", family: "Bin A" }, m2: { name: "Hodan", family: "" } };
  const tx = { t1: { type: "in", date: "2026-10-05", party: "m1", cat: "Lacagta xubinnimada", amt: 20, ev: "", by: "uT", byName: "Maxamed" },
    t2: { type: "in", date: "2026-11-02", party: "public", cat: "Deeq", amt: 15.5, ev: "Qaaraan A", donor: "=2+2", by: "public", byName: "Dadweyne" },
    t3: { type: "out", date: "2026-11-03", party: "Faadumo Xaaji", cat: "Cilaaj/Xanuun", amt: 7.25, ev: "Qaaraan A", rel: "Xubin", by: "uT", byName: "Maxamed" },
    t4: { type: "out", date: "2026-11-04", party: "Cabdi", cat: "Gargaar", amt: 3, ev: "", rel: "Xubin", by: "uT", byName: "Maxamed" } };
  const Dm = { cfg, members: Object.entries(members).map(([id, m]) => ({ id, ...m })), tx: Object.entries(tx).map(([id, t]) => ({ id, ...t })) };
  const baseDocs = () => { const d = { "settings/main": cfg, "contacts/m1": { tel: "0615123456" }, "pub/summary": buildSummary(Dm) };
    Object.entries(members).forEach(([id, m]) => (d["members/" + id] = m)); Object.entries(tx).forEach(([id, t]) => (d["tx/" + id] = t));
    d["users/uT"] = { name: "Maxamed", phone: "252615111111", email: phoneEmail("252615111111"), role: "treasurer" };
    d["users/uV"] = { name: "Viewer", phone: "252615222222", email: phoneEmail("252615222222"), role: "viewer" };
    d["users/uP"] = { name: "Cusub", phone: "252615333333", email: phoneEmail("252615333333"), role: "pending" };
    d["users/uA"] = { name: "Admin", phone: "", email: "admin@x.com", role: "admin" };
    d["users/uC"] = { name: "Ururiye", phone: "252615444444", email: phoneEmail("252615444444"), role: "viewer", roles: ["viewer", "collector"] };
    d["users/uN"] = { name: "Bilaa door", email: "none@x.com", accountStatus: "active" };
    d["payments/P1"] = { amount: 10, phone: "2526****56", status: "unknown", ev: "", msg: "timeout", memberId: "m1", cat: "Lacagta xubinnimada", desc: "x", by: "uT", byName: "Maxamed" };
    return d; };
  const as = (uid, email) => ({ uid, email });

  async function open(pathname, { docs = baseDocs(), signedIn = null, accounts = [], fn = {}, realConfig = true, mediaFiles = [] } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", acceptDownloads: true });
    const errs = [];
    await ctx.addInitScript(({ s, fn, fixed }) => { window.__SEED = s; window.__FN = fn; window.__ADMIN_CREATE = fixed;
      window.__DENY = (op, p, data, cur) => op === "set" && p.startsWith("tx/") && !window.__FB.docs.has(p) && data.by !== cur?.uid && !window.__ADMIN_CREATE; }, { s: { docs, signedIn, accounts }, fn, fixed: FIXED_RULES });
    await ctx.route("https://www.gstatic.com/firebasejs/**", (r) => r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: SDK }));
    await ctx.route("https://mock.local/core.js", (r) => r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: CORE }));
    const media = new Map();
    for (const [docPath, message] of Object.entries(docs)) {
      if (docPath.startsWith("memberChat/") && message.attachment?.path) media.set(message.attachment.path, { ...message.attachment, body: Buffer.from("%PDF-1.4 test media") });
    }
    for (const file of mediaFiles) media.set(file.path, { contentType: file.contentType, body: file.body });
    await ctx.route("https://europe-west1-x.cloudfunctions.net/**", async (route) => {
      const request = route.request(), headers = request.headers(), origin = headers.origin || "*";
      const cors = { "access-control-allow-origin": origin, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "authorization,content-type" };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const url = new URL(request.url()), id = url.searchParams.get("id") || "", uid = String(headers.authorization || "").replace(/^Bearer /, "");
      if (url.pathname.endsWith("/uploadMemberChatAttachment") && request.method() === "POST") {
        const contentType = String(headers["content-type"] || "").split(";")[0].toLowerCase();
        const kind = contentType.startsWith("image/") ? "image" : contentType.startsWith("audio/") ? "audio" : contentType === "application/pdf" ? "pdf" : "";
        const name = url.searchParams.get("name") || "Lifaaq", body = request.postDataBuffer() || Buffer.alloc(0), path = `memberChat/${uid}/${id}`;
        if (await request.frame().evaluate(() => window.__CHAT_UPLOAD_FAIL === true).catch(() => false)) return route.fulfill({ status: 503, headers: cors, contentType: "application/json", body: JSON.stringify({ error: "Lifaaqa lama gaarsiin server-ka. Hubi internetka oo isku day mar kale." }) });
        if (!kind || !uid || !id || body.length > 10 * 1024 * 1024) return route.fulfill({ status: 400, headers: cors, contentType: "application/json", body: JSON.stringify({ error: "Faylka lama oggola." }) });
        const details = { name, contentType, size: body.length, kind };
        media.set(path, { ...details, body });
        await request.frame().evaluate((value) => { window.__CHAT_UPLOAD_META ||= {}; window.__CHAT_UPLOAD_META[value.path] = value.details; }, { path, details });
        return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ path, ...details }) });
      }
      if (url.pathname.endsWith("/uploadChatWallpaper") && request.method() === "POST") {
        const contentType = String(headers["content-type"] || "").split(";")[0].toLowerCase(), name = url.searchParams.get("name") || "Wallpaper";
        const body = request.postDataBuffer() || Buffer.alloc(0), profile = docs[`users/${uid}`], roles = profile?.roles?.length ? profile.roles : [profile?.role];
        if (!roles.includes("admin")) return route.fulfill({ status: 403, headers: cors, contentType: "application/json", body: JSON.stringify({ error: "Ogolaansho uma haysatid." }) });
        if (!["image/jpeg", "image/png", "image/webp"].includes(contentType) || !body.length || body.length > 2 * 1024 * 1024) return route.fulfill({ status: 400, headers: cors, contentType: "application/json", body: JSON.stringify({ error: "Dooro sawir sax ah oo aan ka weynayn 2 MB." }) });
        const path = `chatWallpapers/${uid}/${id}`, details = { name, contentType, size: body.length };
        media.set(path, { ...details, body });
        await request.frame().evaluate((value) => { window.__CHAT_UPLOAD_META ||= {}; window.__CHAT_UPLOAD_META[value.path] = value.details; }, { path, details });
        return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ path, ...details }) });
      }
      if (url.pathname.endsWith("/downloadMemberChatAttachment") && request.method() === "GET") {
        const entry = [...media.entries()].find(([path]) => path.endsWith(`/${id}`))?.[1];
        if (!entry || !uid) return route.fulfill({ status: 404, headers: cors, contentType: "application/json", body: JSON.stringify({ error: "Lifaaqa lama helin." }) });
        return route.fulfill({ status: 200, headers: { ...cors, "content-type": entry.contentType }, body: entry.body });
      }
      if (url.pathname.endsWith("/downloadChatWallpaper") && request.method() === "GET") {
        const wallpaperPath = url.searchParams.get("path") || "", config = docs["settings/main"], profile = docs[`users/${uid}`];
        const roles = profile?.roles?.length ? profile.roles : [profile?.role], entry = media.get(wallpaperPath);
        if (!roles.some((role) => ["member", "admin", "treasurer", "secretary", "membership_coordinator", "collector", "auditor", "adder", "expense_recorder", "communications_officer", "registrar", "viewer"].includes(role))) return route.fulfill({ status: 403, headers: cors, contentType: "application/json", body: JSON.stringify({ error: "Ogolaansho uma haysatid." }) });
        if (config?.chatBackground !== "custom" || config.chatWallpaper?.path !== wallpaperPath || !entry) return route.fulfill({ status: 404, headers: cors, contentType: "application/json", body: JSON.stringify({ error: "Sawirka sheekaysiga lama helin." }) });
        return route.fulfill({ status: 200, headers: { ...cors, "content-type": entry.contentType }, body: entry.body });
      }
      return route.fulfill({ status: 404, headers: cors, contentType: "application/json", body: JSON.stringify({ error: "Endpoint lama helin." }) });
    });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ contentType: "text/css", body: "" }));
    if (realConfig === "placeholder") await ctx.route("**/assets/js/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'export const firebaseConfig={apiKey:"YOUR_API_KEY",authDomain:"x",projectId:"x",appId:"x"};export const appCheckSiteKey="";export const functionsRegion="europe-west1";' }));
    else if (realConfig) await ctx.route("**/assets/js/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'export const firebaseConfig={apiKey:"AIzaFAKE",authDomain:"x",projectId:"x",appId:"x"};export const appCheckSiteKey="";export const functionsRegion="europe-west1";' }));
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push("CONSOLE " + m.text().slice(0, 120)); });
    await page.goto(base + pathname);
    page.errs = errs; page.ctx = ctx;
    return page;
  }
  const shot = async (p, n) => { if (process.env.SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOTS + "/" + n + ".png" }); } };
  const text = (p) => p.innerText("body");
  const FB = (p, f) => p.evaluate(f);
  const submit = async (p, sel) => {
    await p.evaluate((s) => document.querySelector(s).requestSubmit(), sel);
    if (await p.$("[data-save-confirm]")) await p.click("[data-save-confirm]");
    await settle(p);
  };
  const settle = (p) => p.waitForTimeout(350);
  const phoneAcc = (phone, pw) => ({ uid: "x" + phone, email: phoneEmail(normPhone(phone)), pw });
  const testWav = (seconds = 1) => {
    const samples = Buffer.alloc(8000 * seconds), header = Buffer.alloc(44);
    header.write("RIFF", 0); header.writeUInt32LE(36 + samples.length, 4); header.write("WAVE", 8);
    header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
    header.writeUInt32LE(8000, 24); header.writeUInt32LE(8000, 28); header.writeUInt16LE(1, 32); header.writeUInt16LE(8, 34);
    header.write("data", 36); header.writeUInt32LE(samples.length, 40);
    return Buffer.concat([header, samples]);
  };

  await T("ADMIN   header shows the profile name and sign-out action", async () => {
    const docs = baseDocs();
    docs["users/uA"] = { role: "admin", memberId: "m1" };
    const p = await open("/admin/", { docs, signedIn: as("uA", "admin@x.com") });
    await p.waitForSelector(".top-user-name");
    ok((await p.innerText(".top-user-name")) === "Cabdi", "linked member name was not used");
    ok((await p.innerText(".top-user-avatar")) === "C", "name initial missing");
    ok(await p.$('[data-act="out"][aria-label="Ka bax"]'), "sign-out action missing");
    await p.ctx.close();
  });
  await T("XUBIN   header shows the profile name and sign-out action", async () => {
    const docs = baseDocs();
    docs["users/uV"] = { ...docs["users/uV"], name: "", memberId: "m1" };
    const p = await open("/xubin/", { docs, signedIn: as("uV", phoneEmail("252615222222")) });
    await p.waitForSelector(".top-user-name");
    ok((await p.innerText(".top-user-name")) === "Cabdi", "linked member name was not used");
    ok((await p.innerText(".top-user-avatar")) === "C", "name initial missing");
    ok(await p.$('[data-act="out"][aria-label="Ka bax"]'), "sign-out action missing");
    await p.ctx.close();
  });

  // ================= PUBLIC PAGE =================
  await T("PUBLIC  compact section navigation shows one section at a time", async () => {
    const p = await open("/dadweyne/"); await p.waitForFunction(() => !document.querySelector("[data-boot]"));
    ok((await text(p)).includes("Iskaashato Test"), "public organization name missing");
    ok(await p.$('[role="tab"][data-public-view="campaigns"]'), "campaign section tab missing");
    ok(await p.$('[role="tab"][data-public-view="payment"]'), "payment section tab missing");
    ok(await p.$eval('[role="tab"][aria-selected="true"]', (el) => el.dataset.publicView) === "overview", "overview is not the initial section");
    await shot(p, "1-dadweyne");
    await p.focus('[role="tab"][data-public-view="overview"]'); await p.keyboard.press("ArrowRight");
    ok(await p.$eval('[role="tab"][aria-selected="true"]', (el) => el.dataset.publicView) === "updates", "keyboard navigation did not switch sections");
    await p.click('[role="tab"][data-public-view="campaigns"]');
    ok((await text(p)).includes("Qaaraan A") && !(await text(p)).includes("Dhaqdhaqaaqii u dambeeyay"), "campaign section content missing or legacy feed visible");
    await p.click('[role="tab"][data-public-view="payment"]');
    ok(await p.$("#df"), "payment section did not open");
    await p.fill("#df [name=amount]", "8");
    await p.click('[role="tab"][data-public-view="campaigns"]');
    await p.click('[role="tab"][data-public-view="payment"]');
    ok(await p.inputValue("#df [name=amount]") === "8", "switching sections discarded payment form data");
    ok(await p.$eval('[role="tab"][aria-selected="true"]', (el) => el.dataset.publicView) === "payment", "selected tab state did not update");
    await p.click('[role="tab"][data-public-view="campaigns"]');
    await p.click('[data-pay-ev="Qaaraan A"]');
    ok(await p.$eval('[role="tab"][aria-selected="true"]', (el) => el.dataset.publicView) === "payment" && await p.inputValue("#df [name=ev]") === "Qaaraan A", "campaign contribution did not open the payment section with its purpose selected");
    ok(!p.errs.length, p.errs.join(" | ")); await p.ctx.close();
  });
  await T("PUBLIC  displays multiple admin-approved member work roles", async () => {
    const d = baseDocs();
    d["pub/summary"] = { ...d["pub/summary"], rolePolicyVersion: 1, showRoleSummary: true, roleCounts: [{ role: "Xoghaye", count: 1 }, { role: "Qabaha lacagta", count: 1 }], roleMembers: [{ name: "Amina", roles: ["Xoghaye", "Qabaha lacagta"] }] };
    const p = await open("/dadweyne/", { docs: d });
    await p.click('[role="tab"][data-public-view="participation"]');
    await p.waitForSelector(".public-role-list");
    const roles = await p.innerText(".public-role-list");
    ok(roles.includes("Doorarka maamulka") && roles.includes("Amina") && roles.includes("Xoghaye") && roles.includes("Qabaha lacagta") && roles.includes("1"), "public role summary did not show aggregate roles and the opted-in holder");
    ok(!roles.includes("061") && !roles.includes("@"), "public roles exposed contact details");
    await p.ctx.close();
  });
  await T("PUBLIC  hides legacy public names until the consent policy is published", async () => {
    const d = baseDocs(); d["pub/summary"] = { ...d["pub/summary"], rolePolicyVersion: undefined, roleMembers: [{ name: "Legacy Private Name", roles: ["Xoghaye"] }] };
    const p = await open("/dadweyne/", { docs: d }); await p.waitForFunction(() => !document.querySelector("[data-boot]")); await p.click('[role="tab"][data-public-view="participation"]');
    ok(!(await text(p)).includes("Legacy Private Name"), "legacy public role names were still rendered");
    await p.ctx.close();
  });
  await T("PUBLIC  does not reveal who received aid", async () => { const p = await open("/dadweyne/"); await p.waitForFunction(() => !document.querySelector("[data-boot]")); ok(!(await text(p)).includes("Faadumo Xaaji"), "recipient name is public"); await p.ctx.close(); });
  await T("PUBLIC  hides legacy transaction feeds and member identities", async () => { const d = baseDocs(); d["pub/summary"] = { ...d["pub/summary"], feed: [{ type: "in", label: "Cabdi", cat: "Xubin", date: "2026-10-05", amt: 20 }] }; const p = await open("/dadweyne/", { docs: d }); await p.waitForFunction(() => !document.querySelector("[data-boot]")); await p.click('[role="tab"][data-public-view="participation"]'); ok(!(await text(p)).includes("Cabdi") && !(await text(p)).includes("Dhaqdhaqaaqii u dambeeyay"), "legacy individual feed rendered"); await p.ctx.close(); });
  await T("PUBLIC  no ghost campaign", async () => { const p = await open("/dadweyne/"); await p.waitForFunction(() => !document.querySelector("[data-boot]")); await p.click('[role="tab"][data-public-view="campaigns"]'); ok(!(await text(p)).includes("Ghost"), "'Ghost' campaign visible"); await p.ctx.close(); });
  await T("PUBLIC  payment purposes include app categories and are sent with donate()", async () => { const p = await open("/dadweyne/"); await p.click('[role="tab"][data-public-view="payment"]'); await p.waitForSelector("#df"); const purposes = await p.$$eval("#df [name=ev] option", (o) => o.map((x) => x.value)); ok(purposes.includes("Qaaraan") && purposes.includes("Lacag iskaashato") && purposes.includes("Deeq"), "public purpose choices missing"); await p.selectOption("#df [name=category]", "Lacag iskaashato"); await p.selectOption("#df [name=ev]", "Qaaraan"); await p.fill("#df [name=amount]", "5"); await p.selectOption("#df [name=walletProvider]", "EVC Plus"); await p.fill("#df [name=phone]", "0615123456"); await submit(p, "#df"); await p.waitForFunction(() => document.querySelector("#dmsg").textContent.length > 0); const c = await FB(p, () => window.__FB.calls); ok(c.some((x) => x.name === "donate" && x.data.amount === 5 && x.data.walletProvider === "EVC Plus" && x.data.category === "Lacag iskaashato" && x.data.ev === "Qaaraan"), "donation purpose/category not sent"); ok(/Mahadsanid/.test(await p.innerText("#dmsg")), "no success message"); await p.ctx.close(); });
  await T("PUBLIC  bell opens announcements without exposing a private envelope", async () => {
    const d = baseDocs();
    d["publicNotices/n1"] = { title: "Xog muhiim ah", body: "Kulanka guud waa Jimcaha.", createdBy: "Admin", createdAt: { __t: Date.now() } };
    const p = await open("/dadweyne/", { docs: d });
    ok(await p.$('[data-act="public-notices"]'), "public bell missing");
    ok(!(await p.$('[data-act="env"]')), "private envelope shown to a public visitor");
    await p.click('[data-act="public-notices"]');
    await p.waitForSelector(".public-bell-panel");
    const notice = await p.innerText(".public-bell-panel");
    ok(notice.includes("Xog muhiim ah") && notice.includes("Kulanka guud waa Jimcaha."), "bell did not open public announcements");
    ok(!notice.includes("Admin"), "public announcement exposed the author's account name");
    await p.click('[data-act="public-notices"]');
    await p.click('[role="tab"][data-public-view="updates"]');
    ok((await p.innerText(".public-notice")).includes("Kulanka guud waa Jimcaha."), "announcements tab did not show public notice");
    await p.ctx.close();
  });
  await T("PUBLIC  shows upcoming admin-managed appointments", async () => {
    const d = baseDocs();
    d["appointments/next"] = { title: "Kulanka sannadlaha", body: "Xubnaha oo dhan ha yimaadaan.", location: "Hoolka", startsAt: { __t: Date.now() + 86400000 } };
    d["appointments/past"] = { title: "Kulankii hore", startsAt: { __t: Date.now() - 86400000 } };
    const p = await open("/dadweyne/", { docs: d });
    await p.click('[role="tab"][data-public-view="updates"]');
    await p.waitForSelector(".public-appointment");
    const appointments = await p.innerText(".public-appointments");
    ok(appointments.includes("Kulanka sannadlaha") && appointments.includes("Hoolka"), "upcoming appointment missing");
    ok(!appointments.includes("Kulankii hore"), "past appointment shown as upcoming");
    await p.ctx.close();
  });
  await T("PUBLIC  manual EVC shows recipient and submits reference for review", async () => {
    const d = baseDocs(); d["pub/summary"] = { ...d["pub/summary"], pay: { ...d["pub/summary"].pay, wallets: ["EVC Plus"], manualWallets: { "EVC Plus": { on: true, account: "0615001234" } } } };
    const p = await open("/dadweyne/", { docs: d, fn: { manualClaim: { result: { ok: true, pending: true, ref: "M1" } } } }); await p.click('[role="tab"][data-public-view="payment"]'); await p.waitForSelector("#df");
    await p.selectOption("#df [name=walletProvider]", "EVC Plus"); await p.selectOption("#df [name=paymentMode]", "manual");
    ok((await p.innerText("#df")).includes("0615001234"), "manual recipient number missing"); ok(await p.$('#df [name=txnId][required]'), "reference is not required");
    await p.selectOption("#df [name=category]", "Deeq"); await p.fill("#df [name=amount]", "5"); await p.fill("#df [name=phone]", "0615123456"); await p.fill("#df [name=txnId]", "EVC-REF-55"); await submit(p, "#df");
    await p.waitForFunction(() => document.querySelector("#dmsg").textContent.length > 0); const c = await FB(p, () => window.__FB.calls);
    ok(c.some((x) => x.name === "manualClaim" && x.data.walletProvider === "EVC Plus" && x.data.txnId === "EVC-REF-55"), "manual reference was not submitted"); ok(/Maamuluhu wuxuu xaqiijin doonaa/.test(await p.innerText("#dmsg")), "manual payment was reported as immediately paid"); await p.ctx.close();
  });
  await T("PUBLIC  live payment update refreshes recipient and preserves form data", async () => {
    const d = baseDocs(), pay = { ...d["pub/summary"].pay, wallets: [], manualWallets: { "EVC Plus": { on: true, account: "0615000001" } }, updatedAt: "2026-12-01T10:00:00.000Z" };
    d["pub/summary"] = { ...d["pub/summary"], pay };
    const p = await open("/dadweyne/", { docs: d }); await p.click('[role="tab"][data-public-view="payment"]'); await p.waitForSelector("#df");
    await p.fill("#df [name=amount]", "9"); await p.selectOption("#df [name=walletProvider]", "EVC Plus"); await p.fill("#df [name=phone]", "0615123456"); await p.fill("#df [name=txnId]", "REF-LIVE-1");
    await FB(p, () => { const s = window.__FB.docs.get("pub/summary"); s.pay.manualWallets["EVC Plus"].account = "0615009999"; s.pay.updatedAt = "2026-12-03T11:00:00.000Z"; window.__FB.docs.set("pub/summary", s); window.__FB.refresh(); });
    await p.waitForFunction(() => document.querySelector("#df")?.innerText.includes("0615009999"));
    ok(await p.inputValue("#df [name=amount]") === "9" && await p.inputValue("#df [name=phone]") === "0615123456" && await p.inputValue("#df [name=txnId]") === "REF-LIVE-1", "payment update discarded entered form data");
    ok((await text(p)).includes("Maamulka ayaa cusboonaysiiyay hababka lacag-bixinta"), "no payment update notice shown"); await p.ctx.close();
  });
  await T("PUBLIC  shows donate error message", async () => { const p = await open("/dadweyne/", { fn: { donate: { error: "Lacagta lama dhammaystirin" } } }); await p.click('[role="tab"][data-public-view="payment"]'); await p.waitForSelector("#df"); await p.selectOption("#df [name=category]", "Qaaraan"); await p.fill("#df [name=amount]", "5"); await p.selectOption("#df [name=walletProvider]", "EVC Plus"); await p.fill("#df [name=phone]", "0615123456"); await submit(p, "#df"); await p.waitForFunction(() => document.querySelector("#dmsg").textContent.length > 0); ok(/lama dhammaystirin/.test(await p.innerText("#dmsg"))); await p.ctx.close(); });
  await T("PUBLIC  no summary published yet: no crash", async () => { const d = baseDocs(); delete d["pub/summary"]; const p = await open("/dadweyne/", { docs: d }); await settle(p); ok(!p.errs.length, p.errs.join("|")); ok(!(await text(p)).includes("undefined"), "shows 'undefined'"); await p.ctx.close(); });
  await T("PUBLIC  setup banner when config.js has placeholders", async () => { const p = await open("/dadweyne/", { realConfig: "placeholder" }); await settle(p); ok(/Dejinta Firebase/.test(await text(p)), "no banner"); await p.ctx.close(); });

  // ================= MEMBERS PAGE =================
  await T("XUBIN   signed out shows login, no errors", async () => { const p = await open("/xubin/"); await p.waitForSelector("#af"); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("XUBIN   forgot password sends an email reset link", async () => {
    const p = await open("/xubin/");
    await p.waitForSelector("#af");
    await p.click('[data-act="forgot-password"]');
    await p.fill("#password-reset-form [name=identity]", "member@example.com");
    await submit(p, "#password-reset-form");
    await p.waitForFunction(() => document.querySelector("#password-reset-message")?.textContent.includes("Haddii email-ku"));
    await p.evaluate(() => { window.__RESET_ERROR = "auth/user-not-found"; });
    await p.fill("#password-reset-form [name=identity]", "unknown@example.com");
    await submit(p, "#password-reset-form");
    await p.waitForFunction(() => document.querySelector("#password-reset-message")?.textContent.includes("Haddii email-ku"));
    const calls = await FB(p, () => window.__FB.calls.filter((call) => call.name === "sendPasswordResetEmail"));
    ok(calls.length === 2 && calls[0].email === "member@example.com" && calls[1].email === "unknown@example.com", "email reset requests were not sent");
    ok(!(await p.innerText("#password-reset-message")).includes("unknown@example.com"), "reset response exposed whether an account exists");
    await p.ctx.close();
  });
  await T("XUBIN   forgot password explains phone-account recovery", async () => {
    const p = await open("/xubin/");
    await p.waitForSelector("#af");
    await p.click('[data-act="forgot-password"]');
    await p.fill("#password-reset-form [name=identity]", "0615111111");
    await submit(p, "#password-reset-form");
    await p.waitForFunction(() => document.querySelector("#password-reset-message")?.textContent.includes("La xiriir maamulaha"));
    const calls = await FB(p, () => window.__FB.calls.filter((call) => call.name === "sendPasswordResetEmail"));
    ok(calls.length === 0, "phone reset incorrectly requested an email");
    await p.fill("#password-reset-form [name=identity]", "252615111111@phone.iskaashato.app");
    await submit(p, "#password-reset-form");
    await p.waitForFunction(() => document.querySelector("#password-reset-message")?.textContent.includes("maamulaha"));
    ok((await FB(p, () => window.__FB.calls.filter((call) => call.name === "sendPasswordResetEmail"))).length === 0, "phone pseudo-email incorrectly requested an email");
    await p.click('[data-act="reset-back"]');
    ok(await p.$("#af"), "forgot-password screen did not return to login");
    await p.ctx.close();
  });
  await T("ADMIN   forgot password explains phone-account recovery", async () => {
    const p = await open("/admin/");
    await p.waitForSelector("#af");
    await p.click('[data-act="forgot-password"]');
    await p.fill("#password-reset-form [name=identity]", "0615111111");
    await submit(p, "#password-reset-form");
    await p.waitForFunction(() => document.querySelector("#password-reset-message")?.textContent.includes("maamule kale"));
    await p.ctx.close();
  });
  await T("XUBIN   landing signup link opens the registration form", async () => { const p = await open("/xubin/?register=1"); await p.waitForSelector("#af"); ok(await p.$("#af [name=name]"), "registration name field missing"); ok(await p.$("#af [name=identity]"), "phone signup field missing"); await p.ctx.close(); });
  await T("XUBIN   signup saves the chosen app language and applies RTL", async () => {
    const p = await open("/xubin/?register=1");
    await p.waitForSelector("#af [name=language]");
    ok(await p.$$eval("#af [name=language] option", (options) => options.map((option) => option.value).join(",") === "so,en,ar"), "supported language choices are missing");
    await p.selectOption("#af [name=language]", "ar");
    ok(await p.evaluate(() => document.documentElement.lang === "ar" && document.documentElement.dir === "rtl"), "Arabic selection did not set document language and direction");
    ok((await p.$eval("#af [name=name]", (input) => input.parentElement.textContent.trim())).includes("اسمك"), "Arabic signup labels were not translated");
    await p.fill("#af [name=name]", "Amina");
    await p.fill("#af [name=identity]", "0615111222");
    await p.fill("#af [name=pw]", "secret123");
    await submit(p, "#af");
    await p.waitForFunction(() => window.__FB.docs.get(`users/${window.__FB.cur.uid}`)?.language === "ar");
    ok(await p.evaluate(() => document.documentElement.lang === "ar" && document.documentElement.dir === "rtl"), "saved language was not applied after registration");
    await p.ctx.close();
  });
  await T("XUBIN   changing language persists to the user's profile", async () => {
    const docs = baseDocs(), p = await open("/xubin/", { docs, signedIn: as("uT", docs["users/uT"].email) });
    await p.waitForSelector("[data-language]");
    await p.selectOption("select[data-language]", "en");
    await p.waitForFunction(() => window.__FB.docs.get("users/uT")?.language === "en");
    ok(await p.evaluate(() => document.documentElement.lang === "en" && document.documentElement.dir === "ltr"), "language change did not update document locale");
    await p.ctx.close();
  });
  await T("XUBIN   wrong password shows error", async () => { const p = await open("/xubin/", { accounts: [phoneAcc("0615111111", "secret123")] }); await p.waitForSelector("#af"); await p.fill("[name=identity]", "0615111111"); await p.fill("[name=pw]", "bad"); await submit(p, "#af"); await p.waitForFunction(() => document.querySelector("#ae").textContent); ok(/khalad/.test(await p.innerText("#ae"))); await p.ctx.close(); });
  await T("XUBIN   existing email account can sign in when new accounts use phone", async () => {
    const d = baseDocs(), email = "xubin@example.com";
    d["publicConfig/membership"] = { authMode: "phone" };
    d["users/uEmail"] = { name: "Xubin Email", role: "member" };
    const p = await open("/xubin/", { docs: d, accounts: [{ uid: "uEmail", email, pw: "secret123" }] });
    await p.waitForSelector("#af");
    ok(await p.$eval("[name=identity]", (el) => el.type === "text"), "existing account login input does not accept email");
    await p.fill("[name=identity]", email); await p.fill("[name=pw]", "secret123"); await submit(p, "#af");
    await p.waitForSelector(".bar");
    ok((await text(p)).includes("Xubin Email"), "existing email account did not reach the members page");
    await p.ctx.close();
    const phone = "0615111111", account = phoneAcc(phone, "secret123"), d2 = baseDocs();
    d2["publicConfig/membership"] = { authMode: "email" };
    d2[`users/${account.uid}`] = { name: "Xubin Taleefan", role: "member" };
    const p2 = await open("/xubin/", { docs: d2, accounts: [account] });
    await p2.waitForSelector("#af"); await p2.fill("[name=identity]", phone); await p2.fill("[name=pw]", "secret123"); await submit(p2, "#af");
    await p2.waitForSelector(".bar");
    ok((await text(p2)).includes("Xubin Taleefan"), "existing phone account did not reach the members page");
    await p2.ctx.close();
  });
  await T("XUBIN   sign-up creates pending profile", async () => { const p = await open("/xubin/"); await p.waitForSelector("#af"); await p.click("[data-act=sw]"); await p.fill("[name=name]", "Axmed Cali"); await p.fill("[name=identity]", "0615999999"); await p.fill("[name=pw]", "password123"); await submit(p, "#af"); await settle(p); const u = await FB(p, () => [...window.__FB.docs.entries()].filter(([k]) => k.startsWith("users/u") && k.endsWith("x"))); ok(u.length === 1 && u[0][1].role === "pending" && u[0][1].name === "Axmed Cali", "profile not created"); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("XUBIN   registration is not shown as awaiting admin until Firestore confirms delivery", async () => {
    const p = await open("/xubin/?register=1");
    await p.waitForSelector("#af");
    await p.fill("[name=name]", "Amina Pending");
    await p.fill("[name=identity]", "0615999998");
    await p.fill("[name=pw]", "password123");
    await p.evaluate(() => { window.__SETDOC_DELAY = 1800; });
    await submit(p, "#af");
    await p.waitForFunction(() => document.querySelector("#app h1")?.textContent.includes("Codsiga weli lama gaarsiin maamulka"));
    ok((await text(p)).includes("Maamulka ma arki karo") || (await text(p)).includes("maamulka ma arki karo"), "unsent profile did not explain why admin cannot see it");
    await p.waitForFunction(() => document.querySelector("#app h1")?.textContent.includes("Waa la sugayaa"));
    ok((await FB(p, () => window.__FB.docs.get(`users/${window.__FB.cur.uid}`)?.role)) === "pending", "server-confirmed registration profile is missing");
    await p.ctx.close();
  });
  await T("XUBIN   duplicate sign-up does not reveal registered number", async () => { const p = await open("/xubin/", { accounts: [phoneAcc("0615111111", "secret123")] }); await p.waitForSelector("#af"); await p.click("[data-act=sw]"); await p.fill("[name=name]", "X"); await p.fill("[name=identity]", "0615111111"); await p.fill("[name=pw]", "password123"); await submit(p, "#af"); await p.waitForFunction(() => document.querySelector("#ae").textContent); ok(!/horay ayaa loo diiwaangeliyay/.test(await p.innerText("#ae")), "leaks that the number is registered"); await p.ctx.close(); });
  await T("XUBIN   account without profile can be completed", async () => { const d = baseDocs(); const em = phoneEmail("252615444444"); const p = await open("/xubin/", { docs: d, signedIn: as("uZ", em) }); await settle(p); ok(await p.$("#rcf"), "stuck: no way to finish the account"); await p.fill("#rcf [name=name]", "Qof Cusub"); await submit(p, "#rcf"); await settle(p); ok((await FB(p, () => window.__FB.docs.get("users/uZ")?.role)) === "pending", "profile not saved"); await p.ctx.close(); });
  await T("XUBIN   treasurer: home + every tab loads without errors", async () => { const p = await open("/xubin/", { signedIn: as("uT", phoneEmail("252615111111")) }); await p.waitForSelector(".bar"); const tabs = await p.$$eval("[data-tab]", (b) => b.map((x) => x.dataset.tab)); ok(tabs.length >= 5, "tabs: " + tabs); await shot(p, "2-xubin-guud"); for (const t of tabs) { await p.click(`[data-tab=${t}]`); await settle(p); if (t === "mem" || t === "feed") await shot(p, "2-xubin-" + t); ok((await p.innerText("main")).length > 10, "tab empty: " + t); } ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("XUBIN   approved members can chat, send messages, and remove their own", async () => {
    const d = baseDocs();
    d["memberChat/own-old"] = { uid: "uV", name: "Viewer", text: "Salaan xubnaha", createdAt: { __t: Date.now() - 1000 } };
    d["memberChat/other"] = { uid: "uA", name: "Admin", text: "Ku soo dhawaada kooxda", createdAt: { __t: Date.now() } };
    const p = await open("/xubin/", { docs: d, signedIn: as("uV", phoneEmail("252615222222")), fn: { sendMemberChat: { delay: 700 } } });
    await p.waitForSelector('[data-tab="chat"]'); await p.click('[data-tab="chat"]'); await p.waitForSelector(".member-chat-message");
    ok(await p.innerText(".top-user-name") === "Viewer", "signed-in member name is missing from the header");
    const before = await text(p);
    ok(before.includes("Salaan xubnaha") && before.includes("Ku soo dhawaada kooxda"), "shared room did not show group messages");
    ok(!(await p.$('[data-chat-delete="other"]')), "member can moderate another member's message");
    ok(await p.$(".member-chat-field #chat-input") && await p.$('[data-chat-record][aria-label="Duub cod"]') && await p.$('label[for="chat-file"]') && await p.$('label[for="chat-image"]'), "WhatsApp-style composer controls are missing");
    await p.click("[data-chat-emoji-toggle]");
    await p.click('[data-chat-emoji="🙂"]');
    ok(await p.inputValue("#chat-input") === "🙂" && await p.$(".member-chat-send"), "emoji picker did not insert an emoji or switch to send");
    await p.click('[data-chat-delete="own-old"]');
    await p.waitForFunction(() => document.querySelector('[data-chat-delete="own-old"]') === null && document.querySelector(".member-chat-message.deleted"));
    await p.fill("#chat-input", "Salaan qof walba");
    await p.evaluate(() => document.querySelector("#chat-form").requestSubmit());
    await p.waitForSelector('.member-chat-message[data-chat-pending="sending"]');
    ok(await p.inputValue("#chat-input") === "", "composer did not clear immediately while the message was sending");
    await p.waitForFunction(() => document.querySelector("#chat-list").innerText.includes("Salaan qof walba") && document.querySelector("#chat-input")?.value === "" && !document.querySelector("[data-chat-pending]"));
    ok(await p.inputValue("#chat-input") === "", "sent message remained in the composer");
    const sent = await FB(p, () => [...window.__FB.docs.entries()].find(([path, message]) => path.startsWith("memberChat/") && message.text === "Salaan qof walba"));
    ok(sent && sent[1].uid === "uV" && sent[1].name === "Viewer", "message did not use the authenticated member identity");
    await p.evaluate(() => { window.__FN.sendMemberChat = { error: "Fariinta lama dirin" }; });
    await p.fill("#chat-input", "Fariin fashilantay");
    await p.evaluate(() => document.querySelector("#chat-form").requestSubmit());
    await p.waitForFunction(() => document.querySelector("#chat-input")?.value === "Fariin fashilantay" && !document.querySelector("[data-chat-pending]"));
    const request = await FB(p, () => window.__FB.calls.find((item) => item.name === "sendMemberChat"));
    ok(request && request.data.text === "Salaan qof walba" && /^[A-Za-z0-9_-]{1,128}$/.test(request.data.id) && request.data.attachment === null && !("uid" in request.data), "client did not send a generated message ID or sent identity fields");
    ok(!p.errs.length, p.errs.join("|")); await p.ctx.close();
  });
  await T("XUBIN   PDF attachment uploads privately and renders in group chat", async () => {
    const p = await open("/xubin/", { signedIn: as("uV", phoneEmail("252615222222")) });
    await p.click('[data-tab="chat"]');
    await p.setInputFiles("#chat-file", { name: "nooca-aan-la-ogolayn.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await p.waitForFunction(() => document.querySelector('[role="alert"]')?.textContent.includes("Nooca faylka lama oggola"));
    await p.setInputFiles("#chat-file", { name: "aad-u-weyn.png", mimeType: "image/png", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
    await p.waitForFunction(() => document.querySelector('[role="alert"]')?.textContent.includes("10 MB"));
    await p.fill("#chat-input", "Dukumiintiga kulanka");
    await p.setInputFiles("#chat-file", { name: "kulanka.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") });
    await p.waitForSelector(".member-chat-pending");
    await submit(p, "#chat-form");
    await p.waitForFunction(() => document.querySelector(".member-chat-attachment.pdf")?.innerText.includes("kulanka.pdf"));
    const request = await FB(p, () => window.__FB.calls.find((item) => item.name === "sendMemberChat"));
    ok(request?.data.attachment?.path === `memberChat/uV/${request.data.id}`, "message did not reference its authenticated private upload");
    ok(await p.$('.member-chat-attachment.pdf[download="kulanka.pdf"]'), "uploaded PDF was not rendered as a download");
    ok(!p.errs.length, p.errs.join("|")); await p.ctx.close();
  });
  await T("XUBIN   recording controls pause, cancel, and directly send audio", async () => {
    const p = await open("/xubin/", { signedIn: as("uV", phoneEmail("252615222222")) });
    await p.ctx.grantPermissions(["microphone"]);
    await p.click('[data-tab="chat"]');
    await p.setInputFiles("#chat-image", { name: "sawir.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=", "base64") });
    await p.waitForSelector(".member-chat-pending");
    await submit(p, "#chat-form");
    await p.waitForSelector(".member-chat-attachment.image img[alt='sawir.png']");
    await p.setInputFiles("#chat-file", { name: "cod.wav", mimeType: "audio/wav", buffer: testWav(181) });
    await p.waitForFunction(() => document.querySelector('[role="alert"]')?.textContent.includes("3 daqiiqo"));
    await p.setInputFiles("#chat-file", { name: "cod-gaaban.wav", mimeType: "audio/wav", buffer: testWav() });
    await p.waitForSelector(".member-chat-pending");
    await p.waitForTimeout(1700);
    await submit(p, "#chat-form");
    await p.waitForFunction(() => document.querySelectorAll(".member-chat-attachment.audio audio").length === 1);
    await p.waitForTimeout(1700);
    await p.click("[data-chat-record]");
    await p.waitForSelector(".member-chat-recording-bar");
    ok(await p.$$eval("#chat-recording-waveform i", (bars) => bars.length === 28), "live waveform bars were not rendered");
    await p.waitForFunction(() => document.querySelector("#chat-recording-timer")?.textContent === "00:01");
    await p.click("[data-chat-record-pause]");
    await p.waitForFunction(() => document.querySelector(".member-chat-recording-bar")?.dataset.recordingState === "paused");
    const pausedAt = await p.textContent("#chat-recording-timer");
    await p.waitForTimeout(400);
    ok(await p.textContent("#chat-recording-timer") === pausedAt, "recording timer advanced while paused");
    await p.click("[data-chat-record-pause]");
    await p.waitForFunction(() => document.querySelector(".member-chat-recording-bar")?.dataset.recordingState === "recording");
    await p.click("[data-chat-record-cancel]");
    await p.waitForFunction(() => !document.querySelector(".member-chat-recording-bar") && !document.querySelector(".member-chat-pending"));
    ok(await p.$$eval(".member-chat-attachment.audio audio", (players) => players.length) === 1, "cancel sent the discarded recording");
    await p.waitForTimeout(1700);
    await p.click("[data-chat-record]");
    await p.waitForSelector(".member-chat-recording-bar");
    await p.waitForTimeout(500);
    await p.click("[data-chat-record-pause]");
    await p.waitForFunction(() => document.querySelector(".member-chat-recording-bar")?.dataset.recordingState === "paused");
    await p.click("[data-chat-record-send]");
    await p.waitForFunction(() => document.querySelectorAll(".member-chat-attachment.audio audio").length === 2);
    await p.waitForTimeout(1700);
    await p.evaluate(() => {
      Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15" });
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async () => ({ getTracks: () => [{ stop() {} }] }) });
      window.MediaRecorder = class {
        static isTypeSupported(type) { return type.startsWith("audio/mp4"); }
        constructor(stream, options) { this.stream = stream; this.mimeType = options?.mimeType || "audio/mp4"; this.state = "inactive"; }
        start() { this.state = "recording"; }
        stop() { this.state = "inactive"; setTimeout(() => { this.ondataavailable?.({ data: new Blob(["mp4 test audio"], { type: this.mimeType }) }); this.onstop?.(); }, 0); }
        pause() { this.state = "paused"; }
        resume() { this.state = "recording"; }
      };
      window.AudioContext = class {
        state = "running";
        createAnalyser() { return { fftSize: 0, frequencyBinCount: 64, getByteFrequencyData(values) { values.fill(50); } }; }
        createMediaStreamSource() { return { connect() {} }; }
        close() { this.state = "closed"; return Promise.resolve(); }
      };
      window.__CHAT_UPLOAD_FAIL = true;
    });
    await p.click("[data-chat-record]");
    await p.waitForSelector(".member-chat-recording-bar");
    await p.click("[data-chat-record-send]");
    await p.waitForFunction(() => document.querySelector(".member-chat-pending")?.textContent.includes(".mp4") && document.querySelector('[role="alert"]')?.textContent.includes("server-ka"));
    const failedCalls = await FB(p, () => window.__FB.calls.map((call) => call.name));
    ok(!failedCalls.includes("discardMemberChatAttachment"), "failed upload attempted to clean up a file that never reached the server");
    await p.evaluate(() => { window.__CHAT_UPLOAD_FAIL = false; });
    await p.waitForTimeout(1700);
    await submit(p, "#chat-form");
    await p.waitForFunction(() => document.querySelectorAll(".member-chat-attachment.audio audio").length === 3);
    const mp4 = await FB(p, () => Object.values(window.__CHAT_UPLOAD_META).find((item) => item.contentType === "audio/mp4"));
    ok(mp4 && mp4.name.endsWith(".mp4"), "iOS-style recording was not uploaded as MP4");
    await p.evaluate(() => {
      Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36" });
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        configurable: true,
        value: async () => { const error = new Error("Permission denied"); error.name = "NotAllowedError"; throw error; },
      });
    });
    await p.click("[data-chat-record]");
    await p.waitForSelector('[role="alert"] [data-chat-audio-fallback]');
    const androidPermissionHelp = await p.innerText('[role="alert"]');
    ok(androidPermissionHelp.includes("Settings > Apps > Iskudan") && androidPermissionHelp.includes("Site settings") && androidPermissionHelp.includes("APK-ga") && await p.$('#chat-audio-capture[capture="user"]'), "Android microphone denial did not distinguish PWA site permission from missing native APK support");
    await p.click("[data-chat-audio-fallback]");
    await p.setInputFiles("#chat-audio-capture", { name: "cod-taleefan.wav", mimeType: "audio/wav", buffer: testWav() });
    await p.waitForSelector(".member-chat-pending");
    await p.waitForTimeout(1700);
    await submit(p, "#chat-form");
    await p.waitForFunction(() => document.querySelectorAll(".member-chat-attachment.audio audio").length === 4);
    const uploads = await FB(p, () => [...window.__FB.docs.entries()].filter(([path, message]) => path.startsWith("memberChat/") && message.attachment).map(([, message]) => message.attachment.kind));
    ok(uploads.includes("image") && uploads.includes("audio"), "image/audio metadata did not reach the saved messages");
    const unexpectedErrors = p.errs.filter((error) => !error.includes("503 (Service Unavailable)"));
    ok(!unexpectedErrors.length, unexpectedErrors.join("|")); await p.ctx.close();
  });
  await T("XUBIN   chat history is paginated and long messages remain contained", async () => {
    const d = baseDocs();
    for (let i = 0; i < 55; i++) d[`memberChat/m${i}`] = { uid: "uA", name: "Admin", text: `Fariin ${i}`, createdAt: { __t: Date.now() - i * 1000 } };
    const p = await open("/xubin/", { docs: d, signedIn: as("uV", phoneEmail("252615222222")) });
    await p.click('[data-tab="chat"]'); await p.waitForSelector(".member-chat-message");
    ok(await p.$$eval(".member-chat-message", (messages) => messages.length) === 50, "chat loaded more than one page initially");
    await p.click("[data-chat-older]"); await p.waitForFunction(() => document.querySelectorAll(".member-chat-message").length === 55);
    ok((await text(p)).includes("Fariin 54"), "older messages did not load");
    await p.ctx.close();
  });
  await T("XUBIN   member family groups start collapsed and remain searchable", async () => {
    const d = baseDocs();
    for (let i = 0; i < 24; i++) d[`members/m${i + 3}`] = { name: `Xubin ${i}`, family: `Qoys ${i}` };
    const p = await open("/xubin/", { docs: d, signedIn: as("uV", phoneEmail("252615222222")) });
    await p.click('[data-tab="mem"]'); await p.waitForSelector(".member-family-group");
    const collapsed = await p.$$eval(".member-family-group", (groups) => groups.every((group) => !group.open));
    ok(collapsed, "member details expanded by default");
    await p.fill("#member-q", "Qoys 12");
    ok(await p.$$eval(".member-family-group", (groups) => groups.length) === 1, "member search did not filter family groups");
    await p.click(".member-family-group summary");
    ok((await text(p)).includes("Xubin 12"), "matching member was not visible");
    ok(!p.errs.length, p.errs.join(" | ")); await p.ctx.close();
  });
  await T("XUBIN   wallet payment offers categories when settings are empty", async () => { const d = baseDocs(); d["settings/main"] = { ...cfg, pay: { on: true, public: false, categories: [] } }; const p = await open("/xubin/", { docs: d, signedIn: as("uT", phoneEmail("252615111111")) }); await p.waitForSelector('[data-go="pay"]'); await p.click('[data-go="pay"]'); await p.waitForSelector("#wf [name=category]"); const options = await p.$$eval("#wf [name=category] option", (o) => o.map((x) => x.value)); ok(options.includes("Qaaraan") && options.includes("Lacag iskaashato") && options.includes("Maalgelin"), "member payment categories unavailable"); await p.ctx.close(); });
  await T("XUBIN   manual payment displays account and submits member reference", async () => {
    const d = baseDocs(); d["settings/main"] = { ...cfg, pay: { on: true, public: false, wallets: [], categories: ["Qaaraan"], manualWallets: { "EVC Plus": { on: true, account: "0615001234" } } } };
    const p = await open("/xubin/", { docs: d, signedIn: as("uT", phoneEmail("252615111111")), fn: { manualClaim: { result: { ok: true, pending: true, ref: "M2" } } } });
    await p.waitForSelector('[data-go="pay"]'); await p.click('[data-go="pay"]'); await p.waitForSelector("#wf"); await p.selectOption("#wf [name=walletProvider]", "EVC Plus"); ok((await p.innerText("#wf")).includes("0615001234"), "member cannot see configured recipient");
    await p.fill("#wf [name=amount]", "20"); await p.fill("#wf [name=phone]", "0615123456"); await p.fill("#wf [name=txnId]", "MEM-REF-55"); await submit(p, "#wf"); await settle(p);
    const calls = await FB(p, () => window.__FB.calls); ok(calls.some((x) => x.name === "manualClaim" && x.data.walletProvider === "EVC Plus" && x.data.txnId === "MEM-REF-55"), "member manual claim was not submitted"); ok((await text(p)).includes("maamuluhu wuxuu xaqiijin doonaa") || (await text(p)).includes("Maamuluhu wuxuu xaqiijin doonaa"), "member was told the payment was immediately confirmed"); await p.ctx.close();
  });
  await T("XUBIN   live payment update refreshes recipient and preserves form data", async () => {
    const d = baseDocs(); d["settings/main"] = { ...cfg, pay: { on: true, public: false, wallets: [], categories: ["Qaaraan"], manualWallets: { "EVC Plus": { on: true, account: "0615000001" } }, updatedAt: "2026-12-01T10:00:00.000Z" } };
    const p = await open("/xubin/", { docs: d, signedIn: as("uT", phoneEmail("252615111111")) }); await p.waitForSelector('[data-go="pay"]'); await p.click('[data-go="pay"]'); await p.waitForSelector("#wf");
    await p.fill("#wf [name=amount]", "9"); await p.selectOption("#wf [name=walletProvider]", "EVC Plus"); await p.fill("#wf [name=phone]", "0615123456"); await p.fill("#wf [name=txnId]", "MEM-LIVE-1");
    await FB(p, () => { const s = window.__FB.docs.get("settings/main"); s.pay.manualWallets["EVC Plus"].account = "0615009999"; s.pay.updatedAt = "2026-12-03T11:00:00.000Z"; window.__FB.docs.set("settings/main", s); window.__FB.refresh(); });
    await settle(p); ok(!p.errs.length, "member payment refresh caused JS errors: " + p.errs.join(" | "));
    const formState = await FB(p, () => ({ manual: document.querySelector("#wf").dataset.manual, notice: document.querySelector("main > .note")?.textContent || "", revision: window.__FB.docs.get("settings/main").pay.updatedAt }));
    ok(formState.manual.includes("0615009999"), `member refresh: manual=${formState.manual}; revision=${formState.revision}; notice=${formState.notice}`);
    const entered = await Promise.all(["amount", "phone", "txnId"].map((n) => p.inputValue(`#wf [name=${n}]`)));
    ok(entered.join("|") === "9|0615123456|MEM-LIVE-1", "member update lost form data: " + entered.join("|"));
    ok((await text(p)).includes("Maamulka ayaa cusboonaysiiyay dejinta lacag-bixinta"), "no member payment update notice shown"); await p.ctx.close();
  });
  await T("XUBIN   treasurer adds member income with collection location", async () => { const p = await open("/xubin/", { signedIn: as("uT", phoneEmail("252615111111")) }); await p.waitForSelector(".bar"); await p.click("[data-tab=add]"); await p.waitForSelector("#tf"); await p.fill("#tf [name=amt]", "12.5"); await p.selectOption("#tf [name=party]", "m2"); await p.fill("#tf [name=location]", "Xafiiska iskaashatada"); await submit(p, "#tf"); await settle(p); const e = await FB(p, () => [...window.__FB.docs.entries()].find(([k, v]) => k.startsWith("tx/a"))); ok(e, "tx not saved"); const exp = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Mogadishu" }); ok(e[1].amt === 12.5 && e[1].party === "m2" && e[1].by === "uT" && e[1].date === exp && e[1].location === "Xafiiska iskaashatada", JSON.stringify(e[1])); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("XUBIN   role capabilities combine and collector records public payer", async () => { const p = await open("/xubin/", { signedIn: as("uC", phoneEmail("252615444444")) }); await p.waitForSelector(".bar"); ok(await p.$("[data-tab=add]"), "collector capability missing from multi-role account"); ok(/Daawade[\s\S]*Qabaha lacagta/.test(await p.innerText("main")) || (await p.innerText("main")).includes("Daawade · "), "multiple roles not displayed: " + (await p.innerText("main")).slice(0, 120).replace(/\n/g, " | ")); ok(await p.$('[data-go="receive"]'), "collector home button missing"); ok(!(await p.$('[data-go="pay"]')), "collector-only account was shown a payer button"); await p.click('[data-go="receive"]'); await p.waitForSelector("#tf"); await p.fill("#tf [name=amt]", "4"); await p.selectOption("#tf [name=party]", "public"); await p.fill("#tf [name=donor]", "Aamina"); await p.selectOption("#tf [name=cat]", { label: "Lacag iskaashato" }); await p.fill("#tf [name=location]", "Suuqa"); await submit(p, "#tf"); await settle(p); const e = await FB(p, () => [...window.__FB.docs.entries()].find(([k, v]) => k.startsWith("tx/a") && v.donor === "Aamina")); ok(e && e[1].party === "public" && e[1].cat === "Lacag iskaashato" && e[1].location === "Suuqa", "collector did not record public payer/category/location"); ok(!(await p.$("[data-mode=out]")), "viewer/collector unexpectedly received expense access"); ok(await p.$("[data-mode=wallet]"), "collector capability missing wallet collection option"); await p.click("[data-mode=wallet]"); await p.waitForSelector("#wf"); ok(await p.$("#wf [name=memberId][required]") && await p.$("#wf [name=location]"), "wallet collection does not identify member/location"); await p.ctx.close(); });
  await T("XUBIN   all 7 report types render", async () => { const p = await open("/xubin/", { signedIn: as("uT", phoneEmail("252615111111")) }); await p.waitForSelector(".bar"); await p.click("[data-tab=rep]"); await p.waitForSelector("#rf"); const ks = await p.$$eval("#rf [name=k] option", (o) => o.map((x) => x.value)); for (const k of ks) { await p.selectOption("#rf [name=k]", k); await submit(p, "#rf"); await settle(p); ok((await p.innerText("main")).length > 40, "report empty: " + k); } ok(ks.length >= 7, "only " + ks.length); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("XUBIN   viewer cannot see phone numbers or add entries", async () => { const p = await open("/xubin/", { signedIn: as("uV", phoneEmail("252615222222")) }); await p.waitForSelector(".bar"); ok(!(await p.$("[data-tab=add]")), "viewer has Add tab"); for (const t of await p.$$eval("[data-tab]", (b) => b.map((x) => x.dataset.tab))) { await p.click(`[data-tab=${t}]`); await settle(p); } ok(!(await text(p)).includes("0615123456"), "phone number visible"); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("XUBIN   every approved member can see the dues report", async () => { const p = await open("/xubin/", { signedIn: as("uV", phoneEmail("252615222222")) }); await p.waitForSelector(".bar"); await p.click("[data-tab=mem]"); const groups = p.locator(".member-family-group summary"); for (let i = 0; i < await groups.count(); i++) await groups.nth(i).click(); const t = await text(p); ok(t.includes("Warbixinta lacag-bixinta xubnaha") && t.includes("Cabdi") && t.includes("Hodan") && t.includes("Bixiyay") && t.includes("Aan bixin"), "member contribution report is incomplete"); ok(!t.includes("0615123456"), "phone number leaked with the report"); await p.ctx.close(); });
  await T("XUBIN   member and general notice channels show unread notices", async () => { const d = baseDocs(); d["memberNotices/n1"] = { title: "Xubnaha", body: "Fariin gaar ah", createdBy: "Admin" }; d["publicNotices/n2"] = { title: "Guud", body: "Fariin guud", createdBy: "Admin" }; const p = await open("/xubin/", { docs: d, signedIn: as("uV", phoneEmail("252615222222")) }); await p.waitForSelector(".notice-dot"); await p.click("[data-act=notices]"); const t = await text(p); ok(t.includes("Xubnaha") && t.includes("Fariin gaar ah") && t.includes("Guud") && t.includes("Fariin guud"), "notice channels missing"); ok(!!(await p.$(".notice-dot")), "opening the bell must not silently mark everything read"); await p.click("[data-act=readall][data-ch=bell]"); await settle(p); ok(!(await p.$(".notice-dot")), "mark all as read did not clear the badge"); await p.ctx.close(); });
  await T("XUBIN   pending user sees waiting screen, no data", async () => { const p = await open("/xubin/", { signedIn: as("uP", phoneEmail("252615333333")) }); await settle(p); ok(!(await p.$(".bar")), "pending user got the app"); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("XUBIN   rejected registration sees a rejection notice without app access", async () => {
    const d = baseDocs();
    d["users/uP"] = { ...d["users/uP"], role: "member", roles: ["member"], accountStatus: "removed", applicationStatus: "rejected" };
    const p = await open("/xubin/", { docs: d, signedIn: as("uP", phoneEmail("252615333333")) });
    await settle(p);
    ok((await text(p)).includes("Codsiga waa la diiday") && !(await p.$(".bar")), "rejected account was not blocked with a clear message");
    ok(!p.errs.length, p.errs.join("|"));
    await p.ctx.close();
  });
  await T("XUBIN   admin stays signed in when opening the members page", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") });
    await p.waitForSelector(".top-user-name");
    await p.goto(new URL("/xubin/", base).href);
    await p.waitForSelector(".top-user-name");
    ok(await p.innerText(".top-user-name") === "Admin", "admin profile was not retained on the members page");
    ok(!(await p.$("#af")), "members page unexpectedly signed admin out");
    await p.ctx.close();
  });
  await T("XUBIN   Android bottom navigation respects safe area and shortcut cards fit", async () => {
    const p = await open("/xubin/", { signedIn: as("uA", "admin@x.com") });
    await p.waitForSelector(".bar");
    await p.setViewportSize({ width: 360, height: 800 });
    const layout = await p.evaluate(() => {
      const nav = document.querySelector(".bar");
      const items = [...document.querySelectorAll(".qa-i")].map((item) => {
        const label = item.querySelector("span");
        return { right: item.getBoundingClientRect().right, labelWidth: label.clientWidth, labelScroll: label.scrollWidth };
      });
      return {
        width: document.documentElement.clientWidth,
        pageWidth: document.documentElement.scrollWidth,
        bottomPadding: parseFloat(getComputedStyle(nav).paddingBottom),
        items,
      };
    });
    ok(layout.pageWidth <= layout.width, "mobile page has horizontal overflow");
    ok(layout.bottomPadding >= 24, "bottom navigation does not leave room for Android system controls");
    ok(layout.items.length > 0 && layout.items.every((item) => item.right <= layout.width + 1 && item.labelScroll <= item.labelWidth), "quick-action labels are clipped on mobile");
    await p.ctx.close();
  });
  await T("XUBIN   sign-out returns to login", async () => { const p = await open("/xubin/", { signedIn: as("uT", phoneEmail("252615111111")) }); await p.waitForSelector(".bar"); await p.click("[data-act=out]"); await p.waitForSelector("#af"); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });

  // ================= ADMIN PAGE =================
  await T("ADMIN   signed out shows login", async () => { const p = await open("/admin/"); await p.waitForSelector("#af"); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("ADMIN   forgot password sends an email reset link", async () => {
    const p = await open("/admin/");
    await p.waitForSelector("#af");
    await p.click('[data-act="forgot-password"]');
    await p.fill("#password-reset-form [name=identity]", "admin@example.com");
    await submit(p, "#password-reset-form");
    await p.waitForFunction(() => document.querySelector("#password-reset-message")?.textContent.includes("Haddii email-ku"));
    const calls = await FB(p, () => window.__FB.calls.filter((call) => call.name === "sendPasswordResetEmail"));
    ok(calls.length === 1 && calls[0].email === "admin@example.com", "admin email reset was not requested");
    await p.ctx.close();
  });
  await T("ADMIN   PWA manifest reuses app icons for installation", async () => {
    const p = await open("/admin/");
    const metadata = await p.evaluate(async () => {
      const manifestUrl = document.querySelector('link[rel="manifest"]')?.href;
      const manifest = manifestUrl ? await fetch(manifestUrl).then((response) => response.json()) : null;
      const appleIcon = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href");
      const iconUrls = (manifest?.icons || []).map((icon) => new URL(icon.src, manifestUrl).href);
      return { manifest, appleIcon, iconStatuses: await Promise.all([...iconUrls, new URL(appleIcon, location.href).href].map((url) => fetch(url).then((response) => response.status))) };
    });
    ok(metadata.manifest?.icons?.some((icon) => icon.sizes === "192x192" && icon.src.includes("icon-192.png")), "Android manifest does not declare the app icon");
    ok(metadata.appleIcon?.includes("icon-180.png"), "iOS touch icon is missing");
    ok(metadata.iconStatuses.every((status) => status === 200), "an app icon file could not be loaded");
    await p.ctx.close();
  });
  await T("ADMIN   non-admin is refused", async () => { const p = await open("/admin/", { signedIn: as("uT", phoneEmail("252615111111")) }); await settle(p); ok(/Ogolaansho ma jirto/.test(await text(p)) && !(await p.$(".bar")), "non-admin got in"); await p.ctx.close(); });
  await T("ADMIN   all 7 tabs load without errors", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); const tabs = await p.$$eval("[data-tab]", (b) => b.map((x) => x.dataset.tab).filter((v, i, a) => a.indexOf(v) === i)); for (const t of tabs) { await p.click(`.bar [data-tab=${t}]`); await settle(p); if (["act","usr","pay"].includes(t)) await shot(p, "3-admin-" + t); ok((await p.innerText("main")).length > 10, "tab empty: " + t); } ok(tabs.length === 7, "tabs " + tabs.length); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("ADMIN   creates income and expense entries", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar");
    await p.click("[data-act=addtx]"); await p.waitForSelector("#tf"); await p.selectOption("#tf [name=party]", "m1"); await p.fill("#tf [name=amt]", "8.5"); await p.fill("#tf [name=location]", "Xafiiska"); await submit(p, "#tf"); await settle(p);
    let rows = await FB(p, () => [...window.__FB.docs.entries()].filter(([k, v]) => k.startsWith("tx/") && v.by === "uA" && v.amt === 8.5));
    ok(rows.length === 1 && rows[0][1].type === "in" && rows[0][1].party === "m1" && rows[0][1].location === "Xafiiska", "income/member/location was not recorded");
    await p.click("[data-act=addtx]"); await p.click("[data-mode=out]"); await p.waitForSelector("#tf[data-t=out]"); await p.fill("#tf [name=amt]", "3.25"); await p.fill("#tf [name=party]", "Kharash xafiis"); await submit(p, "#tf"); await settle(p);
    rows = await FB(p, () => [...window.__FB.docs.entries()].filter(([k, v]) => k.startsWith("tx/") && v.by === "uA" && v.amt === 3.25));
    ok(rows.length === 1 && rows[0][1].type === "out", "expense was not recorded");
    await p.ctx.close();
  });
  await T("ADMIN   activity type, date and text filters work", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar");
    await p.selectOption("[data-txf=type]", "out"); ok(!(await p.$("#tx-results [data-ed=t1]")), "income remains in expense filter"); ok(await p.$("#tx-results [data-ed=t3]"), "expense missing from expense filter");
    await p.fill("#txq", "Cilaaj"); ok(await p.$("#tx-results [data-ed=t3]"), "search did not match category"); ok(!(await p.$("#tx-results [data-ed=t4]")), "search returned unrelated expense");
    await p.fill("#txq", ""); await p.fill("[data-txf=from]", "2026-11-04"); ok(await p.$("#tx-results [data-ed=t4]"), "date filter removed matching expense"); ok(!(await p.$("#tx-results [data-ed=t3]")), "date filter kept earlier expense");
    await p.ctx.close();
  });
  await T("ADMIN   member and account lists can be searched and filtered", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar");
    await p.click(".bar [data-tab=mem]"); await p.fill("#memberq", "Hodan"); ok(await p.$("#member-results [data-edm=m2]"), "member search missed Hodan"); ok(!(await p.$("#member-results [data-edm=m1]")), "member search kept unrelated member");
    await p.click(".bar [data-tab=usr]"); await p.click('[data-user-state="pending"]'); ok(await p.$("#user-results [data-user-row=uP]"), "pending account missing"); ok(!(await p.$("#user-results [data-user-row=uT]")), "approved account remained in pending filter");
    await p.click('[data-open-user="uP"]'); const detail = await p.innerText('[data-user-row="uP"]'); ok(detail.includes("252615333333") && detail.includes("Sugaya oggolaanshaha maamulaha") && detail.includes("Waxa uu sugayaa"), "pending profile details or waiting status missing"); ok(await p.$('input[data-role="uP"][value="viewer"]'), "pending profile cannot be assigned a role");
    await p.click('[data-user-panel="list"]'); await p.fill("#userq", "Cusub"); ok(await p.$("#user-results [data-user-row=uP]"), "user search missed account"); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close();
  });
  await T("ADMIN   multiple roles and member link wait for explicit save", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); p.on("dialog", (d) => d.accept()); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=usr]"); await p.click('[data-user-state="pending"]'); await p.click('[data-open-user="uP"]'); await p.waitForSelector('input[data-role="uP"][value="viewer"]'); await p.check('input[data-role="uP"][value="viewer"]'); await p.check('input[data-role="uP"][value="collector"]'); await p.click('[data-user-row="uP"] [data-user-section="member"]'); await p.selectOption("[data-link=uP]", "m1"); await settle(p); ok((await FB(p, () => window.__FB.docs.get("users/uP").role)) === "pending", "roles saved before confirmation"); await p.click("[data-save-user=uP]"); await settle(p); await p.click('[data-confirm-role-save="uP"]'); await settle(p); const saved = await FB(p, () => window.__FB.docs.get("users/uP")); ok([...saved.roles].sort().join(",") === "collector,viewer" && saved.memberId === "m1", "multiple roles and member link were not saved together: " + JSON.stringify(saved.roles) + " / " + saved.memberId); ok(await p.$('[data-user-row="uP"] .chip.ok'), "approved account not shown after saving"); await p.ctx.close(); });
  await T("ADMIN   roleless active account can receive then revoke a work role", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") });
    p.on("dialog", (d) => d.accept());
    await p.waitForSelector(".bar");
    await p.click(".bar [data-tab=usr]");
    await p.click('[data-user-panel="create"]');
    ok(await p.$("#uaf") && !(await p.$("#rp")) && !(await p.$("[data-user-row]")), "create mode showed unrelated account panels");
    await p.click('[data-user-panel="reset"]');
    ok(await p.$("#rp") && !(await p.$("#uaf")) && !(await p.$("[data-user-row]")), "password reset mode showed unrelated account panels");
    await p.click('[data-user-panel="list"]');
    ok(await p.$('[data-user-row="uN"]'), "account list did not return");
    await p.click('[data-open-user="uA"]');
    ok(await p.$('[data-user-row="uA"] .user-self-notice') && await p.$('[data-user-row="uA"] input[data-role="uA"][disabled]'), "self role lock was not explained or protected");
    await p.click('[data-user-panel="list"]');
    const row = '[data-user-row="uN"]';
    await p.click(`${row} [data-open-user="uN"]`);
    ok(await p.$(`${row} [data-user-section="roles"][aria-selected="true"]`), "role section should be selected initially");
    await p.click(`${row} [data-user-section="profile"]`);
    ok(await p.$(`${row} [data-user-section="profile"][aria-selected="true"]`) && !(await p.$(`${row} [data-user-section="roles"][aria-selected="true"]`)), "profile tab did not replace the role panel");
    await p.click(`${row} [data-user-section="member"]`);
    ok(await p.$(`${row} [data-user-section="member"][aria-selected="true"]`) && !(await p.$(`${row} [data-user-section="profile"][aria-selected="true"]`)), "more than one account panel remained selected");
    await p.click(`${row} [data-user-section="roles"]`);
    await p.check('input[data-role="uN"][value="collector"]');
    await p.click('[data-save-user="uN"]');
    await settle(p);
    await p.click('[data-confirm-role-save="uN"]');
    await settle(p);
    let saved = await FB(p, () => window.__FB.docs.get("users/uN"));
    ok(saved.roles.join(",") === "collector" && saved.role === "collector", "role was not granted to the roleless account");
    await p.click('[data-remove-role="uN"][data-role-key="collector"]');
    ok(!(await p.$('input[data-role="uN"]:checked')), "removing the sole work role did not allow a roleless draft");
    await p.click('[data-save-user="uN"]');
    await settle(p);
    await p.click('[data-confirm-role-save="uN"]');
    await settle(p);
    saved = await FB(p, () => window.__FB.docs.get("users/uN"));
    ok(saved.roles.length === 0 && saved.role === "" && saved.accountStatus === "active", "role removal did not preserve an active account with no roles");
    await p.ctx.close();
  });
  await T("ADMIN   settings: warns when due date missing", async () => { const d = baseDocs(); d["settings/main"] = { ...cfg, dueDate: "" }; const p = await open("/admin/", { docs: d, signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=cfg]"); await p.waitForSelector("#sf"); await p.click("#sf button"); await p.waitForSelector("[data-save-confirm]"); ok((await p.innerText("[data-save-dialog]")).includes(cfg.org), "save confirmation did not name the change"); await p.click("[data-save-confirm]"); await settle(p); ok(/Deji taariikhda/.test(await text(p)), "silent: no warning"); await p.ctx.close(); });
  await T("ADMIN   selects a shared chat wallpaper for approved members", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") });
    await p.waitForSelector(".bar"); await p.click(".bar [data-tab=cfg]"); await p.selectOption("#sf [name=chatBackground]", "sage"); await submit(p, "#sf");
    const saved = await FB(p, () => window.__FB.docs.get("settings/main").chatBackground);
    ok(saved === "sage", "admin chat wallpaper choice was not saved");
    await p.ctx.close();
    const d = baseDocs(); d["settings/main"] = { ...cfg, chatBackground: saved };
    const member = await open("/xubin/", { docs: d, signedIn: as("uV", phoneEmail("252615222222")) });
    await member.click('[data-tab="chat"]'); await member.waitForSelector("#chat-list");
    ok(await member.getAttribute("#chat-list", "data-wallpaper") === "sage", "member chat did not apply the saved wallpaper");
    ok(await member.evaluate(() => getComputedStyle(document.querySelector("#chat-list")).backgroundImage.includes("linear-gradient")), "selected chat wallpaper styling did not load");
    await member.ctx.close();
  });
  await T("ADMIN   uploads a shared conversation wallpaper", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") });
    const wallpaper = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII=", "base64");
    await p.waitForSelector(".bar"); await p.click(".bar [data-tab=cfg]");
    await p.setInputFiles("#sf [name=chatWallpaperFile]", { name: "wallpaper.png", mimeType: "image/png", buffer: wallpaper });
    await submit(p, "#sf");
    const saved = await FB(p, () => window.__FB.docs.get("settings/main").chatWallpaper);
    ok(saved?.path?.startsWith("chatWallpapers/uA/") && saved.contentType === "image/png", "custom wallpaper metadata was not saved");
    await p.ctx.close();
    const d = baseDocs(); d["settings/main"] = { ...cfg, chatBackground: "custom", chatWallpaper: saved };
    const member = await open("/xubin/", { docs: d, signedIn: as("uV", phoneEmail("252615222222")), mediaFiles: [{ path: saved.path, contentType: "image/png", body: wallpaper }] });
    await member.click('[data-tab="chat"]'); await member.waitForSelector('#chat-list[data-wallpaper="custom"]');
    await member.waitForFunction(() => getComputedStyle(document.querySelector("#chat-list")).backgroundImage.includes("blob:"));
    ok(!member.errs.length, member.errs.join(" | "));
    await member.ctx.close();
  });
  await T("ADMIN   sends separate notices to members", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=cfg]"); await p.fill("[data-notice=memberNotices] [name=title]", "Xog muhiim ah"); await p.fill("[data-notice=memberNotices] [name=body]", "Fariin xubnaha"); await submit(p, "[data-notice=memberNotices]"); await settle(p); await p.fill("[data-notice=publicNotices] [name=title]", "Ogeysiis guud"); await p.fill("[data-notice=publicNotices] [name=body]", "Fariin guud"); await submit(p, "[data-notice=publicNotices]"); await settle(p); const n = await FB(p, () => [...window.__FB.docs.entries()].filter(([k]) => k.startsWith("memberNotices/") || k.startsWith("publicNotices/"))); ok(n.length === 2, "notice channels did not save"); ok(n.some(([k, v]) => k.startsWith("memberNotices/") && v.title === "Xog muhiim ah") && n.some(([k, v]) => k.startsWith("publicNotices/") && v.title === "Ogeysiis guud"), "notice saved to wrong channel"); await p.ctx.close(); });
  await T("ADMIN   settings create and delete public appointments", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") });
    p.on("dialog", (d) => d.accept());
    await p.waitForSelector(".bar");
    await p.click(".bar [data-tab=cfg]");
    await p.fill("[data-appointment] [name=title]", "Kulanka guud");
    await p.fill("[data-appointment] [name=startsAt]", "2030-01-03T10:30");
    await p.fill("[data-appointment] [name=location]", "Hoolka weyn");
    await p.fill("[data-appointment] [name=body]", "Xubnaha oo dhan ha yimaadaan.");
    await submit(p, "[data-appointment]");
    let appointment = await FB(p, () => [...window.__FB.docs.entries()].find(([k]) => k.startsWith("appointments/")));
    ok(appointment && appointment[1].title === "Kulanka guud" && appointment[1].location === "Hoolka weyn" && appointment[1].startsAt.__t, "appointment details were not saved: " + JSON.stringify(appointment));
    await p.click(`[data-appointment-delete="${appointment[0].split("/")[1]}"]`);
    await settle(p);
    ok(!(await FB(p, () => [...window.__FB.docs.keys()].some((k) => k.startsWith("appointments/")))), "appointment was not deleted");
    await p.ctx.close();
  });
  await T("ADMIN   publish: only aggregate data reaches the public summary", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=pub]"); await p.waitForSelector("#pf"); await submit(p, "#pf"); await settle(p); const s = JSON.stringify(await FB(p, () => window.__FB.docs.get("pub/summary"))); ok(s.includes('"on":true'), "not published"); ok(!s.includes("Faadumo Xaaji") && !s.includes("Cabdi") && !s.includes("Hodan"), "member identity in public summary"); ok(!s.includes('"feed"'), "individual feed remains public"); ok(!p.errs.length, p.errs.join("|")); await p.ctx.close(); });
  await T("ADMIN   unknown payment can be resolved", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=pay]"); await p.click('[data-payment-section="recent"]'); await p.waitForSelector("[data-pact=record]"); const b = await p.$("[data-pact=record]"); ok(b, "no way to resolve an 'unknown' payment"); await b.click(); await settle(p); ok((await FB(p, () => window.__FB.calls)).some((c) => c.name === "resolvePayment" && c.data.action === "record")); await p.ctx.close(); });
  await T("ADMIN   manual payment review shows reference and explicit confirmation", async () => {
    const d = baseDocs(); d["payments/MANUAL-1"] = { amount: 25, phone: "•••3456", status: "awaiting_verification", method: "manual", walletProvider: "EVC Plus", memberId: "m1", by: "uT", byName: "Maxamed", cat: "Lacagta xubinnimada", txnId: "EVC-REF-55", date: "2026-12-03", msg: "Sugaya xaqiijin maamule" };
    const p = await open("/admin/", { docs: d, signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=pay]"); await p.click('[data-payment-section="pending"]'); await p.waitForSelector(".manual-review");
    const t = await p.innerText(".manual-review"); ok(t.includes("EVC-REF-55") && t.includes("Cabdi") && t.includes("Sugaya"), "review details missing"); await p.click('.manual-review [data-pact="record"]'); await settle(p);
    ok((await FB(p, () => window.__FB.calls)).some((c) => c.name === "resolvePayment" && c.data.ref === "MANUAL-1" && c.data.action === "record"), "admin confirmation did not call resolver"); await p.ctx.close();
  });
  await T("ADMIN   renaming a member renames their expenses", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=mem]"); await p.waitForSelector("[data-edm=m1]"); await p.click("[data-edm=m1]"); await p.waitForSelector("#mf"); await p.fill("#mf [name=name]", "Cabdi Cusub"); await submit(p, "#mf"); await settle(p); ok((await FB(p, () => window.__FB.docs.get("members/m1").name)) === "Cabdi Cusub", "member not renamed"); ok((await FB(p, () => window.__FB.docs.get("tx/t4").party)) === "Cabdi Cusub", "old expense lost its link to the member"); await p.ctx.close(); });
  await T("ADMIN   backup download is valid JSON", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=bk]"); await p.waitForSelector("[data-act=bk]"); const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-act=bk]")]); const j = JSON.parse(fs.readFileSync(await dl.path(), "utf8")); ok(j.tx.length === 4 && j.members.length === 2, "backup incomplete"); await p.ctx.close(); });
  await T("ADMIN   restore brings back entries made by other people", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=bk]"); await p.waitForSelector("[data-act=bk]"); const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-act=bk]")]); const buf = fs.readFileSync(await dl.path()); await p.evaluate(() => { window.__FB.docs.delete("tx/t2"); window.__FB.docs.delete("tx/t3"); }); p.on("dialog", (d) => d.accept()); await p.setInputFiles("#rs", { name: "b.json", mimeType: "application/json", buffer: buf }); await settle(p); ok(await FB(p, () => window.__FB.docs.has("tx/t2") && window.__FB.docs.has("tx/t3")), "deleted entries NOT restored (permission denied)"); await p.ctx.close(); });
  await T("ADMIN   restore asks for confirmation (cancel = nothing changes)", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=bk]"); await p.waitForSelector("[data-act=bk]"); const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-act=bk]")]); const buf = fs.readFileSync(await dl.path()); await p.evaluate(() => window.__FB.docs.delete("tx/t1")); let asked = false; p.on("dialog", (d) => { asked = true; d.dismiss(); }); await p.setInputFiles("#rs", { name: "b.json", mimeType: "application/json", buffer: buf }); await settle(p); ok(asked, "no confirmation dialog"); ok(!(await FB(p, () => window.__FB.docs.has("tx/t1"))), "restored despite cancel"); await p.ctx.close(); });
  await T("ADMIN   CSV export neutralises formulas and keeps donor name", async () => { const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click(".bar [data-tab=bk]"); await p.waitForSelector("[data-act=csv]"); const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-act=csv]")]); const c = fs.readFileSync(await dl.path(), "utf8"); ok(!/(^|,)"=2\+2"/m.test(c), "formula not neutralised"); ok(c.includes("2+2") || c.includes("Deeq dadweyne"), "donor missing"); await p.ctx.close(); });

  await T("ADMIN   member payment limit is configurable", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com"), fn: { secretsStatus: { result: { waafi: { set: true } } } } }); await p.waitForSelector(".bar"); await p.click("[data-tab=pay]"); await p.waitForSelector("#pset");
    ok(!(await p.$("#wfm")), "non-selected payment section was rendered"); await p.click('[data-payment-section="waafi"]'); await p.waitForSelector("#wfm"); ok(!(await p.$("#pset")), "multiple payment sections were rendered"); await p.click('[data-payment-section="settings"]'); await p.waitForSelector("#pset");
    await p.uncheck('#pset [name=wallets][value="Sahal"]'); await p.fill("#pset [name=min]", "2"); await p.fill("#pset [name=maxPublic]", "100"); await p.fill("#pset [name=maxMember]", "250"); await p.fill("#pset [name=currency]", "USD"); await submit(p, "#pset"); await settle(p);
    ok((await FB(p, () => window.__FB.docs.get("settings/main").pay.maxMember)) === 250, "member payment cap not saved");
    ok(!(await FB(p, () => window.__FB.docs.get("settings/main").pay.wallets.includes("Sahal"))), "disabled wallet was saved");
    await p.ctx.close();
  });

  await T("ADMIN   dues report separates paid and unpaid members", async () => {
    const p = await open("/admin/", { signedIn: as("uA", "admin@x.com") }); await p.waitForSelector(".bar"); await p.click("[data-tab=mem]"); await p.waitForSelector(".dues-report");
    const all = await p.innerText(".dues-report"); ok(all.includes("Cabdi") && all.includes("Hodan"), "paid and unpaid members missing");
    await p.selectOption("#dues-filter", "paid"); await settle(p); const paid = await p.innerText(".dues-report");
    ok(paid.includes("Cabdi") && !paid.includes("Hodan"), "paid filter returned incorrect members");
    await p.ctx.close();
  });


  // ---- Phase 1-4 features ----
  const regDocs = () => { const d = baseDocs(); d["users/uR"] = { name: "Reg", phone: "252615333333", email: phoneEmail("252615333333"), role: "registrar", roles: ["registrar"] }; d["tx/tR"] = { type: "in", date: "2026-12-02", party: "m1", cat: "Qaaraan", amt: 25, by: "uR", byName: "Reg", recorded_by_user_id: "uR" }; return d; };
  await T("XUBIN   registrar files an edit request instead of editing", async () => { const p = await open("/xubin/", { docs: regDocs(), signedIn: as("uR", phoneEmail("252615333333")) }); await p.waitForSelector(".bar"); await p.click("[data-tab=add]"); await p.click("[data-req]"); await p.fill('#erf [name=amt]', "20"); await p.fill('#erf [name=reason]', "Qadar khalad ah"); await submit(p, "#erf"); await settle(p);
    const r = await FB(p, () => [...window.__FB.docs.entries()].filter(([k]) => k.startsWith("editRequests/")).map(([, v]) => v)[0]); ok(r && r.status === "pending" && r.proposed.amt === 20 && r.requested_by_user_id === "uR", "request not stored: " + JSON.stringify(r)); ok((await FB(p, () => window.__FB.docs.get("tx/tR").amt)) === 25, "registrar changed the entry directly"); await p.ctx.close(); });
  await T("ADMIN   approving an edit request applies it and closes the request", async () => { const d = regDocs(); d["editRequests/e1"] = { txId: "tR", action: "edit", reason: "typo", proposed: { amt: 20 }, status: "pending", requested_by_user_id: "uR", requested_by_name: "Reg" }; const p = await open("/admin/", { docs: d, signedIn: as("uA", "admin@x.com") }); await p.waitForSelector("[data-rq-ok]"); await p.click("[data-rq-ok]"); await settle(p);
    ok((await FB(p, () => window.__FB.docs.get("tx/tR").amt)) === 20, "edit not applied"); ok((await FB(p, () => window.__FB.docs.get("editRequests/e1").status)) === "approved", "request not closed"); await p.ctx.close(); });
  await T("XUBIN   envelope shows unread receipt with QR, mark all read clears badge", async () => { const d = baseDocs(); d["inbox/i1"] = { uid: "uV", kind: "receipt", title: "Rasiid · $20", body: "Mahadsanid", read: false, receipt: { code: "ABCDEFGH2345", txId: "t1", amt: 20, cur: "$", date: "2026-12-01", cat: "Qaaraan", ev: "", org: "Iskudan", url: "https://x.web.app/dadweyne/?r=ABCDEFGH2345" } };
    const p = await open("/xubin/", { docs: d, signedIn: as("uV", phoneEmail("252615222222")) }); await p.waitForSelector(".notice-dot"); await p.click("[data-act=env]"); ok((await text(p)).includes("Rasiid"), "receipt missing"); await p.click("[data-inbox]"); await p.waitForSelector(".rcpt svg"); await settle(p);
    ok((await FB(p, () => window.__FB.docs.get("inbox/i1").read)) === true, "opening a receipt did not mark it read"); await p.ctx.close(); });
  await T("PUBLIC  shows masked paid/unpaid ledger and verified receipt", async () => { const d = baseDocs(); d["pub/ledger"] = { on: true, cur: "$", dueDate: "2026-12-15", rows: [{ name: "C••• A••••", phone: "•••3456", paid: 20, owed: 0, status: "paid" }, { name: "H••• J••••", phone: "", paid: 0, owed: 20, status: "unpaid" }], totals: { paidCount: 1, unpaidCount: 1, paidTotal: 20, owedTotal: 20 } };
    const p = await open("/dadweyne/?r=ABCDEFGH2345", { docs: d, fn: { verifyReceipt: { result: { valid: true, org: "Iskudan", cur: "$", amount: 20, date: "2026-12-01", cat: "Qaaraan", name: "C••• A••••", ref: "ABC123", amended: false } } } }); await p.click('[role="tab"][data-public-view="participation"]'); await p.waitForSelector("text=Warbixinta bixinta"); await p.click(".public-ledger-list summary"); const t = await text(p);
    ok(t.includes("C••• A••••") && t.includes("Aan bixin") && !t.includes("Cali"), "ledger not shown masked"); ok(t.includes("Rasiidkan waa sax"), "receipt not verified"); await p.ctx.close(); });
  await T("XUBIN   My Statement requests only own data from the server", async () => { const d = baseDocs(); d["users/uV"] = { ...d["users/uV"], memberId: "m1" }; const p = await open("/xubin/", { docs: d, signedIn: as("uV", phoneEmail("252615222222")), fn: { getStatement: { result: { rows: [{ id: "t1", date: "2026-12-01", cat: "Qaaraan", ev: "", amt: 20, note: "" }], total: 20, openingTotal: 0, member: { name: "Cali", family: "" }, org: "Iskudan", cur: "$", due: 0, dueDate: "", paidDues: 0, owed: 0, from: "", to: "", generatedAt: "2026-12-03T00:00:00Z" } } } });
    await p.waitForSelector("[data-go=stmt]"); await p.click("[data-go=stmt]"); await p.waitForSelector(".stmt"); await settle(p); ok(!(await p.$('#stf [name=memberId]')), "plain member can pick other members"); const calls = await FB(p, () => window.__FB.calls.filter((c) => c.name === "getStatement")); ok(calls.length >= 1 && !calls[0].data.memberId, "statement request named another member"); await p.ctx.close(); });
  await browser.close(); server.close();
  const pass = results.filter((r) => r[1]).length;
  console.log(`\n===== ${LABEL}: ${pass}/${results.length} passed =====`);
  for (const r of results) console.log((r[1] ? "  PASS  " : "  FAIL  ") + r[0] + (r[1] ? "" : "\n          -> " + r[2]));
})();
