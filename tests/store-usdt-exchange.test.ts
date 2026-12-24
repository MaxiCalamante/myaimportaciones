import test from 'node:test';
import assert from 'node:assert/strict';
import type {SupabaseClient} from '@supabase/supabase-js';
import {refreshExchangeRate} from '../src/lib/exchange-rate';

test('commercial USDT refresh uses the verified purchase quote pipeline instead of a DolarAPI dollar',async()=>{
 const calls:Array<{name:string;args:Record<string,unknown>}>=[],urls:string[]=[];
 const db={rpc:async(name:string,args:Record<string,unknown>)=>{
  calls.push({name,args});
  return{error:null,data:name==='claim_store_exchange_refresh_v1'?{token:'lease',kind:'usdt',previous:'1660',maxChange:20}:name==='record_supplier_usdt_quote_v1'?'quote-id':null};
 }} as unknown as SupabaseClient;
 const stamp=Math.floor(Date.now()/1000);
 await refreshExchangeRate(db,true,async input=>{
  const url=String(input);urls.push(url);
  return Response.json(url.includes('criptoya.com')?{binance:{ask:1660,totalAsk:1660.55,time:stamp}}:{symbol:'USDTARS',askPrice:'1660'});
 });
 assert.equal(urls.length,2);
 assert.ok(urls.every(url=>!url.includes('dolarapi')));
 assert.equal(calls[1].name,'record_supplier_usdt_quote_v1');
 assert.equal(calls.at(-1)?.args.rate_input,'1660.55');
 assert.equal(calls.at(-1)?.args.source_at_input,new Date(stamp*1000).toISOString());
});

test('a failed USDT source check preserves the commercial quote and records the failure',async()=>{
 const calls:Array<{name:string;args:Record<string,unknown>}>=[];
 const db={rpc:async(name:string,args:Record<string,unknown>)=>{
  calls.push({name,args});return{error:null,data:{token:'lease',kind:'usdt',previous:'1660',maxChange:20}};
 }} as unknown as SupabaseClient;
 await assert.rejects(refreshExchangeRate(db,true,async input=>Response.json(String(input).includes('criptoya.com')?{binance:{ask:1660,totalAsk:1660.55,time:Math.floor(Date.now()/1000)}}:{symbol:'USDTARS',askPrice:'1000'})),/USDT/);
 assert.equal(calls.length,2);
 assert.equal(calls.at(-1)?.args.rate_input,null);
 assert.match(String(calls.at(-1)?.args.error_input),/USDT/);
});

test('HTTP 451 identifies restricted source(s), never tries another endpoint or writes a replacement quote',async()=>{
 for(const rejected of ['criptoya','binance','both']){
  const calls:Array<{name:string;args:Record<string,unknown>}>=[],urls:string[]=[];
  const db={rpc:async(name:string,args:Record<string,unknown>)=>{
   calls.push({name,args});
   return{error:null,data:{token:'lease',kind:'usdt',previous:'1660',maxChange:20}};
  }} as unknown as SupabaseClient;
  const stamp=Math.floor(Date.now()/1000);
  await assert.rejects(refreshExchangeRate(db,true,async input=>{
   const url=String(input);urls.push(url);
   const crypto=url.includes('criptoya.com');
   if(rejected==='both'||(crypto?rejected==='criptoya':rejected==='binance'))return new Response('restricted', {status:451});
   return Response.json(crypto?{binance:{ask:1660,totalAsk:1660.55,time:stamp}}:{symbol:'USDTARS',askPrice:'1660'});
  }), (err:Error)=>{
   assert.match(err.message,/HTTP 451/);
   assert.match(err.message,/restricci/i);
   if(rejected!=='binance')assert.match(err.message,/CriptoYa.*HTTP 451/);
   if(rejected!=='criptoya')assert.match(err.message,/Binance Spot.*HTTP 451/);
   return true;
  });
  assert.deepEqual(urls.sort(),['https://api.binance.com/api/v3/ticker/bookTicker?symbol=USDTARS','https://criptoya.com/api/usdt/ars/250']);
  assert.deepEqual(calls.map(c=>c.name),['claim_store_exchange_refresh_v1','finish_store_exchange_refresh_v1']);
  assert.equal(calls[1].args.rate_input,null);
  assert.equal(calls[1].args.source_at_input,null);
  assert.match(String(calls[1].args.error_input),/HTTP 451/);
 }
});

test('manual emergency sale requires a recent documented observation and explicit confirmation',async()=>{
 const { validateManualEmergencyRate }=await import('../src/lib/exchange-rate');
 const form=new FormData();
 for(const [key,value] of Object.entries({rate:'1664.25',hours:'4',source:'Comprobante de cotización de compra del proveedor',observedAt:'2026-12-24T17:40',note:'Contingencia temporal aprobada',confirmed:'on'}))form.set(key,value);
 const now=Date.parse('2026-12-24T20:45:00Z');
 const valid=validateManualEmergencyRate(form,now);
 assert.equal(valid.rate,'1664.25');assert.equal(valid.hours,4);
 assert.match(valid.note,/Comprobante/);assert.match(valid.note,/2026-12-24T20:40:00.000Z/);
 for(const [key,bad] of [['rate','0'],['rate','Infinity'],['rate','1e3'],['hours','0'],['source',''],['observedAt','2026-12-24T12:00'],['observedAt','2026-12-24T18:00'],['confirmed','']]){
  const invalid=new FormData();form.forEach((v,k)=>invalid.set(k,v));invalid.set(key,bad);
  assert.throws(()=>validateManualEmergencyRate(invalid,now),Error,key);
 }
});

test('a forced refresh with another active lease cannot report success',async()=>{
 const db={rpc:async()=>({error:null,data:{}})} as unknown as SupabaseClient;
 let fetches=0;
 await assert.rejects(refreshExchangeRate(db,true,async()=>{fetches++;return Response.json({});}),/otra consulta/i);
 assert.equal(fetches,0);
});
