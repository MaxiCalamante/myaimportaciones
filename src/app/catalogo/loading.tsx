export default function CatalogLoading() {
  return (
    <section className="mya-container py-10" role="status">
      <p className="kicker">Cargando catálogo…</p>
      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="aspect-[3/4] rounded-2xl bg-slate-100 motion-safe:animate-pulse"
          />
        ))}
      </div>
    </section>
  );
}
