import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Boxes, Check, Layers3, Truck } from "lucide-react";
import {
  WHOLESALE_CATEGORIES,
  wholesaleServiceData,
  type WholesaleCategory,
  type WholesaleFilters,
} from "@/lib/wholesale-content";
import {
  getWholesaleCatalog,
  wholesaleCategoryIds,
} from "@/lib/wholesale-catalog";
import { formatCurrency } from "@/lib/format";
import { breadcrumbData, jsonLd, publicUrl } from "@/lib/seo";
import { WholesaleCatalogGrid } from "./wholesale-catalog-grid";
import { productVariantHref } from "@/lib/variant-preview";
export async function WholesaleLanding({
  category,
  filters = {},
}: {
  category?: WholesaleCategory;
  filters?: WholesaleFilters;
}) {
  const data = await getWholesaleCatalog(
    category?.categorySlug,
    category?.brand,
  );
  const departments = WHOLESALE_CATEGORIES.filter((d) => !d.brand);
  const products = data.products.map((product) => ({
    ...product,
    // The grid and the cart only need card data. The detail page reads the full ficha.
    description: "",
    specifications: undefined,
    imageUrls: undefined,
    warrantyTerms: undefined,
  }));
  const visibleDepartments = departments
    .map((department) => {
      const ids = wholesaleCategoryIds(
        data.categories,
        department.categorySlug,
      );
      return {
        department,
        products: data.eligibleProducts.filter((p) => ids.has(p.categoryId)),
      };
    })
    .filter((d) => d.products.length);
  const crumbs = [
    { name: "Inicio", path: "/" },
    { name: "Mayorista", path: "/mayorista" },
    ...(category
      ? [{ name: category.name, path: `/mayorista/${category.slug}` }]
      : []),
  ];
  const minimum = data.policy.confirmed
    ? data.policy.minUnits +
      " unidades combinables o " +
      formatCurrency(data.policy.minAmountArs) +
      " en productos"
    : null;
  const faq = [
    category?.faq[0] ?? {
      question: "¿Necesito una cuenta mayorista aprobada?",
      answer:
        "No. El catálogo y sus precios confirmados son públicos. Podés armar tu pedido sin aprobación comercial ni CUIT. Una cuenta normal sirve para consultar tu historial.",
    },
    {
      question: "¿Cuál es el mínimo de compra?",
      answer: minimum
        ? "Alcanzá " + minimum + ". El envío se cotiza aparte."
        : "Consultanos las condiciones vigentes antes de completar tu pedido.",
    },
    {
      question: "¿Qué significa precio por confirmar?",
      answer:
        "La ficha está disponible para armar tu selección, pero necesita una confirmación de precio o disponibilidad. La solicitud se revisa antes de habilitar el pago; no se realiza un cobro definitivo por un importe pendiente.",
    },
    {
      question: "¿Los productos están físicamente en Argentina?",
      answer:
        "Cada ficha diferencia el stock con entrega inmediata en Tandil de los productos disponibles en catálogo. Los plazos y el envío se confirman según tu selección y destino.",
    },
  ];
  const listedProducts = !Object.keys(filters).length
    ? products
        .slice()
        .sort((a, b) => Number(b.featured) - Number(a.featured))
        .slice(0, 24)
    : [];
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: category?.title ?? "Catálogo mayorista de MYA Importaciones",
    itemListElement: listedProducts.map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: product.title,
      url: publicUrl(productVariantHref(product.slug) + "?canal=mayorista"),
    })),
  };
  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 text-zinc-950 sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(wholesaleServiceData(category)),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbData(crumbs)) }}
      />
      {listedProducts.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(itemList) }}
        />
      )}
      <nav
        aria-label="Ubicación mayorista"
        className="flex flex-wrap gap-2 text-xs text-zinc-500"
      >
        {crumbs.map((c, i) => (
          <span key={c.path}>
            {i > 0 && (
              <span aria-hidden="true" className="mr-2">
                /
              </span>
            )}
            <Link
              href={c.path}
              aria-current={i === crumbs.length - 1 ? "page" : undefined}
            >
              {c.name}
            </Link>
          </span>
        ))}
      </nav>
      <header className="trade-cover">
        <div>
          <p className="kicker">MYA Mayorista</p>
          <h1>
            {category ? (
              category.title
            ) : (
              <>
                Comprá por mayor <em>para tu negocio.</em>
              </>
            )}
          </h1>
          <p>
            {category
              ? category.introduction
              : "Elegí productos para revender o reponer en tu ferretería. Compará las presentaciones y armá tu pedido en el catálogo."}
          </p>
          <a href="#catalogo" className="shop-action">
            Ver catálogo mayorista <ArrowRight />
          </a>
        </div>
        <Image
          src={
            category && products[0]?.imageUrl
              ? products[0].imageUrl
              : "/colecciones/taller.webp"
          }
          alt=""
          width={600}
          height={510}
          priority
          className={category ? "bg-white object-contain" : ""}
        />
      </header>
      <ol className="service-steps" aria-label="Cómo comprar por mayor">
        <li>
          <Layers3 />
          <div>
            <strong>1. Elegí tus productos</strong>
            <p>
              Revisá el precio por unidad y elegí la variante de cada artículo.
            </p>
          </div>
        </li>
        <li>
          <Check />
          <div>
            <strong>2. Armá el pedido</strong>
            <p>
              {minimum
                ? "Alcanzá " + minimum + "."
                : "Mínimo a confirmar. Consultanos las condiciones vigentes."}
            </p>
          </div>
        </li>
        <li>
          <Truck />
          <div>
            <strong>3. Coordiná la entrega</strong>
            <p>
              Revisá la disponibilidad y el envío a tu localidad antes de pagar.
            </p>
          </div>
        </li>
      </ol>
      <nav aria-label="Rubros mayoristas" className="mb-6 flex flex-wrap gap-2">
        {visibleDepartments.map(({ department }) => (
          <Link
            key={department.slug}
            prefetch={false}
            className="inline-flex min-h-11 items-center rounded-full border border-zinc-200 px-4 text-sm font-semibold text-sky-800 hover:bg-sky-50"
            href={"/mayorista/" + department.slug + "#catalogo"}
          >
            {department.name}
          </Link>
        ))}
      </nav>
      {data.error && (
        <p
          role="alert"
          className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          {data.error}
        </p>
      )}
      <WholesaleCatalogGrid
        key={JSON.stringify([category?.slug, filters])}
        products={products}
        categories={data.categories}
        initial={{
          ...filters,
          ...(category?.brand ? { brand: category.brand } : {}),
        }}
      />
      {category && (
        <section className="mt-12 grid gap-6 border-t border-zinc-200 pt-8 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              Elegí la presentación exacta
            </h2>
            {category.buyingGuide.map((item) => (
              <article key={item.title} className="mt-5">
                <h3 className="text-sm font-semibold">{item.title}</h3>
                <p className="mt-2 text-sm leading-7 text-zinc-600">
                  {item.text}
                </p>
              </article>
            ))}
          </div>
          <aside className="self-start rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
            <Boxes aria-hidden="true" className="size-5 text-sky-800" />
            <h2 className="mt-3 text-base font-semibold">Antes de confirmar</h2>
            <ul className="mt-3 space-y-3 text-sm text-zinc-600">
              {category.checklist.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </aside>
        </section>
      )}
      <section className="mt-12 grid gap-6 border-t border-zinc-200 pt-8 md:grid-cols-[.7fr_1.3fr]">
        <h2 className="text-2xl font-semibold tracking-tight">
          Preguntas frecuentes
        </h2>
        <div>
          {faq.map((f) => (
            <details key={f.question} className="border-b border-zinc-200 py-4">
              <summary className="cursor-pointer text-sm font-semibold">
                {f.question}
              </summary>
              <p className="mt-3 text-sm leading-7 text-zinc-600">{f.answer}</p>
            </details>
          ))}
        </div>
      </section>
      <nav
        aria-label="Más rubros mayoristas"
        className="mt-8 flex flex-wrap gap-2"
      >
        {WHOLESALE_CATEGORIES.filter((d) => d.slug !== category?.slug).map(
          (d) => (
            <Link
              key={d.slug}
              href={`/mayorista/${d.slug}`}
              className="inline-flex min-h-11 items-center rounded-lg border border-zinc-200 px-3 text-xs text-zinc-600"
            >
              {d.name}
            </Link>
          ),
        )}
      </nav>
      <p className="mt-8 text-xs leading-6 text-zinc-500">
        ¿Buscás una compra individual?{" "}
        <Link href="/catalogo" className="text-sky-800 underline">
          Ir a la tienda minorista
        </Link>
        . Revisá las{" "}
        <Link href="/condiciones" className="text-sky-800 underline">
          condiciones de compra y entrega
        </Link>
        .
      </p>
    </div>
  );
}
