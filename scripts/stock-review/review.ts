import { readFileSync } from "node:fs";
import { openSimulation, quote, type Cost } from "./pricing";

interface Identity {
  brand: string;
  code: string;
  gtin: string;
  presentation: string;
  capacity: string;
  color: string;
  kit: string[];
}
interface Link { supplier: string; ref: string }
interface Item {
  product: string;
  variant: string;
  sku: string;
  category: string;
  identity: Identity;
  links: Link[];
  own: number | null;
  active: boolean;
  mode: string;
  automatic: boolean;
  retail: string;
  wholesale: string;
  payments: string[];
}
interface Observation extends Link {
  identity?: Identity;
  signal: string;
  evidence: string;
  checkedAt: string;
  validUntil: string;
  charged?: boolean;
  includesVAT?: boolean;
  cost?: Cost;
}
export interface Batch {
  items: Item[];
  observations: Observation[];
  methods: Record<string, { confirmed: boolean; validUntil: string }>;
  publicRate: string;
  rateValidUntil: string;
}

export function fixtures(now = Date.now()): Batch {
  const read = (name: string) => JSON.parse(
    readFileSync(`scripts/stock-review/fixtures/${name}.json`, "utf8"),
    (_, value) => value === "@consulta" ? new Date(now).toISOString()
      : value === "@vence" ? new Date(now + 3600_000).toISOString() : value,
  );
  return { items: read("mya"), ...read("providers") };
}

const sources = new Map([
  ["Atacado USA", ["cosmética", "perfumería"]],
  ["Star Company", ["cosmética", "perfumería"]],
  ["TOTAL Oficial", ["herramientas"]],
  ["Atacado Connect", ["electrónica"]],
]);

function exact(a: Identity, b?: Identity) {
  if (!a || !b || !(a.code?.trim() || a.gtin?.trim())) return false;
  const fields = ["brand", "presentation", "capacity", "color"] as const;
  return fields.every(k => a[k]?.trim() && a[k] === b[k])
    && a.code === b.code && a.gtin === b.gtin
    && Array.isArray(a.kit) && Array.isArray(b.kit)
    && a.kit.every(part => part.trim())
    && JSON.stringify([...a.kit].sort()) === JSON.stringify([...b.kit].sort());
}

const unavailable = "sin stock temporal";
const discontinued = "discontinuado confirmado";
const doubtful = "coincidencia dudosa";
const unknown = "no verificable";
const signals = new Map([
  ["stock_confirmado", "disponible"], ["agotado_confirmado", unavailable],
  ["baja_explícita", discontinued], ["404", "no encontrado"], ["búsqueda_vacía", "no encontrado"],
]);

function classify(item: Item, link: Link, obs: Observation | undefined, ambiguous: boolean, now: number) {
  if (ambiguous || !item.sku?.trim() || !item.product || typeof item.variant !== "string" || !link.ref?.trim()
    || !sources.get(link.supplier)?.includes(item.category)) return doubtful;
  if (!obs?.evidence?.trim() || !(Date.parse(obs.checkedAt) <= now && now < Date.parse(obs.validUntil))) return unknown;
  const state = signals.get(obs.signal);
  if (!state || state === "no encontrado") return state ?? unknown;
  return exact(item.identity, obs.identity) ? state : doubtful;
}

function action(item: Item, state: string, states: string[]) {
  if (item.active !== true) return "mantener pausa y revisar";
  if (state !== unavailable && state !== discontinued) return "revisar sin cambios";
  if (item.own !== null && item.own > 0) return "conservar stock propio";
  if (states.includes("disponible")) return "revisar otra fuente disponible";
  if (item.own === 0 && item.mode === "supplier" && states.every(s => s === unavailable || s === discontinued)) {
    return "pausar solo venta por proveedor de esta identidad";
  }
  return "revisar sin cambios";
}

const key = (link: Link) => JSON.stringify([link.supplier, link.ref]);
const sku = (item: Item) => item.sku?.trim().toUpperCase();
const identity = (item: Item) => JSON.stringify([item.product, item.variant]);

function sameAmount(a: string, b: string) {
  const normalize = (s: string) => s?.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return normalize(a) === normalize(b);
}

function group<T>(rows: T[], by: (row: T) => string) {
  const index = new Map<string, T[]>();
  for (const row of rows) {
    const id = by(row);
    if (!index.has(id)) index.set(id, []);
    index.get(id)!.push(row);
  }
  return index;
}

export async function review(batch: Batch, now = Date.now()) {
  const db = await openSimulation(batch.methods);
  try {
    const rows = [];
    const links = group(batch.items.flatMap(i => i.links), key);
    const bySku = group(batch.items, sku);
    const byIdentity = group(batch.items, identity);
    const byLink = group(batch.observations, o => key(o));
    for (const item of batch.items) {
      const duplicate = bySku.get(sku(item))!.length > 1 || byIdentity.get(identity(item))!.length > 1;
      const matches = (item.links.length ? item.links : [{ supplier: "", ref: "" }]).map(link => {
        const observations = byLink.get(key(link)) ?? [];
        const obs = observations.length === 1 ? observations[0] : undefined;
        const ambiguous = duplicate || observations.length > 1 || (links.get(key(link))?.length ?? 0) > 1;
        return { link, obs, state: classify(item, link, obs, ambiguous, now) };
      });
      for (const { link, obs, state } of matches) {
        const cost = obs?.cost;
        const eligible = state === "disponible" && item.active === true && item.automatic === true
          && item.mode === "supplier" && obs?.charged === true && cost && cost.checkedAt === obs.checkedAt
          && (link.supplier !== "TOTAL Oficial" || obs.includesVAT === true);
        const price = eligible && now < Date.parse(batch.rateValidUntil) ? await quote(db, cost, item.payments, batch.publicRate) : null;
        const changed = price && (!sameAmount(price.retail, item.retail) || !sameAmount(price.wholesale, item.wholesale));
        rows.push({
          muestra: "FICTICIA", producto: item.product, variante: item.variant, sku: item.sku,
          rubro: item.category, proveedor: link.supplier, referencia: link.ref,
          evidencia: obs?.evidence ?? "", consulta: obs?.checkedAt ?? "", estado: state,
          stock_propio: item.own ?? "", accion_stock: action(item, state, matches.map(m => m.state)),
          minorista_usd: item.retail, mayorista_usd: item.wholesale,
          propuesto_minorista_usd: price?.retail ?? "", propuesto_mayorista_usd: price?.wholesale ?? "",
          accion_precio: price ? (changed ? "revisar cambio" : "mantener") : "sin propuesta",
          motivo: duplicate ? "SKU o identidad duplicada" : !obs ? "sin observación única"
            : state === "disponible" && !price && item.active && item.automatic ? "revisar costo, vigencia y comisiones" : obs.signal,
        });
      }
    }
    return rows;
  } finally {
    await db.close();
  }
}

export function csv(rows: Awaited<ReturnType<typeof review>>) {
  if (!rows.length) throw new Error("Muestra vacía");
  const cell = (v: string | number) => {
    const safe = String(v).replace(/^(?=\s*[=+@-])/, "'");
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return [Object.keys(rows[0]), ...rows.map(row => Object.values(row))]
    .map(row => row.map(cell).join(",")).join("\n") + "\n";
}
