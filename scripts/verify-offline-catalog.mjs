// Exercise the real catalog, admin authorization, form parsing, saves and inventory action.
// Only replace the server session and Next cache boundary. No env file or network required.
import { build } from "esbuild";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const id = "11111111-1111-4111-8111-111111111111";
const category = { id, name:"Accesorios", slug:"accesorios" };
const photo = "/images/qa.jpg";
const source = "https://www.totalherramientasoficial.com.py/producto/qa";
const product = {
  id, category_id:id, categories:category, is_active:true, commercial_status:"AVAILABLE",
  slug:"ficha-original", sku:"QA-001", title:"Producto de prueba", image_url:photo, image_urls:[photo],
  retail_price:10000, wholesale_price:8000, wholesale_min_qty:2, source_url:source,
  fulfillment_mode:"supplier", supplier_available:true, supplier_last_checked_at:new Date().toISOString(), stock:0,
};
const inventory = { ...product, id:"22222222-2222-4222-8222-222222222222", fulfillment_mode:"own_stock", stock:3 };
const blocked = [], calls = [];
const origin = "https://fixture.invalid";
globalThis.fetch = async (url, options={}) => {
  const target = new URL(String(url));
  const route = target.pathname.replace("/rest/v1/", "");
  const body = options.body ? JSON.parse(options.body) : null;
  const single = new Headers(options.headers).get("accept")?.includes("object");
  const rows = row => Response.json(single ? row : [row]);
  calls.push(route);
  if (target.origin === origin) {
    switch (route) {
      case "profiles": return rows({role:"admin"});
      case "products":
        if (options.method === "PATCH") {
          assert.equal(target.searchParams.get("id"),"eq."+id);
          Object.assign(product,body);
          return rows({id});
        }
        if (target.searchParams.get("id")==="eq."+inventory.id) return rows(inventory);
        return rows(product);
      case "categories": return rows(category);
      case "product_audit_logs": return Response.json([]);
      case "product_variants": return Response.json([]);
      case "rpc/store_exchange_public_v1": return Response.json(null);
      case "rpc/store_usd_prices_v1": return Response.json([]);
      case "rpc/verify_retail_inventory_v2":
        assert.equal(body.product_id_input,inventory.id);
        inventory.stock=body.stock_input;
        return Response.json(null);
    }
  }
  blocked.push(target.origin+target.pathname);
  throw Error("Unrecognized request");
};

const db = createClient(origin,"fixture-key",{auth:{persistSession:false,autoRefreshToken:false}});
db.auth.getUser=async()=>({data:{user:{id,email:"qa@example.invalid"}},error:null});
const bundle = await build({
  stdin:{contents:`
    export {getStorefrontData,getProductBySlug} from "./src/lib/storefront";
    export {updateProductAction} from "./src/app/admin/actions";
    export {verifyInventoryAction} from "./src/app/admin/operaciones/actions";
  `,resolveDir:process.cwd()},
  bundle:true, platform:"node", format:"cjs", write:false,
  external:["next/*","react","@supabase/*","sharp","svix","papaparse"],
  define:{"process.env.NEXT_PUBLIC_SUPABASE_URL":JSON.stringify(origin),
    "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY":'"fixture-key"', "process.env.SUPABASE_SERVICE_ROLE_KEY":'""'},
  plugins:[{name:"fixture",setup(b){
    b.onResolve({filter:/supabase\/server$/},()=>({path:"session",namespace:"fixture"}));
    b.onResolve({filter:/^(server-only|next\/cache)$/},()=>({path:"cache",namespace:"fixture"}));
    b.onLoad({filter:/.*/,namespace:"fixture"},({path})=>({
      contents:path==="session" ? "export const createServerSupabaseClient=async()=>fixtureDb" : "export function revalidatePath(){}"
    }));
  }}]
});
const mod={exports:{}};
new Function("require","module","fixtureDb",bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,db);
const app=mod.exports;
const list=await app.getStorefrontData({categoryId:id});
assert.equal(list.products.length,1);
assert.equal(list.products[0].supplierAvailable,true);
assert.equal(list.products[0].sourceUrl,undefined);
assert.equal((await app.getProductBySlug(product.slug)).imageUrl,photo);
const form=new FormData();
for (const key of ["id","category_id","title","sku","wholesale_price","wholesale_min_qty","source_url","fulfillment_mode"]) {
  form.set(key,String(product[key]));
}
form.set("retail_price","10500");
form.set("is_active","on");
// An externally verified discrepancy is corrected without changing physical inventory.
form.delete("supplier_available");
assert.deepEqual(await app.updateProductAction(form),{success:true,data:{success:true}});
assert.equal(product.retail_price,10500);
assert.equal(product.wholesale_price,8000);
assert.equal(product.stock,0);
assert.equal(product.supplier_available,false);
assert.equal(product.sku,"QA-001");
assert.equal(product.slug,"ficha-original");
assert.equal(product.source_url,source);
assert.deepEqual(product.image_urls,[photo]);
assert.equal((await app.getProductBySlug(product.slug)).retailPrice,10500);
const count=new FormData();
count.set("product_id",inventory.id);
count.set("stock","5");
count.set("weight","1");
count.set("confirmed","on");
await app.verifyInventoryAction(count);
assert.equal(inventory.stock,5);
assert.ok(calls.includes("product_audit_logs"));
assert.deepEqual(blocked,[]);
console.log("PASS catalog, detail, manual price, inventory RPC, SKU, photos, slug and link", {fixtureRequests:calls.length, externalOrUnexpectedRequests:blocked.length});
