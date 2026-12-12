// Use only with a throwaway Next build compiled against the loopback fixture.
import axe from "axe-core";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const output = resolve(process.env.MYA_OUT || "qa-storefront");
await mkdir(output, { recursive: true });
const stage = process.argv[3] || "despues";
const target = resolve(process.argv[2] ?? "");
let backendPort;
for (const name of await readdir(resolve(target, ".next/server/chunks/ssr"))) {
  if (!name.endsWith(".js")) continue;
  const s = await readFile(
    resolve(target, ".next/server/chunks/ssr", name),
    "utf8",
  );
  const m = s.match(/http:\/\/127\.0\.0\.1:(\d+)/);
  if (m) {
    backendPort = Number(m[1]);
    break;
  }
}
if (!backendPort) throw Error("No isolated mock URL found in build");
const uid = "11111111-1111-4111-8111-111111111111",
  now = Math.floor(Date.now() / 1000),
  requests = [];
const token = (role) =>
  [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
      "base64url",
    ),
    Buffer.from(
      JSON.stringify({
        sub: uid,
        role,
        aud: "authenticated",
        iat: now,
        exp: now + 3600,
      }),
    ).toString("base64url"),
    "local-test-signature",
  ].join(".");
const cookie = (role) =>
  "sb-127-auth-token=base64-" +
  Buffer.from(
    JSON.stringify({
      access_token: token(role),
      refresh_token: "local-refresh",
      expires_at: now + 3600,
      token_type: "bearer",
      user: { id: uid },
    }),
  ).toString("base64url");

assert.equal(backendPort, 48617);
assert.equal(
  (await readdir(target)).some(
    (n) => n.startsWith(".env") && !n.includes("example"),
  ),
  false,
);
// The sample photos live only in the disposable QA directory. Use the public
// placeholder when the local originals have not been provided.
const photos = await readdir(resolve(target, "public/colecciones"));
const photo = (slug) =>
  photos.includes(slug + ".webp")
    ? "/colecciones/" + slug + ".webp"
    : "/placeholder-product.svg";
// Synthetic rate shared with the USDT browser fixture. USD amounts are the inputs.
// The server mock emulates the configured rounding step of 1 ARS.
const testRateCents = 166055;
const convertFixture = (usd) => Math.round((usd * testRateCents) / 100);
const stamp = new Date().toISOString();
let missingRate = false;
const id = (i) => "10000000-0000-4000-8000-" + String(i).padStart(12, "0");
const categories = [
  ["Cosmética coreana", "cosmetica-coreana"],
  ["Cremas", "cremas", 0],
  ["Sérums y ampollas", "serums-ampollas", 0],
  ["Herramientas y equipamiento", "herramientas-equipamiento"],
  ["Herramientas eléctricas", "herramientas-electricas", 3],
  [
    "Máquinas industriales y construcción",
    "maquinas-industriales-construccion",
    3,
  ],
  ["Cuidado capilar", "cuidado-capilar"],
  ["Perfumería", "perfumeria"],
  ["Electrónica", "electronica"],
].map(([name, slug, parent], i) => ({
  name,
  slug,
  id: id(i),
  parent_id: parent === undefined ? null : id(parent),
  is_wholesale_only: false,
  display_order: i,
}));
const stock = {
  is_active: true,
  fulfillment_mode: "supplier",
  supplier_available: true,
  supplier_last_checked_at: stamp,
  stock: 0,
};
const products = [
  ["Medicube", "Collagen Jelly Cream", 1, "jelly", 24],
  ["TOTAL", "Amoladora angular", 4, "amoladora", 150],
  ["SKIN1004", "Madagascar Centella Ampoule 55 ml", 2, "centella", 28],
  ["Karseell", "Collagen Hair Mask 500 ml", 6, "karseell", 33],
  ["Dr Althea", "147 Barrier Cream 50 ml", 1, "althea", 39],
  ["Medicube", "Exosome Shot 2000 30 ml", 2, "exosome", 36],
  ["TOTAL", "Atornillador", 4, "kit", 110],
  ["Medicube", "Kojic Acid Capsule Cream 53 g", 1, "kojic", 32],
].map(([brand, title, c, slug, price], i) => ({
  ...stock,
  brand,
  title,
  slug,
  id: id(100 + i),
  category_id: id(c),
  categories: categories[c],
  sku: "QA" + i,
  commercial_status: "AVAILABLE",
  retail_price: convertFixture(price),
  retail_usd: price,
  wholesale_price: convertFixture(price - 5),
  wholesale_usd: price - 5,
  is_wholesale_only: false,
  image_url: photo(slug),
  image_urls: [photo(slug)],
  tags: [],
  payment_methods: ["transferencia"],
  has_variants: !i,
  product_variants: i
    ? []
    : [50, 110].map((ml, k) => ({
        ...stock,
        id: id(300 + k),
        product_id: id(100 + i),
        title: ml + " ml",
        sku: "QA-V" + k,
        options: { Presentación: ml + " ml" },
        retail_price: convertFixture(24 + k * 16),
        retail_usd: 24 + k * 16,
        wholesale_price: convertFixture(19 + k * 12),
        wholesale_usd: 19 + k * 12,
        image_url: k ? "/colecciones/gel.webp" : photo("jelly"),
      })),
}));
products.push({
  ...products[2],
  id: id(150),
  sku: "QA-PHONE",
  slug: "telefono-qa",
  title: "Smartphone QA",
  category_id: id(8),
  categories: categories[8],
  brand: "QA",
  image_url: "/placeholder-product.svg",
  image_urls: ["/placeholder-product.svg"],
});
const prices = products.flatMap((p) =>
  [p, ...p.product_variants].map((v) => ({
    productId: p.id,
    variantId: v === p ? null : v.id,
    rateId: uid,
    retailUsd: String(v.retail_usd),
    wholesaleUsd: String(v.wholesale_usd),
    retailArs: v.retail_price,
    wholesaleArs: v.wholesale_price,
    retailVerified: true,
    wholesaleVerified: true,
  })),
);
let confirmed = true,
  catalogFailure = false;
const backend = createServer((req, res) => {
  let role = "";
  try {
    role = JSON.parse(
      Buffer.from((req.headers.authorization ?? "").split(".")[1], "base64url"),
    ).role;
  } catch {}
  requests.push({ url: req.url, role });
  res.setHeader("content-type", "application/json");

  const { pathname, searchParams: q } = new URL(req.url, "http://localhost");
  const reply = (value) => res.end(JSON.stringify(value));
  if (pathname.endsWith("/categories")) return reply(categories);
  if (pathname.endsWith("/products")) {
    if (catalogFailure) {
      res.statusCode = 400;
      return reply({ message: "fixture offline" });
    }
    let list = products.filter((p) =>
      ["slug", "id", "category_id", "brand"].every(
        (k) =>
          !q.has(k) ||
          q.get(k).slice(3).replace(/[()"]/g, "").split(",").includes(p[k]),
      ),
    );
    res.setHeader(
      "content-range",
      list.length ? "0-" + (list.length - 1) + "/" + list.length : "*/0",
    );
    return reply(
      req.headers.accept?.includes("object") ? (list[0] ?? null) : list,
    );
  }
  if (pathname.endsWith("/store_exchange_public_v1"))
    return reply(
      missingRate
        ? null
        : {
            id: uid,
            rate: String(testRateCents / 100),
            source: "usdt",
            expiresAt: new Date(Date.now() + 900000).toISOString(),
            status: "valid",
            kind: "usdt",
            roundArs: 1,
            adjustment: 0,
            sourceAt: stamp,
            refreshSeconds: 900,
          },
    );
  if (/store_usd_prices_v1|store_public_price_verification_v1/.test(pathname))
    return reply(
      missingRate
        ? prices.map((row) => ({
            ...row,
            rateId: null,
            retailVerified: false,
            wholesaleVerified: false,
            retailArs: null,
            wholesaleArs: null,
          }))
        : prices,
    );
  if (pathname.endsWith("/wholesale_public_policy_v1"))
    return reply(confirmed ? { minAmountArs: 135000, minUnits: 6 } : null);
  if (pathname.endsWith("/wholesale_public_offers_v1"))
    return reply(
      prices.map((p) => ({
        ...p,
        status: "ready",
        tiers: [],
        unitPrice: p.wholesaleArs,
      })),
    );
  if (req.url.startsWith("/auth/")) {
    if (!["admin", "customer"].includes(role)) {
      res.statusCode = 401;
      return res.end('{"message":"No local session"}');
    }
    return res.end(
      JSON.stringify({
        id: uid,
        aud: "authenticated",
        role: "authenticated",
        email: "qa@example.test",
        app_metadata: {},
        user_metadata: {},
      }),
    );
  }
  if (req.url.startsWith("/rest/v1/profiles"))
    return res.end(
      JSON.stringify({
        id: uid,
        role: role === "admin" ? "admin" : "customer",
        full_name: "Cliente QA",
        customer_tier: "retail",
      }),
    );
  if (req.url.includes("claim_store_exchange_refresh_v1")) return res.end("{}");
  res.end("[]");
}).listen(backendPort, "127.0.0.1");
await new Promise((r) => backend.once("listening", r));
const temporary = createServer().listen(0, "127.0.0.1");
await new Promise((r) => temporary.once("listening", r));
const appPort = temporary.address().port;
await new Promise((r) => temporary.close(r));
const child = spawn(
  process.execPath,
  [
    resolve(target, "node_modules/next/dist/bin/next"),
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(appPort),
  ],
  {
    cwd: target,
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${backendPort}`,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "isolated-public-test-key",
      SUPABASE_SERVICE_ROLE_KEY: "isolated-service-test-key",
      NEXT_TELEMETRY_DISABLED: "1",
      COMMERCE_CHECKOUT_ENABLED: "true",
      CRON_SECRET: "retirement-fixture",
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let logs = "";
child.stdout.on("data", (v) => (logs += v));
child.stderr.on("data", (v) => (logs += v));
const results = [];
try {
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(`http://127.0.0.1:${appPort}/robots.txt`);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  const base = "http://127.0.0.1:" + appPort;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : 960 },
      });
      page.setDefaultTimeout(15000);
      page.setDefaultNavigationTimeout(45000);
      const blocked = [],
        errors = [];
      let lastScreen = "inicio";
      await page.addInitScript(() =>
        localStorage.setItem("mya_analytics_consent", "denied"),
      );
      await page.route("**/*", (r) => {
        const u = new URL(r.request().url());
        if (u.hostname === "127.0.0.1") return r.continue();
        blocked.push(u.hostname);
        return r.abort();
      });
      page.on("pageerror", (e) => errors.push(e.message));
      async function capture(screen) {
        lastScreen = screen;
        await page.waitForLoadState("networkidle");
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: resolve(output, stage + "-" + screen + "-" + width + ".png"),
          animations: "disabled",
          // Include a visible provenance label in exported images only.
          style:
            'html::after{content:"DEMO · DATOS SIMULADOS";position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;padding:3px 12px;background:#ffe18a;color:#102c50;font:bold 10px/16px Arial,sans-serif;letter-spacing:.06em;white-space:nowrap;border-radius:0 0 9px 9px;pointer-events:none}@media(max-width:900px){html::after{width:100%;text-align:center;border-radius:0}body::before{content:"";display:block;height:22px}.basket{top:22px}}',
        });
        if (!(await page.evaluate(() => !!window.axe)))
          await page.addScriptTag({ content: axe.source });
        const report = await page.evaluate(async () => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          violations: (
            await window.axe.run({
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
              },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes.length,
            v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
          ]),
        }));
        console.log(
          width,
          screen,
          report.overflow,
          report.violations.map((v) => v.slice(0, 2)),
        );
        results.push({ width, screen, ...report, blocked, errors });
      }
      try {
        if (stage === "antes" || stage === "vista") {
          for (const [screen, path] of Object.entries({
            inicio: "/",
            catalogo: "/catalogo?category=cremas",
            producto: "/producto/jelly",
            mayorista: "/mayorista",
            checkout: "/checkout",
            login: "/login",
          })) {
            await page.goto(base + path);
            await capture(screen);
          }
        } else {
          const main = page.locator("#contenido");
          const button = (name, scope = page) =>
            scope.getByRole("button", { name }).first();
          const prices = main.locator("[data-product-purchase]");
          await page.goto(base + "/checkout");
          await capture("checkout");
          missingRate = true;
          await page.goto(base + "/");
          await page
            .getByText("Cotización a confirmar", { exact: true })
            .first()
            .waitFor();
          assert.doesNotMatch(
            await page.locator("header.shop-head").innerText(),
            /\$|NaN/,
          );
          assert.doesNotMatch(await main.innerText(), /Aprox\.\s*\$/);
          await capture("inicio-sin-cotizacion");
          missingRate = false;
          await page.goto(base + "/");
          const ticker = page.locator("header.shop-head .exchange-ticker");
          assert.match(await ticker.innerText(), /USDT comercial/);
          assert.match(await ticker.innerText(), /1\.660,55/);
          await capture("inicio");
          if (width === 390) {
            const open = button("Abrir menú");
            await open.focus();
            await page.keyboard.press("Enter");
            await page.getByRole("dialog").waitFor();
            await page.keyboard.press("Escape");
            await page.getByRole("dialog").waitFor({ state: "hidden" });
            assert.ok(await open.evaluate((n) => document.activeElement === n));
          }
          await main
            .locator('.departments a[href*="cosmetica-coreana"]')
            .click();
          await page.waitForURL(/category=cosmetica-coreana/);
          await main
            .locator(
              'nav[aria-label="Subcategorías"] a[href*="category=cremas"]',
            )
            .click();
          await page.waitForURL(/category=cremas/);
          await capture("catalogo");
          if (width === 390) {
            await button(/Filtros/, main).click();
            const dialog = page.getByRole("dialog", {
              name: "Filtros del catálogo",
            });
            await button(/Medicube/, dialog).click();
            await button(/Limpiar filtros/, dialog).click();
            assert.equal(
              await button(/Medicube/, dialog).getAttribute("aria-pressed"),
              "false",
            );
            await button(/Medicube/, dialog).click();
            await button(/Aplicar filtros/, dialog).click();
          } else {
            await main
              .getByRole("combobox", { name: "Marca", exact: true })
              .selectOption("Medicube");
            await button("Aplicar filtros", main).click();
          }
          await page.waitForURL(/brand=Medicube/i);
          await main.locator("[data-product-card]").first().waitFor();
          assert.equal(await main.locator("[data-product-card]").count(), 2);
          await main.locator('a[href="/producto/jelly"]').first().click();
          await page.waitForURL(/producto\/jelly/);
          await capture("ficha");
          await button(/110 ml/, prices).click();
          assert.match(await prices.innerText(), /USD\s*40,00/);
          assert.match(await prices.innerText(), /66\.422/);
          await capture("producto");
          await button(/Compra Mayorista/i, main).click();
          assert.match(await prices.innerText(), /USD\s*31,00/);
          assert.match(await prices.innerText(), /51\.477/);
          await button(/Compra Minorista/i, main).click();
          await button("Agregar al carrito", prices).click();
          const basket = page.getByRole("dialog", { name: "Carrito" });
          await basket.waitFor();
          assert.match(await basket.innerText(), /110 ml/);
          await capture("carrito");
          const bg = await basket
            .locator('a[href="/checkout"]')
            .evaluate((n) => getComputedStyle(n).backgroundColor);
          assert.ok(
            ["rgb(16, 44, 80)", "rgb(20, 85, 129)"].includes(bg),
            "checkout CTA must have an opaque navy or blue background",
          );
          await basket.locator('a[href="/checkout"]').click();
          await page.waitForURL(/checkout/);
          await main
            .getByText(/Collagen Jelly Cream/)
            .first()
            .waitFor();
          await capture("compra");
          await page.goto(base + "/checkout");
          await main
            .getByText(/Collagen Jelly Cream/)
            .first()
            .waitFor();
          await page
            .locator('header.shop-head a[href="/mayorista"]')
            .first()
            .click();
          await page.waitForURL(/mayorista/);
          await capture("mayorista");
          assert.match(await main.innerText(), /6 unidades.*135\.000/);
          assert.doesNotMatch(await main.innerText(), /Smartphone QA/);
          await main
            .locator('[data-product-card] a[href*="producto/jelly"]')
            .first()
            .click();
          await page.waitForURL(/canal=mayorista/);
          await button(/110 ml/, prices).click();
          assert.match(await prices.innerText(), /USD\s*31,00/);
          await button("Agregar al carrito", prices).click();
          await basket
            .getByText(/135\.000/)
            .first()
            .waitFor();
          assert.match(await basket.innerText(), /6 unidades/);
          assert.equal(
            await basket
              .locator('a[href*="variant="][href*="canal=mayorista"]')
              .count(),
            2,
          );
          await capture("pedido-mayorista");
          await page.keyboard.press("Escape");
          await page.goto(base + "/producto/telefono-qa?canal=mayorista");
          assert.equal(
            await main
              .getByRole("button", { name: /Compra Mayorista/i })
              .count(),
            0,
          );
          await page.goto(base + "/catalogo?q=sinresultadoqa");
          await main
            .getByText("No encontramos productos con esos filtros")
            .waitFor();
          await capture("sin-resultados");
          await page.goto(base + "/catalogo?q=Jelly&sort=price_asc");
          await main.locator('a[href="/producto/jelly"]').first().waitFor();
          assert.equal(await main.locator("[data-product-card]").count(), 1);
          await page.goto(base + "/register");
          await capture("registro");
          await page.goto(base + "/login");
          await capture("login");
          await page.context().addCookies([
            {
              name: "sb-127-auth-token",
              value: cookie("customer").split("=")[1],
              url: base,
            },
          ]);
          await page.goto(base + "/cuenta");
          await capture("cuenta");
          assert.equal(new URL(page.url()).pathname, "/cuenta");
          assert.deepEqual(errors, []);
          assert.deepEqual(blocked, []);
        }
      } catch (error) {
        console.error(
          lastScreen,
          page.url(),
          (await page.locator("#contenido").innerText()).slice(0, 950),
          errors,
        );
        await page.screenshot({ path: resolve(output, "debug.png") });
        throw error;
      }
      await page.close();
    }
    if (stage === "despues") {
      // Verify the full local sample, including the product excluded from wholesale.
      const sample = await browser.newPage();
      await sample.route("**/*", (r) =>
        new URL(r.request().url()).hostname === "127.0.0.1"
          ? r.continue()
          : r.abort(),
      );
      await sample.addInitScript(() =>
        localStorage.setItem("mya_analytics_consent", "denied"),
      );
      await sample.goto(base + "/catalogo");
      assert.equal(
        await sample.locator("[data-product-card]").count(),
        products.length,
      );
      for (const product of products) {
        const card = sample
          .locator("[data-product-card]")
          .filter({
            has: sample.locator('a[href="/producto/' + product.slug + '"]'),
          });
        assert.equal(await card.count(), 1, product.slug);
        assert.ok(
          (await card.innerText()).includes(product.title),
          product.slug,
        );
        const photo = card.locator("img").first();
        await photo.scrollIntoViewIfNeeded();
        await photo.evaluate((img) => img.decode());
        assert.ok(
          await photo.evaluate((img) => img.naturalWidth > 0),
          product.slug,
        );
        const text = await card.locator("[data-product-price]").innerText();
        assert.ok(
          text.includes("USD " + product.retail_usd + ",00"),
          product.slug,
        );
        assert.ok(
          text.includes(product.retail_price.toLocaleString("es-AR")),
          product.slug,
        );
      }
      await sample.close();
      console.log("Retail cards checked:", products.length);
      for (const cat of categories) {
        const r = await fetch(base + "/catalogo?category=" + cat.slug);
        const html = await r.text();
        assert.ok(
          r.ok && !html.includes("NEXT_HTTP_ERROR_FALLBACK;404"),
          cat.slug,
        );
        if (cat.slug === "maquinas-industriales-construccion")
          assert.match(
            html,
            /Todavía no hay productos activos en esta subcategoría/,
          );
      }
      for (const path of [
        "/catalogo?category=inexistente-qa",
        "/catalogo?category=electronica&page=200",
        "/api/cron/sync-supplier-stock",
      ]) {
        const r = await fetch(base + path);
        assert.ok(
          r.status === 404 ||
            (await r.text()).includes("NEXT_HTTP_ERROR_FALLBACK;404"),
          path,
        );
      }
      const r = await fetch(
        base + "/catalogo?category=smartphones-tecnologia",
        { redirect: "manual" },
      );
      assert.ok(r.status === 308 || (await r.text()).includes("NEXT_REDIRECT"));
      for (const slug of [
        "cosmetica-coreana",
        "perfumeria",
        "cuidado-capilar",
        "herramientas",
        "electronica",
        "medicube",
      ]) {
        const page = await fetch(base + "/mayorista/" + slug);
        assert.ok(
          page.ok &&
            !(await page.text()).includes("NEXT_HTTP_ERROR_FALLBACK;404"),
          slug,
        );
      }
      const compact = await browser.newPage();
      await compact.addInitScript(() =>
        localStorage.setItem("mya_analytics_consent", "denied"),
      );
      await compact.route("**/*", (r) =>
        new URL(r.request().url()).hostname === "127.0.0.1"
          ? r.continue()
          : r.abort(),
      );
      for (const width of [320, 768, 1280]) {
        await compact.setViewportSize({ width, height: 850 });
        for (const path of [
          "/",
          "/catalogo?category=maquinas-industriales-construccion",
          "/mayorista",
        ]) {
          await compact.goto(base + path);
          await compact.waitForLoadState("networkidle");
          assert.equal(
            await compact.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
            0,
            path + " " + width,
          );
        }
      }
      catalogFailure = true;
      await compact.goto(base + "/catalogo?category=cremas");
      await compact
        .getByText("El catálogo no está disponible en este momento")
        .waitFor({ timeout: 6000 });
      await compact.close();
      catalogFailure = false;
      confirmed = false;
      const html = await (await fetch(base + "/mayorista")).text();
      assert.match(html, /Mínimo a confirmar/);
      assert.doesNotMatch(html, /5 unidades combinables|100\.000 en productos/);
      assert.deepEqual(
        requests.filter((r) =>
          /tracker_|supplier_(sync|discovery|cloud|tracker)|catalog_import_job/.test(
            r.url,
          ),
        ),
        [],
      );
      assert.deepEqual(
        results
          .filter((r) => r.violations.length || r.overflow)
          .map((r) => [r.screen, r.width, r.violations]),
        [],
      );
      console.log("routes, AXE, width, failure, unconfirmed minimum OK");
    }
  } finally {
    await browser.close();
  }
} finally {
  child.kill();
  backend.close();
  await writeFile(
    resolve(output, stage + ".json"),
    JSON.stringify({ results, logs }, null, 2),
  );
}
