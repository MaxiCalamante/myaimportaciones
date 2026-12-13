import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { csv, fixtures, review } from "./review";

async function main() {
  const rows = await review(fixtures());
  const root = "scratch/suppliers-private";
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const file = mkdtempSync(root + "/revision-") + "/propuestas.csv";
  writeFileSync(file, csv(rows), { flag: "wx", mode: 0o600 });
  console.log(`Simulación ficticia: ${rows.length} filas en ${file}`);
}
void main();
