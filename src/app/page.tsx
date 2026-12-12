import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Drill,
  Flower2,
  Laptop,
  PackageCheck,
  ShoppingBag,
  SprayCan,
  Truck,
  Droplets,
} from "lucide-react";
import { defaultCarouselSlides } from "@/lib/carousel";
import type { Metadata } from "next";
import { getPublicCarousel } from "@/lib/carousel-data";
import { EmptyCatalog } from "@/components/commerce/empty-catalog";
import { redirect } from "next/navigation";
import {
  ProductSection,
  StoreHero,
} from "@/components/commerce/storefront-sections";

import { getStorefrontData, getPublicFacetProducts } from "@/lib/storefront";
import { deriveCatalogFacets } from "@/lib/catalog-facets";
import { StoreSeoFaq } from "@/components/commerce/store-seo-faq";
import { siteConfig } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: siteConfig.shareTitle,
  description: siteConfig.description,
  path: "/",
  image: "/compartir?tipo=tienda",
});

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category } = await searchParams;
  if (category) redirect(`/catalogo?category=${encodeURIComponent(category)}`);

  const [{ categories, products, error }, slides] = await Promise.all([
    getStorefrontData(),
    getPublicCarousel(),
  ]);

  let navigationCategories = categories;
  try {
    navigationCategories = deriveCatalogFacets(
      categories,
      await getPublicFacetProducts(),
    ).categories;
  } catch {
    /* Keep navigation usable if its optional counts cannot be loaded. */
  }

  const retailProducts = products.filter((product) => !product.wholesaleOnly);

  const roots = navigationCategories.filter((c) => !c.parentId);
  const priority = [
    "cosmetica-coreana",
    "perfumeria",
    "herramientas-equipamiento",
    "electronica",
    "cuidado-capilar",
  ];
  const lines = [...roots]
    .sort((a, b) => {
      const rank = (slug: string) =>
        priority.includes(slug) ? priority.indexOf(slug) : priority.length;
      return rank(a.slug) - rank(b.slug);
    })
    .map((root) => {
      const Icon = /herramient|ferreter/.test(root.slug)
        ? Drill
        : /tecnolog|electro/.test(root.slug)
          ? Laptop
          : /perfum/.test(root.slug)
            ? SprayCan
            : /capilar/.test(root.slug)
              ? Droplets
              : Flower2;
      return { ...root, Icon };
    });
  const ordered = [...retailProducts].sort(
    (a, b) => Number(b.featured) - Number(a.featured),
  );
  const representatives = roots.flatMap((root) => {
    const children = categories
      .filter((c) => c.parentId === root.id)
      .map((c) => c.id);
    const item = ordered.find(
      (p) => p.categoryId === root.id || children.includes(p.categoryId),
    );
    return item ? [item] : [];
  });
  const selection = [...new Set([...representatives, ...ordered])].slice(0, 8);
  const campaigns = slides.filter(
    (slide) =>
      !defaultCarouselSlides.some(
        (d) => d.image === slide.image && d.title === slide.title,
      ),
  );

  return (
    <>
      <div className="mya-container">
        <section className="cover" aria-labelledby="cover-title">
          <div className="cover-copy">
            <p className="kicker">MYA Importaciones</p>
            <h1 id="cover-title">
              Elegidos <em>para vos.</em>
            </h1>
            <p>
              De tu rutina de belleza a tu taller. Encontrá cosmética, perfumes,
              herramientas y tecnología en un solo lugar.
            </p>
            <div className="cover-actions">
              <Link className="shop-action" href="/catalogo">
                Comprar <ArrowRight />
              </Link>
              <Link className="shop-action outline-action" href="/mayorista">
                Comprar por mayor
              </Link>
            </div>
          </div>
          <div className="still" aria-hidden>
            <span className="sun" />
            {["centella", "exosome", "gel"].map((name) => (
              <div className={name} key={name}>
                <Image
                  fill
                  src={"/colecciones/" + name + ".webp"}
                  alt=""
                  sizes="(max-width: 700px) 36vw, 260px"
                  loading="eager"
                  unoptimized
                />
              </div>
            ))}
          </div>
        </section>

        {lines.length > 0 && (
          <nav className="departments" aria-label="Explorá por categoría">
            {lines.slice(0, 5).map(({ id, slug, name, Icon }) => (
              <Link
                key={id}
                prefetch={false}
                href={"/catalogo?category=" + encodeURIComponent(slug)}
              >
                <Icon aria-hidden />
                <span>
                  {slug === "herramientas-equipamiento" ? "Herramientas" : name}
                </span>
                <ArrowUpRight aria-hidden />
              </Link>
            ))}
            <Link href="/catalogo">
              <ShoppingBag aria-hidden />
              <span>Ver todo</span>
              <ArrowUpRight aria-hidden />
            </Link>
          </nav>
        )}
        {(error || !retailProducts.length) && <EmptyCatalog error={error} />}
      </div>
      <div id="ofertas">
        <ProductSection
          id="catalogo"
          eyebrow="Selección MYA"
          title="Para descubrir"
          products={selection}
        />
      </div>
      <div className="mya-container">
        <section className="trade-banner">
          <Image
            src="/colecciones/taller.webp"
            alt="Herramientas TOTAL en un banco de trabajo"
            width={540}
            height={420}
          />
          <div>
            <p className="kicker">MYA Mayorista</p>
            <h2>Abastecé tu negocio</h2>
            <p>
              ¿Tenés una ferretería o revendés productos de belleza? Armá tu
              selección y revisá las condiciones de compra por mayor.
            </p>
            <Link className="shop-action" href="/mayorista">
              Comprar por mayor <ArrowRight />
            </Link>
          </div>
        </section>
        <ol className="service-steps">
          <li>
            <ShoppingBag />
            <div>
              <strong>Elegí la presentación</strong>
              <p>Revisá el modelo, el tamaño y el precio en la ficha.</p>
            </div>
          </li>
          <li>
            <PackageCheck />
            <div>
              <strong>Chequeá la disponibilidad</strong>
              <p>
                Si una opción requiere confirmación, consultanos antes de pagar.
              </p>
            </div>
          </li>
          <li>
            <Truck />
            <div>
              <strong>Calculá la entrega</strong>
              <p>
                Ingresá tu código postal en la compra para consultar el envío.
              </p>
            </div>
          </li>
        </ol>
      </div>
      {campaigns.length > 0 && <StoreHero slides={campaigns} />}
      <StoreSeoFaq
        brands={[
          ...new Set(
            selection
              .map((p) => p.brand)
              .filter((name): name is string => Boolean(name)),
          ),
        ]}
      />
    </>
  );
}
