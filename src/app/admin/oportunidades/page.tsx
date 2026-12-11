import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { getAdminClient } from "@/lib/admin-auth";
import { hasCommerceService, createCommerceService } from "@/lib/supabase/service";
import { searchSupplierOpportunities } from "@/lib/supplier-opportunities";
import { SupplierOpportunitiesRadar } from "@/components/admin/supplier-opportunities-radar";

export const metadata = {
  title: "Radar de Oportunidades Mayoristas | Administración MYA",
  robots: { index: false, follow: false },
};

export default async function AdminOpportunitiesPage() {
  const { profile } = await getCurrentProfile();
  if (!profile) {
    redirect("/login?next=/admin/oportunidades");
  }
  if (profile.role !== "admin") {
    redirect("/cuenta");
  }

  const db = hasCommerceService() ? createCommerceService() : await getAdminClient();

  const [initialData, categoriesRes, suppliersRes] = await Promise.all([
    searchSupplierOpportunities(
      {
        page: 1,
        pageSize: 24,
        sortBy: "profit_desc",
      },
      { client: db }
    ),
    db.from("categories").select("id, name, slug, parent_id").order("name"),
    db.from("suppliers").select("id, name, official_key").eq("is_active", true).order("name"),
  ]);

  const categories = (categoriesRes.data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    parentId: c.parent_id,
  }));

  const suppliers = (suppliersRes.data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    officialKey: s.official_key,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/proveedores/inteligencia" className="text-sm font-semibold text-sky-800">Ver ofertas y costos guardados</Link>
        <Link href="/admin/oportunidades/importacion" className="rounded-xl bg-sky-800 px-4 py-3 text-sm font-semibold text-white">Importación masiva y revisión de catálogo</Link>
      </div>
      <SupplierOpportunitiesRadar
        initialData={initialData}
        categories={categories}
        suppliers={suppliers}
      />
    </div>
  );
}
