import Link from "next/link";
import { ChevronDown } from "lucide-react";

const faqs = [
  {
    question: "¿MYA vende por mayor y por menor con envíos a toda Argentina?",
    answer:
      "Sí. Elegí la presentación y revisá el precio en USD y su equivalente en pesos. Para revender, consultá el mínimo vigente en la sección mayorista. Enviamos a toda Argentina y cotizamos el envío aparte.",
  },
  {
    question: "¿Cómo comprar y recibir un pedido en Argentina?",
    answer:
      "Explorá el catálogo, revisá la disponibilidad y agregá productos al carrito. El resumen informa las condiciones de pago y entrega. Para confirmar costo y plazo de envío, podés consultar a MYA por WhatsApp antes de comprar.",
  },
  {
    question: "¿Dónde consultar el modelo y la presentación?",
    answer:
      "Cada ficha informa la marca, el modelo, las fotos y las especificaciones disponibles. Si necesitás confirmar una presentación, compatibilidad o condición particular, consultanos antes de elegir. La garantía comercial adicional se informa en la ficha cuando corresponde.",
  },
  {
    question: "¿Qué medios de pago están disponibles?",
    answer:
      "El resumen de compra muestra los medios habilitados y las promociones aplicables. La acreditación de un pago se confirma después de verificarlo; crear un pedido no significa que ya esté pagado.",
  },
  {
    question: "¿Quién puede asesorarme?",
    answer:
      "Agustina te acompaña en cosmética y cuidado capilar. Máximo te ayuda con herramientas, tecnología y consultas de entrega. Encontrás ambos contactos en el sitio.",
  },
  {
    question: "¿Hacen sorteos en MYA?",
    answer:
      "Realizamos sorteos especiales en fechas destacadas a través de nuestra cuenta oficial de Instagram @_myaimportaciones. Seguinos para participar y enterarte de los próximos eventos y novedades.",
  },
];

export function StoreSeoFaq({ brands }: { brands: string[] }) {
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };

  return (
    <section
      aria-labelledby="store-seo-heading"
      className="mya-section border-t border-zinc-100 bg-zinc-50"
    >
      <div className="mya-container">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"),
          }}
        />
        <h2 id="store-seo-heading" className="mya-section-title">
          Comprá con información clara
        </h2>
        <div className="mt-4 grid gap-x-8 lg:grid-cols-2">
          {faqs.map((faq) => (
            <details
              key={faq.question}
              className="group border-b border-zinc-200 py-1"
            >
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-zinc-800 [&::-webkit-details-marker]:hidden">
                {faq.question}
                <ChevronDown className="size-4 shrink-0 text-zinc-500 group-open:rotate-180" />
              </summary>
              <p className="pb-4 text-sm leading-6 text-zinc-600">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
        {brands.length > 0 && (
          <nav
            className="mt-6 flex flex-wrap items-center gap-2"
            aria-label="Marcas de la selección"
          >
            {brands.map((brand) => (
              <Link
                key={brand}
                prefetch={false}
                href={"/catalogo?brand=" + encodeURIComponent(brand)}
                className="inline-flex min-h-11 items-center rounded-full border border-zinc-200 bg-white px-4 text-sm text-sky-800"
              >
                {brand}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </section>
  );
}
