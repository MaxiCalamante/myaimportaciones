import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AdminFormError } from "@/lib/admin-action-result";
import { privateCatalog } from "@/lib/supplier-catalog-export";
import { readSupplierIdentity, SupplierWorkspaceReadError } from "@/lib/supplier-workspace";


const cacheHeaders = { "Cache-Control": "private, no-store" };

export async function createAdminCatalogResponse(authorize: () => Promise<SupabaseClient>) {
  try {
    const db = await authorize();
    const catalog = privateCatalog(await readSupplierIdentity(db));
    return Response.json(catalog, {
      headers: { ...cacheHeaders, "Content-Disposition": 'attachment; filename="mya-catalogo-privado.json"' },
    });
  } catch (error) {
    if (error instanceof AdminFormError) {
      return Response.json({ error: "Acceso de administrador requerido." }, { status: 403, headers: cacheHeaders });
    }
    if (error instanceof SupplierWorkspaceReadError) {
      console.warn("Exportación privada de catálogo", error.section, error.code);
      return Response.json({ error: error.message }, { status: 503, headers: cacheHeaders });
    }
    return Response.json({ error: "No se pudo completar la exportación." }, { status: 503, headers: cacheHeaders });
  }
}
