import type{SupabaseClient}from'@supabase/supabase-js';
import{readAllPages}from'./read-all-pages';
import{matchTargets,type MatchProduct,type MatchVariant,type MatchTarget}from'./supplier-matching';
import{type IntelligenceSupplier,type SupplierOffer}from'./supplier-intelligence';

export interface TrackedOffer extends SupplierOffer{evidence?:{sourceTitle?:string;observedUrl?:string;availabilityBasis?:string;costScope?:string;linkedBy?:string}}
export async function readCrosslinkCatalog(db:SupabaseClient){
 const [products,variants,suppliers,offers]=await Promise.all([
  readAllPages<MatchProduct>((from,to)=>db.from('products').select('id,title,brand,model,sku,source_url,has_variants,specifications').order('id').range(from,to)),
  readAllPages<MatchVariant>((from,to)=>db.from('product_variants').select('id,product_id,title,sku,options').order('id').range(from,to)),
  db.from('suppliers').select('*').eq('is_active',true),
  readAllPages<TrackedOffer>((from,to)=>db.from('supplier_offers').select('*').order('id').range(from,to))
 ]);if(suppliers.error)throw new Error('No se pudo leer el directorio de proveedores.');
 return{products,variants,suppliers:suppliers.data as IntelligenceSupplier[],offers,targets:matchTargets(products,variants)};
}
export type CrosslinkCatalog=Awaited<ReturnType<typeof readCrosslinkCatalog>>;
export function linkPayload(o:TrackedOffer,target:MatchTarget,catalog:CrosslinkCatalog,method:string,reason:string,confirmed=false){
 const p=catalog.products.find(p=>p.id===target.productId)!;const v=catalog.variants.find(v=>v.id===target.variantId);
 return{offerId:o.id,productId:target.productId,variantId:target.variantId,sourceTitle:o.evidence?.sourceTitle??o.title,
  productSnapshot:{title:p.title,brand:p.brand??null,model:p.model??null},variantSnapshot:v?{title:v.title,options:v.options??null}:null,
  method,reason,confirmed,evidence:{sourceUrl:o.source_url,externalId:o.external_id,variantKey:o.variant_key,costCheckedAt:o.cost_checked_at,availabilityCheckedAt:o.availability_checked_at}};
}
