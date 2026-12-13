import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

// Same minimal, disposable schema as tests/profitability.test.ts. No connection string.
export async function openSimulation(methods: unknown) {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create function is_admin() returns boolean language sql as $$select current_setting('test.admin',true)='true'$$;
      create table products(id uuid primary key);
      create table product_variants(id uuid primary key);
      create table supplier_offers(id uuid primary key);
      create table product_usd_prices(id uuid primary key);
      create table store_checkout_quotes(id uuid primary key);
      select set_config('test.admin','true',false);
    `);
    for (const file of ["20261106213029_usd_contribution_policy", "20261111203917_usd_identity_cost_freshness"]) {
      await db.exec(readFileSync(`supabase/migrations/${file}.sql`, "utf8"));
    }
    await db.query("update store_profitability_policy set methods=$1", [methods ?? {}]);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export interface Cost {
  origin: string;
  currency: string;
  checkedAt: string;
  accountingBasis: string;
  accountingConfirmed: boolean;
  components: { amountUsd: string; document: string }[];
  carrier: { validUntil: string };
  fxAt: string;
}

export async function quote(db: PGlite, cost: Cost, payments: string[], rate: string) {
  if (!payments?.length || !payments.every(p => ["transferencia", "mercado_pago"].includes(p))
    || cost.accountingBasis !== "gross_no_vat" || !cost.fxAt || !rate) return null;

  // One shared base must cover each enabled method. Recheck the maximum
  // against every method (including fee tiers) after monetary rounding.
  async function price(channel: string) {
    const result = await db.query<{ usd: string | null }>(`
      with inputs as (
        select $1::jsonb || jsonb_build_object('paymentMethod',method) as p
        from jsonb_array_elements_text($2::jsonb) methods(method)
      ), candidate as (
        select max((store_profitability_v2(p)->>'automaticTotalUsd')::numeric) usd from inputs
      ), reviewed as (
        select usd, store_profitability_v2(jsonb_set(p,'{lines,0,unitUsd}',to_jsonb(usd))) r
        from inputs cross join candidate
      )
      select usd::text from reviewed group by usd
      having bool_and((r->>'allowed')::boolean and
        (r->>'effectiveMargin')::numeric >= (r->>'targetMargin')::numeric)
    `, [{
      channel, accountingBasis: cost.accountingBasis, accountingConfirmed: cost.accountingConfirmed,
      publicArsPerUsd: rate, arsStep: "1", lines: [{ quantity: 1, cost }],
    }, JSON.stringify(payments)]);
    return result.rows[0]?.usd;
  }
  try {
    const retail = await price("retail");
    const wholesale = await price("wholesale");
    return retail && wholesale ? { retail, wholesale } : null;
  } catch (error) {
    // Policy exceptions or invalid decimal/date input concern this row only.
    if (error instanceof Error && "code" in error && /^(P0001|22...$)/.test(String(error.code))) return null;
    throw error;
  }
}
