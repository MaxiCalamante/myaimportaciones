import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import * as nodeModule from "node:module";
import { pathToFileURL } from "node:url";
import { privateCatalog } from "../src/lib/supplier-catalog-export";
const { registerHooks } = nodeModule as unknown as {
  registerHooks(hooks: {
    resolve(name: string, context: unknown, next: (s: string, c: unknown) => unknown): unknown;
  }): { deregister(): void };
};

function mockDb(fail: string[] = []) {
  const requests: string[] = [];
  const db = createClient("https://fixture.invalid", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      const table = new URL(String(url)).pathname.split("/").at(-1)!;
      requests.push(table);
      assert.ok(init?.method === "GET" || init?.method === "HEAD", "reader must not mutate data");
      if (fail.includes(table)) {
        return Response.json({ code: "57014", message: "PRIVATE fixture URL" }, { status: 500 });
      }
      if (table === "suppliers") return Response.json([{ id: "s1", name: "TOTAL", official_key: "total", freshness_hours: 24, capabilities: {} }]);
      if (table === "supplier_tracking_settings") return Response.json({ config: { enabled: false } });
      if (table === "products") return Response.json([{ id: "p1", title: "Fixture", sku: "TEST-1", brand: "Total", model: "ABC123", stock: 0 }]);
      if (init?.method === "HEAD") return new Response(null, { headers: { "content-range": "0-0/0" } });
      return Response.json([]);
    } },
  });
  return { db, requests };
}

async function useWorkspace() {
  const hook = registerHooks({
    resolve(name, context, next) {
      return name === "server-only"
        ? { url: pathToFileURL("tests/empty.js").href, shortCircuit: true }
        : next(name, context);
    },
  });
  try { return await import("../src/lib/supplier-workspace"); }
  finally { hook.deregister(); }
}

test("identity projection remains complete when legacy and history reads fail", async () => {
  const { readSupplierWorkspaceFromClient } = await useWorkspace();
  assert.equal(typeof readSupplierWorkspaceFromClient, "function");
  const { db } = mockDb(["supplier_sync_queue", "supplier_link_decisions", "import_purchases", "categories"]);
  const data = await readSupplierWorkspaceFromClient(db);
  assert.equal(data.automation, null);
  assert.equal(data.crosslinks, null);
  assert.equal(data.categories, null);
  assert.match(data.workspaceIssues.join(" "), /supplier_sync_queue.*57014/);
  assert.match(data.workspaceIssues.join(" "), /supplier_link_decisions.*57014/);
  assert.match(data.workspaceIssues.join(" "), /categories.*57014/);
  assert.match(data.historyIssues.join(" "), /import_purchases.*57014/);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE/);
  assert.deepEqual(privateCatalog(data).products.map(p => p.id), ["p1"]);
});

test("failed required reads are identified and never become an empty catalog", async () => {
  const { readSupplierWorkspaceFromClient, SupplierWorkspaceReadError } = await useWorkspace();
  assert.equal(typeof readSupplierWorkspaceFromClient, "function");
  const { db } = mockDb(["product_variants"]);
  await assert.rejects(() => readSupplierWorkspaceFromClient(db), (error: unknown) =>
    error instanceof SupplierWorkspaceReadError &&
    /product_variants.*57014/.test(error.message) &&
    !error.message.includes("PRIVATE"));
});

test("admin renders private export and warning when an offer has no active supplier", async () => {
  const hook = registerHooks({
    resolve(name, context, next) {
      return name === "server-only"
        ? { url: pathToFileURL("tests/empty.js").href, shortCircuit: true }
        : next(name, context);
    },
  });
  try {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
    const { SupplierWorkspace } = await import("../src/components/admin/supplier-workspace");
    const { readSupplierWorkspaceFromClient } = await useWorkspace();
    const { db } = mockDb(["supplier_tracking_settings", "supplier_link_decisions"]);
    const data = await readSupplierWorkspaceFromClient(db);
    data.offers.push({
      id: "o1", supplier_id: "inactive", product_id: "p1", variant_id: null,
      external_id: "X1", variant_key: "fixture", title: "Fixture", brand: "Total",
      model: "ABC123", gtin: null, source_url: "https://www.totalherramientasoficial.com.py/produto/fixture.html",
      origin_cost: 10, currency: "USD", availability: "in_stock", verification: "verified",
      cost_checked_at: new Date().toISOString(), availability_checked_at: new Date().toISOString(),
      last_success_at: null, last_attempt_at: null, last_error: null,
    });
    const html = renderToStaticMarkup(createElement(AppRouterContext.Provider,
      { value: {} as React.ContextType<typeof AppRouterContext> }, createElement(SupplierWorkspace, { data })));
    assert.match(html, /Descargar catálogo privado para cruce/);
    assert.match(html, /oferta.*sin proveedor activo/i);
    assert.match(html, /supplier_tracking_settings · 57014/);
    assert.equal(privateCatalog(data).offers[0].supplier, null);
    assert.equal(privateCatalog(data).offers[0].verification, "pending");
  } finally { hook.deregister(); }
});

test("the private identity reader never queries history or legacy tracking tables", async () => {
  const { readSupplierIdentity } = await useWorkspace();
  assert.equal(typeof readSupplierIdentity, "function");
  const { db, requests } = mockDb(["supplier_tracking_settings", "supplier_link_decisions", "import_purchases"]);
  const snapshot = await readSupplierIdentity(db);
  assert.deepEqual(privateCatalog(snapshot).products.map(p => p.id), ["p1"]);
  assert.deepEqual([...new Set(requests)].sort(), ["product_costs", "product_variants", "products", "supplier_offers", "suppliers"]);
});

test("private JSON download rejects unauthorized access and never serves partial rows", async () => {
  const hook = registerHooks({ resolve(name, context, next) {
    return name === "server-only" ? { url: pathToFileURL("tests/empty.js").href, shortCircuit: true } : next(name, context);
  }});
  try {
    const { createAdminCatalogResponse } = await import("../src/lib/supplier-identity-export-response");
    const { AdminFormError } = await import("../src/lib/admin-action-result");
    const unauthorized = await createAdminCatalogResponse(async () => { throw new AdminFormError("PRIVATE"); });
    assert.equal(unauthorized.status, 403);
    assert.doesNotMatch(await unauthorized.text(), /PRIVATE|products/);
    const failed = await createAdminCatalogResponse(async () => mockDb(["product_variants"]).db);
    assert.equal(failed.status, 503);
    assert.match(await failed.text(), /product_variants.*57014/);
    assert.equal(failed.headers.get("cache-control"), "private, no-store");
    const ok = await createAdminCatalogResponse(async () => mockDb().db);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("cache-control"), "private, no-store");
    assert.match(ok.headers.get("content-disposition") ?? "", /attachment/);
    const raw = await ok.text();
    assert.doesNotMatch(raw, /retail_price|origin_cost|supplier_tracking_settings/);
    assert.equal(JSON.parse(raw).products.length, 1);
  } finally { hook.deregister(); }
});
