import Link from "next/link";
import { readSupplierWorkspace, SupplierWorkspaceReadError } from "@/lib/supplier-workspace";
import { SupplierWorkspace } from "@/components/admin/supplier-workspace";

export const metadata = { title: "Compras y proveedores | MYA", robots: { index: false, follow: false } };
export default async function SupplierIntelligencePage() {
  let data: Awaited<ReturnType<typeof readSupplierWorkspace>> | null = null;
  let readIssue: string | null = null;
  try { data = await readSupplierWorkspace(); }
  catch (error) {
    if (!(error instanceof SupplierWorkspaceReadError)) throw error;
    readIssue = error.message;
    console.warn("Compras y proveedores", error.section, error.code);
  }
  return <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
    <Link href="/admin/proveedores" className="text-sm font-semibold text-sky-800">← Agenda y contactos</Link>
    <h1 className="mt-4 text-2xl font-bold text-zinc-950">Compras y proveedores</h1>
    <p className="mt-2 mb-6 max-w-3xl text-sm text-zinc-600">Costos privados, disponibilidad documentada y simulaciones de compra. Las simulaciones y propuestas no modifican el inventario ni los precios de la tienda.</p>
    <a className="mb-4 inline-flex rounded-xl border border-zinc-300 px-4 py-2 text-sm font-semibold" href="/admin/proveedores/inteligencia/catalogo-privado" download>Descargar catálogo privado (lectura independiente)</a>
    {data ? <SupplierWorkspace data={data} /> : <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-5"><strong>Lectura principal incompleta; operaciones y exportación deshabilitadas.</strong><p>{readIssue ?? "No hay una lectura válida."}</p><p>Recargá y verificá el esquema y los permisos. No se modificaron productos ni precios.</p></div>}
  </main>;
}
