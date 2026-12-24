import "server-only";
import { getAdminClient } from "./admin-auth";
import { readAllPages } from "./read-all-pages";
import { readAdminProducts } from "./admin-catalog-read";
import type { IntelligenceSupplier, SupplierOffer } from "./supplier-intelligence";
import { readSupplierHistory } from "./supplier-history";
import type { ProductCost } from "./product-profit";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TrackingConfig } from "./supplier-automation";

export class SupplierWorkspaceReadError extends Error {
  constructor(readonly section: string, readonly code: string) {
    super(`No se pudo cargar ${section} · ${code}.`);
    this.name = "SupplierWorkspaceReadError";
  }
}

function errorCode(error: unknown, status?: number) {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  return /^(?:[A-Z0-9]{5}|PGRST[0-9]{3})$/.test(code)
    ? code : status && status >= 400 ? `HTTP ${status}` : "SIN_RESPUESTA";
}

async function checked<T extends { error: unknown; status?: number }>(section: string, query: PromiseLike<T>): Promise<T> {
  try {
    const result = await query;
    if (result.error) throw new SupplierWorkspaceReadError(section, errorCode(result.error, result.status));
    return result;
  } catch (error) {
    if (error instanceof SupplierWorkspaceReadError) throw error;
    throw new SupplierWorkspaceReadError(section, errorCode(error));
  }
}

async function rows<T>(section: string, query: PromiseLike<{ data: T[] | null; error: unknown; status?: number }>) {
  const result = await checked(section, query);
  if (!Array.isArray(result.data)) throw new SupplierWorkspaceReadError(section, "SIN_DATOS");
  return { ...result, data: result.data };
}

async function optional<T>(issues: string[], name: string, read: () => Promise<T>) {
  try { return await read(); }
  catch (error) {
    // Never serialize private request details.
    const issue = error instanceof SupplierWorkspaceReadError ? error : new SupplierWorkspaceReadError(name, errorCode(error));
    issues.push(issue.message);
    console.warn("Compras y proveedores", issue.section, issue.code);
    return null;
  }
}

export interface TrackingWorkspace {
  config: TrackingConfig;
  snapshotAt: string;
  queueTotal: number;
  queueErrors: number;
  issues: Array<{ id: string; product_id: string | null; source_url: string; state: string; last_error: string | null; next_run_at: string; attempts: number }>;
  health: Array<{ supplier_id: string; status: string; message: string | null; last_attempt_at: string | null; last_success_at: string | null; products_seen: number }>;
  runs: Array<{ id: string; worker: string; started_at: string; completed_at: string | null; status: string; report: Record<string, unknown> }>;
  searches: Array<{ id: string; query: string; state: string; created_at: string }>;
  decisions: Array<{ id: string; product_id: string; old_price: number | null; new_price: number | null; status: string; reason: string; basis?: {kind?:string} }>;
}

async function readTrackingWorkspace(db: SupabaseClient): Promise<TrackingWorkspace | null> {
  const settings = await checked("supplier_tracking_settings", db.from("supplier_tracking_settings").select("config").eq("id", true).single());
  if (!settings.data?.config) return null;
  const [queue, errors, health, runs, searches, decisions, issues] = await Promise.all([
    checked("supplier_sync_queue (total)", db.from("supplier_sync_queue").select("id", { count: "exact", head: true })),
    checked("supplier_sync_queue (errores)", db.from("supplier_sync_queue").select("id", { count: "exact", head: true }).in("state", ["retry", "blocked"])),
    rows("supplier_source_health", db.from("supplier_source_health").select("*")),
    rows("supplier_sync_runs", db.from("supplier_sync_runs").select("*").order("started_at", { ascending: false }).limit(50)),
    rows("supplier_search_requests", db.from("supplier_search_requests").select("id,query,state,created_at").order("created_at", { ascending: false }).limit(12)),
    rows("supplier_price_decisions", db.from("supplier_price_decisions").select("id,product_id,old_price,new_price,status,reason,basis").order("created_at", { ascending: false }).limit(30)),
    rows("supplier_sync_queue (incidencias)", db.from("supplier_sync_queue").select("id,product_id,source_url,state,last_error,next_run_at,attempts").in("state", ["retry", "blocked"]).order("next_run_at").limit(50)),
  ]);
  if (queue.count === null || errors.count === null) throw new SupplierWorkspaceReadError("supplier_sync_queue (conteo)", "SIN_DATOS");
  return {
    snapshotAt: new Date().toISOString(),
    config: settings.data.config as TrackingConfig,
    issues: issues.data ?? [],
    queueTotal: queue.count,
    queueErrors: errors.count,
    health: health.data ?? [],
    runs: runs.data ?? [],
    searches: searches.data ?? [],
    decisions: decisions.data ?? [],
  };
}

interface SupplyState {
  is_active: boolean | null;
  commercial_status: string | null;
  stock_verified_at: string | null;
}

export interface WorkspaceProduct extends SupplyState {
  specifications: Record<string, string> | null;
  source_url: string | null;
  deleted: boolean;
  own_stock: number | null;
  id: string; title: string; brand: string; model: string; sku: string; retail_price: number; stock: number; fulfillment_mode: string; supplier_available: boolean; has_variants?: boolean; category_id?: string }
export interface WorkspaceCategory { id: string; name: string; slug: string }
export interface WorkspaceVariant extends SupplyState {
  stock: number | null;
  fulfillment_mode: string | null;
  id: string; product_id: string; title: string; sku: string | null; retail_price: number; options: Record<string, string> }
export interface CrosslinkWorkspace {
  jobs: Array<{ id: string; supplier_id: string; kind: string; query: string; source_url: string; product_ids: string[]; state: string; last_success_at: string | null; last_error: string | null; report: { seen?: number; linked?: number; complete?: boolean } }>;
  decisions: Array<{ id: string; offer_id: string; product_id: string | null; variant_id: string | null; status: string; method: string | null; reason: string; created_at: string }>;
}

async function readCrosslinkWorkspace(db: SupabaseClient): Promise<CrosslinkWorkspace | null> {
  const [jobs, decisions] = await Promise.all([
    readAllPages<CrosslinkWorkspace["jobs"][number]>((from, to) => rows("supplier_discovery_jobs", db.from("supplier_discovery_jobs").select("id,supplier_id,kind,query,source_url,product_ids,state,last_success_at,last_error,report").order("id").range(from, to))),
    rows("supplier_link_decisions", db.from("supplier_link_decisions").select("id,offer_id,product_id,variant_id,status,method,reason,created_at").order("created_at", { ascending: false }).limit(100)),
  ]);
  return { jobs, decisions: decisions.data };
}

/** Essential admin identity reads only: no tracking, history or external supplier request. */
export async function readSupplierIdentity(db: SupabaseClient) {
  const supplierResult = await rows("suppliers", db.from("suppliers").select("id,name,website,official_key,query_mode,automation_authorized,freshness_hours,is_active,capabilities").eq("is_active",true).order("name"));
  const [offers, products, costs, variants] = await Promise.all([
    readAllPages<SupplierOffer>((from, to) => rows("supplier_offers", db.from("supplier_offers").select("*").order("id").range(from, to))),
    readAllPages<Record<string, unknown>>((from, to) => rows("products / admin_catalog_page", readAdminProducts(db, { from, size: to - from + 1 }))),
    readAllPages<ProductCost>((from, to) => rows("product_costs", db.from("product_costs").select("*").order("product_id").range(from, to))),
    readAllPages<WorkspaceVariant>((from, to) => rows("product_variants", db.from("product_variants").select("id,product_id,title,sku,retail_price,options,stock,stock_verified_at,is_active,commercial_status,fulfillment_mode").order("id").range(from, to))),
  ]);
  return {
    suppliers: supplierResult.data as IntelligenceSupplier[],
    offers,
    costs,
    variants,
    products: products.map(p => ({
      id: String(p.id),
      title: String(p.title),
      brand: String(p.brand ?? ""),
      model: String(p.model ?? ""),
      sku: String(p.sku ?? ""),
      is_active: typeof p.is_active === "boolean" ? p.is_active : null,
      commercial_status: typeof p.commercial_status === "string" ? p.commercial_status : null,
      stock_verified_at: typeof p.stock_verified_at === "string" ? p.stock_verified_at : null,
      own_stock: typeof p.stock === "number" ? p.stock : null,
      source_url: typeof p.source_url === "string" ? p.source_url : null,
      deleted: !!p.deleted_at,
      specifications: (p.specifications ?? null) as Record<string, string> | null,
      retail_price: Number(p.retail_price),
      stock: Number(p.stock),
      fulfillment_mode: String(p.fulfillment_mode),
      supplier_available: Boolean(p.supplier_available),
      has_variants: Boolean(p.has_variants),
      category_id: p.category_id ? String(p.category_id) : undefined,
    })),
  };
}

export async function readSupplierWorkspace() {
  // Never catch or downgrade authentication/authorization failures.
  return readSupplierWorkspaceFromClient(await getAdminClient());
}

/** Server-only read helper; accepts the administrator-scoped client, or a synthetic test client. */
export async function readSupplierWorkspaceFromClient(db: SupabaseClient) {
  const workspaceIssues: string[] = [];
  const [identity, history, automation, crosslinks, categoriesResult] = await Promise.all([
    readSupplierIdentity(db),
    readSupplierHistory(db),
    optional(workspaceIssues, "Seguimiento", () => readTrackingWorkspace(db)),
    optional(workspaceIssues, "Vínculos asistidos", () => readCrosslinkWorkspace(db)),
    optional(workspaceIssues, "categories", () => rows("categories", db.from("categories").select("id,name,slug").order("display_order"))),
  ]);
  return {
    ...identity,
    automation,
    crosslinks,
    categories: categoriesResult ? categoriesResult.data as WorkspaceCategory[] : null,
    workspaceIssues,
    ...history,
  };
}

export type SupplierWorkspaceData = NonNullable<Awaited<ReturnType<typeof readSupplierWorkspace>>>;
