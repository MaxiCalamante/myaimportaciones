import type { SupabaseClient } from '@supabase/supabase-js';
import { decimalUnits } from './money';
import { refreshSupplierUsdtQuote, SupplierUsdtQuoteError } from './supplier-usdt';
export class ExchangeRefreshError extends Error {}
export const DOLLAR_TYPES = {blue:'Blue',bolsa:'MEP',oficial:'Oficial',contadoconliqui:'CCL',cripto:'Cripto',tarjeta:'Tarjeta',mayorista:'Mayorista bancario',usdt:'USDT'} as const;
export type DollarType = keyof typeof DOLLAR_TYPES;
export interface ExchangeSnapshot {
  refreshSeconds?:number;
  id:string|null; kind:DollarType; rate:string|null; rawRate:string|null;
  sourceAt:string|null; fetchedAt:string|null; expiresAt:string|null;
  status:'valid'|'stale'|'missing'; source:'dolarapi'|'manual'|'usdt'; adjustment:string; roundArs:string;
}
export const exchangeRateLabel=(kind:DollarType)=>kind==='usdt'?'USDT comercial':`Dólar ${DOLLAR_TYPES[kind]} venta`;
export const exchangeSourceLabel=(source:ExchangeSnapshot['source'])=>source==='manual'?'Manual interna':source==='usdt'?'CriptoYa + Binance':'DolarAPI';
export function validateDollarResponse(value:unknown, kind:DollarType, previous:string|null, maxChange:number, now=Date.now()) {
  if (!value || typeof value !== 'object') throw Error('Respuesta de cotización inválida.');
  const v=value as Record<string,unknown>;
  if(v.moneda!=='USD'||v.casa!==kind||typeof v.venta!=='number'||!Number.isFinite(v.venta)||v.venta<=0||v.venta>1e7
    ||typeof v.compra!=='number'||!Number.isFinite(v.compra)||v.compra<0||v.compra>v.venta
    ||typeof v.fechaActualizacion!=='string') throw Error('Cotización inválida o moneda incorrecta.');
  decimalUnits(v.venta);
  const stamp=Date.parse(v.fechaActualizacion);
  if(!Number.isFinite(stamp)||stamp>now+300000||stamp<now-7*86400000)throw Error('Fecha de fuente inválida o vencida.');
  if(previous&&Math.abs(v.venta/Number(previous)-1)*100>maxChange)throw Error('Variación sospechosa: requiere revisión administrativa.');
  return {rate:String(v.venta),sourceAt:new Date(stamp).toISOString()};
}
/** Shared PostgreSQL lease prevents fan-out across serverless instances and Edge workers. */
export async function refreshExchangeRate(db:SupabaseClient, force=false, fetcher:typeof fetch=fetch) {
  const claim=await db.rpc('claim_store_exchange_refresh_v1',{force_input:force});
  if(claim.error)throw Error('No se pudo leer la configuración monetaria.');
  const lease=claim.data as {token?:string;kind:DollarType;previous:string|null;maxChange:number};
  if(!lease?.token){if(force)throw new ExchangeRefreshError('Ya hay otra consulta de cotización en curso. Esperá unos segundos y volvé a intentar.');return;}
  try {
    let parsed:{rate:string;sourceAt:string};
    if(lease.kind==='usdt'){
      const quote=await refreshSupplierUsdtQuote(db,fetcher);
      parsed={rate:String(quote.rateArs),sourceAt:quote.quotedAt};
    }else{
      const response=await fetcher(`https://dolarapi.com/v1/dolares/${lease.kind}`,{cache:'no-store',signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw Error(`DolarAPI respondió HTTP ${response.status}.`);
      parsed=validateDollarResponse(await response.json(),lease.kind,lease.previous,lease.maxChange);
    }
    const saved=await db.rpc('finish_store_exchange_refresh_v1',{token_input:lease.token,rate_input:parsed.rate,source_at_input:parsed.sourceAt,error_input:null});
    if(saved.error)throw Error('No se pudo conservar la cotización validada.');
  } catch(e) {
    const error=e instanceof Error?e.message:'No se pudo consultar la fuente de cotización.';
    await db.rpc('finish_store_exchange_refresh_v1',{token_input:lease.token,rate_input:null,source_at_input:null,error_input:error});
    if(force){if(e instanceof SupplierUsdtQuoteError)throw new ExchangeRefreshError(e.message);throw Error(error);}
  }
}

// A temporary sale-only override is an operator attestation, not verified acquisition evidence.
export function validateManualEmergencyRate(form:FormData,now=Date.now()){
 const text=(key:string)=>String(form.get(key)??'').trim();
 const rate=text('rate'),hours=Number(text('hours')),source=text('source'),observedAt=text('observedAt'),note=text('note');
 if(form.get('confirmed')!=='on')throw new ExchangeRefreshError('Confirmá que verificaste la cotización y que autorizás el cambio temporal de venta.');
 if(!/^\d+(?:\.\d{1,6})?$/.test(rate)||!Number.isFinite(Number(rate))||Number(rate)<=0||Number(rate)>=1e7||!Number.isInteger(hours)||hours<1||hours>72)throw new ExchangeRefreshError('Revisá el importe positivo y la vigencia de 1 a 72 horas.');
 if(source.length<5||source.length>300||note.length<10||note.length>1000)throw new ExchangeRefreshError('Indicá la fuente o comprobante verificable y el motivo de la emergencia.');
 // The form labels the field in Argentina local time, independent of server/browser timezone.
 const stamp=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(observedAt)?Date.parse(observedAt+'-03:00'):NaN;
 if(!Number.isFinite(stamp)||stamp>now+60000||now-stamp>15*60000||new Date(stamp-3*3600000).toISOString().slice(0,16)!==observedAt)throw new ExchangeRefreshError('La hora argentina del comprobante debe ser válida y de los últimos 15 minutos.');
 return {rate,hours,note:`Fuente declarada: ${source}; comprobada: ${new Date(stamp).toISOString()}; motivo: ${note}`};
}
