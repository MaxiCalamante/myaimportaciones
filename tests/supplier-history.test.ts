import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { readSupplierHistory } from "../src/lib/supplier-history";

const tables = {
  import_cost_policies: "policies",
  import_simulations: "simulations",
  supplier_proposals: "proposals",
  import_purchases: "purchases",
  supplier_observations: "observations",
} as const;

// Exercise the real PostgREST query builder. Every response is local, even on failure.
function simulate(respond: (table: string) => Response) {
  const db = createClient("https://fixture.invalid", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async url => respond(new URL(String(url)).pathname.split("/").at(-1)!) },
  });
  return readSupplierHistory(db);
}

for (const [failed, key] of Object.entries(tables)) {
  test(`partial supplier workspace when ${failed} times out`, async () => {
    const data = await simulate(table => table === failed
      ? Response.json({ code: "57014", message: "private timeout detail" }, { status: 500 })
      : Response.json([{ id: "fixture" }]));
    assert.equal(data[key], null);
    assert.equal(data.historyIssues.length, 1);
    assert.ok(data.historyIssues[0].includes(failed + " · 57014"));
    assert.doesNotMatch(JSON.stringify(data), /private/);
    for (const other of Object.values(tables)) {
      if (other !== key) assert.deepEqual(data[other], [{ id: "fixture" }]);
    }
  });
}

test("empty successful reads remain distinct from failed or rejected requests", async () => {
  const data = await simulate(table => {
    if (table === "import_purchases") throw new Error("private URL");
    if (table === "supplier_proposals") return Response.json({ code: "42501" }, { status: 403 });
    return Response.json([]);
  });
  assert.deepEqual(data.simulations, []);
  assert.deepEqual(data.policies, []);
  assert.deepEqual(data.observations, []);
  assert.equal(data.purchases, null);
  assert.equal(data.proposals, null);
  assert.equal(data.historyIssues.length, 2);
  assert.match(data.historyIssues.join(" "), /supplier_proposals · 42501/);
  assert.doesNotMatch(JSON.stringify(data), /private/);
});

test("the initial admin panel renders a partial-history alert even without tariffs", async () => {
  // Node 24 runtime with Node 20 typings, like build-without-supabase.test.ts.
  const { registerHooks } = await import("node:module") as unknown as {
    registerHooks(hooks: {
      resolve(name: string, context: unknown, next: (s: string, c: unknown) => unknown): unknown;
    }): { deregister(): void };
  };
  const { pathToFileURL } = await import("node:url");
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
    const history = await simulate(() => Response.json({ code: "42501" }, { status: 403 }));
    const data = { ...history, suppliers: [], offers: [], costs: [], variants: [], products: [],
      categories: [], workspaceIssues: [], automation: null, crosslinks: null };
    const html = renderToStaticMarkup(createElement(AppRouterContext.Provider,
      { value: {} as React.ContextType<typeof AppRouterContext> }, createElement(SupplierWorkspace, { data })));
    assert.match(html, /Historial parcial/);
    assert.match(html, /import_cost_policies · 42501/);
    assert.match(html, /Productos y proveedores/);
    assert.match(html, /<button[^>]*disabled[^>]*>Simulador<\/button>/);
    assert.doesNotMatch(html, /No hay tarifas registradas/);
  } finally {
    hook.deregister();
  }
});
