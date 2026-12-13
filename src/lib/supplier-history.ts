import type { SupabaseClient } from "@supabase/supabase-js";
import type { ImportInput, ImportPolicy, calculateImport } from "./import-costs";
import type { SupplierOffer } from "./supplier-intelligence";

export interface PolicyVersion { id: string; config: ImportPolicy; created_at: string }
export interface SavedSimulation { id: string; title: string; input: ImportInput; result: ReturnType<typeof calculateImport>; policy_id: string; created_at: string }
export interface SupplierProposal { id: string; offer_id: string; kind: string; status: string; before_value: Partial<SupplierOffer> | null; after_value: Partial<SupplierOffer>; created_at: string }

interface Purchase { simulation_id: string }
interface Observation { id: string; offer_id: string; kind: string; observed_at: string; recorded_at: string }

const sections = {
  import_cost_policies: "Tarifas del pasador",
  import_simulations: "Simulaciones guardadas",
  supplier_proposals: "Propuestas",
  import_purchases: "Compras registradas",
  supplier_observations: "Consultas y cambios",
};

// Only the five auxiliary reads may degrade. A successful empty list is distinct from null.
export async function readSupplierHistory(db: SupabaseClient) {
  const historyIssues: string[] = [];
  async function read<T>(table: keyof typeof sections, columns: string, order: string, limit: number) {
    let code = "SIN_RESPUESTA";
    try {
      const result = await db.from(table).select(columns).order(order, { ascending: false }).limit(limit).overrideTypes<T[], { merge: false }>();
      if (!result.error && Array.isArray(result.data)) return result.data;
      const raw = result.error?.code;
      if (raw && /^(?:[A-Z0-9]{5}|PGRST[0-9]{3})$/.test(raw)) code = raw;
      else if (result.status) code = "HTTP " + result.status;
    } catch {
      // Transport errors can include private request details. Never pass them to the browser.
    }
    const issue = `No se pudo cargar «${sections[table]}» (${table} · ${code}).`;
    historyIssues.push(issue);
    console.warn("Historial de proveedores", table, code);
    return null;
  }

  const [policies, simulations, proposals, purchases, observations] = await Promise.all([
    read<PolicyVersion>("import_cost_policies", "id,config,created_at", "created_at", 100),
    read<SavedSimulation>("import_simulations", "id,title,input,result,policy_id,created_at", "created_at", 50),
    read<SupplierProposal>("supplier_proposals", "id,offer_id,kind,status,before_value,after_value,created_at", "created_at", 200),
    read<Purchase>("import_purchases", "simulation_id", "approved_at", 50),
    read<Observation>("supplier_observations", "id,offer_id,kind,observed_at,recorded_at", "recorded_at", 100),
  ]);
  return { policies, simulations, proposals, purchases, observations, historyIssues };
}
