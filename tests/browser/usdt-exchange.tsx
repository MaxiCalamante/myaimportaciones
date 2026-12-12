import React from 'react';
import {createRoot} from 'react-dom/client';
import {CurrencyProvider,DualPrice,ExchangeTicker} from '../../src/components/commerce/currency-provider';
import {usdToArs} from '../../src/lib/money';
const args=new URLSearchParams(location.search),rate=args.get('rate')??'1660.55',stale=args.has('stale');
const stamp=new Date().toISOString();
const validUntil = args.has('expire') ? new Date(Date.now()+1200).toISOString() : '2099-01-01T00:00:00Z';
createRoot(document.getElementById('root')!).render(<CurrencyProvider snapshot={{id:`qa-${rate}`,kind:'usdt',rate,rawRate:rate,sourceAt:args.has('invalidDate')?'bad-date':stamp,fetchedAt:stamp,expiresAt:stale?'2020-01-01T00:00:00Z':validUntil,status:stale?'stale':'valid',source:'usdt',adjustment:'0',roundArs:'1'}}>
 <header className="bg-zinc-950 p-4"><ExchangeTicker/></header>
 <main className="mx-auto max-w-5xl space-y-6 p-4"><h1 className="text-2xl font-bold">Cotización comercial USDT</h1><article className="rounded-2xl border p-5"><h2 className="mb-3 font-semibold">Producto de prueba · precio base USD</h2><div className="text-2xl font-bold"><DualPrice usd="40" ars={Number(rate)>0 ? usdToArs('40',rate,'1') : null} context/></div></article></main>
</CurrencyProvider>);
