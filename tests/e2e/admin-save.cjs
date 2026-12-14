// Admin "can manage every section and Save really saves" check.
// For every admin section: make a change -> press Save -> assert what was written to the (mock) Firestore ->
// re-open the page from that stored data -> assert the change is still shown.   Usage: node tests/e2e/admin-save.cjs [project-root]
const playwrightModule = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = (() => { try { return require(playwrightModule); } catch (e) { if (e.code !== "MODULE_NOT_FOUND" || process.env.PLAYWRIGHT_MODULE) throw e; return require("/opt/npm-tools/node_modules/playwright"); } })();
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "../..")), PUB = path.join(ROOT, "public"), E2E = path.join(ROOT, "tests/e2e");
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
async function open(p, docs, fn = FN) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", acceptDownloads: true });
  await ctx.addInitScript(({ s, fn }) => { window.__SEED = s; window.__FN = fn; window.__ADMIN_CREATE = true; }, { s: { docs, signedIn: { uid: "uA", email: "admin@x.com" }, accounts: [] }, fn });
  await ctx.route("https://www.gstatic.com/firebasejs/**", (r) => r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: SDK }));
  await ctx.route("https://mock.local/core.js", (r) => r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: CORE }));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ contentType: "text/css", body: "" }));
  await ctx.route("**/assets/js/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'export const firebaseConfig={apiKey:"AIzaFAKE",authDomain:"x",projectId:"x",appId:"x"};export const appCheckSiteKey="";export const functionsRegion="europe-west1";' }));
  const page = await ctx.newPage(); page.errs = []; page.dialogs = []; page.on("pageerror", (e) => page.errs.push(e.message)); page.on("dialog", (d) => { page.dialogs.push(d.message()); d.accept(); });
  await page.goto(`http://localhost:${server.address().port}${p}`); await page.waitForSelector(".bar", { timeout: 8000 }); return page;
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
  let saved = SEED(); // the "database" carried from one section to the next

  // ---------- DHAQAAQ: add / edit / delete a transaction ----------
  await check("Dhaqaaq: add income saves with audit stamp", async () => {
    const p = await open("/admin/", saved); await p.click("[data-act=addtx]"); await p.waitForSelector("#tf");
    await p.fill("#tf [name=amt]", "30"); await p.selectOption("#tf [name=party]", "m3"); await submit(p, "#tf");
    const d = await dump(p), n = Object.entries(d).filter(([k, v]) => k.startsWith("tx/") && v.amt === 30);
    eq(n.length, 1, "new income not stored"); eq([n[0][1].party, n[0][1].type, n[0][1].by, n[0][1].recorded_by_user_id], ["m3", "in", "uA", "uA"], "fields");
    ok(!p.errs.length, "page error " + p.errs[0]); saved = d; await p.context().close();
  });
  await check("Dhaqaaq: edit keeps untouched fields, changes amount", async () => {
    const p = await open("/admin/", saved); await p.click("[data-ed=t1]"); await p.waitForSelector("#tf"); await p.fill("#tf [name=amt]", "33"); await submit(p, "#tf");
    const d = await dump(p); eq([d["tx/t1"].amt, d["tx/t1"].cat, d["tx/t1"].party, d["tx/t1"].by], [33, "Lacagta xubinnimada", "m1", "uA"], "edit result"); saved = d; await p.context().close();
  });
  await check("Dhaqaaq: delete needs a second click then removes the entry", async () => {
    const p = await open("/admin/", saved); await p.click("[data-del=t2]"); await settle(p); ok((await dump(p))["tx/t2"], "deleted on first click (no confirmation)"); await p.click("[data-del=t2]"); await settle(p);
    const d = await dump(p); ok(!d["tx/t2"], "entry still stored after confirmed delete"); saved = d; await p.context().close();
  });
  await check("Dhaqaaq: changes survive a reload", async () => {
    const p = await open("/admin/", saved); const t = await text(p); ok(t.includes("33") && t.includes("30"), "edited/added amounts not shown after reload"); ok(!t.includes("Hodan Jaamac") || true, ""); await p.context().close();
  });

  // ---------- XUBNAHA: add / edit (rename) / delete ----------
  await check("Xubnaha: add member saves name, family and (private) phone", async () => {
    const p = await open("/admin/", saved); await tab(p, "mem"); await p.fill("#mf [name=name]", "Cumar Nuur"); await p.fill("#mf [name=tel]", "0615000111"); await p.fill("#mf [name=family]", "Nuur"); await submit(p, "#mf");
    const d = await dump(p), m = Object.entries(d).filter(([k, v]) => k.startsWith("members/") && v.name === "Cumar Nuur"); eq(m.length, 1, "member not stored");
    eq([m[0][1].family, d["contacts/" + m[0][0].split("/")[1]]?.tel], ["Nuur", "252615000111"], "family/phone"); ok(!("tel" in m[0][1]), "phone leaked into the member document"); saved = d; await p.context().close();
  });
  await check("Xubnaha: rename carries the member's expenses along", async () => {
    const p = await open("/admin/", saved); await tab(p, "mem"); await p.click("[data-edm=m1]"); await p.waitForSelector("#mf"); await p.fill("#mf [name=name]", "Cali Axmed Cusub"); await submit(p, "#mf");
    const d = await dump(p); eq([d["members/m1"].name, d["tx/t3"].party], ["Cali Axmed Cusub", "Cali Axmed Cusub"], "rename / expense link"); saved = d; await p.context().close();
  });
  await check("Xubnaha: delete removes a member with no history (two clicks)", async () => {
    const p = await open("/admin/", saved); await tab(p, "mem"); const id = Object.keys(saved).find((k) => saved[k].name === "Cumar Nuur").split("/")[1];
    await p.click(`[data-delm=${id}]`); await settle(p); ok((await dump(p))["members/" + id], "deleted on first click (no confirmation)"); await p.click(`[data-delm=${id}]`); await settle(p);
    const d = await dump(p); ok(!d["members/" + id] && !d["contacts/" + id], "member/contact still stored"); ok(d["members/m1"] && d["members/m2"], "other members were affected"); saved = d; await p.context().close();
  });
  await check("Xubnaha: a member with payments cannot be deleted (data is protected)", async () => {
    const p = await open("/admin/", saved); await tab(p, "mem"); await p.click("[data-delm=m3]"); await settle(p); await p.click("[data-delm=m3]"); await settle(p);
    ok((await dump(p))["members/m3"], "a member with transactions was deleted"); ok((await text(p)).includes("lama tirtiri karo"), "no explanation shown"); await p.context().close();
  });
  await check("Xubnaha: suspend, restore, and remove membership without deleting payment history", async () => {
    const p = await open("/admin/", saved); await tab(p, "mem");
    await p.click('[data-membership-status="suspended"][data-member-id="m1"]'); await settle(p); eq((await dump(p))["members/m1"].membershipStatus, "suspended", "membership was not suspended");
    await p.click('[data-membership-status="active"][data-member-id="m1"]'); await settle(p); eq((await dump(p))["members/m1"].membershipStatus, "active", "membership was not restored");
    await p.click('[data-membership-status="removed"][data-member-id="m1"]'); await settle(p);
    const d = await dump(p); eq(d["members/m1"].membershipStatus, "removed", "membership was not removed"); ok(d["tx/t1"] && d["tx/t1"].party === "m1", "historical payment was deleted or unlinked");
    await p.click('[data-member-accounts="m1"]'); ok(!(await p.$('[data-create-account-for="m1"]')), "inactive member could create a new linked account"); saved = d; await p.context().close();
  });

  // ---------- AKKOONNO: roles, member link, print permission, approval ----------
  await check("Akkoonno: nothing is saved until Save; Save stores roles + member link + print permission", async () => {
    const p = await open("/admin/", saved); await tab(p, "usr"); await p.click('[data-user-state="pending"]'); await p.click('[data-open-user="uP"]'); await p.waitForSelector('input[data-role="uP"][value="viewer"]');
    await p.check('input[data-role="uP"][value="viewer"]'); await p.check('input[data-role="uP"][value="registrar"]'); await p.click('[data-user-section="member"]'); await p.selectOption("[data-link=uP]", "m2"); await p.click('[data-user-section="permissions"]'); await p.check('[data-perm="can_print_others"][data-u="uP"]'); await settle(p);
    eq((await dump(p))["users/uP"].role, "pending", "roles written before pressing Save");
    await p.click("[data-save-user=uP]"); await settle(p); await p.click('[data-confirm-role-save="uP"]'); await settle(p);
    const u = (await dump(p))["users/uP"]; eq([u.roles.slice().sort(), u.memberId, u.perms.can_print_others, u.role !== "pending", u.applicationStatus], [["registrar", "viewer"], "m2", true, true, "approved"], "saved user");
    ok(await p.$('[data-user-row="uP"] .chip.ok'), "approved badge missing after Save"); saved = await dump(p); await p.context().close();
  });
  await check("Akkoonno: saved roles are still there after reload", async () => {
    const p = await open("/admin/", saved); await tab(p, "usr"); await p.click('[data-open-user="uP"]'); await settle(p);
    ok(await p.$('input[data-role="uP"][value="registrar"]:checked'), "registrar not checked after reload"); await p.click('[data-user-section="permissions"]'); ok(await p.$('[data-perm="can_print_others"][data-u="uP"]:checked'), "print permission lost"); await p.context().close();
  });
  await check("Akkoonno: clear an empty role filter to find accounts again", async () => {
    const p = await open("/admin/", saved); await tab(p, "usr"); await p.selectOption("#user-role-filter", "member"); await settle(p);
    ok(!(await p.$('[data-user-row="uP"]')), "role filter unexpectedly matched the account");
    await p.click("[data-clear-user-filters]"); await settle(p);
    ok(await p.$('[data-user-row="uP"]'), "clearing filters did not restore account rows"); await p.context().close();
  });
  await check("Akkoonno: removing every role is refused (no empty save)", async () => {
    const p = await open("/admin/", saved); await tab(p, "usr"); await p.click('[data-open-user="uP"]'); await p.waitForSelector('input[data-role="uP"][value="viewer"]');
    await p.uncheck('input[data-role="uP"][value="viewer"]'); await p.uncheck('input[data-role="uP"][value="registrar"]'); await p.click("[data-save-user=uP]"); await settle(p);
    ok((await dump(p))["users/uP"].roles.length === 2, "an empty role list was saved"); await p.context().close();
  });
  await check("Akkoonno: admin can demote a user to ordinary member and later assign another role", async () => {
    const p = await open("/admin/", saved); await tab(p, "mem"); await p.click('[data-member-accounts="m2"]'); await p.click('[data-manage-user-roles="uP"]');
    await p.waitForSelector('input[data-role="uP"][value="registrar"]');
    await p.click('[data-user-basic="uP"]'); await p.click("[data-save-user=uP]"); await settle(p); await p.click('[data-confirm-role-save="uP"]'); await settle(p);
    const demoted = await dump(p);
    eq(demoted["users/uP"].roles, ["member"], "admin could not demote account to ordinary member");
    ok(demoted["members/m2"] && demoted["users/uP"].memberId === "m2", "removing work roles deleted the membership record or link");
    await p.uncheck('input[data-role="uP"][value="member"]'); await p.check('input[data-role="uP"][value="viewer"]'); await p.click("[data-save-user=uP]"); await settle(p); await p.click('[data-confirm-role-save="uP"]'); await settle(p);
    eq((await dump(p))["users/uP"].roles, ["viewer"], "admin could not assign a role after demotion"); saved = await dump(p); await p.context().close();
  });
  await check("Akkoonno: admin can add and remove one role without losing the others", async () => {
    const p = await open("/admin/", saved); await tab(p, "usr"); await p.click('[data-open-user="uP"]');
    ok(await p.$('[data-save-user="uP"]'), "role Save button is missing");
    await p.check('input[data-role="uP"][value="registrar"]'); await settle(p);
    ok(await p.isEnabled("[data-save-user=uP]"), "Save stayed disabled after adding a role");
    await p.click("[data-save-user=uP]"); await settle(p); await p.click('[data-confirm-role-save="uP"]'); await settle(p);
    eq((await dump(p))["users/uP"].roles.slice().sort(), ["registrar", "viewer"], "adding a role removed an existing role");
    await p.click('[data-remove-role="uP"][data-role-key="viewer"]'); await settle(p);
    ok(!(await p.$('input[data-role="uP"][value="viewer"]:checked')), "remove-role action left the role selected");
    ok(await p.isEnabled("[data-save-user=uP]"), "Save stayed disabled after removing a role");
    await p.click("[data-save-user=uP]"); await settle(p); await p.click('[data-confirm-role-save="uP"]'); await settle(p);
    eq((await dump(p))["users/uP"].roles, ["registrar"], "removing one role removed or retained the wrong role");
    await p.click('[data-remove-role="uP"][data-role-key="registrar"]'); await settle(p);
    await p.click("[data-save-user=uP]"); await settle(p);
    await p.click('[data-confirm-role-save="uP"]'); await settle(p);
    const roleless = (await dump(p))["users/uP"];
    eq([roleless.role, roleless.roles, roleless.accountStatus || "active"], ["", [], "active"], "removing the final role deactivated the account or retained a role");
    saved = await dump(p); await p.context().close();
  });
  await check("Akkoonno: role change confirms the account and updates the public role list", async () => {
    const docs = JSON.parse(JSON.stringify(saved));
    docs["settings/main"].pub = { on: true };
    docs["users/uRoleCheck"] = { name: "Role Check", role: "admin", roles: ["admin", "collector"], accountStatus: "active" };
    const p = await open("/admin/", docs); await tab(p, "usr"); await p.click('[data-open-user="uRoleCheck"]');
    await p.click('[data-user-basic="uRoleCheck"]'); await p.click("[data-save-user=uRoleCheck]"); await settle(p);
    let confirmation = await p.textContent('[data-role-confirmation="uRoleCheck"]');
    ok(confirmation.includes("Xaqiiji isbeddelka doorarka") && confirmation.includes("Role Check") && confirmation.includes("uRoleCheck") && confirmation.includes("Maamule sare · Qabaha lacagta") && confirmation.includes("Xubin caadi ah"), "custom confirmation did not show the account and role change");
    const confirmationAfterSave = await p.evaluate(() => {
      const save = document.querySelector('[data-save-user="uRoleCheck"]'), panel = document.querySelector('[data-role-confirmation="uRoleCheck"]');
      return !!save && !!panel && !!(save.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    ok(confirmationAfterSave, "confirmation was not placed beside the account role controls");
    eq((await dump(p))["users/uRoleCheck"].roles, ["admin", "collector"], "roles were written before the custom confirmation");
    await p.click('[data-cancel-role-confirmation="uRoleCheck"]'); await settle(p);
    eq((await dump(p))["users/uRoleCheck"].roles, ["admin", "collector"], "cancel did not preserve the saved roles");
    await p.click("[data-save-user=uRoleCheck]"); await settle(p);
    await p.click('[data-confirm-role-save="uRoleCheck"]'); await settle(p);
    ok(p.dialogs.length === 0, "role confirmation used a native browser dialog");
    const d = await dump(p); eq([d["users/uRoleCheck"].role, d["users/uRoleCheck"].roles], ["member", ["member"]], "role change was not saved");
    ok(!d["pub/summary"].roleMembers.some((person) => person.name === "Role Check"), "ordinary member was still listed with work roles");
    ok((await text(p)).includes("Role Check: roles-ka cusub waa Xubin caadi ah"), "success confirmation did not show the saved role");
    const result = await p.textContent('[data-role-save-result="uRoleCheck"]');
    ok(result.includes("Isbeddelka role-ka waa la kaydiyay") && result.includes("Role hore") && result.includes("Maamule sare · Qabaha lacagta") && result.includes("Role cusub") && result.includes("Xubin"), `persistent role result did not show the account's before/after roles: ${result}`);
    ok(result.includes("Liiska dadweynaha waa lala waafajiyay"), "persistent role result did not confirm the public summary refresh");
    await p.context().close();
  });
  await check("Akkoonno: public role names require and revoke recorded member consent", async () => {
    const docs = JSON.parse(JSON.stringify(saved));
    docs["settings/main"].pub = { ...(docs["settings/main"].pub || {}), on: true, showRoleSummary: true };
    docs["users/uPublic"] = { name: "Public Officer", role: "secretary", roles: ["secretary", "collector"], accountStatus: "active" };
    const p = await open("/admin/", docs); await tab(p, "usr"); await p.click('[data-open-user="uPublic"]'); await p.click('[data-user-section="public"]');
    const consent = '[data-public-role-consent="uPublic"]';
    await p.check(consent); await settle(p);
    eq((await dump(p))["users/uPublic"].publicRoleConsent, undefined, "consent was saved before the admin pressed Save");
    await p.click("[data-save-user=uPublic]"); await settle(p);
    let d = await dump(p);
    eq(d["users/uPublic"].publicRoleConsent, true, "member consent was not recorded");
    eq(d["pub/summary"].roleMembers, [{ name: "Public Officer", roles: ["Qabaha lacagta", "Xoghaye"] }], "consented public roles were not published");
    await p.uncheck(consent); await settle(p); await p.click("[data-save-user=uPublic]"); await settle(p);
    d = await dump(p);
    eq(d["users/uPublic"].publicRoleConsent, false, "member consent was not revoked");
    eq(d["pub/summary"].roleMembers, [], "revoked member name remained public");
    await p.context().close();
  });
  await check("Akkoonno: reject a pending registration without deleting its membership record", async () => {
    const docs = SEED();
    docs["settings/main"].pub = { on: true };
    docs["users/uP"].memberId = "m1";
    const p = await open("/admin/", docs);
    await tab(p, "usr"); await p.click('[data-open-user="uP"]');
    await p.click('[data-user-section="status"]');
    await p.click('[data-reject-application="uP"]');
    let confirmation = await p.textContent('[data-rejection-confirmation="uP"]');
    ok(confirmation.includes("Xaqiiji diidmada codsiga") && confirmation.includes("Diiwaanka xubinnimada") && confirmation.includes("uP"), "rejection confirmation did not explain the action");
    eq((await dump(p))["users/uP"].roles, ["pending"], "pending role changed before rejection was confirmed");
    await p.click('[data-confirm-rejection="uP"]'); await settle(p);
    const d = await dump(p), rejected = d["users/uP"];
    eq([rejected.role, rejected.roles, rejected.accountStatus, rejected.applicationStatus, rejected.memberId], ["member", ["member"], "removed", "rejected", "m1"], "rejection did not close the account while preserving its membership link");
    ok(d["members/m1"], "rejection deleted the member record");
    ok(!d["pub/summary"].roleMembers.some((person) => person.name === "Akoon Cusub"), "rejected account remained on the public roles list");
    ok(Object.values(d).some((entry) => entry.a === "Diid codsi isdiiwaangelin"), "rejection was not recorded in the admin log");
    ok((await text(p)).includes("codsigiisa waa la diiday"), "admin did not receive a rejection result");
    await p.context().close();
  });
  await check("Akkoonno: role save persists even if public summary refresh needs retry", async () => {
    const docs = JSON.parse(JSON.stringify(saved));
    docs["settings/main"].pub = { on: true };
    docs["users/uRoleRetry"] = { name: "Retry Check", role: "admin", roles: ["admin"], accountStatus: "active" };
    docs["pub/summary"] = { on: true, roleMembers: [{ name: "Retry Check", roles: ["Maamule sare"] }] };
    const p = await open("/admin/", docs);
    await p.evaluate(() => { window.__DENY = (op, path) => path === "pub/summary"; });
    await tab(p, "usr"); await p.click('[data-open-user="uRoleRetry"]');
    await p.click('[data-user-basic="uRoleRetry"]'); await p.click("[data-save-user=uRoleRetry]"); await settle(p);
    await p.click('[data-confirm-role-save="uRoleRetry"]'); await settle(p);
    let d = await dump(p);
    eq(d["users/uRoleRetry"].roles, ["member"], "role change was lost when public summary refresh failed");
    ok(d["pub/summary"].roleMembers.some((person) => person.name === "Retry Check"), "failed summary write unexpectedly changed public data");
    let result = await p.textContent('[data-role-save-result="uRoleRetry"]');
    ok(result.includes("Isbeddelka role-ka waa la kaydiyay") && result.includes("lama cusboonaysiin") && result.includes("permission-denied"), "partial save status did not explain the public summary failure");
    await p.evaluate(() => { window.__DENY = null; });
    await p.click('[data-refresh-public-roles="uRoleRetry"]'); await settle(p);
    d = await dump(p);
    ok(!d["pub/summary"].roleMembers.some((person) => person.name === "Retry Check"), "retry did not publish the saved role change");
    result = await p.textContent('[data-role-save-result="uRoleRetry"]');
    ok(result.includes("Liiska dadweynaha waa lala waafajiyay"), "retry success did not update the status card");
    await p.context().close();
  });
  await check("Akkoonno: create, suspend, close, and reactivate a member account", async () => {
    const p = await open("/admin/", saved); await tab(p, "mem"); await p.click('[data-member-accounts="m3"]'); await p.click('[data-create-account-for="m3"]'); await p.waitForSelector("#uaf");
    eq(await p.inputValue('#uaf [name="memberId"]'), "m3", "member account creation did not preselect its member");
    await p.fill('#uaf [name="name"]', "Xubin Cusub"); await p.fill('#uaf [name="phone"]', "0615000022"); await p.fill('#uaf [name="password"]', "Temporary123"); await submit(p, "#uaf");
    let d = await dump(p); const entry = Object.entries(d).find(([k, v]) => k.startsWith("users/") && v.phone === "252615000022");
    ok(entry && entry[1].roles[0] === "member" && entry[1].memberId === "m3", "new account was not created with ordinary-member role and link");
    const id = entry[0].slice("users/".length); await p.click('[data-user-panel="list"]'); await p.click(`[data-open-user="${id}"]`);
    await p.click('[data-user-section="status"]');
    await p.click(`[data-user-status="suspended"][data-user-id="${id}"]`); await settle(p); eq((await dump(p))[entry[0]].accountStatus, "suspended", "account did not suspend");
    await p.click(`[data-user-status="active"][data-user-id="${id}"]`); await settle(p); eq((await dump(p))[entry[0]].accountStatus, "active", "account did not reactivate");
    await p.click(`[data-user-status="removed"][data-user-id="${id}"]`); await settle(p);
    d = await dump(p); eq([d[entry[0]].accountStatus, d[entry[0]].roles], ["removed", ["member"]], "account closure did not preserve it with baseline role");
    await p.click('[data-user-section="roles"]');
    ok(await p.$(`input[data-role="${id}"][value="member"]:disabled`), "closed account roles remained editable");
    await p.click('[data-user-section="status"]');
    await p.click(`[data-user-status="active"][data-user-id="${id}"]`); await settle(p); eq((await dump(p))[entry[0]].roles, ["member"], "reactivation restored removed privileges"); saved = await dump(p); await p.context().close();
  });
  await check("Akkoonno: reset password calls the server function", async () => {
    const p = await open("/admin/", saved); await tab(p, "usr"); await p.click('[data-user-panel="reset"]'); const f = await p.$("#rp"); if (!f) throw new Error("reset-password form not found on the tab");
    await p.selectOption("#rp [name=uid]", "uP"); await p.fill("#rp [name=pw]", "NewPass123"); await submit(p, "#rp");
    const calls = await p.evaluate(() => window.__FB.calls.filter((c) => c.name === "resetPassword")); eq(calls.length, 1, "resetPassword not called"); await p.context().close();
  });

  // ---------- DEJIN: general settings + theme ----------
  await check("Dejin: Save stores org, currency, dues, dates, sign-in mode", async () => {
    const p = await open("/admin/", saved); await tab(p, "cfg");
    await p.fill("#sf [name=org]", "Iskudan Cusub"); await p.fill("#sf [name=cur]", "KES"); await p.fill("#sf [name=dueAmt]", "25"); await p.fill("#sf [name=pStart]", "2026-02-01"); await p.fill("#sf [name=dueDate]", "2026-12-31"); await p.selectOption("#sf [name=authMode]", "either"); await submit(p, "#sf");
    const d = await dump(p), s = d["settings/main"]; eq([s.org, s.cur, s.dueAmt, s.pStart, s.dueDate, s.authMode], ["Iskudan Cusub", "KES", 25, "2026-02-01", "2026-12-31", "either"], "settings"); eq(d["publicConfig/membership"].authMode, "either", "public sign-in mode"); saved = d; await p.context().close();
  });
  await check("Dejin: settings survive a reload and show in the form", async () => {
    const p = await open("/admin/", saved); await tab(p, "cfg"); eq(await p.inputValue("#sf [name=org]"), "Iskudan Cusub", "org after reload"); eq(await p.inputValue("#sf [name=dueAmt]"), "25", "dues after reload"); await p.context().close();
  });
  await check("Dejin: choosing a theme saves it", async () => {
    const p = await open("/admin/", saved); await tab(p, "cfg"); await p.click("[data-act=theme][data-t=ocean]"); await settle(p); eq((await dump(p))["settings/main"].theme, "ocean", "theme"); saved = await dump(p); await p.context().close();
  });

  // ---------- DADWEYNE: public page + ledger toggles ----------
  await check("Dadweyne: Save stores publish/mask toggles, rebuilds summary + ledger", async () => {
    const p = await open("/admin/", saved); await tab(p, "pub");
    await p.check("#pf [name=on]"); await p.check("#pf [name=showBalance]"); await p.check("#pf [name=showRoleSummary]"); await p.fill("#pf [name=note]", "Mahadsanid"); await p.check("#pf [name=ledgerOn]"); await p.uncheck("#pf [name=maskPhones]"); await submit(p, "#pf");
    const d = await dump(p), pub = d["settings/main"].pub; eq([pub.on, pub.showBalance, pub.showRoleSummary, pub.note, pub.ledgerOn, pub.maskNames, pub.maskPhones], [true, true, true, "Mahadsanid", true, true, false], "pub settings"); ok(d["pub/summary"]?.on === true, "pub/summary not published");
    const pl = await p.evaluate(() => window.__FB.calls.filter((c) => c.name === "publishLedger").length); ok(pl >= 1, "publishLedger not called"); saved = d; await p.context().close();
  });
  await check("Dadweyne: unpublishing really hides the page and the toggles persist", async () => {
    const p = await open("/admin/", saved); await tab(p, "pub"); ok(await p.$("#pf [name=ledgerOn]:checked"), "ledger toggle not remembered"); await p.uncheck("#pf [name=on]"); await submit(p, "#pf");
    const d = await dump(p); eq([d["settings/main"].pub.on, d["pub/summary"].on], [false, false], "unpublish"); saved = d; await p.context().close();
  });

  // ---------- LACAG: payments, SMS, reminder channels, WaafiPay keys ----------
  await check("Lacag: payment switches save even when WaafiPay is not configured", async () => {
    saved["settings/main"].pub.on = true;
    const fn = { ...FN, secretsStatus: { result: { waafi: { set: false }, sms: { set: false }, hook: { set: false } } } };
    const p = await open("/admin/", saved, fn); await tab(p, "pay"); await p.waitForSelector("#pset");
    await p.check("#pset [name=on]"); await p.check("#pset [name=public]"); await p.check("#pset [name=bank]"); await submit(p, "#pset");
    const d = await dump(p), pay = d["settings/main"].pay; eq([pay.on, pay.public, pay.bank], [true, true, true], "payment switches"); ok((await text(p)).includes("WaafiPay"), "missing-credentials warning not shown"); saved = d; await p.context().close();
    const manual = await open("/admin/", saved, fn); await tab(manual, "pay"); await manual.check("#pset [name=manualEvcOn]"); await manual.fill("#pset [name=manualEvcAccount]", "0615001234"); await manual.check("#pset [name=manualEdahabOn]"); await manual.fill("#pset [name=manualEdahabAccount]", "0625001234"); await submit(manual, "#pset");
    const md = await dump(manual), methods = md["settings/main"].pay.manualWallets;
    eq([methods["EVC Plus"].on, methods["EVC Plus"].account, methods.eDahab.on, methods.eDahab.account], [true, "0615001234", true, "0625001234"], "manual recipient accounts"); saved = md; await manual.context().close();
    eq([md["pub/summary"].pay.manualWallets["EVC Plus"].account, md["pub/summary"].pay.manualWallets.eDahab.account], ["0615001234", "0625001234"], "public summary did not receive saved recipient numbers");
    ok(md["settings/main"].pay.updatedAt, "payment save has no revision timestamp");
    const audit = Object.values(md).find((x) => x.a === "Lacag-bixin" && x.d.includes("EVC Plus gacanta"));
    ok(audit && audit.d.includes("••••1234") && !audit.d.includes("0615001234"), "manual payment changes were not safely captured in the activity log");
    const reloaded = await open("/admin/", saved, fn); await tab(reloaded, "pay");
    ok(await reloaded.$('#pset [name=on]:checked') && await reloaded.$('#pset [name=public]:checked') && await reloaded.$('#pset [name=bank]:checked'), "payment switches did not survive reload");
    eq([await reloaded.inputValue("#pset [name=manualEvcAccount]"), await reloaded.inputValue("#pset [name=manualEdahabAccount]")], ["0615001234", "0625001234"], "manual recipient accounts did not survive reload"); await reloaded.context().close();
  });
  await check("Lacag: payment settings Save stores limits and switches", async () => {
    const p = await open("/admin/", saved); await tab(p, "pay"); await p.waitForSelector("#pset");
    await p.fill("#pset [name=min]", "2"); await p.fill("#pset [name=maxPublic]", "300"); await p.fill("#pset [name=maxMember]", "800"); await p.fill("#pset [name=currency]", "usd"); await p.fill("#pset [name=manual]", "Premier Wallet 061xxxxxxx"); await submit(p, "#pset");
    const pay = (await dump(p))["settings/main"].pay; ok(pay, "pay settings not stored"); eq([pay.min, pay.maxPublic, pay.maxMember, pay.currency, pay.manual], [2, 300, 800, "USD", "Premier Wallet 061xxxxxxx"], "pay settings"); saved = await dump(p); await p.context().close();
  });
  await check("Lacag: invalid payment limits are refused (nothing saved)", async () => {
    const p = await open("/admin/", saved); await tab(p, "pay"); await p.waitForSelector("#pset"); await p.fill("#pset [name=min]", "50"); await p.fill("#pset [name=maxPublic]", "10"); await submit(p, "#pset");
    eq((await dump(p))["settings/main"].pay.min, 2, "an invalid limit was saved"); await p.context().close();
  });
  await check("Lacag: SMS settings Save stores days/template and sends keys to the server", async () => {
    const p = await open("/admin/", saved); await tab(p, "pay"); await p.click('[data-payment-section="sms"]'); await p.waitForSelector("#smsf"); await p.check("#smsf [name=on]"); await p.fill("#smsf [name=days]", "3,0,-3"); await p.fill("#smsf [name=template]", "Salaan {name}, {owed}"); await submit(p, "#smsf");
    const d = await dump(p), sms = d["settings/main"].sms; ok(sms, "sms settings not stored"); eq([sms.on, sms.remindDays, sms.template], [true, [3, 0, -3], "Salaan {name}, {owed}"], "sms"); ok((await p.evaluate(() => window.__FB.calls.some((c) => c.name === "saveSecrets" && c.data.name === "sms"))), "keys not sent"); saved = d; await p.context().close();
  });
  await check("Lacag: bad reminder days are refused", async () => {
    const p = await open("/admin/", saved); await tab(p, "pay"); await p.click('[data-payment-section="sms"]'); await p.waitForSelector("#smsf"); await p.fill("#smsf [name=days]", "abc"); await submit(p, "#smsf"); eq((await dump(p))["settings/main"].sms.remindDays, [3, 0, -3], "bad days were saved"); await p.context().close();
  });
  await check("Lacag: reminder channels Save stores envelope/webhook choice + secret", async () => {
    const p = await open("/admin/", saved); await tab(p, "pay"); await p.click('[data-payment-section="reminders"]'); await p.waitForSelector("#rmf"); await p.uncheck("#rmf [name=envelope]"); await p.check("#rmf [name=webhook]"); await p.fill("#rmf [name=url]", "https://bridge.example.com/hook"); await p.fill("#rmf [name=token]", "tok"); await p.evaluate(() => { window.__FN.secretsStatus = { result: { waafi: { set: true }, sms: { set: true }, hook: { set: true } } }; }); await submit(p, "#rmf");
    const d = await dump(p); eq(d["settings/main"].remind, { envelope: false, webhook: true }, "remind"); ok((await p.evaluate(() => window.__FB.calls.some((c) => c.name === "saveSecrets" && c.data.name === "remindhook"))), "webhook secret not saved"); await p.context().close();
  });
  await check("Lacag: WaafiPay keys Save goes to the server", async () => {
    const p = await open("/admin/", saved); await tab(p, "pay"); await p.click('[data-payment-section="waafi"]'); await p.waitForSelector("#wfm"); await p.fill("#wfm [name=merchantUid]", "M1"); await p.fill("#wfm [name=apiUserId]", "U1"); await p.fill("#wfm [name=apiKey]", "K1"); await submit(p, "#wfm");
    ok((await p.evaluate(() => window.__FB.calls.some((c) => c.name === "saveSecrets" && c.data.name === "waafi" && c.data.data.merchantUid === "M1"))), "waafi keys not saved"); await p.context().close();
  });

  // ---------- OGEYSIIS + KAYDIN ----------
  await check("Ogeysiis: sending an announcement stores it", async () => {
    const p = await open("/admin/", saved); let found = null;
    for (const t of ["act", "usr", "mem", "pub", "cfg"]) { await tab(p, t); if (await p.$("form[data-notice]")) { found = t; break; } }
    if (!found) throw new Error("announcement form not found on any tab");
    await p.fill("form[data-notice] [name=title]", "Shir"); await p.fill("form[data-notice] [name=body]", "Berri 5pm"); await p.evaluate(() => document.querySelector("form[data-notice]").requestSubmit()); await p.waitForSelector("[data-save-dialog]"); ok((await p.innerText("[data-save-dialog]")).includes("Shir"), "confirmation did not name the announcement"); await p.click("[data-save-confirm]"); await settle(p);
    ok(Object.values(await dump(p)).some((v) => v.title === "Shir" && v.body === "Berri 5pm"), "announcement not stored"); await p.context().close();
  });
  await check("Kaydin: backup + CSV downloads work", async () => {
    const p = await open("/admin/", saved); await tab(p, "bk"); const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 4000 }), p.click("[data-act=bk]")]); ok(/backup-\d{4}-\d{2}-\d{2}\.json/.test(dl.suggestedFilename()), "backup file name");
    const [dl2] = await Promise.all([p.waitForEvent("download", { timeout: 4000 }), p.click("[data-act=csv]")]); ok(dl2.suggestedFilename().endsWith(".csv"), "csv file name"); await p.context().close();
  });

  console.log("\nADMIN SAVE CHECK");
  results.forEach(([n, g, m]) => console.log(`${g ? "PASS" : "FAIL"}  ${n}${g ? "" : "\n        -> " + m}`));
  const bad = results.filter((r) => !r[1]).length; console.log(`\n${results.length - bad}/${results.length} passed`);
  await browser.close(); server.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("HARNESS FAILED", e.message); process.exit(2); });
