import { getAdminClient } from "@/lib/admin-auth";
import { createAdminCatalogResponse } from "@/lib/supplier-identity-export-response";

export const dynamic = "force-dynamic";

export async function GET() {
  return createAdminCatalogResponse(getAdminClient);
}
