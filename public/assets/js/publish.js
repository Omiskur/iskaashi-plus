import { sum, THEMES, WALLETS, OTHER_PROVIDERS, ALL_WALLETS, PUBLIC_PAYMENT_CATEGORIES, ROLES, roleKeys, roleNames } from "./common.js?v=26";

const PUBLIC_ROLE_KEYS = ["admin", "treasurer", "secretary", "membership_coordinator", "collector", "communications_officer"];

// Public role totals contain no identities; names require a recorded opt-in.
export function buildSummary(D) {
  const p = D.cfg.pub || {};
  if (!p.on) return { on: false, at: new Date().toISOString() };
  const activeMembers = D.members.filter((m) => (m.membershipStatus || "active") === "active");
  const activeMemberIds = new Set(activeMembers.map((member) => member.id));
  const inc = sum("in", D.tx), exp = sum("out", D.tx), cm = p.campaigns || {};
  const campaigns = Object.entries(cm).filter(([n, v]) => v.on && D.tx.some((x) => x.ev === n)).map(([name, v]) => {
    const l = D.tx.filter((x) => x.ev === name);
    return { name, collected: sum("in", l), spent: sum("out", l), target: v.target || 0, donors: new Set(l.filter((x) => x.type === "in").map((x) => (x.party === "public" ? "p:" + x.id : x.party))).size };
  });
  const roleUsers = (D.users || []).filter((u) => (u.accountStatus || "active") === "active").map((u) => {
    const roles = roleKeys(u);
    return { user: u, roles: roles.includes("pending") ? [] : roles.filter((r) => PUBLIC_ROLE_KEYS.includes(r) && Object.prototype.hasOwnProperty.call(ROLES, r)) };
  }).filter(({ user, roles }) => roles.length && (!user.memberId || activeMemberIds.has(user.memberId)));
  const showRoleSummary = p.showRoleSummary !== false;
  const showMemberCount = p.showMemberCount !== false;
  const roleCounts = showRoleSummary ? PUBLIC_ROLE_KEYS.map((role) => ({
    role: ROLES[role],
    count: roleUsers.filter((u) => u.roles.includes(role)).length,
  })).filter((item) => item.count > 0) : [];
  const roleMembers = showRoleSummary ? roleUsers.filter(({ user, roles }) => user.publicRoleConsent === true && !roleKeys(user).includes("pending"))
    .map(({ user, roles }) => ({ name: String(user.name || "").trim(), roles: roleNames({ roles }) }))
    .filter((u) => u.name && u.roles.length)
    .sort((a, b) => a.name.localeCompare(b.name)) : [];
  const pc = D.cfg.pay || {}, configuredCategories = Array.isArray(pc.categories) ? pc.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : [];
  const categories = configuredCategories.length ? configuredCategories : PUBLIC_PAYMENT_CATEGORIES;
  const pay = pc.on && pc.public ? { min: pc.min || 1, max: pc.maxPublic || 500, updatedAt: typeof pc.updatedAt === "string" ? pc.updatedAt.slice(0, 40) : "", manual: pc.manual || "", wallets: (Array.isArray(pc.wallets) ? pc.wallets : WALLETS).filter((w) => WALLETS.includes(w)), categories, providers: Object.fromEntries(OTHER_PROVIDERS.filter((p) => pc.providers?.[p.id]?.on).map((p) => { const c = pc.providers[p.id], man = c.mode === "manual"; return [p.id, { on: true, mode: man ? "manual" : "auto", account: man ? String(c.account || "").slice(0, 80) : "" }]; })), manualWallets: Object.fromEntries(Object.entries(pc.manualWallets || {}).filter(([w, c]) => ALL_WALLETS.includes(w) && c?.on && typeof c.account === "string" && c.account.trim()).map(([w, c]) => [w, { on: true, account: c.account.trim().slice(0, 80) }])), logos: Object.fromEntries(Object.entries(pc.logos || {}).filter(([k, v]) => ALL_WALLETS.includes(k) && typeof v === "string" && v.startsWith("data:image/"))) } : null;
  return { on: true, rolePolicyVersion: 1, theme: THEMES.some((t) => t.id === D.cfg.theme) ? D.cfg.theme : "teal", org: D.cfg.org, cur: D.cfg.cur, at: new Date().toISOString(), note: p.note || "", how: p.how || "", contact: p.contact || "", showBalance: !!p.showBalance, balance: p.showBalance ? inc - exp : null, income: p.showBalance ? inc : null, expense: p.showBalance ? exp : null, showMemberCount, members: showMemberCount ? activeMembers.length : null, families: showMemberCount ? new Set(activeMembers.map((m) => m.family).filter(Boolean)).size : null, showRoleSummary, roleCounts, roleMembers, campaigns, pay };
}
