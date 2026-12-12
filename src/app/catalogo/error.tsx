"use client";

export default function CatalogError({ reset }: { reset: () => void }) {
  return (
    <section className="mya-container py-14" role="alert">
      <p className="kicker">Catálogo</p>
      <h1 className="my-5 text-3xl font-semibold">
        No pudimos cargar los productos
      </h1>
      <p className="mb-6">
        Probá de nuevo para mantener tu búsqueda y los filtros que elegiste.
      </p>
      <button type="button" className="shop-action" onClick={reset}>
        Volver a intentar
      </button>
    </section>
  );
}
