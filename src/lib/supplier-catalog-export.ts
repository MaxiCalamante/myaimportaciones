import type { SupplierWorkspaceData } from "./supplier-workspace";
import { sourceUrl, supplierKeyForUrl } from "./supplier-url-policy";

export function catalogLink(raw?: string | null) {
  if (!raw) return "";
  try {
    const url = new URL(raw);
    // Never export session parameters, signed URLs or credentials.
    if (url.pathname === "/" || url.search || url.hash) return "";
    return sourceUrl(raw, raw, supplierKeyForUrl(raw));
  } catch {
    return "";
  }
}

type Source = Pick<SupplierWorkspaceData, "products" | "variants" | "suppliers" | "offers" | "costs">;

// Explicit projection: do not serialize the workspace, costs, evidence payloads or history.
export function privateCatalog(data: Source) {
  const suppliers = new Map(data.suppliers.map(s => [s.id, s.official_key]));
  const costLinks = new Map(data.costs.map(c => [c.product_id, catalogLink(c.supplier_url)]));
  const parents = new Set(data.variants.map(v => v.product_id));
  return {
    format: "mya-private-catalog-v1",
    exportedAt: new Date().toISOString(),
    products: data.products.map(p => ({
      id: p.id, title: p.title, sku: p.sku, brand: p.brand, model: p.model,
      specifications: p.specifications, hasVariants: !!p.has_variants || parents.has(p.id),
      active: p.is_active, status: p.commercial_status, mode: p.fulfillment_mode === "supplier" || p.fulfillment_mode === "own_stock" ? p.fulfillment_mode : null,
      stock: p.own_stock, verifiedAt: p.stock_verified_at, deleted: p.deleted,
      source: catalogLink(p.source_url), costSource: costLinks.get(p.id) ?? "",
    })),
    variants: data.variants.map(v => ({
      id: v.id, productId: v.product_id, title: v.title, sku: v.sku, options: v.options,
      active: v.is_active, status: v.commercial_status, mode: v.fulfillment_mode,
      stock: v.stock, verifiedAt: v.stock_verified_at,
    })),
    offers: data.offers.filter(o => o.product_id && catalogLink(o.source_url)).map(o => ({
      productId: o.product_id, variantId: o.variant_id, supplier: suppliers.get(o.supplier_id) ?? null,
      reference: o.external_id, variantKey: o.variant_key, url: catalogLink(o.source_url),
      brand: o.brand, model: o.model, gtin: o.gtin, verification: suppliers.has(o.supplier_id) ? o.verification : "pending",
    })),
  };
}
export type PrivateCatalog = ReturnType<typeof privateCatalog>;
