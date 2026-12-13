import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import Papa from "papaparse";
import { cross } from "./cross";

function main() {
  const [catalog, observations, ...extra] = process.argv.slice(2);
  if (!catalog || !observations || extra.length) {
    throw new Error("Uso: node --import tsx scripts/stock-review/cross-cli.ts <catálogo o --sin-catalogo> <observaciones.csv>");
  }
  const rows = cross(catalog === "--sin-catalogo" ? null : readFileSync(catalog, "utf8"),
    readFileSync(observations, "utf8"));
  const root = "scratch/suppliers-private";
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(root + "/cruce-");
  const fields = Object.keys(rows[0]);
  const exact = rows.filter(r => !r.motivo);
  const pending = rows.filter(r => r.motivo);
  for (const [name, data] of [["coincidencias", exact], ["pendientes", pending]] as const) {
    const csv = Papa.unparse({ fields, data }, { escapeFormulae: /^\s*[=+@-]|^[\t\r\n]/, quotes: true });
    writeFileSync(dir + "/" + name + ".csv", "\uFEFF" + csv, { flag: "wx", mode: 0o600 });
  }
  console.log(`${exact.length} coincidencias exactas, ${pending.length} pendientes. Salida en ${dir}`);
}
try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "No se pudo completar el cruce.");
  process.exitCode = 1;
}
