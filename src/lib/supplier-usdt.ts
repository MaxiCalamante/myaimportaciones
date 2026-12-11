import type { SupabaseClient } from "@supabase/supabase-js";

export interface UsdtSettings {
  acquisitionFxMode?: "manual" | "usdt";
  acquisitionArsPerUsd: number;
  usdtQuoteId?: string;
  usdtQuotedAt?: string;
}

export function acquisitionFxFresh(config: UsdtSettings & { fxConfirmedOn?: string; fxValidityHours?: number }, now = Date.now()) {
  const stamp = config.acquisitionFxMode === "usdt" ? Date.parse(config.usdtQuotedAt ?? "") : Date.parse(`${config.fxConfirmedOn}T00:00:00Z`);
  const hours = config.acquisitionFxMode === "usdt" ? 24 : (config.fxValidityHours ?? 72);
  return Number.isFinite(stamp) && stamp <= now + 60_000 && now - stamp <= hours * 3_600_000 && config.acquisitionArsPerUsd > 0;
}

/** Purchase side, including the feed's trading fee. Network withdrawal charges remain separate. */
export function parseUsdtQuote(feed: unknown, spot: unknown, now = Date.now()) {
  const f = (feed as Record<string, { ask?: number; totalAsk?: number; time?: number }>)?.binance;
  const b = spot as { symbol?: string; askPrice?: string };
  const rate = Number(f?.totalAsk), ask = Number(f?.ask), primaryAsk = Number(b?.askPrice), at = Number(f?.time) * 1000;
  if (b?.symbol !== "USDTARS" || ![rate, ask, primaryAsk, at].every(Number.isFinite) || rate < 100 || rate > 100_000 || ask <= 0 || primaryAsk <= 0 || rate < ask || rate / ask > 1.03 || Math.abs(ask / primaryAsk - 1) > 0.02 || at > now + 60_000 || now - at > 15 * 60_000) {
    throw new Error("Cotización USDT inválida, vencida o sin coincidencia entre fuentes; se conserva la anterior.");
  }
  return { rateArs: Math.ceil(rate * 100) / 100, quotedAt: new Date(at).toISOString(), source: "criptoya-binance-totalAsk", evidence: { ask, totalAsk: rate, primaryAsk, purchaseParity: "1 USD proveedor = 1 USDT", tradingFeeIncluded: true, networkFeeIncluded: false } };
}

export async function refreshSupplierUsdtQuote(db: SupabaseClient, fetcher: typeof fetch = fetch) {
  const get = async (url: string) => {
    const response = await fetcher(url, { signal: AbortSignal.timeout(12_000), redirect: "error", cache: "no-store" });
    if (!response.ok) throw new Error(`Cotización USDT respondió HTTP ${response.status}.`);
    const raw = await response.text();
    if (raw.length > 100_000) throw new Error("Respuesta de cotización demasiado grande.");
    return JSON.parse(raw) as unknown;
  };
  const [feed, spot] = await Promise.all([get("https://criptoya.com/api/usdt/ars/250"), get("https://api.binance.com/api/v3/ticker/bookTicker?symbol=USDTARS")]);
  const quote = parseUsdtQuote(feed, spot);
  const saved = await db.rpc("record_supplier_usdt_quote_v1", { quote_input: quote });
  if (saved.error) throw new Error(saved.error.message);
  return { ...quote, id: saved.data as string };
}
