// Abtirsiin tree logic tests (no browser, no Firebase): node tests/lineage.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "assets", "js", "lineage-core.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lin-"));
fs.writeFileSync(path.join(tmp, "lineage-core.mjs"), fs.readFileSync(src, "utf8"));
const L = await import(pathToFileURL(path.join(tmp, "lineage-core.mjs")).href);

const N = (id, name, parentId = "", extra = {}) => ({ id, name, parentId, kind: "aabe", aliases: [], ...extra });
const nodes = [N("a", "Daarood", "", { kind: "qabiil" }), N("b", "Mareehaan", "a"), N("c", "Cabdi", "b", { aliases: ["Abdi"] }), N("d", "Diiriye", "c")];
const map = L.byId(nodes), kids = L.childrenMap(nodes);

assert.equal(L.normName("  Cabdi-Rashiid  "), "cabdi rashiid");
assert.equal(L.pathLabel("d", map), "Daarood › Mareehaan › Cabdi › Diiriye");
assert.deepEqual([...L.descendantIds("b", kids)].sort(), ["c", "d"]);

// moving: never under itself or its own descendants
assert.equal(L.canMove("b", "d", nodes), false);
assert.equal(L.canMove("b", "b", nodes), false);
assert.equal(L.canMove("d", "a", nodes), true);
assert.equal(L.canMove("d", "", nodes), true);

// a corrupt cycle in the data must not hang the page
const cyc = [N("x", "X", "y"), N("y", "Y", "x")];
assert.ok(L.pathOf("x", L.byId(cyc)).length <= 2);

// spelling variants
assert.deepEqual(L.cleanAliases("Abdi, abdi, Cabdii; Cabdi", "Cabdi"), ["Abdi", "Cabdii"]);
assert.equal(L.cleanAliases(Array.from({ length: 30 }, (_, i) => "n" + i)).length, L.MAX_ALIASES);
assert.equal(L.findDuplicate("abdi", "b", nodes)?.id, "c"); // alias counts as the same person
assert.equal(L.findDuplicate("Cabdi", "b", nodes, "c"), null); // editing itself is fine
assert.equal(L.findDuplicate("Cabdi", "a", nodes), null); // same name under another parent is allowed
assert.deepEqual(L.searchNodes("abdi", nodes).map((n) => n.id), ["c"]);
assert.deepEqual(L.searchNodes("   ", nodes), []);

// validation
assert.equal(L.validateNode({ name: "  ", kind: "aabe" }).ok, false);
assert.equal(L.validateNode({ name: "x".repeat(61), kind: "aabe" }).ok, false);
assert.equal(L.validateNode({ name: "A", kind: "bogus" }).ok, false);
assert.equal(L.validateNode({ name: "  Cabdi   Rashiid ", kind: "aabe" }).value.name, "Cabdi Rashiid");

// outline import
const o = L.parseOutline("Daarood\n  Mareehaan\n    Cabdi | Abdi | Cabdii\n      Diiriye\n  Dhulbahante\n-Warsangeli");
assert.deepEqual(o.errors, []);
assert.deepEqual(o.rows.map((r) => r.depth), [0, 1, 2, 3, 1, 1]);
assert.deepEqual(o.rows[2].aliases, ["Abdi", "Cabdii"]);
const plan = L.planImport(o.rows, ["1", "2", "3", "4", "5", "6"], "root", "aabe");
assert.deepEqual(plan.map((p) => p.parentId), ["root", "1", "2", "3", "1", "1"]);
assert.ok(L.parseOutline("A\n    B").errors.length === 1); // skipped a level
assert.ok(L.parseOutline("A\r\n\tB\r\n").errors.length === 0); // CRLF + tab
assert.ok(L.parseOutline(Array.from({ length: 301 }, (_, i) => "n" + i).join("\n")).errors.length === 1);

// file import: CSV (Excel style) and outline both become paths, then sync against the tree
const csv = "Jiilka 1,Jiilka 2,Jiilka 3\nQabiil A,Qolo A1,Cabdi | Abdi\n,,Maxamed\n,Qolo A2,\n";
const tb = L.parseTable(csv);
assert.deepEqual(tb.errors, []);
assert.deepEqual(tb.paths.map((p) => p.map((s) => s.name).join(">")), ["Qabiil A>Qolo A1>Cabdi", "Qabiil A>Qolo A1>Maxamed", "Qabiil A>Qolo A2"]);
assert.equal(L.parseTable("A;B\nC;D\n").paths.length, 2); // semicolon (European Excel) is detected
assert.equal(L.parseTable('"A, x",B\n').paths[0][0].name, "A, x"); // quoted comma
assert.ok(L.parseTable("A,,B\n").errors.length === 1); // blank cell in the middle
assert.deepEqual(L.parseTable("A,B\n,,C\n").paths[1].map((x) => x.name), ["A", "B", "C"]); // blank lead cells repeat the row above
assert.ok(L.parseTable("Magac\n").paths.length === 0); // header-only
let k = 0; const mk = () => "id" + ++k;
const empty = L.planSync(tb.paths, [], "", "aabe", mk);
assert.equal(empty.creates.length, 5);
assert.deepEqual(empty.creates.map((c) => c.parentId), ["", "id1", "id2", "id2", "id1"]); // parents before children
assert.deepEqual(empty.creates[2].aliases, ["Abdi"]);
// uploading again changes nothing; an edited copy only adds what is new
const existing = empty.creates;
const again = L.planSync(tb.paths, existing, "", "aabe", mk);
assert.equal(again.creates.length + again.updates.length, 0);
assert.equal(again.same, 5);
const edited = L.planSync(L.parseTable("Qabiil A,Qolo A1,Cabdi | Abdi | Cabdii\nQabiil A,Qolo A1,Cabdi,Diiriye\nQabiil A,Qolo A3\n").paths, existing, "", "aabe", mk);
assert.deepEqual(edited.creates.map((c) => c.name), ["Diiriye", "Qolo A3"]);
assert.deepEqual(edited.updates.map((u) => [u.name, u.aliases]), [["Cabdi", ["Abdi", "Cabdii"]]]);
assert.equal(L.planSync([[{ name: "Abdi", aliases: [] }]], [N("q", "Cabdi", "", { aliases: ["Abdi"] })]).creates.length, 0); // variant matches
// outline file under a chosen parent
const op = L.planSync(L.parseOutlinePaths("X\n  Y").paths, nodes, "b", "aabe", mk);
assert.deepEqual(op.creates.map((c) => c.parentId), ["b", op.creates[0].id]);
// export -> import round trip changes nothing
const exp = L.exportCsv(nodes);
assert.ok(exp.startsWith("\uFEFF"));
const rt = L.planSync(L.parseTable(exp).paths, nodes, "", "aabe", mk);
assert.equal(rt.creates.length + rt.updates.length, 0);
console.log("lineage tests passed");
