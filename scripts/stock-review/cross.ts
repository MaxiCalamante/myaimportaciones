import Papa from "papaparse";
import { catalogLink, type PrivateCatalog } from "../../src/lib/supplier-catalog-export";
import { validGtin } from "../../src/lib/supplier-matching";
import { FOUR_SUPPLIERS, supplierKeyForUrl } from "../../src/lib/supplier-url-policy";

type Row = Record<string, string>;
type Product = PrivateCatalog["products"][number];
type Variant = PrivateCatalog["variants"][number];
type Offer = PrivateCatalog["offers"][number];
const norm = (s?: string | null) => s?.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase() ?? "";

function parseCsv(text: string) {
  const parsed = Papa.parse<Row>(text.replace(/^\uFEFF/, ""), {
    header: true, delimiter: ",", skipEmptyLines: "greedy", transformHeader: h => h.trim(),
  });
  if (parsed.errors.length || !parsed.data.length || parsed.meta.renamedHeaders) {
    throw new Error("CSV vacío, ambiguo o inválido. Usá el archivo original en UTF-8.");
  }
  return parsed;
}

function readCatalog(input: string | null) {
  if (input === null) return "Falta exportación privada vigente de MYA";
  const text = input.replace(/^\uFEFF/, "").trim();
  if (!text.startsWith("{")) {
    const fields = parseCsv(text).meta.fields ?? [];
    if (fields.includes("Producto") && (fields.includes("Costo Landed (ARS)") || fields.includes("Enlace Web")
      || fields.includes("ID Auditoria"))) return "CSV parcial del panel sin vínculo de oferta por variante. Usar la descarga privada";
    throw new Error("Formato de catálogo desconocido");
  }
  let catalog: PrivateCatalog;
  try { catalog = JSON.parse(text); } catch { throw new Error("JSON del catálogo inválido"); }
  if (catalog?.format !== "mya-private-catalog-v1" || !Number.isFinite(Date.parse(catalog.exportedAt))
    || !Array.isArray(catalog.products) || !Array.isArray(catalog.variants) || !Array.isArray(catalog.offers)) {
    throw new Error("Exportación privada incompleta o de otra versión");
  }
  return catalog;
}

function repeated(values: string[]) {
  const seen = new Set<string>(), duplicates = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return duplicates;
}

// Only structured attributes can prove a match. Text can veto a conflicting measurement.
function compareAttributes(row: Row, product: Product, variant?: Variant) {
  let attrs: Row;
  try { attrs = JSON.parse(row.atributos_json); } catch { return "Falta presentación estructurada de la fuente"; }
  if (!attrs || typeof attrs !== "object" || Array.isArray(attrs) || !Object.keys(attrs).length
    || Object.values(attrs).some(v => typeof v !== "string" || !norm(v))) return "Atributos incompletos";
  // A measurement in the description can only block a match, never establish it.
  const mm = (value: string) => Array.from(value.matchAll(/\b(\d+(?:[.,]\d+)?)\s*mm\b/gi),
    m => m[1].replace(",", "."));
  const sourceLengths = mm(row.producto);
  const lengths = mm([product.title, variant?.title].join(" "));
  if (sourceLengths.length && lengths.some(n => !sourceLengths.includes(n))) {
    return "Diferencia de medida en mm";
  }
  const expected = new Map(Object.entries(attrs).map(([k,v]) => [norm(k), norm(v)]));
  const fields = Object.entries(product.specifications ?? {}).concat(Object.entries(variant?.options ?? {}));
  if (!fields.length) return "Sin presentación documentada en MYA";
  for (const [name, value] of expected) {
    const matches = fields.filter(([k]) => norm(k) === name);
    if (!matches.length) return "Falta atributo en MYA: " + name;
    if (matches.some(([,v]) => typeof v !== "string" || norm(v) !== value)) return "Diferencia en " + name;
  }
  for (const [k] of fields) {
    if ((/^(presentación|capacidad|color|longitud|incluye|kit|tamaño|contenido|medida|volumen)$/i.test(k)
      || Object.hasOwn(variant?.options ?? {}, k)) && !expected.has(norm(k))) return "Falta comprobar " + k;
  }
  return "";
}

function checkIdentity(row: Row, p: Product, v?: Variant, offer?: Offer) {
  if (offer && (offer.productId !== p.id || offer.verification !== "verified" || offer.reference !== row.referencia
    || offer.supplier !== supplierKeyForUrl(row.url_ficha))) return "Oferta, referencia o proveedor sin verificar";
  if (!norm(row.marca) || norm(p.brand) !== norm(row.marca)
    || (offer?.brand && norm(offer.brand) !== norm(row.marca))) return "Marca ausente o diferente";
  const model = norm(row.modelo_fabricante);
  const gtins = Object.entries(v?.options ?? p.specifications ?? {})
    .filter(([k]) => /gtin|ean|barcode|barras/i.test(k)).map(([,value]) => String(value).trim());
  if (offer?.gtin) gtins.push(offer.gtin);
  if (row.gtin || gtins.length) {
    if (!row.gtin || !validGtin(row.gtin) || !gtins.length || gtins.some(g => g !== row.gtin)) {
      return "GTIN ausente, inválido o diferente";
    }
  }
  if (model && (model !== norm(p.model) || (offer?.model && norm(offer.model) !== model))) {
    return "Código de fabricante ausente o diferente";
  }
  if (v && !Object.keys(v.options ?? {}).length && !row.gtin) return "Variante sin opciones ni GTIN";
  if (!model && !row.gtin) return "Sin código de fabricante ni GTIN verificable";
  return compareAttributes(row, p, v);
}

export function cross(catalogInput: string | null, observations: string) {
  const parsed = parseCsv(observations);
  for (const column of ["proveedor","referencia","producto","url_ficha","consulta","estado_fuente_o_identidad"]) {
    if (!parsed.meta.fields?.includes(column)) throw new Error("Falta columna de observaciones: " + column);
  }
  const catalog = readCatalog(catalogInput);
  const all = typeof catalog === "string" ? [] : [...catalog.products, ...catalog.variants];
  const duplicateSku = repeated(all.map(i => norm(i.sku)));
  const duplicateId = repeated(all.map(i => i.id));
  const duplicateUrl = repeated(parsed.data.map(r => catalogLink(r.url_ficha)));
  const duplicateRef = repeated(parsed.data.map(r => JSON.stringify([r.proveedor,r.referencia])));
  const offers = typeof catalog === "string" ? [] : catalog.offers.map(o => ({ ...o, url: catalogLink(o.url) }));
  const products = typeof catalog === "string" ? [] : catalog.products.map(p => ({
    ...p, source: catalogLink(p.source), costSource: catalogLink(p.costSource),
  }));

  return parsed.data.map(row => {
    const url = catalogLink(row.url_ficha);
    const result = (motivo: string, p?: Product, v?: Variant) => {
      const target = v ?? p;
      const active = p?.active === true && !p.deleted && target?.active === true
        && p.status === "AVAILABLE" && target.status === "AVAILABLE";
      return {
        proveedor: row.proveedor, referencia: row.referencia, producto: row.producto, url_ficha: row.url_ficha,
        consulta: row.consulta, evidencia: row.señal_stock ?? "", estado_fuente: row.estado_fuente_o_identidad,
        url_evidencia: row.url_evidencia ?? "", condiciones: row.condiciones ?? "",
        moneda_origen: row.moneda ?? "", precio_publicado: row.precio_publicado ?? "",
        fecha_exportacion: typeof catalog === "string" ? "" : catalog.exportedAt,
        id_producto: p?.id ?? "", id_variante: v?.id ?? "", sku: target?.sku ?? "",
        activo: target?.active ?? "", activo_producto: p?.active ?? "", verificado_propio: target?.verifiedAt ?? "",
        estado_mya: target?.status ?? "", modalidad: target?.mode ?? "", stock_propio: target?.stock ?? "",
        motivo, accion_stock: motivo ? "Sin cambios" : !active ? "Mantener estado y revisar sin reactivar"
          : "Verificar disponibilidad y cupo antes de cambiar stock",
        accion_precio: "Sin propuesta. Verificar costo puesto y comisiones", minorista_usd: "", mayorista_usd: "",
      };
    };
    if (!row.consulta.trim() || !row.estado_fuente_o_identidad.trim()) return result("Falta fecha o estado de la observación");
    if (!url || !row.referencia.trim()) return result("URL o referencia no verificable");
    const supplier = supplierKeyForUrl(url);
    if (row.proveedor !== FOUR_SUPPLIERS[supplier].name && !(supplier === "total" && row.proveedor === "TOTAL Oficial")) {
      return result("Dominio y proveedor diferentes");
    }
    if (duplicateUrl.has(url) || duplicateRef.has(JSON.stringify([row.proveedor,row.referencia]))) {
      return result("Observación duplicada");
    }
    const doubtful = norm(row.estado_fuente_o_identidad) === "coincidencia dudosa";
    if (typeof catalog === "string") return result(catalog + (doubtful ? ". Identidad dudosa en la evidencia" : ""));
    const matched = offers.filter(o => o.url === url);
    if (offers.some(o => o.supplier === supplier && o.reference === row.referencia && o.url !== url)) {
      return result("Referencia registrada con otra URL");
    }
    if (matched.length > 1) return result("Enlace vinculado a varias ofertas");
    const offer = matched[0];
    const candidates = products.filter(p => p.id === offer?.productId ||
      (!p.hasVariants && (p.source === url || p.costSource === url)));
    if (candidates.length !== 1) return result(candidates.length ? "Enlace ambiguo" : "Sin vínculo explícito por URL");
    const p = candidates[0];
    const children = catalog.variants.filter(v => v.productId === p.id);
    const v = children.find(v => v.id === offer?.variantId);
    if ((p.hasVariants || children.length || offer?.variantId) && !v) return result("Sin vínculo de variante exacto");
    const target = v ?? p;
    if (!p.id || !target.id || duplicateId.has(p.id) || duplicateId.has(target.id)) return result("ID ausente o duplicado");
    if (!norm(target.sku) || duplicateSku.has(norm(target.sku))) return result("SKU ausente o duplicado", p, v);
    if (doubtful) return result("Identidad dudosa en la evidencia", p, v);
    return result(checkIdentity(row, p, v, offer), p, v);
  });
}
