"use client";
import {CartUsd} from '@/components/commerce/currency-provider';
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ShoppingBag, ArrowRight, Building2, CreditCard, AlertCircle } from "lucide-react";
import { validateWholesaleOrder, cartLineUnitPrice } from "@/lib/wholesale-policy";
import type { Profile } from "@/lib/auth";
import type { OrderQuote } from "@/lib/order-pricing";
import { createOrderAction, quoteOrderAction, type CheckoutInput } from "@/app/checkout/actions";
import { useCommerce } from "@/components/commerce/commerce-provider";
import { formatCurrency } from "@/lib/format";
import { siteConfig } from "@/lib/site";
import { trackAdsEvent } from "@/lib/analytics";
import { checkoutPayments } from "@/lib/checkout-payment";
import {
  CORREO_ARGENTINO_PROVINCES,
  getProvinceByCode,
  inferProvinceFromPostalCode,
} from "@/lib/correo-argentino/provinces";

export function CheckoutPanel({
  profile,
  checkoutEnabled,
  mercadoPagoEnabled,
}: {
  profile: Profile | null;
  checkoutEnabled: boolean;
  mercadoPagoEnabled: boolean;
}) {
  const {
    cart,
    cartReady,
    cartTotal,
    wholesalePolicy,
    clearCart,
    postalCode,
    setPostalCode,
    province,
    setProvince,
    city,
    setCity,
    address,
    setAddress,
    shippingCost,
    shippingCalculation,
    selectedShippingOption,
    setSelectedShippingOptionId,
    openWhatsApp,
  } = useCommerce();

  const [selectedPayment, setPayment] = useState<CheckoutInput["paymentMethod"]>("transferencia");
  const allowedPayments = checkoutPayments(cart.map(line => line.product), mercadoPagoEnabled);
  const paymentMethod = allowedPayments.includes(selectedPayment) ? selectedPayment : allowedPayments[0] ?? selectedPayment;
  const paymentReady = allowedPayments.includes(paymentMethod);
  const transferAvailable = allowedPayments.includes("transferencia");
  const mercadoPagoAvailable = allowedPayments.includes("mercado_pago");
  const [coupon, setCoupon] = useState("");
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quotedKey, setQuotedKey] = useState("");
  const [confirmationRequired,setConfirmationRequired]=useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof createOrderAction>> | null>(null);
  const [customerEmail, setCustomerEmail] = useState(profile?.email || "");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedBankField, setCopiedBankField] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const wholesaleValidation = validateWholesaleOrder(
    cart.map((l) => ({
      channel: l.channel,
      price: cartLineUnitPrice(l),
      quantity: l.quantity,
    })),wholesalePolicy
  );
  const requestId = useRef("");
  const initiated = useRef(false);

  const input: CheckoutInput = {
    lines: cart.map(l => ({
      productId: l.product.id,
      variantId: l.variantId || undefined,
      quantity: l.quantity,
      channel: l.channel,
    })),
    paymentMethod,
    postalCode,
    province,
    city,
    address,
    shippingOptionId: selectedShippingOption?.id ?? "",
    coupon,
  };

  const key = JSON.stringify(input);
  const hasUnpriced=cart.some(line=>cartLineUnitPrice(line)===null);
  const confirmationReady=paymentReady&&confirmationRequired&&key===quotedKey;
  const [clock,setClock]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const validQuote = paymentReady && quote !== null && key === quotedKey && (!quote.expiresAt||Date.parse(quote.expiresAt)>clock);
  const pickup = selectedShippingOption?.type === "pickup";

  useEffect(() => {
    if (!initiated.current && cart.length) {
      initiated.current = true;
      trackAdsEvent("InitiateCheckout", { value: cartTotal, num_items: cart.reduce((total, line) => total + line.quantity, 0), items: cart.map(line => ({ id: line.variantId ? `${line.product.id}:${line.variantId}` : line.product.id, title: line.variantTitle ? `${line.product.title} (${line.variantTitle})` : line.product.title, price: line.variantPrice ?? line.product.retailPrice, quantity: line.quantity })) });
    }
  }, [cart, cartTotal]);

  // Recotización reactiva automática en segundo plano cuando cambia cualquier dato
  useEffect(() => {
    if (!cart.length || !checkoutEnabled || !shippingCalculation.isValid || !paymentReady) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await quoteOrderAction(input);
        if (cancelled) return;
        if (response.ok) {
          setError("");
          setQuote(response.quote);
          setConfirmationRequired(response.confirmationRequired);
          setQuotedKey(JSON.stringify(input));
          if (!requestId.current) requestId.current = crypto.randomUUID();
        } else {
          setQuote(null);
          setConfirmationRequired(false);
          setError(response.error);
        }
      } catch {
        if (cancelled) return;
        setQuote(null);
        setConfirmationRequired(false);
        setError("No pudimos actualizar el total. Revisá tu conexión y volvé a calcularlo.");
      }
    }, 350);

    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, cart.length, checkoutEnabled, shippingCalculation.isValid, paymentReady]);

  const refreshQuote = () => startTransition(async () => {
    if (!paymentReady) return;
    setError("");
    try {
      const response = await quoteOrderAction(input);
      if (response.ok) {
        setQuote(response.quote);
        setConfirmationRequired(response.confirmationRequired);
        setQuotedKey(key);
        if (!requestId.current || quotedKey !== key) requestId.current = crypto.randomUUID();
      } else {
        setQuote(null);
        setConfirmationRequired(false);
        setError(response.error);
      }
    } catch {
      setQuote(null);
      setConfirmationRequired(false);
      setError("No pudimos calcular el total. Revisá tu conexión e intentá nuevamente.");
    }
  });

  const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-slate-950 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600 text-base sm:text-sm";

  if(result?.pendingConfirmation)return <section className="mx-auto max-w-2xl px-4 py-12"><div className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-2xl font-bold">Solicitud pendiente de confirmación</h1><p className="mt-3">Guardamos tu selección con el código <strong>{result.trackingCode}</strong>. Revisaremos disponibilidad, costos y entrega antes de habilitar una compra.</p><p className="mt-3 font-semibold">Todavía no hay un importe final para pagar. No realices transferencias por esta solicitud.</p><p className="mt-2 text-sm">Tu carrito sigue guardado en este dispositivo. Antes de comprar se vuelve a calcular el precio vigente.</p><Link className="mt-5 inline-block font-semibold text-sky-800 underline" href="/mayorista">Volver al catálogo</Link></div></section>;
  // Pantalla de confirmación y experiencia post-venta
  if (result) return (
    <section className="mx-auto max-w-3xl space-y-6 px-4 py-12 animate-in fade-in duration-300">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-6 sm:p-8 text-center shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md">
          <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h1 className="mt-4 text-3xl font-black text-emerald-950">¡Pedido registrado con éxito!</h1>
        <p className="mt-1 text-sm text-emerald-800">
          Guardá tu código único de seguimiento para rastrear tu paquete en todo momento:
        </p>
        <div className="mt-4 inline-flex items-center gap-3 rounded-xl bg-white px-5 py-3 border border-emerald-300 shadow-xs">
          <span className="font-mono text-2xl font-black text-sky-950 tracking-wider">{result.trackingCode}</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(result.trackingCode);
              setCopiedCode(true);
              setTimeout(() => setCopiedCode(false), 2500);
            }}
            className="rounded-lg bg-emerald-100 hover:bg-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-900 transition cursor-pointer"
          >
            {copiedCode ? "✓ ¡Copiado!" : "Copiar"}
          </button>
        </div>
      </div>

      {/* Detalle del Pedido y Entrega */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-zinc-950">Detalle de la Orden</h2>
        <div className="grid sm:grid-cols-2 gap-4 text-sm bg-zinc-50 rounded-xl p-4 border border-zinc-100">
          <div>
            <span className="text-xs text-zinc-500 block uppercase font-semibold">Total a abonar</span>
            <strong className="text-2xl text-zinc-950 font-black">{formatCurrency(result.total)}</strong>
          </div>
          <div>
            <span className="text-xs text-zinc-500 block uppercase font-semibold">Método de entrega</span>
            <span className="text-sm font-bold text-sky-900 block">{selectedShippingOption?.name || "Correo Argentino"} ({selectedShippingOption?.carrier || "Paq.ar"})</span>
            <span className="text-xs text-zinc-600 block mt-0.5">Plazo estimado: {selectedShippingOption?.estimatedDays || "2 a 5 días hábiles"}</span>
          </div>
          {address && (
            <div className="sm:col-span-2 border-t border-zinc-200 pt-3">
              <span className="text-xs text-zinc-500 block uppercase font-semibold">Dirección de entrega</span>
              <span className="text-sm text-zinc-800 font-medium">{address}, {city}{province ? `, Prov. ${province}` : ""}, CP {postalCode}</span>
            </div>
          )}
        </div>
      </div>

      {/* Paso a paso post-venta */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-zinc-950">¿Qué pasa ahora? (Paso a paso post-venta)</h2>
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-4">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-600 font-bold text-white mb-2">1</span>
            <strong className="text-zinc-900 block text-sm">Acreditación del Pago</strong>
            <p className="mt-1 text-zinc-600">
              {paymentMethod === "transferencia"
                ? "Enviás el comprobante por WhatsApp para validar el ingreso en nuestra cuenta bancaria."
                : "Se confirma de forma instantánea a través de Mercado Pago."}
            </p>
          </div>
          <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-4">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-600 font-bold text-white mb-2">2</span>
            <strong className="text-zinc-900 block text-sm">Preparación y Embalaje</strong>
            <p className="mt-1 text-zinc-600">
              Embalamos tus productos en nuestro depósito central de Tandil con protección de burbuja y rotulado de seguridad.
            </p>
          </div>
          <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-4">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-600 font-bold text-white mb-2">3</span>
            <strong className="text-zinc-900 block text-sm">Despacho Correo Argentino</strong>
            <p className="mt-1 text-zinc-600">
              Generamos el rótulo oficial Paq.ar y el cartero de Correo Argentino admite la encomienda para iniciar el transporte.
            </p>
          </div>
          <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-4">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-600 font-bold text-white mb-2">4</span>
            <strong className="text-zinc-900 block text-sm">Seguimiento en Vivo</strong>
            <p className="mt-1 text-zinc-600">
              Obtenés el número de guía oficial para consultar el recorrido paso a paso en nuestra web o en Correo Argentino hasta la entrega.
            </p>
          </div>
        </div>
      </div>

      {/* Datos para completar el pago */}
      {paymentMethod === "transferencia" && (
        <div className="rounded-2xl border border-zinc-200 p-5 bg-zinc-50 space-y-3">
          <p className="font-bold text-sm text-zinc-900">Datos para la Transferencia Bancaria:</p>
          <div className="bg-white p-4 rounded-xl border border-zinc-200 text-xs sm:text-sm space-y-2">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2">
              <span className="text-zinc-600">CVU: <strong className="font-mono text-zinc-950 select-all">{siteConfig.bankTransfer.cvu}</strong></span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(siteConfig.bankTransfer.cvu);
                  setCopiedBankField("cvu");
                  setTimeout(() => setCopiedBankField(null), 2000);
                }}
                className="shrink-0 px-2.5 py-1 text-xs rounded-lg border border-zinc-200 hover:bg-zinc-50 text-zinc-700 font-semibold transition cursor-pointer"
              >
                {copiedBankField === "cvu" ? "✓ Copiado" : "Copiar CVU"}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2">
              <span className="text-zinc-600">Alias: <strong className="font-mono text-zinc-950 select-all">{siteConfig.bankTransfer.alias || "MYA.IMPORTACIONES"}</strong></span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(siteConfig.bankTransfer.alias || "MYA.IMPORTACIONES");
                  setCopiedBankField("alias");
                  setTimeout(() => setCopiedBankField(null), 2000);
                }}
                className="shrink-0 px-2.5 py-1 text-xs rounded-lg border border-zinc-200 hover:bg-zinc-50 text-zinc-700 font-semibold transition cursor-pointer"
              >
                {copiedBankField === "alias" ? "✓ Copiado" : "Copiar Alias"}
              </button>
            </div>
            <p className="text-zinc-600 pt-0.5">Titular: <strong className="text-zinc-900">MYA Importaciones</strong></p>
          </div>
          <button
            type="button"
            className="w-full block rounded-xl bg-emerald-600 p-3.5 text-center font-bold text-white hover:bg-emerald-700 transition shadow-xs text-sm cursor-pointer"
            onClick={() => openWhatsApp(`Hola MYA, realicé la transferencia del pedido ${result.trackingCode} por ${formatCurrency(result.total)} con destino a ${city}, ${province}. Adjunto el comprobante.`)}
          >
            Enviar comprobante por WhatsApp →
          </button>
        </div>
      )}

      {result.initPoint && (
        <a className="block rounded-xl bg-sky-700 p-4 text-center font-bold text-white hover:bg-sky-800 transition shadow-sm" href={result.initPoint}>
          Continuar y pagar en Mercado Pago →
        </a>
      )}

      {result.paymentError && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900 text-sm">{result.paymentError}</p>
      )}

      {/* Enlaces de Seguimiento y Soporte */}
      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <Link
          href={`/pedido/${result.trackingCode}`}
          className="flex-1 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-white p-3.5 text-center font-bold text-sm shadow-xs transition"
        >
          Ver comprobante oficial del pedido →
        </Link>
        <Link
          href={`/seguimiento?code=${result.trackingCode}&email=${encodeURIComponent(customerEmail)}`}
          className="flex-1 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-zinc-900 p-3.5 text-center font-bold text-sm shadow-2xs transition"
        >
          Rastrear envío en vivo
        </Link>
        <button
          type="button"
          onClick={() => openWhatsApp(`Hola MYA! Consulto por el estado de mi compra ${result.trackingCode}.`)}
          className="rounded-xl border border-zinc-300 hover:bg-zinc-100 p-3.5 text-center font-semibold text-zinc-800 text-sm transition cursor-pointer"
        >
          Consultar por WhatsApp
        </button>
      </div>
    </section>
  );

  return (
    <section className="purchase mx-auto max-w-6xl px-4 py-8">
      <nav aria-label="Pasos de la compra" className="mb-6 flex flex-wrap items-center gap-3 text-sm">
        <Link className="underline underline-offset-4" href={wholesaleValidation.hasWholesale ? "/mayorista#catalogo" : "/catalogo"}>Volver al catálogo</Link>
        <span aria-hidden> / </span><strong aria-current="step">Entrega y pago</strong>
      </nav>
      <h1 className="text-3xl font-bold">Finalizar compra</h1>
      <p className="mt-2 text-slate-600">Revisá las cantidades y elegí cómo recibir tu pedido. Vas a ver el total antes de confirmar.</p>

      {!checkoutEnabled && (
        <div role="status" className="my-5 rounded-xl bg-amber-50 p-4 text-amber-900 border border-amber-200">
          La compra online está en preparación. <button type="button" onClick={() => openWhatsApp("Hola MYA! Quisiera consultar disponibilidad y entrega de un producto.")} className="underline font-bold cursor-pointer">Consultanos por WhatsApp</button> antes de realizar un pago.
        </div>
      )}

      {!cartReady ? <div role="status" className="mt-8 space-y-4 rounded-2xl border border-zinc-200 bg-white p-6"><p className="text-sm text-zinc-600">Recuperando tu carrito…</p><div aria-hidden="true" className="h-28 animate-pulse rounded-xl bg-zinc-100 motion-reduce:animate-none"/></div> : !cart.length ? (
        <div className="my-8 rounded-2xl border border-zinc-200 bg-white px-5 py-10 text-center"><ShoppingBag className="mx-auto size-10 text-sky-700"/><h2 className="mt-4 text-xl font-semibold text-zinc-950">Tu carrito está vacío</h2><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-zinc-500">Elegí tus productos y revisá tu selección acá antes de confirmar la compra.</p><Link href="/catalogo" className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800">Explorar productos<ArrowRight className="size-4"/></Link></div>
      ) : !checkoutEnabled ? (
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7">
            <h2 className="text-xl font-bold text-zinc-950">Coordiná tu compra</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-600">Confirmamos disponibilidad, costo y plazo de entrega por Correo Argentino según tu destino antes de indicarte cómo pagar.</p>
            <button type="button" onClick={() => openWhatsApp(`Hola MYA, quisiera confirmar disponibilidad y entrega de: ${cart.map(line => `${line.quantity} x ${line.product.title}${line.variantTitle ? ` (${line.variantTitle})` : ""}`).join("; ")}. Subtotal de referencia ${formatCurrency(cartTotal)}.`)} className="mt-6 w-full block rounded-xl bg-emerald-600 px-5 py-3 text-center font-bold text-white hover:bg-emerald-700 cursor-pointer">Consultar por WhatsApp</button>
            <Link href="/catalogo" className="mt-4 inline-block text-sm font-semibold text-sky-700 underline underline-offset-2">Seguir viendo productos</Link>
          </div>
          <aside className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7">
            <h2 className="text-xl font-bold">Resumen del carrito</h2>
            <div className="mt-4 space-y-4">{cart.map(l => {
              const unitPrice = cartLineUnitPrice(l);
              const lineKey = `${l.product.id}-${l.channel}-${l.variantId || 'base'}`;
              return <p key={lineKey} className="border-b border-zinc-100 pb-3 text-sm text-zinc-700"><span className="block text-[11px] font-semibold uppercase tracking-wider text-sky-800">{l.channel === "wholesale" ? "Mayorista" : "Minorista"}</span>{l.quantity} × {l.product.title}{l.variantTitle ? ` (${l.variantTitle})` : ""}<strong className="mt-1 block text-zinc-950">{unitPrice===null?"A confirmar":formatCurrency(l.quantity * unitPrice)}<CartUsd line={l}/></strong></p>;
            })}</div>
            <p className="mt-4 grid gap-1 border-t border-zinc-100 pt-4 [&>span:first-child]:text-xs [&>span:first-child]:font-medium [&>span:first-child]:text-zinc-500 [&>span:last-child]:text-2xl [&>span:last-child]:font-semibold [&>span:last-child]:tabular-nums"><span>Subtotal de referencia</span><span>{formatCurrency(cartTotal)}</span></p>
            <p className="mt-2 text-xs text-zinc-500">Entrega y precio final sujetos a confirmación.</p>
          </aside>
        </div>
      ) : (
        <form
          className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_380px]"
          onSubmit={e => {
            e.preventDefault();
            if (!checkoutEnabled || !paymentReady || pending || (!validQuote && !confirmationReady)) return;
            const form = new FormData(e.currentTarget);
            const emailInput = String(form.get("email") ?? "").trim();
            setCustomerEmail(emailInput);

            startTransition(async () => {
              setError("");
              try {
                const response = await createOrderAction({
                  ...input,
                  province,
                  city: city.trim() || String(form.get("city") ?? "").trim(),
                  address: address.trim() || String(form.get("address") ?? "").trim(),
                  name: String(form.get("name") ?? "").trim(),
                  email: emailInput,
                  phone: String(form.get("phone") ?? "").trim(),
                  notes: String(form.get("notes") ?? "").trim(),
                  acceptSeparateShipping: form.get("separate_shipping") === "on",
                  requestId: requestId.current || crypto.randomUUID(),
                  expectedTotal: quote?.total ?? (cartTotal + shippingCost),
                  quoteId: quote?.quoteId,
                });
                setPayment(input.paymentMethod);
                setResult(response);
                if(!response.pendingConfirmation)clearCart();
              } catch (err) {
                setError(err instanceof Error ? err.message : "No pudimos registrar el pedido.");
              }
            });
          }}
        >
          <div className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7 shadow-xs">
            <div>
              <h2 className="text-xl font-bold text-zinc-950">1. Datos de entrega (Correo Argentino)</h2>
              <p className="text-xs text-zinc-500 mt-1">Ingresá tu ubicación para consultar las opciones de entrega. Si el envío requiere cotización, confirmamos costo y plazo antes de cobrarlo.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="font-semibold text-xs text-zinc-700">Provincia</span>
                <select
                  className={field}
                  value={province}
                  onChange={e => {
                    const code = e.target.value;
                    setProvince(code);
                    if (code && postalCode) {
                      const prov = getProvinceByCode(code);
                      const inferred = inferProvinceFromPostalCode(postalCode);
                      if (prov && inferred && inferred.code !== code) {
                        setPostalCode(prov.defaultPostalCode || "");
                      }
                    }
                  }}
                  required
                >
                  <option value="">Seleccioná tu provincia...</option>
                  {CORREO_ARGENTINO_PROVINCES.map(p => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-xs text-zinc-700">Código Postal</span>
                <input
                  className={field}
                  value={postalCode}
                  onChange={e => {
                    const val = e.target.value;
                    setPostalCode(val);
                    const inferred = inferProvinceFromPostalCode(val);
                    if (inferred) {
                      setProvince(inferred.code);
                    }
                  }}
                  required
                  maxLength={12}
                  placeholder="Ej. 7000, 1425, 5000..."
                  autoComplete="postal-code"
                  inputMode="numeric"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="font-semibold text-xs text-zinc-700">Ciudad / Localidad</span>
                <input
                  className={field}
                  name="city"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  required
                  maxLength={120}
                  placeholder="Ej. Tandil, CABA, Córdoba, Rosario..."
                />
              </label>

              {!pickup && (
                <label className="block">
                  <span className="font-semibold text-xs text-zinc-700">
                    {selectedShippingOption?.type === "sucursal"
                      ? "Sucursal Correo Argentino / Barrio"
                      : "Calle y altura (domicilio)"}
                  </span>
                  <input
                    className={field}
                    name="address"
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    required
                    maxLength={300}
                    placeholder={
                      selectedShippingOption?.type === "sucursal"
                        ? "Ej. Sucursal Centro o dirección"
                        : "Ej. San Martín 450, Piso 2 B"
                    }
                    autoComplete="street-address"
                  />
                </label>
              )}
            </div>

            {shippingCalculation.isValid && (
              <label className="block">
                <span className="font-semibold text-xs text-zinc-700">Modalidad de entrega</span>
                <select
                  className={field}
                  value={selectedShippingOption?.id ?? ""}
                  onChange={e => setSelectedShippingOptionId(e.target.value)}
                >
                  {shippingCalculation.options.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.carrier}) — {o.requiresQuote ? "A cotizar" : formatCurrency(o.price)}
                    </option>
                  ))}
                </select>
                <span className="mt-2 block text-xs text-slate-600">
                  📦 <strong>{selectedShippingOption?.name}:</strong> {selectedShippingOption?.estimatedDays}. Despacho oficial por Correo Argentino con código de seguimiento nacional.
                </span>
              </label>
            )}

            {pickup && (
              <div className="rounded-xl bg-sky-50 border border-sky-100 p-3 text-xs text-sky-900">
                Coordinaremos dirección y horario de retiro en nuestro depósito de Tandil. No necesitás ingresar un domicilio de envío.
              </div>
            )}

            <div className="border-t border-zinc-100 pt-5">
              <h2 className="text-xl font-bold text-zinc-950">2. Datos de contacto</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block sm:col-span-2">
                <span className="font-semibold text-xs text-zinc-700">Nombre y apellido</span>
                <input className={field} name="name" autoComplete="name" required minLength={2} maxLength={120} defaultValue={profile?.fullName} placeholder="Como figura en tu DNI" />
              </label>
              <label className="block">
                <span className="font-semibold text-xs text-zinc-700">Email</span>
                <input
                  className={field}
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  maxLength={254}
                  value={customerEmail}
                  onChange={e => setCustomerEmail(e.target.value)}
                  placeholder="Para enviarte el seguimiento"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-xs text-zinc-700">Teléfono / WhatsApp</span>
                <input className={field} name="phone" type="tel" autoComplete="tel" inputMode="tel" required minLength={8} maxLength={40} placeholder="Ej. 2494638919" />
              </label>
            </div>

            <label className="block">
              <span className="font-semibold text-xs text-zinc-700">Notas u observaciones (opcional)</span>
              <textarea className={field} name="notes" maxLength={1000} placeholder="Indicaciones para el cartero, horarios de entrega o aclaraciones." rows={2} />
            </label>

            <div className="border-t border-zinc-100 pt-5">
              <h2 className="text-xl font-bold text-zinc-950">3. Medio de pago</h2>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={!transferAvailable}
                  onClick={() => transferAvailable && setPayment("transferencia")}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    !transferAvailable
                      ? "border-zinc-200 bg-zinc-50/60 opacity-60 cursor-not-allowed"
                      : paymentMethod === "transferencia"
                      ? "border-sky-600 bg-sky-50/40 shadow-xs ring-1 ring-sky-600"
                      : "border-zinc-200 bg-white hover:border-zinc-300"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="flex items-center gap-2 font-bold text-sm text-zinc-950">
                      <Building2 className="size-4 text-sky-700" />
                      Transferencia bancaria
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-emerald-800 border border-emerald-200">
                      Beneficio a confirmar
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-zinc-600 leading-relaxed">
                    Alias y CBU al confirmar. Acreditación ágil sin recargos.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!mercadoPagoAvailable}
                  onClick={() => mercadoPagoAvailable && setPayment("mercado_pago")}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                    !mercadoPagoAvailable
                      ? "border-zinc-200 bg-zinc-50/60 opacity-60 cursor-not-allowed"
                      : paymentMethod === "mercado_pago"
                      ? "border-sky-600 bg-sky-50/40 shadow-xs ring-1 ring-sky-600 cursor-pointer"
                      : "border-zinc-200 bg-white hover:border-zinc-300 cursor-pointer"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="flex items-center gap-2 font-bold text-sm text-zinc-950">
                      <CreditCard className="size-4 text-zinc-600" />
                      Mercado Pago
                    </span>
                    {!mercadoPagoAvailable && (
                      <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-[10px] font-semibold text-zinc-600">
                        {mercadoPagoEnabled ? "No disponible para este carrito" : "Próximamente"}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-zinc-500 leading-relaxed">
                    Tarjetas de crédito, débito o dinero en cuenta oficial.
                  </p>
                </button>
              </div>

              {/* Accessible hidden select for form/screen-reader compatibility */}
              <select
                aria-label="Medio de pago"
                className="sr-only"
                value={paymentMethod}
                onChange={e => setPayment(e.target.value as CheckoutInput["paymentMethod"])}
              >
                <option value="transferencia" disabled={!transferAvailable}>Transferencia bancaria directa</option>
                <option value="mercado_pago" disabled={!mercadoPagoAvailable}>Tarjetas y dinero en cuenta con Mercado Pago{!mercadoPagoAvailable ? " — no disponible" : ""}</option>
              </select>
              {!paymentReady && <p role="alert" className="mt-3 text-sm text-amber-800">Los productos del carrito no comparten un medio de pago disponible. Separá tu compra o consultanos.</p>}

              {paymentMethod === "transferencia" && (
                <p className="mt-3 text-xs text-slate-600 bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3">
                  <strong className="text-emerald-950">Beneficio por transferencia:</strong> El resumen confirma el descuento disponible. Al registrar el pedido te mostramos el alias y CBU de MYA Importaciones para transferir directamente. Verificamos la acreditación antes de preparar tu paquete.
                </p>
              )}
              {paymentMethod === "mercado_pago" && (
                <p className="mt-3 text-xs text-slate-600">Ingresás los datos de tu tarjeta únicamente en Mercado Pago. Podés pagar en cuotas según las promociones de tu banco.</p>
              )}
            </div>
          </div>

          <aside className="min-w-0 space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 lg:sticky lg:top-24 shadow-xs">
            <h2 className="text-xl font-bold">Resumen de compra</h2>
            <div className="divide-y divide-zinc-100 max-h-56 overflow-y-auto pr-1">
              {cart.map(l => {
                const unitPrice = cartLineUnitPrice(l);
                const lineKey = `${l.product.id}-${l.channel}-${l.variantId || 'base'}`;
                return (
                  <div key={lineKey} className="py-2 text-xs">
                    <div className="grid gap-1 font-medium text-zinc-800">
                      <span><span className="block text-[11px] font-semibold uppercase tracking-wider text-sky-800">{l.channel === "wholesale" ? "Mayorista" : "Minorista"}</span>{l.quantity} × {l.product.title}{l.variantTitle ? ` (${l.variantTitle})` : ""}</span>
                      <span className="shrink-0 tabular-nums font-bold text-zinc-950">{unitPrice===null?"A confirmar":formatCurrency(l.quantity * unitPrice)}<CartUsd line={l}/></span>
                    </div>
                  </div>
                );
              })}
            </div>

            <label className="block text-xs font-semibold text-zinc-700">
              Cupón de descuento (opcional)
              <input className={field} value={coupon} maxLength={30} onChange={e => setCoupon(e.target.value.toUpperCase())} placeholder="Ej. MYA5" />
            </label>

            <button
              type="button"
              disabled={pending || !checkoutEnabled || !paymentReady}
              onClick={refreshQuote}
              className="w-full rounded-xl bg-sky-50 border border-sky-600 p-3 font-bold text-sky-800 hover:bg-sky-100 transition-colors disabled:opacity-40 text-sm cursor-pointer"
            >
              {pending ? "Calculando total…" : "Calcular total con envío Correo Argentino"}
            </button>

            {confirmationReady&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">Esta selección requiere confirmar disponibilidad y precio. Podés enviar una solicitud sin efectuar ningún pago.</p>}
            {/* Desglose dinámico en tiempo real */}
            <div aria-live="polite" className="space-y-2 rounded-xl bg-zinc-50 p-4 text-sm border border-zinc-200">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 text-zinc-600 [&>span:last-child]:max-w-36 [&>span:last-child]:text-right">
                <span>Productos:</span>
                <span>{hasUnpriced&&!validQuote?"A confirmar":formatCurrency(validQuote ? quote.subtotal : cartTotal)}</span>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 text-zinc-600 [&>span:last-child]:max-w-36 [&>span:last-child]:text-right">
                <span>Envío ({selectedShippingOption?.name || "Correo Argentino"}):</span>
                <span>{!validQuote ? "A confirmar" : quote.shippingQuotedSeparately ? "A cotizar por separado" : formatCurrency(quote.shipping)}</span>
              </div>
              {shippingCalculation.isValid && (
                <p className="text-[11px] text-sky-800 font-medium">
                  Destino: {shippingCalculation.zoneName} ({selectedShippingOption?.estimatedDays})
                </p>
              )}
              {validQuote && quote.discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Descuento ({quote?.promotion}):</span>
                  <span>−{formatCurrency(quote!.discount)}</span>
                </div>
              )}
              {!validQuote && paymentMethod === "transferencia" && (
                <div className="flex items-center justify-between text-xs text-emerald-700 font-medium bg-emerald-50/80 rounded-lg px-2.5 py-1.5 border border-emerald-200/60">
                  <span className="flex items-center gap-1.5 font-bold">
                    <span className="size-1.5 rounded-full bg-emerald-600 animate-pulse" />
                    Beneficio transferencia:
                  </span>
                  <span className="font-bold">A confirmar en el total</span>
                </div>
              )}
              {validQuote && quote.couponMessage && (
                <p className="text-xs text-amber-700">{quote.couponMessage}</p>
              )}
              <div className="grid gap-1 border-t border-zinc-200 pt-3 text-zinc-950 [&>span:first-child]:text-xs [&>span:first-child]:font-medium [&>span:first-child]:text-zinc-500 [&>span:last-child]:text-2xl [&>span:last-child]:font-semibold [&>span:last-child]:tabular-nums">
                <span>{!validQuote ? "Subtotal de productos:" : quote.shippingQuotedSeparately ? "Total de productos:" : "Total final:"}</span>
                <span>{confirmationReady||hasUnpriced&&!validQuote?"A confirmar":formatCurrency(validQuote ? quote.total : cartTotal)} ARS</span>
              </div>
            </div>

            {quote?.expiresAt&&<p className="text-xs text-zinc-600" role="status">{validQuote?`Cotización válida hasta ${new Date(quote.expiresAt).toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}`:'Cotización vencida: actualizá el resumen antes de pagar.'}{quote.exchangeRate?` · ${quote.exchangeLabel}: $${Number(quote.exchangeRate).toLocaleString('es-AR')} ARS`:''}</p>}

            {(confirmationReady||validQuote && quote.shippingQuotedSeparately) && (
              <label className="flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-xs text-sky-900 border border-sky-100">
                <input className="mt-0.5" type="checkbox" name="separate_shipping" required />
                <span>Entiendo que este pago corresponde a los productos y que el envío a domicilio se cotiza y abona por separado, coordinándolo con MYA.</span>
              </label>
            )}

            {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-800 border border-red-200"><p>{error}</p><button type="button" onClick={() => openWhatsApp(`Hola, necesito coordinar mi pedido: ${cart.map(line => `${line.quantity} × ${line.product.title}${line.variantTitle ? ` (${line.variantTitle})` : ""}`).join(", ")}. Destino: ${city}, CP ${postalCode}.`)} className="mt-2 inline-block font-semibold underline cursor-pointer text-left">Coordinar el pedido por WhatsApp</button></div>}

            <p className="text-[11px] text-zinc-500 text-center">
              Al confirmar aceptás las <Link href="/condiciones" className="underline">condiciones de compra</Link> y <Link href="/privacidad" className="underline">privacidad</Link>.
            </p>

            {!validQuote && !confirmationReady && !hasUnpriced && wholesaleValidation.hasWholesale && !wholesaleValidation.meetsMinimum && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950">
                <div className="flex items-center gap-2 font-bold text-amber-900">
                  <AlertCircle className="size-4 shrink-0 text-amber-600" />
                  <span>Mínimo Mayorista Combinable no alcanzado</span>
                </div>
                <p className="mt-1 leading-relaxed">
                  {wholesalePolicy.confirmed ? wholesaleValidation.errorMessage : "Consultá el mínimo mayorista vigente antes de continuar."}
                </p>
                <div className="mt-2.5">
                  <Link
                    href="/mayorista#lista"
                    className="inline-flex items-center gap-1 font-bold text-amber-800 underline underline-offset-4 hover:text-amber-950"
                  >
                    Sumar productos en el catálogo mayorista &rarr;
                  </Link>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={pending || !checkoutEnabled || !paymentReady || (!validQuote&&!confirmationReady)}
              className="w-full rounded-xl bg-sky-700 p-3.5 font-bold text-white shadow-sm hover:bg-sky-800 transition-colors disabled:opacity-40 text-base cursor-pointer"
            >
              {pending
                ? "Procesando pedido…"
                : confirmationReady ? "Enviar solicitud sin pagar"
                : !validQuote && wholesaleValidation.hasWholesale && !wholesaleValidation.meetsMinimum
                ? "Mínimo mayorista no alcanzado"
                : "Confirmar pedido"}
            </button>
          </aside>
        </form>
      )}
    </section>
  );
}
