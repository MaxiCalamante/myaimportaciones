import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { csv, fixtures, review } from "../scripts/stock-review/review";
import { openSimulation, quote } from "../scripts/stock-review/pricing";

test("four fictitious sources, exact variants and protected stock", async () => {
  const batch = fixtures();
  const rows = await review(batch);
  const sample = readFileSync("scripts/stock-review/fixtures/example.csv", "utf8");
  const normalize = (s: string) => s.replaceAll("\r\n", "\n").replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "DATE");
  assert.equal(normalize(csv(rows)), normalize(sample));
  assert.equal(new Set(rows.map(r => r.proveedor)).size, 4);
  assert.equal(new Set(rows.map(r => r.estado)).size, 6);
  assert.deepEqual(rows.filter(r => r.accion_stock.startsWith("pausar")).map(r => r.variante), ["rojo"]);
  assert.equal(rows.find(r => r.stock_propio === 2)?.accion_stock, "conservar stock propio");
  assert.match(rows.find(r => r.sku === "S-30")!.accion_stock, /otra fuente/);
  assert.match(rows.find(r => r.sku === "P-100")!.accion_stock, /mantener pausa/);
  assert.equal(rows.find(r => r.sku === "E-1")?.estado, "no verificable");
  assert.equal(rows.filter(r => r.sku === "DUP" && r.estado === "coincidencia dudosa").length, 2);
  assert.equal(rows.filter(r => r.propuesto_minorista_usd).length, 1);
  // TOTAL: 80 incl. VAT + 8 carrier + 12 freight. Worst method charges 5% + 2.
  assert.equal(rows[0].propuesto_minorista_usd, "156.93");
  assert.equal(rows[0].propuesto_mayorista_usd, "132.47");
  assert.equal(rows[0].accion_precio, "revisar cambio");
  assert.match(csv([{ ...rows[0], evidencia: '=A1,"x"' }]), /"'=A1,""x"""/);
});

test("ambiguous or unverified observations never justify a pause or price", async () => {
  const batch = fixtures();
  const signals = ["404", "redirección", "búsqueda_vacía", "cotizar", "timeout"];
  const changes = [
    ...signals.map(signal => ({ signal })),
    { validUntil: "2020-01-01" }, { evidence: "" }, { includesVAT: false }, { charged: false },
    ...["brand", "code", "gtin", "presentation", "capacity", "color", "kit"].map(k => ({
      identity: { ...batch.items[0].identity, [k]: k === "kit" ? ["taladro"] : "otro" },
    })),
  ];
  const original = batch.observations[0];
  batch.items = changes.map((_, i) => ({
    ...batch.items[0], product: String(i), sku: String(i), links: [{ supplier: original.supplier, ref: String(i) }],
  }));
  batch.observations = changes.map((change, i) => ({ ...original, ...change, ref: String(i) }));
  const rows = await review(batch);
  assert.ok(rows.every(r => !r.propuesto_minorista_usd && !r.propuesto_mayorista_usd && !r.accion_stock.startsWith("pausar")));
  assert.deepEqual(rows.slice(0, 5).map(r => r.estado),
    ["no encontrado", "no verificable", "no encontrado", "no verificable", "no verificable"]);
  assert.ok(rows.slice(-7).every(r => r.estado === "coincidencia dudosa"));
});

test("missing cost, currency, validity, evidence or enabled fee blocks both prices", async () => {
  const batch = fixtures();
  const cost = batch.observations[0].cost!;
  const db = await openSimulation(batch.methods);
  try {
    for (const change of [
      { origin: "" }, { currency: "" }, { checkedAt: "2020-01-01" }, { carrier: {} },
      { costsComplete: false }, { components: [{ id: "x", group: "sale" }] },
      { identityVerified: false }, { accountingConfirmed: false },
    ]) {
      assert.equal(await quote(db, Object.assign({}, cost, change), ["transferencia"], batch.publicRate), null);
    }
    assert.equal(await quote(db, cost, [], batch.publicRate), null);
    assert.deepEqual(await quote(db, cost, ["transferencia"], batch.publicRate), { retail: "142.86", wholesale: "121.96" });
    delete batch.methods.mercado_pago;
    await db.query("update store_profitability_policy set methods=$1", [batch.methods]);
    assert.equal(await quote(db, cost, batch.items[0].payments, batch.publicRate), null);
  } finally {
    await db.close();
  }
});

test("unknown alternate, unverified own count, repeated evidence and manual price require review", async () => {
  const batch = fixtures();
  batch.observations[3].signal = "timeout";
  batch.items[1].own = null;
  batch.items[0].automatic = false;
  batch.observations.push(batch.observations[4]);
  const rows = await review(batch);
  assert.ok(rows.every(r => !r.propuesto_minorista_usd && !r.propuesto_mayorista_usd));
  assert.ok(rows.every(r => !r.accion_stock.startsWith("pausar")));
  assert.equal(rows.find(r => r.sku === "P-50")?.estado, "coincidencia dudosa");
});
