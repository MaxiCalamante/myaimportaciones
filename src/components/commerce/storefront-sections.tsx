"use client";

import { defaultCarouselSlides, type CarouselSlide } from "@/lib/carousel";
import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Store,
  Pause,
  Play,
  Sparkles,
} from "lucide-react";
import type { Product, ProductChannel } from "@/lib/types";
import { ProductCard } from "@/components/commerce/product-card";

/* ── StoreHero ── */
export function StoreHero({
  slides = defaultCarouselSlides,
  preview = false,
}: {
  slides?: CarouselSlide[];
  preview?: boolean;
}) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [paused, setPaused] = useState(true);
  const [interacting, setInteracting] = useState(false);

  useEffect(() => {
    if (
      paused ||
      interacting ||
      preview ||
      slides.length < 2 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = setInterval(
      () => setCurrentSlide((index) => (index + 1) % slides.length),
      6500
    );
    return () => clearInterval(timer);
  }, [paused, interacting, preview, slides.length]);

  if (!slides.length) return null;
  const current = currentSlide % slides.length;

  return (
    <section
      aria-label={
        preview ? "Vista previa del carrusel" : "Carrusel de inicio"
      }
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocus={() => setInteracting(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setInteracting(false);
      }}
      className="bg-white"
    >
      <div className="mya-container pt-3 sm:pt-5">
        <div className="relative overflow-hidden rounded-2xl bg-zinc-900 sm:rounded-3xl shadow-sm">
          {slides.map((slide, index) => (
            <div
              key={slide.id}
              hidden={index !== current}
              aria-hidden={index !== current}
              inert={index !== current}
              className={
                index === current
                  ? "relative isolate min-h-[17rem] sm:min-h-[22rem] lg:min-h-[28rem] flex items-center"
                  : "hidden"
              }
            >
              {(index === 0 || index === current) && (
                <Image
                  src={slide.image}
                  alt=""
                  fill
                  sizes="(min-width:1280px) 1216px, 100vw"
                  quality={80}
                  loading="lazy"
                  className="-z-20 object-cover object-[65%_center]"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/50 to-transparent"
              />
              <div className="w-full max-w-2xl px-5 pb-14 pt-6 sm:px-10 sm:pb-16 sm:pt-10 lg:px-14 lg:pb-16 lg:pt-14">
                <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-md px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white sm:mb-3 sm:text-xs border border-white/20">
                  <Sparkles className="size-3 text-amber-300" />
                  {slide.eyebrow}
                </span>
                <h2 className="max-w-[85%] text-balance text-[clamp(1.5rem,6.5vw,2.25rem)] font-extrabold leading-[1.12] tracking-tight text-white sm:max-w-md sm:text-4xl lg:text-5xl">
                  {slide.title}
                </h2>
                <p className="mt-3 line-clamp-2 max-w-[85%] text-pretty text-xs leading-5 text-zinc-200 sm:max-w-sm sm:text-sm sm:leading-6">
                  {slide.description}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2.5 sm:mt-8">
                  {slide.btnText && slide.btnLink && (
                    <Link
                      href={slide.btnLink}
                      aria-disabled={preview || undefined}
                      onClick={
                        preview
                          ? (event) => event.preventDefault()
                          : undefined
                      }
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-sky-700 px-5 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-sky-800 active:scale-[0.99] sm:text-sm"
                    >
                      <span>{slide.btnText}</span>
                      <ArrowRight className="size-4" />
                    </Link>
                  )}
                  {!preview && (
                    <Link
                      href="/mayorista"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/95 px-4 text-xs font-bold text-zinc-900 backdrop-blur-md transition hover:bg-white sm:text-sm"
                    >
                      <Store className="size-4 text-sky-700" />
                      Precios Mayoristas
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))}

          {slides.length > 1 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex items-center justify-center gap-1">
              {slides.map((slide, index) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setCurrentSlide(index)}
                  aria-label={`Ver diapositiva ${index + 1}`}
                  aria-pressed={index === current}
                  className="pointer-events-auto grid size-11 place-items-center rounded-full focus-visible:outline-white"
                >
                  <span
                    className={`h-1.5 rounded-full transition-[width] duration-300 ${
                      index === current ? "w-6 bg-white" : "w-1.5 bg-white/50"
                    }`}
                  />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPaused((v) => !v)}
                aria-label={paused ? "Reanudar carrusel" : "Pausar carrusel"}
                className="pointer-events-auto ml-1 grid size-11 place-items-center rounded-full bg-black/30 text-white backdrop-blur-xs hover:bg-black/50"
              >
                {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ── ProductSection ── */
export function ProductSection({
  id,
  eyebrow,
  title,
  products,
  channel = "retail",
  href,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  products: Product[];
  channel?: ProductChannel;
  href?: string;
}) {
  if (!products.length) return null;
  const targetHref = href ?? (channel === "wholesale" ? "/mayorista" : "/catalogo");

  return (
    <section className="bg-white py-5 sm:py-8" id={id}>
      <div className="mya-container">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
              {eyebrow}
            </p>
            <h2 className="mya-section-title mt-0.5">{title}</h2>
          </div>
          <Link
            href={targetHref}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 text-[11px] font-bold text-sky-800 hover:text-sky-950 sm:text-sm"
          >
            Ver más
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-2 items-stretch gap-2.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              channel={channel}
              priority={false}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
