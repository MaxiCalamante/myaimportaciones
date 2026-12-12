"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import {
  ChevronDown,
  Heart,
  Menu,
  ShieldCheck,
  ShoppingBag,
  Truck,
  User,
  X,
} from "lucide-react";
import { ExchangeTicker } from "@/components/commerce/currency-provider";
import { useCommerce } from "@/components/commerce/commerce-provider";
import { useModalFocus } from "@/components/ui/use-modal-focus";
import { WHOLESALE_ENABLED } from "@/lib/commerce-policy";
import type { Category } from "@/lib/types";
import type { Profile } from "@/lib/auth";
import { ProductSearch } from "./product-search";
import { CategoryNavigation } from "./category-navigation";

export function SiteHeader({
  initialCategories = [],
  profile = null,
}: {
  initialCategories?: Category[];
  profile?: Profile | null;
}) {
  const path = usePathname();
  const wholesale = WHOLESALE_ENABLED && path.startsWith("/mayorista");
  const catalogPath = wholesale ? "/mayorista" : "/catalogo";
  const categories = initialCategories.filter(
    (c) => wholesale || !c.wholesaleOnly,
  );
  const { cartCount, favoritesCount, cartOpen, setCartOpen } = useCommerce();
  const [menu, setMenu] = useState<"mobile" | "desktop" | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useModalFocus(panel, menu === "mobile");
  const close = () => setMenu(null);
  const channels = (
    <>
      <Link className="channel" data-active={!wholesale} href="/catalogo">
        Comprar
      </Link>
      {WHOLESALE_ENABLED && (
        <Link className="channel" data-active={wholesale} href="/mayorista">
          Comprar por mayor
        </Link>
      )}
    </>
  );

  return (
    <header
      className="shop-head"
      onKeyDown={(event) => {
        if (event.key === "Escape" && menu) {
          if (menu === "desktop") trigger.current?.focus();
          close();
        }
      }}
    >
      <div className="utility">
        <div className="mya-container">
          <span>
            <Truck size={15} aria-hidden /> Envíos a todo el país
          </span>
          <Link href={profile ? "/cuenta" : "/seguimiento"}>
            Seguí tu pedido
          </Link>
          <ExchangeTicker compact />
        </div>
      </div>
      <div className="mya-container mast">
        <button
          className="hamburger"
          aria-label="Abrir menú"
          aria-expanded={menu === "mobile"}
          onClick={() => setMenu("mobile")}
        >
          <Menu />
        </button>
        <Link
          className="wordmark"
          href="/"
          aria-label="MYA Importaciones, inicio"
        >
          <Image src="/logo.png" alt="" width={120} height={120} priority />
        </Link>
        <div className="mast-search">
          <ProductSearch key={catalogPath} catalogPath={catalogPath} />
        </div>
        <div className="mast-tools">
          {profile?.role === "admin" && (
            <Link href="/admin" aria-label="Panel admin">
              <ShieldCheck />
            </Link>
          )}
          <Link href={profile ? "/cuenta" : "/login"} aria-label="Mi cuenta">
            <User />
            <span>Mi cuenta</span>
          </Link>
          <Link href="/favoritos" aria-label={"Favoritos, " + favoritesCount}>
            <Heart />
            {favoritesCount > 0 && <b>{favoritesCount}</b>}
          </Link>
          <button
            aria-label={"Abrir carrito, " + cartCount + " productos"}
            aria-expanded={cartOpen}
            onClick={() => setCartOpen(true)}
          >
            <ShoppingBag />
            <b>{cartCount}</b>
          </button>
        </div>
      </div>
      <nav className="mya-container channels" aria-label="Navegación principal">
        <div
          className="category-toggle"
          onMouseLeave={close}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) close();
          }}
        >
          <button
            ref={trigger}
            aria-expanded={menu === "desktop"}
            aria-controls="desktop-category-navigation"
            onMouseEnter={() => setMenu("desktop")}
            onClick={() => setMenu("desktop")}
          >
            <Menu size={17} />
            Categorías
            <ChevronDown size={15} />
          </button>
          {menu === "desktop" && (
            <div id="desktop-category-navigation">
              <CategoryNavigation
                categories={categories}
                catalogPath={catalogPath}
                onNavigate={close}
              />
            </div>
          )}
        </div>
        {channels}
        <div className="shortcuts">
          {categories
            .filter((c) => !c.parentId)
            .slice(0, 4)
            .map((c) => (
              <Link
                key={c.id}
                prefetch={false}
                href={catalogPath + "?category=" + encodeURIComponent(c.slug)}
              >
                {c.slug === "herramientas-equipamiento"
                  ? "Herramientas"
                  : c.name}
              </Link>
            ))}
        </div>
      </nav>
      {menu === "mobile" && (
        <div className="menu-cover" onClick={close}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menú de la tienda"
            ref={panel}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <strong>Explorá MYA</strong>
              <button
                className="grid size-11 place-items-center"
                aria-label="Cerrar menú"
                onClick={close}
              >
                <X />
              </button>
            </div>
            <div className="channels" onClick={close}>
              {channels}
            </div>
            <CategoryNavigation
              mobile
              categories={categories}
              catalogPath={catalogPath}
              onNavigate={close}
            />
            <Link href="/seguimiento" onClick={close}>
              Seguí tu pedido
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
