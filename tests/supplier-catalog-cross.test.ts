import test from "node:test";
import assert from "node:assert/strict";
import Papa from "papaparse";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { privateCatalog, type PrivateCatalog } from "../src/lib/supplier-catalog-export";
import { cross } from "../scripts/stock-review/cross";

const url = "https://www.totalherramientasoficial.com.py/produto/ejemplo-999.html";
const observation = {
  proveedor: "TOTAL Oficial", referencia: "0999", consulta: "2026-12-13 UTC", url_ficha: url,
  producto: "Artículo ficticio, medida 375 mm", estado_fuente_o_identidad: "no verificable",
  señal_stock: "Comprar", marca: "Ejemplo", modelo_fabricante: "DEMO-X", gtin: "",
  atributos_json: JSON.stringify({ Longitud: "375 mm" }), moneda: "USD", precio_publicado: "10.00",
};
const csv = (row = observation) => "\uFEFF" + Papa.unparse([row]);
function catalog() {
  return privateCatalog({
    products: [{
      id: "p1", title: "Nombre diferente", sku: "0001", brand: "Ejemplo", model: "DEMO-X",
      specifications: { Longitud: "375 mm" }, source_url: url, is_active: true,
      commercial_status: "AVAILABLE", stock_verified_at: null, deleted: false, own_stock: null,
      has_variants: false, category_id: undefined, stock: 0, retail_price: 987654321, fulfillment_mode: "supplier", supplier_available: true,
    }], variants: [], suppliers: [], offers: [], costs: [],
  });
}
function match(c: PrivateCatalog, row = observation) {
  return cross(JSON.stringify(c), csv(row))[0];
}

test("private projection preserves IDs and unknown stock, without cost or price data", () => {
  const c = catalog();
  assert.doesNotMatch(JSON.stringify(c), /987654321|landed_cost|origin_cost/);
  const r = match(c);
  assert.equal(r.motivo, "");
  assert.equal(r.sku, "0001");
  assert.equal(r.stock_propio, "");
  assert.match(r.accion_stock, /Verificar disponibilidad/);
  assert.equal(r.minorista_usd, "");
  assert.equal(r.mayorista_usd, "");
  assert.match(r.accion_precio, /Sin propuesta/);
  c.products[0].active = false;
  assert.match(match(c).accion_stock, /sin reactivar/);
});

test("duplicate SKU and 375 vs 381 mm never produce a change", () => {
  const c = catalog();
  c.products.push({ ...c.products[0], id: "p2", sku: " 0001 ", source: "" });
  const duplicate = match(c);
  assert.match(duplicate.motivo, /SKU/);
  c.products.pop();
  const different = match(c, { ...observation, atributos_json: '{"Longitud":"381 mm"}' });
  assert.match(different.motivo, /longitud/);
  c.products[0].title = "Artículo 381 mm";
  const conflict = match(c);
  assert.match(conflict.motivo, /medida/);
  for (const row of [duplicate, different, conflict]) {
    assert.equal(row.accion_stock, "Sin cambios");
    assert.equal(row.minorista_usd + row.mayorista_usd, "");
  }
});

test("variant needs its own explicit verified offer, exact options and unique link", () => {
  const c = catalog();
  c.products[0].hasVariants = true;
  c.variants.push({ id: "v1", productId: "p1", sku: "VA", active: true, status: "AVAILABLE",
    mode: "supplier", stock: 4, verifiedAt: null, title: "Variante", options: { Color: "Azul" } });
  assert.ok(match(c).motivo);
  c.offers.push({ productId: "p1", variantId: "v1", url, supplier: "total", reference: "0999",
    verification: "verified", brand: "Ejemplo", model: "DEMO-X", gtin: null, variantKey: "azul" });
  assert.match(match(c).motivo, /Color/);
  const row = { ...observation, atributos_json: '{"Longitud":"375 mm","Color":"Azul"}' };
  assert.equal(match(c, row).motivo, "");
  assert.equal(match(c, row).id_variante, "v1");
  assert.equal(match(c, row).stock_propio, 4);
  c.offers.push({ ...c.offers[0], variantId: "v2" });
  assert.match(match(c, row).motivo, /varias ofertas/);
});

test("title, unrelated URL, wrong GTIN or doubtful evidence cannot establish identity", () => {
  const c = catalog();
  c.products[0].title = observation.producto;
  assert.ok(match(c, { ...observation, url_ficha: url + "x" }).motivo);
  assert.ok(match(c, { ...observation, gtin: "12345678" }).motivo);
  assert.ok(match(c, { ...observation, estado_fuente_o_identidad: "coincidencia dudosa" }).motivo);
  assert.ok(match(c, { ...observation, modelo_fabricante: "" }).motivo);
  assert.ok(match(c, { ...observation, atributos_json: "" }).motivo);
});

test("legacy partial exports and missing snapshot keep each observation pending", () => {
  for (const input of [null, "ID,Producto,Costo Landed (ARS)\np1,Ejemplo,20",
    "Código,Producto,Enlace Web\nSHORT,Ejemplo,web", "ID Auditoria,Producto,SKU\na,Ejemplo,0001"]) {
    const rows = cross(input, csv());
    assert.equal(rows.length, 1);
    assert.match(rows[0].motivo, /privada/);
    assert.equal(rows[0].accion_stock, "Sin cambios");
  }
  assert.throws(() => cross("{}", csv()), /incompleta/);
  assert.throws(() => cross(null, "x,y\n1,2"), /columna/);
});

test("offline CLI splits quoted CSV into two private files and neutralizes formulas", () => {
  const root = mkdtempSync(join(tmpdir(), "mya-cross-"));
  try {
    writeFileSync(join(root, "catalog.json"), JSON.stringify(catalog()));
    const other = { ...observation, referencia: "200", producto: "=1+2", url_ficha: url + "x" };
    writeFileSync(join(root, "observations.csv"), Papa.unparse([observation, other]));
    const log = execFileSync(process.execPath, ["--import", pathToFileURL(createRequire(resolve("package.json")).resolve("tsx")).href,
      resolve("scripts/stock-review/cross-cli.ts"), "catalog.json", "observations.csv"],
      { cwd: root, encoding: "utf8" });
    assert.match(log, /1 coincidencias exactas, 1 pendientes/);
    const base = join(root, "scratch/suppliers-private");
    const dir = join(base, readdirSync(base)[0]);
    const read = (name: string) => {
      const file = join(dir, name + ".csv");
      if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o077, 0);
      const parsed = Papa.parse<Record<string, string>>(readFileSync(file, "utf8"), { header: true });
      assert.equal(parsed.data.length, 1);
      return parsed.data[0];
    };
    assert.equal(read("coincidencias").sku, "0001");
    assert.equal(read("pendientes").producto, "'=1+2");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
