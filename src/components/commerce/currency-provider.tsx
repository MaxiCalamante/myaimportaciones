"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  exchangeRateLabel,
  exchangeSourceLabel,
  type ExchangeSnapshot,
} from "@/lib/exchange-rate";
import { wholesaleDisplay } from "@/components/wholesale/public-price";
import { formatCurrency } from "@/lib/format";
import { formatUsd, arsToUsd, usdToArs, multiplyUsd } from "@/lib/money";
import type {
  Product,
  ProductVariant,
  ProductChannel,
  CartLine,
} from "@/lib/types";
const CurrencyContext = createContext<ExchangeSnapshot | null | undefined>(
  undefined,
);
export function CurrencyProvider({
  snapshot,
  children,
}: {
  snapshot: ExchangeSnapshot | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [expiredAt, setExpiredAt] = useState<string | null>(null);
  const expiresAt = snapshot?.expiresAt;
  // Invalidate the displayed quote at its deadline, including in a tab left open.
  // Keep the existing refresh cadence and do not initiate another request.
  useEffect(() => {
    if (!expiresAt || snapshot?.status !== "valid") return;
    const remaining = Date.parse(expiresAt) - Date.now();
    if (!Number.isFinite(remaining) || remaining > 2147483647) return;
    const deadline = window.setTimeout(
      () => setExpiredAt(expiresAt),
      Math.max(0, remaining),
    );
    return () => window.clearTimeout(deadline);
  }, [expiresAt, snapshot?.status]);
  useEffect(() => {
    if (!snapshot) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(
      refresh,
      Math.max(300000, (snapshot.refreshSeconds ?? 900) * 1000),
    );
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [snapshot, router]);
  const usable =
    snapshot?.status === "valid" &&
    snapshot.id &&
    snapshot.rate &&
    /^\d+(?:\.\d+)?$/.test(snapshot.rate) &&
    Number(snapshot.rate) > 0 &&
    Number(snapshot.rate) <= 1e7 &&
    snapshot.sourceAt &&
    Number.isFinite(Date.parse(snapshot.sourceAt)) &&
    expiresAt &&
    Number.isFinite(Date.parse(expiresAt));
  const current: ExchangeSnapshot | null =
    usable && expiresAt !== expiredAt
      ? snapshot
      : snapshot && (snapshot.status === "stale" || usable)
        ? { ...snapshot, status: "stale", rate: null }
        : null;
  return (
    <CurrencyContext.Provider value={current}>
      {children}
    </CurrencyContext.Provider>
  );
}
export function ExchangeTicker({ compact = false }: { compact?: boolean }) {
  const rate = useContext(CurrencyContext);
  if (!rate?.rate || rate.status !== "valid") {
    return (
      <span role="status" className="text-xs font-semibold text-amber-200">
        {rate?.status === "stale" ? (
          <>
            Cotización <span>a revalidar</span>
          </>
        ) : (
          "Cotización a confirmar"
        )}
      </span>
    );
  }
  const dollarKind = exchangeRateLabel(rate.kind);
  const formattedRate = formatCurrency(Number(rate.rate));
  const fullUpdate = new Date(rate.sourceAt!).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
  const tooltip =
    dollarKind +
    " · " +
    formattedRate +
    " ARS · " +
    exchangeSourceLabel(rate.source) +
    " · " +
    fullUpdate +
    (Number(rate.adjustment) !== 0 ? " · Ajuste " + rate.adjustment + "%" : "");
  const accessibleLabel =
    rate.kind === "usdt"
      ? tooltip
      : dollarKind +
        ": 1 USD = " +
        formattedRate +
        " ARS. Actualizado " +
        fullUpdate;
  return (
    <span
      className="exchange-ticker inline-flex flex-wrap items-center justify-end gap-x-1.5 text-right text-[11px] tabular-nums sm:text-xs"
      title={tooltip}
      aria-label={accessibleLabel}
    >
      <span className="font-semibold text-emerald-300">{dollarKind}</span>
      <span className="font-bold text-white">{formattedRate} ARS</span>
      {!compact && <span className="text-zinc-300">{fullUpdate}</span>}
    </span>
  );
}
export function DualPrice({
  ars,
  usd,
  context = false,
}: {
  ars: number | null;
  usd?: string | null;
  context?: boolean;
}) {
  const rate = useContext(CurrencyContext);
  if (!usd)
    return (
      <span>
        {ars === null || ars <= 0
          ? "Precio por confirmar"
          : formatCurrency(ars)}
      </span>
    );
  return (
    <span className="inline-flex max-w-full flex-col tabular-nums">
      <span>{formatUsd(usd)}</span>
      <span className="text-xs font-medium tracking-normal text-zinc-600">
        {rate === null || rate?.status === "stale" || ars === null || ars <= 0
          ? "ARS a confirmar"
          : `Aprox. ${formatCurrency(ars)} ARS`}
        {rate?.status === "stale" ? " · cotización vencida" : ""}
      </span>
      {context && (
        <span className="mt-1 text-[11px] font-normal tracking-normal text-zinc-500">
          {rate
            ? `${exchangeRateLabel(rate.kind)}${Number(rate.adjustment) !== 0 ? ` · ajuste ${rate.adjustment}%` : ""}`
            : "Cotización a confirmar"}
        </span>
      )}
    </span>
  );
}
export function ProductPrice({
  product,
  channel = "retail",
  ars,
  variant,
  context = false,
  quantity = 1,
}: {
  quantity?: number;
  product: Product;
  channel?: ProductChannel;
  ars: number | null;
  variant?: ProductVariant | null;
  context?: boolean;
}) {
  const rate = useContext(CurrencyContext);
  const target =
    variant ??
    (product.hasVariants
      ? product.variants?.find(
          (v) =>
            v.isActive &&
            (channel === "wholesale"
              ? wholesaleDisplay(product, v, quantity).price === ars
              : v.retailPrice === ars),
        )
      : product);
  const base =
    channel === "wholesale"
      ? ars === null
        ? null
        : target?.wholesaleUsd
      : target?.retailUsd;
  const adjusted =
    channel === "wholesale" &&
    base &&
    ars !== null &&
    ars > 0 &&
    rate?.rate &&
    usdToArs(base, rate.rate, rate.roundArs) !== ars;
  return (
    <span className="inline-flex flex-col">
      <DualPrice
        ars={ars === null ? null : ars * quantity}
        usd={
          base
            ? multiplyUsd(
                adjusted ? arsToUsd(ars!, rate!.rate!) : base,
                quantity,
              )
            : null
        }
        context={context}
      />
      {adjusted && (
        <span className="text-[10px] font-normal tracking-normal text-zinc-500">
          Base {formatUsd(base!)} · regla comercial aplicada
        </span>
      )}
    </span>
  );
}
export function CartUsd({ line }: { line: CartLine }) {
  const target = line.variantId
    ? line.product.variants?.find((v) => v.id === line.variantId)
    : line.product;
  const usd =
    line.channel === "wholesale" ? target?.wholesaleUsd : target?.retailUsd;
  return usd ? (
    <span className="block text-xs font-medium text-zinc-600">
      Base por unidad: {formatUsd(usd)}
    </span>
  ) : null;
}

export function CurrencyTotal({
  ars,
  allUsd,
}: {
  ars: number;
  allUsd: boolean;
}) {
  const rate = useContext(CurrencyContext);
  return (
    <DualPrice
      ars={ars}
      usd={allUsd && rate?.rate ? arsToUsd(ars, rate.rate) : null}
    />
  );
}
