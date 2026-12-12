import {projectUsdProducts} from '@/lib/monetary';
import { PUBLIC_PRODUCT_COLUMNS, type DbProduct } from "@/lib/catalog-data";
import { EmptyCatalog } from "@/components/commerce/empty-catalog";
import Link from "next/link";
import { permanentRedirect, notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { CatalogSearchControls } from "@/components/commerce/catalog-search-controls";
import { ProductCard } from "@/components/commerce/product-card";
import { CatalogBuyingGuide } from "@/components/commerce/catalog-buying-guide";
import { getPublicNavigation, getPublicFacetProducts, mapProduct } from "@/lib/storefront";
import { catalogBrandKey, deriveCatalogFacets, type BrandFacet, type CatalogFacetProduct } from "@/lib/catalog-facets";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { searchPublicProductIds } from "@/lib/public-product-search";
import { rankProductSearch } from "@/lib/product-search";
import { readAllPages } from "@/lib/read-all-pages";
import { hasSupabaseConfig } from "@/lib/supabase/env";
import type { Product } from "@/lib/types";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site";
import { breadcrumbData, catalogSeo, pageMetadata, normalizeCatalogParams, type CatalogParams } from "@/lib/seo";

const pageSize = 24;

export async function generateMetadata({ searchParams }: { searchParams: Promise<CatalogParams> }): Promise<Metadata> {
  const params = normalizeCatalogParams(await searchParams);
  if (params.category === "smartphones-tecnologia") params.category = "electronica";
  const [{ categories, error }, products] = await Promise.all([
    getPublicNavigation(), getPublicFacetProducts().catch(() => null),
  ]);
  if (error || !products) return { title: "Catálogo MYA", robots: { index: false } };
  const facets = deriveCatalogFacets(categories, products);
  const seo = catalogSeo(params, facets.publicCategories, facets.brands.map(b => b.brand));
  if (seo.category && !facets.categories.some(c => c.id === seo.category!.id)) seo.index = false;
  if ((params.category && !seo.category) || (params.brand && !seo.brand)) notFound();
  if (seo.page > 1 && !params.q && !params.min && !params.max) {
    const ids = new Set(seo.category ? facets.publicCategories.filter(c => c.id === seo.category!.id || c.parentId === seo.category!.id).map(c => c.id) : facets.publicCategories.map(c => c.id));
    const total = products.filter(p => ids.has(p.category_id) && (!seo.brand || catalogBrandKey(p.brand) === catalogBrandKey(seo.brand)) && (!params.family || p.model === params.family)).length;
    if ((seo.page - 1) * pageSize >= total) notFound();
  }
  return pageMetadata({ ...seo });
}

export default async function CatalogPage({ searchParams }: { searchParams: Promise<CatalogParams> }) {
  const params = normalizeCatalogParams(await searchParams);
  if (params.category === "smartphones-tecnologia") {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => Boolean(value)) as [string, string][]);
    query.set("category", "electronica");
    permanentRedirect(`/catalogo?${query}`);
  }
  const q = (params.q ?? "").replace(/[^\p{L}\p{N}\s-]/gu, " ").trim().replace(/\s+/g, " ").slice(0, 100);
  const requestedBrand = (params.brand ?? "").trim().slice(0, 80);
  const brandKey = catalogBrandKey(requestedBrand);
  const family = (params.family ?? "").trim().slice(0, 100);
  const sort = ["price_asc", "price_desc", "name_asc"].includes(params.sort ?? "") ? params.sort! : "";
  const minPrice = /^\d{1,12}$/.test(params.min ?? "") ? params.min! : "";
  const maxPrice = /^\d{1,12}$/.test(params.max ?? "") ? params.max! : "";
  const page = Math.min(200, Math.max(1, Number.parseInt(params.page ?? "1") || 1));
  const { categories, products: fallback, error: catalogError } = await getPublicNavigation();
  let visibleCategories = categories.filter(c => !c.wholesaleOnly);
  const category = visibleCategories.find(c => c.slug === params.category);
  const root = category?.parentId ? visibleCategories.find(c => c.id === category.parentId) : category;
  let products: Product[] = [], count = 0, failed = Boolean(catalogError);
  let brands: { brand: string; count: number }[] = [];
  let brandsByCategory: Record<string, BrandFacet[]> = {};
  let facetProducts: CatalogFacetProduct[] = [];

  if (hasSupabaseConfig()) {
    const db = await createServerSupabaseClient();
    try {
      facetProducts = await getPublicFacetProducts();
      const facets = deriveCatalogFacets(visibleCategories, facetProducts);
      visibleCategories = facets.publicCategories;
      brands = facets.brands;
      brandsByCategory = facets.brandsByCategory;
    } catch {
      failed = true;
    }
    const ids = category
      ? visibleCategories.filter(c => c.id === category.id || c.parentId === category.id).map(c => c.id)
      : visibleCategories.map(c => c.id);
    if (ids.length) {
      let query = db.from("products").select(`${PUBLIC_PRODUCT_COLUMNS}, categories(name), product_variants(id, title, sku, retail_price, is_active, stock, supplier_available, fulfillment_mode, options, image_url)`, { count: "exact" }).eq("is_active", true).eq("is_wholesale_only", false).is("deleted_at", null).in("category_id", ids);
      if (brandKey) {
        const aliases = [...new Set(facetProducts.map(p => p.brand).filter((value): value is string => value !== null && catalogBrandKey(value) === brandKey))];
        query = aliases.length ? query.in("brand", aliases) : query.eq("brand", requestedBrand);
      }
      if (family) query = query.eq("model", family);
      let searchIds: string[] = [];
      if (q) {
        try { searchIds = await searchPublicProductIds(q, ids); }
        catch { failed = true; }
        query = query.in("id", searchIds);
      }
      query = sort === "price_asc" ? query.order("retail_price") : sort === "price_desc" ? query.order("retail_price", { ascending: false }) : sort === "name_asc" ? query.order("title") : query.order("is_featured", { ascending: false }).order("title");
      if (minPrice || maxPrice || sort.startsWith("price_") || (q && !sort)) {
        try {
          const rows = await readAllPages((from, to) => query.order("id").range(from, to));
          const rankById = new Map(searchIds.map((id, rank) => [id, rank]));
          rows.sort((a, b) => (rankById.get(a.id) ?? Infinity) - (rankById.get(b.id) ?? Infinity));
          let projected=await projectUsdProducts((rows as unknown as DbProduct[]).map(p=>mapProduct(p)), db);
          projected=projected.filter(p=>(!minPrice||p.retailPrice>=Number(minPrice))&&(!maxPrice||p.retailPrice<=Number(maxPrice)));
          if(sort==='price_asc')projected.sort((a,b)=>a.retailPrice-b.retailPrice);
          if(sort==='price_desc')projected.sort((a,b)=>b.retailPrice-a.retailPrice);
          count=projected.length;products=projected.slice((page-1)*pageSize,page*pageSize);
        } catch { failed = true; }
      } else {
        const result = await query.order("id").range((page - 1) * pageSize, page * pageSize - 1);
        try {products = await projectUsdProducts(((result.data ?? []) as unknown as DbProduct[]).map(p => mapProduct(p)),db);}catch{failed=true;}
        count = result.count ?? 0;
        failed = failed || Boolean(result.error);
      }
    }
  } else {
    const matching = fallback.filter(product => {
      if (category && product.categoryId !== category.id && !visibleCategories.some(c => c.id === product.categoryId && c.parentId === category.id)) return false;
      if (brandKey && catalogBrandKey(product.brand) !== brandKey) return false;
      if (family && product.model !== family) return false;
      if (q && !rankProductSearch([product], q).length) return false;
      if (minPrice && product.retailPrice < Number(minPrice)) return false;
      if (maxPrice && product.retailPrice > Number(maxPrice)) return false;
      return true;
    });
    matching.sort((a, b) => sort === "price_asc" ? a.retailPrice - b.retailPrice : sort === "price_desc" ? b.retailPrice - a.retailPrice : sort === "name_asc" ? a.title.localeCompare(b.title, "es") : Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title, "es"));
    if (q && !sort) matching.splice(0, matching.length, ...rankProductSearch(matching, q));
    count = matching.length;
    products = matching.slice((page - 1) * pageSize, page * pageSize);
    facetProducts = fallback.map(p => ({ category_id: p.categoryId, brand: p.brand ?? null, model: p.model }));
    const facets = deriveCatalogFacets(visibleCategories, facetProducts);
    visibleCategories = facets.publicCategories;
    brands = facets.brands;
    brandsByCategory = facets.brandsByCategory;
  }

  const seo = catalogSeo(params, visibleCategories, brands.map(b => b.brand));
  const brand = seo.brand ?? requestedBrand;
  if (!failed && ((params.category && !visibleCategories.some(c => c.slug === params.category)) || (requestedBrand && !seo.brand) || (page > 1 && (page - 1) * pageSize >= count))) notFound();
  const pages = Math.ceil(count / pageSize);
  const subcategories = root ? visibleCategories.filter(c => c.parentId === root.id) : [];
  const electronics = root?.slug === "electronica";
  const familyIds = new Set(category ? visibleCategories.filter(c => c.id === category.id || c.parentId === category.id).map(c => c.id) : []);
  const families = electronics ? [...new Set(facetProducts.filter(p => familyIds.has(p.category_id) && (!brand || catalogBrandKey(p.brand) === brandKey)).map(p => p.model).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, "es", { numeric: true })) : [];
  function catalogUrl(next: { category?: string; page?: number; family?: string; brand?: string }) {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    const nextBrand = next.brand ?? (next.category === category?.slug ? brand : "");
    if (nextBrand) query.set("brand", nextBrand);
    const nextFamily = next.family ?? (next.category === category?.slug && next.brand === undefined ? family : "");
    if (nextFamily) query.set("family", nextFamily);
    if (next.category) query.set("category", next.category);
    if (sort) query.set("sort", sort);
    if (minPrice) query.set("min", minPrice);
    if (maxPrice) query.set("max", maxPrice);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return `/catalogo${query.size ? `?${query}` : ""}`;
  }

  const canonicalPath = seo.path;

  const breadcrumbJsonLd = breadcrumbData([
    { name: "Inicio", path: "/" }, { name: "Catálogo", path: "/catalogo" },
    ...(root ? [{ name: root.name, path: "/catalogo?category=" + encodeURIComponent(root.slug) }] : []),
    ...(category?.parentId ? [{ name: category.name, path: "/catalogo?category=" + encodeURIComponent(category.slug) }] : []),
    ...(brand && !category ? [{ name: brand, path: "/catalogo?brand=" + encodeURIComponent(brand) }] : []),
  ]);
  const brandCategoryIds = new Set(facetProducts.filter(p => catalogBrandKey(p.brand) === brandKey).map(p => p.category_id));
  const brandCategories = visibleCategories.filter(c => brandCategoryIds.has(c.id));

  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: category?.name
      ? `${category.name} | MYA Importaciones`
      : brand
        ? `${brand} en Argentina | MYA Importaciones`
        : "Catálogo de Productos | MYA Importaciones",
    url: `${siteConfig.appUrl}${canonicalPath}`,
    numberOfItems: products.length,
    itemListElement: products.map((p, idx) => ({
      "@type": "ListItem",
      position: (page - 1) * pageSize + idx + 1,
      name: p.title,
      url: `${siteConfig.appUrl}/producto/${p.slug}`,
      image: p.imageUrl?.startsWith("http") ? p.imageUrl : `${siteConfig.appUrl}${p.imageUrl || "/logo.png"}`,
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd).replace(/</g, "\\u003c") }}
      />
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      {/* Breadcrumbs */}
      <nav
        aria-label="Ubicación"
        className="mb-3 flex items-center gap-1.5 text-xs text-zinc-500 overflow-x-auto no-scrollbar whitespace-nowrap py-0.5"
      >
        <Link href="/" className="hover:text-sky-700 transition">
          Inicio
        </Link>
        <ChevronRight className="h-3 w-3 text-zinc-400 shrink-0" />
        <Link href="/catalogo" className="hover:text-sky-700 transition">
          Catálogo
        </Link>
        {root && (
          <>
            <ChevronRight className="h-3 w-3 text-zinc-400 shrink-0" />
            <Link
              href={catalogUrl({ category: root.slug })}
              className={!category?.parentId ? "font-semibold text-zinc-900" : "hover:text-sky-700 transition"}
            >
              {root.name}
            </Link>
          </>
        )}
        {category?.parentId && (
          <>
            <ChevronRight className="h-3 w-3 text-zinc-400 shrink-0" />
            <span className="font-semibold text-zinc-900">{category.name}</span>
          </>
        )}
        {brand && !category && (
          <>
            <ChevronRight className="h-3 w-3 text-zinc-400 shrink-0" />
            <span className="font-semibold text-zinc-900">{brand}</span>
          </>
        )}
      </nav>

      {/* Category Header */}
      <div className="catalog-intro mb-4 sm:mb-6 flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
            {root && root.id !== category?.id ? root.name : brand ? `Marca · ${brand}` : "Tienda MYA"}
          </p>
          <h1 className="break-words text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl lg:text-4xl">
            {q ? `Búsqueda: "${q}"` : seo.editorial?.title || (brand ? `${brand} en Argentina` : category?.name ?? "Todos los productos")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
            {q
              ? `Resultados disponibles para "${q}" con disponibilidad informada y envíos a todo el país.`
              : seo.editorial?.introduction || (brand
                ? `Productos ${brand} en Argentina. Consultá presentaciones y disponibilidad, con precios en USD y su conversión a pesos.`
                : category?.description || "Filtrá por marca, categoría o precio. Elegí una presentación para revisar la disponibilidad y la entrega.")}
          </p>
        </div>
        <div className="mt-1 hidden items-center sm:mt-0 sm:flex">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-100 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-600"></span>
            {count} {count === 1 ? "producto" : "productos"}
          </span>
        </div>
      </div>

      {brand && !q && brandCategories.length > 0 && <p className="mb-4 max-w-3xl text-sm leading-6 text-zinc-600">En la selección de {brand} encontrás {brandCategories.slice(0, 6).map((item, i) => <span key={item.id}>{i ? ", " : ""}<Link className="text-sky-800 underline underline-offset-2" href={catalogUrl({category:item.slug,brand})}>{item.name.toLocaleLowerCase("es-AR")}</Link></span>)}. Revisá el detalle y la presentación de cada producto para comparar antes de comprar.</p>}
      <div className="mb-5">
      <CatalogSearchControls
        key={JSON.stringify([category?.slug, q, brand, family, sort, minPrice, maxPrice])}
        categories={visibleCategories}
        category={category}
        brands={brands}
        brandsByCategory={brandsByCategory}
        query={q}
        brand={brand}
        family={family}
        sort={sort}
        minPrice={minPrice}
        maxPrice={maxPrice}
        totalCount={count}
      />
      </div>
      {/* Horizontal Subcategory / Category quick chips */}
      {(root || visibleCategories.length > 0) && (
        <div className="mb-3 sm:mb-5">
          <nav
            aria-label={root ? "Subcategorías" : "Categorías"}
            className="flex items-center gap-2 overflow-x-auto pb-1.5 no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0"
          >
            <Link
              href={catalogUrl({ category: root?.slug })}
              className={`inline-flex min-h-11 items-center shrink-0 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-all duration-150 active:scale-95 ${
                !category?.parentId
                  ? "bg-zinc-950 text-white shadow-xs"
                  : "border border-zinc-200/90 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
              }`}
            >
              {root ? `Todo en ${root.name.replace(/\s*\(.*?\)/, "")}` : "Todos los rubros"}
            </Link>

            {(root
              ? [...subcategories].sort(
                  (a, b) => Number(b.id === category?.id) - Number(a.id === category?.id)
                )
              : visibleCategories.filter((c) => !c.parentId)
            ).map((item) => {
              const isSelected = category?.id === item.id;
              return (
                <Link
                  key={item.id}
                  href={catalogUrl({ category: item.slug })}
                  className={`inline-flex min-h-11 items-center shrink-0 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-all duration-150 active:scale-95 ${
                    isSelected
                      ? "bg-zinc-950 text-white shadow-xs"
                      : "border border-zinc-200/90 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
                  }`}
                >
                  {item.name}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      {brands.length > 0 && !q && !brand && <nav aria-label="Explorar marcas del catálogo" className="mb-4 flex gap-2 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap">{(category ? brandsByCategory[category.id] || [] : brands).slice(0, 16).map(({ brand: value }) => <Link key={value} href={catalogUrl({ category: category?.slug, brand: value, family: "" })} className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-600 hover:border-sky-400">{value}</Link>)}</nav>}
      {/* Search and Filters Controls */}
      {electronics && (
        <div className="mb-4 space-y-3 rounded-2xl border border-sky-100 bg-sky-50/40 p-3 sm:p-4">
          <nav aria-label="Marcas de electrónica" className="flex flex-wrap gap-2">
            {["", "Apple", "Samsung"].map(value => (
              <Link key={value} href={catalogUrl({ category: category?.slug, brand: value, family: "" })} aria-current={brand === value ? "page" : undefined} className={`rounded-full px-4 py-2 text-xs font-semibold ${brand === value ? "bg-zinc-950 text-white" : "border border-zinc-200 bg-white text-zinc-700"}`}>{value || "Todas las marcas"}</Link>
            ))}
          </nav>
          <nav aria-label="Modelos y gamas" className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
            <Link href={catalogUrl({ category: category?.slug, family: "" })} aria-current={!family ? "page" : undefined} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold ${!family ? "bg-sky-700 text-white" : "border border-zinc-200 bg-white text-zinc-700"}`}>Todos los modelos</Link>
            {families.map(value => <Link key={value} href={catalogUrl({ category: category?.slug, family: value })} aria-current={family === value ? "page" : undefined} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold ${family === value ? "bg-sky-700 text-white" : "border border-zinc-200 bg-white text-zinc-700"}`}>{value}</Link>)}
          </nav>
          {family && <p className="text-sm font-semibold text-sky-900">Modelo: {family}</p>}
        </div>
      )}


      {/* Results Header */}
      <div className="mt-4 sm:mt-6 flex items-center justify-between border-b border-zinc-200/80 pb-3 text-xs sm:text-sm text-zinc-600">
        <span>
          {failed
            ? "No pudimos cargar el catálogo"
            : count
            ? `Mostrando ${Math.min((page - 1) * pageSize + 1, count)}–${Math.min(
                page * pageSize,
                count
              )} de ${count} productos`
            : "Sin resultados"}
        </span>
        <span className="hidden sm:inline text-xs text-zinc-500">
          Envíos por Correo Argentino a todo el país · Atención Máximo & Agustina
        </span>
      </div>

      {/* Catalog Grid / Empty State */}
      {(!count && !q && !category && !brand && !minPrice && !maxPrice) || failed ? (
        <EmptyCatalog
          error={
            failed
              ? "No pudimos cargar el catálogo. Probá nuevamente o consultanos por WhatsApp."
              : undefined
          }
        />
      ) : products.length ? (
        <div className="mt-4 sm:mt-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {products.map((product, index) => (
            <ProductCard key={product.id} product={product} priority={index < 4} />
          ))}
        </div>
      ) : (
        <div role="status" className="mt-6 rounded-2xl border border-sky-100 bg-sky-50 px-6 py-12 text-center">
          <h2 className="text-lg font-bold text-zinc-950">
            {category && !q && !brand && !family && !minPrice && !maxPrice
              ? "Todavía no hay productos activos en esta subcategoría"
              : "No encontramos productos con esos filtros"}
          </h2>
          <p className="mt-2 text-sm text-zinc-600">
            {category && !q && !brand && !family && !minPrice && !maxPrice
              ? "Podés explorar los demás productos del rubro o volver al catálogo completo."
              : "Probá con el nombre, la marca o el modelo, o ajustá los filtros."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {root ? (
              <Link
                href={catalogUrl({ category: root.slug, page: 1 })}
                className="inline-flex rounded-xl bg-zinc-950 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-zinc-900 transition"
              >
                Ver todo en {root.name.replace(/\s*\(.*?\)/, "")}
              </Link>
            ) : null}
            <Link
              href="/catalogo"
              className="inline-flex rounded-xl border border-zinc-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-semibold text-zinc-700 hover:border-zinc-300 transition"
            >
              Ver todo el catálogo
            </Link>
          </div>
        </div>
      )}

      {seo.editorial && page === 1 && count > 0 && <CatalogBuyingGuide content={seo.editorial} />}
      {/* Pagination */}
      {pages > 1 && (
        <nav
          aria-label="Páginas del catálogo"
          className="mt-8 flex items-center justify-between gap-2 text-sm sm:mt-10 sm:justify-center sm:gap-3"
        >
          <Link
            aria-disabled={page <= 1}
            className={`rounded-xl border px-4 py-2 text-xs sm:text-sm font-medium transition ${
              page <= 1
                ? "pointer-events-none opacity-40"
                : "border-zinc-200 bg-white text-zinc-800 hover:border-sky-400"
            }`}
            href={catalogUrl({ category: category?.slug, page: page - 1 })}
          >
            Anterior
          </Link>
          <span className="px-2 text-xs sm:text-sm font-semibold text-zinc-700">
            Página {page} de {pages}
          </span>
          <Link
            aria-disabled={page >= pages}
            className={`rounded-xl border px-4 py-2 text-xs sm:text-sm font-medium transition ${
              page >= pages
                ? "pointer-events-none opacity-40"
                : "border-zinc-200 bg-white text-zinc-800 hover:border-sky-400"
            }`}
            href={catalogUrl({ category: category?.slug, page: page + 1 })}
          >
            Siguiente
          </Link>
        </nav>
      )}
    </div>
    </>
  );
}
