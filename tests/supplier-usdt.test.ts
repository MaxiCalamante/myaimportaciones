import test from "node:test";
import assert from "node:assert/strict";
import { acquisitionFxFresh, parseUsdtQuote, refreshSupplierUsdtQuote } from "../src/lib/supplier-usdt";
import type { SupabaseClient } from "@supabase/supabase-js";

const now = Date.parse("2026-10-29T18:00:00Z");
const feed = { binance: { ask: 1653.1, totalAsk: 1654.3398, time: now / 1000 } };
const spot = { symbol: "USDTARS", askPrice: "1653.10" };
test("USDT uses the buy side with fees, validates independent spot evidence and freshness", () => {
  assert.equal(parseUsdtQuote(feed, spot, now).rateArs, 1654.34);
  for (const bad of [null, {}, { binance: { ...feed.binance, time: now / 1000 - 1000 } }, { binance: { ...feed.binance, totalAsk: 1500 } }]) assert.throws(() => parseUsdtQuote(bad, spot, now));
  assert.throws(() => parseUsdtQuote(feed, { ...spot, askPrice: "1400" }, now));
  assert.throws(() => parseUsdtQuote(feed, { ...spot, symbol: "BTCARS" }, now));
  assert.equal(acquisitionFxFresh({ acquisitionArsPerUsd: 1654.34, acquisitionFxMode: "usdt", usdtQuotedAt: "2026-10-28T17:59:59Z" }, now), false);
});

test("a failed quote never writes or refreshes the timestamp of historical evidence", async () => {
  let writes = 0;
  const db = { rpc: async () => { writes++; } } as unknown as SupabaseClient;
  await assert.rejects(refreshSupplierUsdtQuote(db, async () => new Response("error", { status: 503 })));
  assert.equal(writes, 0);
});
